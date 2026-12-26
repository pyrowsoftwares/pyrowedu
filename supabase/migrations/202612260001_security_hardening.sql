-- Migration 202612260001: Database Security Hardening
-- Fixes:
--   1. Prevent non-admins from changing user_profiles.school_id / id / is_active (cross-tenant hijack)
--   2. Add explicit WITH CHECK clauses to user_profiles and schools UPDATE policies
--   3. Revoke EXECUTE on SECURITY DEFINER functions from PUBLIC and anon; restrict internal helpers
--   4. Revoke excess table privileges (TRUNCATE, REFERENCES, TRIGGER) from anon and authenticated

-- 1a. Trigger protecting immutable/privileged columns on direct client updates
CREATE OR REPLACE FUNCTION public.trg_protect_user_profile_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only restrict direct PostgREST client calls (SECURITY DEFINER RPCs like bootstrap_school_admin run as owner)
  IF current_user IN ('authenticated', 'anon') THEN
    IF NEW.id IS DISTINCT FROM OLD.id THEN
      RAISE EXCEPTION 'Cannot modify user profile id';
    END IF;

    IF (NEW.school_id IS DISTINCT FROM OLD.school_id OR NEW.is_active IS DISTINCT FROM OLD.is_active)
       AND NOT public.has_any_role(ARRAY['school_admin', 'super_admin']) THEN
      RAISE EXCEPTION 'Only administrators can modify school assignment or active status';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_user_profile_fields ON public.user_profiles;
CREATE TRIGGER trg_protect_user_profile_fields
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.trg_protect_user_profile_fields();

-- 1b. Explicit WITH CHECK on user_profiles UPDATE policy
DROP POLICY IF EXISTS user_profiles_update_self_or_admin ON public.user_profiles;
CREATE POLICY user_profiles_update_self_or_admin ON public.user_profiles
  FOR UPDATE TO authenticated
  USING (
    id = auth.uid()
    OR (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'super_admin']))
  )
  WITH CHECK (
    (id = auth.uid() AND (school_id IS NOT DISTINCT FROM public.current_school_id() OR public.has_role('super_admin')))
    OR (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'super_admin']))
  );

-- 1c. Explicit WITH CHECK on schools UPDATE policy
DROP POLICY IF EXISTS schools_update_admin ON public.schools;
CREATE POLICY schools_update_admin ON public.schools
  FOR UPDATE TO authenticated
  USING (
    (id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal']))
    OR public.has_role('super_admin')
  )
  WITH CHECK (
    (id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal']))
    OR public.has_role('super_admin')
  );

-- 2. Revoke EXECUTE from PUBLIC and anon on all SECURITY DEFINER functions in public schema
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.prosecdef = true
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon', r.sig);
  END LOOP;
END $$;

-- Also revoke EXECUTE from authenticated on internal trigger/helper functions not called directly by clients
REVOKE EXECUTE ON FUNCTION public.audit_record_changes() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_students_auto_code() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.trg_protect_user_profile_fields() FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.seed_school_defaults(UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.generate_next_student_code(UUID) FROM authenticated;
REVOKE EXECUTE ON FUNCTION public.next_document_number(UUID, TEXT, INTEGER) FROM authenticated;

-- Explicitly ensure authenticated can still call user-facing RPCs and RLS helpers
GRANT EXECUTE ON FUNCTION public.current_school_id() TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_role(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_any_role(TEXT[]) TO authenticated;
GRANT EXECUTE ON FUNCTION public.has_permission(TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_own_student_record(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_parent_of_student(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.bootstrap_school_admin(TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_generate_invoice(UUID, UUID[], UUID[], DATE, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_record_payment(UUID, UUID, NUMERIC, TEXT, TEXT, TEXT, TEXT, UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_process_refund(UUID, NUMERIC, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_generate_monthly_van_fees(INTEGER, INTEGER, DATE) TO authenticated;
GRANT EXECUTE ON FUNCTION public.rpc_promote_students(UUID[], UUID, UUID, UUID) TO authenticated;

-- 3. Revoke excess table grants (TRUNCATE, REFERENCES, TRIGGER) from anon and authenticated
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;
REVOKE TRUNCATE, REFERENCES, TRIGGER ON ALL TABLES IN SCHEMA public FROM authenticated;

ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE TRUNCATE, REFERENCES, TRIGGER ON TABLES FROM authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC, anon;
