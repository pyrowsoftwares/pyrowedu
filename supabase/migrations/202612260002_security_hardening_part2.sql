-- Migration 202612260002: Second-pass Security Hardening
-- Fixes:
--   1. Add explicit WITH CHECK clause to invoices_update policy
--   2. Set search_path = public and revoke PUBLIC/anon/authenticated EXECUTE on trigger functions

DROP POLICY IF EXISTS invoices_update ON public.invoices;
CREATE POLICY invoices_update ON public.invoices
  FOR UPDATE TO authenticated
  USING (
    school_id = public.current_school_id()
    AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin'])
  )
  WITH CHECK (
    school_id = public.current_school_id()
    AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin'])
  );

ALTER FUNCTION public.check_vehicle_capacity() SET search_path = public;
ALTER FUNCTION public.prevent_financial_delete() SET search_path = public;
ALTER FUNCTION public.set_updated_at() SET search_path = public;

REVOKE EXECUTE ON FUNCTION public.check_vehicle_capacity() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prevent_financial_delete() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
