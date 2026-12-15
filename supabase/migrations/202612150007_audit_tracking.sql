-- Migration 0007: Automatic Audit Tracking for Create, Update, and Delete across all tables

CREATE OR REPLACE FUNCTION public.audit_record_changes()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_school_id UUID;
  v_entity_id UUID;
  v_action TEXT;
  v_details JSONB;
  v_changes JSONB;
  v_row JSONB;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'create';
    v_row := to_jsonb(NEW);
    v_details := jsonb_build_object('new', v_row);
  ELSIF TG_OP = 'UPDATE' THEN
    v_action := 'update';
    v_row := to_jsonb(NEW);
    SELECT jsonb_object_agg(n.key, jsonb_build_object('from', o.value, 'to', n.value))
    INTO v_changes
    FROM jsonb_each(to_jsonb(NEW)) n
    LEFT JOIN jsonb_each(to_jsonb(OLD)) o ON o.key = n.key
    WHERE n.key NOT IN ('updated_at')
      AND n.value IS DISTINCT FROM o.value;

    IF v_changes IS NULL OR v_changes = '{}'::jsonb THEN
      RETURN NULL;
    END IF;

    v_details := jsonb_build_object('changes', v_changes);
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'delete';
    v_row := to_jsonb(OLD);
    v_details := jsonb_build_object('deleted', v_row);
  ELSE
    RETURN NULL;
  END IF;

  IF TG_TABLE_NAME = 'schools' THEN
    v_school_id := NULLIF(v_row->>'id', '')::UUID;
  ELSE
    v_school_id := NULLIF(v_row->>'school_id', '')::UUID;
  END IF;

  v_entity_id := NULLIF(v_row->>'id', '')::UUID;

  IF v_school_id IS NOT NULL THEN
    INSERT INTO public.audit_logs (
      school_id,
      actor_user_id,
      action,
      entity_type,
      entity_id,
      details
    )
    VALUES (
      v_school_id,
      auth.uid(),
      v_action,
      TG_TABLE_NAME,
      v_entity_id,
      v_details
    );
  END IF;

  RETURN NULL;
END;
$$;

DO $$
DECLARE
  t TEXT;
  audited_tables TEXT[] := ARRAY[
    'schools',
    'user_profiles',
    'user_roles',
    'school_settings',
    'academic_years',
    'departments',
    'staff',
    'staff_attendance',
    'staff_leaves',
    'classes',
    'sections',
    'subjects',
    'students',
    'guardians',
    'student_guardians',
    'student_enrollments',
    'student_documents',
    'student_attendance',
    'exams',
    'exam_subjects',
    'student_marks',
    'notifications',
    'fee_categories',
    'fee_structures',
    'fee_structure_items',
    'fee_discounts',
    'student_fee_assignments',
    'fee_installments',
    'drivers',
    'vehicles',
    'transport_routes',
    'transport_stops',
    'transport_fee_structures',
    'transport_assignments',
    'van_fee_records',
    'invoices',
    'invoice_items',
    'payments',
    'payment_allocations',
    'receipts',
    'refunds'
  ];
BEGIN
  FOREACH t IN ARRAY audited_tables LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_audit_%I ON public.%I;', t, t);
    EXECUTE format(
      'CREATE TRIGGER trg_audit_%I AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.audit_record_changes();',
      t, t
    );
  END LOOP;
END;
$$;
