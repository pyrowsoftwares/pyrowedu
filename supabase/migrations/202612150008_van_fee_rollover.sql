-- Migration 0008: Clean Monthly Van Fee Generation (Each month starts fresh as Not Paid)

CREATE OR REPLACE FUNCTION public.rpc_generate_monthly_van_fees(
  p_month INTEGER,
  p_year INTEGER,
  p_due_date DATE DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_school_id UUID := public.current_school_id();
  v_label TEXT;
  v_inserted INTEGER := 0;
  v_skipped INTEGER := 0;
  v_rec RECORD;
  v_row_id UUID;
BEGIN
  IF v_user_id IS NULL OR v_school_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_any_role(ARRAY['school_admin', 'accountant', 'transport_manager', 'super_admin']) THEN
    RAISE EXCEPTION 'Insufficient permissions to generate van fees';
  END IF;

  v_label := TO_CHAR(MAKE_DATE(p_year, p_month, 1), 'Month YYYY');

  FOR v_rec IN
    SELECT ta.*
    FROM public.transport_assignments ta
    JOIN public.students s ON s.id = ta.student_id
    WHERE ta.school_id = v_school_id
      AND ta.status = 'active'
      AND s.status = 'active'
  LOOP
    INSERT INTO public.van_fee_records (
      school_id, student_id, transport_assignment_id, route_id,
      billing_month, billing_year, billing_period_label, frequency,
      base_amount, late_fee_amount, paid_amount, due_date, status, created_by, updated_by
    ) VALUES (
      v_school_id, v_rec.student_id, v_rec.id, v_rec.route_id,
      p_month, p_year, trim(v_label), v_rec.billing_frequency,
      CASE v_rec.billing_frequency
        WHEN 'quarterly' THEN v_rec.monthly_fee * 3
        WHEN 'annual' THEN v_rec.monthly_fee * 12
        ELSE v_rec.monthly_fee
      END,
      0,
      0,
      COALESCE(p_due_date, MAKE_DATE(p_year, p_month, 10)),
      'pending',
      v_user_id, v_user_id
    )
    ON CONFLICT (school_id, student_id, billing_month, billing_year) DO NOTHING
    RETURNING id INTO v_row_id;

    IF v_row_id IS NOT NULL THEN
      v_inserted := v_inserted + 1;
    ELSE
      v_skipped := v_skipped + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'generated', v_inserted,
    'skipped_duplicates', v_skipped,
    'period', trim(v_label)
  );
END;
$$;
