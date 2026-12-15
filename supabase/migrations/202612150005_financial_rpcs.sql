-- Migration 0005: Atomic Financial & Academic RPC Functions

-- 1. Generate Invoice from selected School Fee Assignments & Van Fee Records
CREATE OR REPLACE FUNCTION public.rpc_generate_invoice(
  p_student_id UUID,
  p_school_fee_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_van_fee_ids UUID[] DEFAULT ARRAY[]::UUID[],
  p_due_date DATE DEFAULT NULL,
  p_notes TEXT DEFAULT NULL
)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_school_id UUID := public.current_school_id();
  v_student RECORD;
  v_invoice_number TEXT;
  v_invoice_type TEXT;
  v_subtotal NUMERIC(12,2) := 0;
  v_discount NUMERIC(12,2) := 0;
  v_fine NUMERIC(12,2) := 0;
  v_total NUMERIC(12,2) := 0;
  v_invoice public.invoices;
  v_sfa RECORD;
  v_vfr RECORD;
BEGIN
  IF v_user_id IS NULL OR v_school_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']) THEN
    RAISE EXCEPTION 'Insufficient permissions to generate invoices';
  END IF;

  SELECT * INTO v_student FROM public.students WHERE id = p_student_id AND school_id = v_school_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Student not found in your school';
  END IF;

  IF COALESCE(array_length(p_school_fee_ids, 1), 0) = 0 AND COALESCE(array_length(p_van_fee_ids, 1), 0) = 0 THEN
    RAISE EXCEPTION 'At least one fee item must be selected';
  END IF;

  IF COALESCE(array_length(p_school_fee_ids, 1), 0) > 0 AND COALESCE(array_length(p_van_fee_ids, 1), 0) > 0 THEN
    v_invoice_type := 'combined';
  ELSIF COALESCE(array_length(p_van_fee_ids, 1), 0) > 0 THEN
    v_invoice_type := 'van_fee';
  ELSE
    v_invoice_type := 'school_fee';
  END IF;

  v_invoice_number := public.next_document_number(v_school_id, 'INV');

  INSERT INTO public.invoices (
    school_id, student_id, academic_year_id, invoice_number, invoice_type,
    due_date, notes, created_by, updated_by
  )
  VALUES (
    v_school_id, p_student_id, v_student.academic_year_id, v_invoice_number, v_invoice_type,
    COALESCE(p_due_date, CURRENT_DATE + INTERVAL '15 days'), p_notes, v_user_id, v_user_id
  )
  RETURNING * INTO v_invoice;

  -- Add School Fee items
  FOR v_sfa IN
    SELECT * FROM public.student_fee_assignments
    WHERE id = ANY(p_school_fee_ids) AND student_id = p_student_id AND school_id = v_school_id AND balance_amount > 0
  LOOP
    INSERT INTO public.invoice_items (
      school_id, invoice_id, item_type, student_fee_assignment_id,
      description, amount, discount_amount, fine_amount, total_amount
    ) VALUES (
      v_school_id, v_invoice.id, 'school_fee', v_sfa.id,
      v_sfa.title, v_sfa.base_amount, v_sfa.discount_amount, v_sfa.late_fee_amount, v_sfa.balance_amount
    );
    v_subtotal := v_subtotal + v_sfa.base_amount;
    v_discount := v_discount + v_sfa.discount_amount;
    v_fine := v_fine + v_sfa.late_fee_amount;
    v_total := v_total + v_sfa.balance_amount;
  END LOOP;

  -- Add Van Fee items
  FOR v_vfr IN
    SELECT v.*, r.route_name
    FROM public.van_fee_records v
    LEFT JOIN public.transport_routes r ON r.id = v.route_id
    WHERE v.id = ANY(p_van_fee_ids) AND v.student_id = p_student_id AND v.school_id = v_school_id AND v.balance_amount > 0
  LOOP
    INSERT INTO public.invoice_items (
      school_id, invoice_id, item_type, van_fee_id,
      description, amount, discount_amount, fine_amount, total_amount
    ) VALUES (
      v_school_id, v_invoice.id, 'van_fee', v_vfr.id,
      'Van Fee - ' || COALESCE(v_vfr.route_name, 'Transport') || ' (' || v_vfr.billing_period_label || ')',
      v_vfr.base_amount, v_vfr.discount_amount, v_vfr.late_fee_amount, v_vfr.balance_amount
    );
    v_subtotal := v_subtotal + v_vfr.base_amount;
    v_discount := v_discount + v_vfr.discount_amount;
    v_fine := v_fine + v_vfr.late_fee_amount;
    v_total := v_total + v_vfr.balance_amount;
  END LOOP;

  IF v_total <= 0 THEN
    RAISE EXCEPTION 'Selected fee items have zero outstanding balance';
  END IF;

  UPDATE public.invoices
  SET subtotal = v_subtotal,
      discount_amount = v_discount,
      fine_amount = v_fine,
      total_amount = v_total,
      updated_by = v_user_id
  WHERE id = v_invoice.id
  RETURNING * INTO v_invoice;

  INSERT INTO public.audit_logs (school_id, actor_user_id, action, entity_type, entity_id, details)
  VALUES (v_school_id, v_user_id, 'invoice.generated', 'invoice', v_invoice.id,
    jsonb_build_object('invoice_number', v_invoice.invoice_number, 'total_amount', v_total));

  RETURN v_invoice;
END;
$$;

-- 2. Record Payment (Idempotent, atomic allocation, auto-generates Receipt)
CREATE OR REPLACE FUNCTION public.rpc_record_payment(
  p_student_id UUID,
  p_invoice_id UUID DEFAULT NULL,
  p_amount NUMERIC(12,2) DEFAULT 0,
  p_payment_method TEXT DEFAULT 'cash',
  p_reference_number TEXT DEFAULT NULL,
  p_idempotency_key TEXT DEFAULT NULL,
  p_notes TEXT DEFAULT NULL,
  p_school_fee_id UUID DEFAULT NULL,
  p_van_fee_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_school_id UUID := public.current_school_id();
  v_existing_payment public.payments;
  v_existing_receipt public.receipts;
  v_payment public.payments;
  v_receipt public.receipts;
  v_receipt_number TEXT;
  v_invoice public.invoices;
  v_remaining NUMERIC(12,2);
  v_item RECORD;
  v_alloc NUMERIC(12,2);
  v_sfa RECORD;
  v_vfr RECORD;
  v_key TEXT := COALESCE(NULLIF(trim(p_idempotency_key), ''), gen_random_uuid()::TEXT);
BEGIN
  IF v_user_id IS NULL OR v_school_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized';
  END IF;

  IF NOT public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']) THEN
    RAISE EXCEPTION 'Insufficient permissions to record payments';
  END IF;

  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero';
  END IF;

  -- Idempotency check
  SELECT * INTO v_existing_payment
  FROM public.payments
  WHERE school_id = v_school_id AND idempotency_key = v_key;

  IF FOUND THEN
    SELECT * INTO v_existing_receipt FROM public.receipts WHERE payment_id = v_existing_payment.id;
    RETURN jsonb_build_object('payment', to_jsonb(v_existing_payment), 'receipt', to_jsonb(v_existing_receipt), 'idempotent', true);
  END IF;

  IF p_invoice_id IS NOT NULL THEN
    SELECT * INTO v_invoice FROM public.invoices WHERE id = p_invoice_id AND school_id = v_school_id FOR UPDATE;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Invoice not found';
    END IF;
    IF p_amount > v_invoice.balance_amount THEN
      RAISE EXCEPTION 'Payment amount (%) exceeds invoice balance (%)', p_amount, v_invoice.balance_amount;
    END IF;
  END IF;

  INSERT INTO public.payments (
    school_id, student_id, invoice_id, idempotency_key, amount,
    payment_method, reference_number, notes, created_by, updated_by
  ) VALUES (
    v_school_id, p_student_id, p_invoice_id, v_key, p_amount,
    p_payment_method, p_reference_number, p_notes, v_user_id, v_user_id
  ) RETURNING * INTO v_payment;

  v_remaining := p_amount;

  -- Allocate against invoice items if invoice is provided
  IF p_invoice_id IS NOT NULL THEN
    FOR v_item IN
      SELECT * FROM public.invoice_items WHERE invoice_id = p_invoice_id ORDER BY created_at ASC
    LOOP
      EXIT WHEN v_remaining <= 0;

      IF v_item.student_fee_assignment_id IS NOT NULL THEN
        SELECT * INTO v_sfa FROM public.student_fee_assignments WHERE id = v_item.student_fee_assignment_id FOR UPDATE;
        IF FOUND AND v_sfa.balance_amount > 0 THEN
          v_alloc := LEAST(v_remaining, v_sfa.balance_amount);
          UPDATE public.student_fee_assignments
          SET paid_amount = paid_amount + v_alloc,
              status = CASE WHEN paid_amount + v_alloc >= net_amount THEN 'paid' ELSE 'partial' END,
              updated_by = v_user_id
          WHERE id = v_sfa.id;
          INSERT INTO public.payment_allocations (school_id, payment_id, invoice_id, student_fee_assignment_id, allocated_amount)
          VALUES (v_school_id, v_payment.id, p_invoice_id, v_sfa.id, v_alloc);
          v_remaining := v_remaining - v_alloc;
        END IF;
      ELSIF v_item.van_fee_id IS NOT NULL THEN
        SELECT * INTO v_vfr FROM public.van_fee_records WHERE id = v_item.van_fee_id FOR UPDATE;
        IF FOUND AND v_vfr.balance_amount > 0 THEN
          v_alloc := LEAST(v_remaining, v_vfr.balance_amount);
          UPDATE public.van_fee_records
          SET paid_amount = paid_amount + v_alloc,
              status = CASE WHEN paid_amount + v_alloc >= net_amount THEN 'paid' ELSE 'partial' END,
              updated_by = v_user_id
          WHERE id = v_vfr.id;
          INSERT INTO public.payment_allocations (school_id, payment_id, invoice_id, van_fee_id, allocated_amount)
          VALUES (v_school_id, v_payment.id, p_invoice_id, v_vfr.id, v_alloc);
          v_remaining := v_remaining - v_alloc;
        END IF;
      END IF;
    END LOOP;

    UPDATE public.invoices
    SET paid_amount = paid_amount + p_amount,
        status = CASE WHEN paid_amount + p_amount >= total_amount THEN 'paid' ELSE 'partial' END,
        updated_by = v_user_id
    WHERE id = p_invoice_id;
  ELSIF p_school_fee_id IS NOT NULL THEN
    SELECT * INTO v_sfa FROM public.student_fee_assignments WHERE id = p_school_fee_id AND school_id = v_school_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'School fee record not found'; END IF;
    IF p_amount > v_sfa.balance_amount THEN RAISE EXCEPTION 'Amount exceeds fee balance'; END IF;
    UPDATE public.student_fee_assignments
    SET paid_amount = paid_amount + p_amount,
        status = CASE WHEN paid_amount + p_amount >= net_amount THEN 'paid' ELSE 'partial' END,
        updated_by = v_user_id
    WHERE id = v_sfa.id;
    INSERT INTO public.payment_allocations (school_id, payment_id, student_fee_assignment_id, allocated_amount)
    VALUES (v_school_id, v_payment.id, v_sfa.id, p_amount);
  ELSIF p_van_fee_id IS NOT NULL THEN
    SELECT * INTO v_vfr FROM public.van_fee_records WHERE id = p_van_fee_id AND school_id = v_school_id FOR UPDATE;
    IF NOT FOUND THEN RAISE EXCEPTION 'Van fee record not found'; END IF;
    IF p_amount > v_vfr.balance_amount THEN RAISE EXCEPTION 'Amount exceeds van fee balance'; END IF;
    UPDATE public.van_fee_records
    SET paid_amount = paid_amount + p_amount,
        status = CASE WHEN paid_amount + p_amount >= net_amount THEN 'paid' ELSE 'partial' END,
        updated_by = v_user_id
    WHERE id = v_vfr.id;
    INSERT INTO public.payment_allocations (school_id, payment_id, van_fee_id, allocated_amount)
    VALUES (v_school_id, v_payment.id, v_vfr.id, p_amount);
  END IF;

  -- Generate Receipt
  v_receipt_number := public.next_document_number(v_school_id, 'REC');
  INSERT INTO public.receipts (
    school_id, payment_id, student_id, invoice_id, receipt_number,
    amount, payment_method, created_by
  ) VALUES (
    v_school_id, v_payment.id, p_student_id, p_invoice_id, v_receipt_number,
    p_amount, p_payment_method, v_user_id
  ) RETURNING * INTO v_receipt;

  INSERT INTO public.audit_logs (school_id, actor_user_id, action, entity_type, entity_id, details)
  VALUES (v_school_id, v_user_id, 'payment.recorded', 'payment', v_payment.id,
    jsonb_build_object('amount', p_amount, 'receipt_number', v_receipt_number, 'method', p_payment_method));

  RETURN jsonb_build_object('payment', to_jsonb(v_payment), 'receipt', to_jsonb(v_receipt), 'idempotent', false);
END;
$$;

-- 3. Process Refund
CREATE OR REPLACE FUNCTION public.rpc_process_refund(
  p_payment_id UUID,
  p_amount NUMERIC(12,2),
  p_reason TEXT,
  p_refund_method TEXT DEFAULT 'bank_transfer'
)
RETURNS public.refunds
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_school_id UUID := public.current_school_id();
  v_payment public.payments;
  v_already_refunded NUMERIC(12,2);
  v_refund public.refunds;
BEGIN
  IF v_user_id IS NULL OR v_school_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']) THEN
    RAISE EXCEPTION 'Insufficient permissions to process refunds';
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id AND school_id = v_school_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment not found'; END IF;

  SELECT COALESCE(SUM(amount), 0) INTO v_already_refunded
  FROM public.refunds WHERE payment_id = p_payment_id AND status = 'processed';

  IF p_amount <= 0 OR (v_already_refunded + p_amount) > v_payment.amount THEN
    RAISE EXCEPTION 'Invalid refund amount';
  END IF;

  INSERT INTO public.refunds (
    school_id, payment_id, invoice_id, student_id, amount, reason, refund_method, created_by
  ) VALUES (
    v_school_id, v_payment.id, v_payment.invoice_id, v_payment.student_id, p_amount, p_reason, p_refund_method, v_user_id
  ) RETURNING * INTO v_refund;

  UPDATE public.payments
  SET status = CASE WHEN (v_already_refunded + p_amount) >= amount THEN 'refunded' ELSE 'partially_refunded' END,
      updated_by = v_user_id
  WHERE id = v_payment.id;

  IF v_payment.invoice_id IS NOT NULL AND (v_already_refunded + p_amount) >= v_payment.amount THEN
    UPDATE public.invoices SET status = 'refunded', updated_by = v_user_id WHERE id = v_payment.invoice_id;
  END IF;

  INSERT INTO public.audit_logs (school_id, actor_user_id, action, entity_type, entity_id, details)
  VALUES (v_school_id, v_user_id, 'refund.processed', 'refund', v_refund.id,
    jsonb_build_object('payment_id', p_payment_id, 'amount', p_amount, 'reason', p_reason));

  RETURN v_refund;
END;
$$;

-- 4. Generate Monthly Van Fees (Prevents duplicates via ON CONFLICT DO NOTHING)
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
      base_amount, due_date, created_by, updated_by
    ) VALUES (
      v_school_id, v_rec.student_id, v_rec.id, v_rec.route_id,
      p_month, p_year, trim(v_label), v_rec.billing_frequency,
      CASE v_rec.billing_frequency
        WHEN 'quarterly' THEN v_rec.monthly_fee * 3
        WHEN 'annual' THEN v_rec.monthly_fee * 12
        ELSE v_rec.monthly_fee
      END,
      COALESCE(p_due_date, MAKE_DATE(p_year, p_month, 10)),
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

  RETURN jsonb_build_object('generated', v_inserted, 'skipped_duplicates', v_skipped, 'period', trim(v_label));
END;
$$;

-- 5. Promote Students (Preserves historical student_enrollments)
CREATE OR REPLACE FUNCTION public.rpc_promote_students(
  p_student_ids UUID[],
  p_target_academic_year_id UUID,
  p_target_class_id UUID,
  p_target_section_id UUID DEFAULT NULL
)
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_school_id UUID := public.current_school_id();
  v_sid UUID;
  v_student RECORD;
  v_count INTEGER := 0;
BEGIN
  IF v_user_id IS NULL OR v_school_id IS NULL THEN RAISE EXCEPTION 'Unauthorized'; END IF;
  IF NOT public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']) THEN
    RAISE EXCEPTION 'Insufficient permissions to promote students';
  END IF;

  FOREACH v_sid IN ARRAY p_student_ids LOOP
    SELECT * INTO v_student FROM public.students WHERE id = v_sid AND school_id = v_school_id;
    IF FOUND THEN
      -- Mark previous enrollment as promoted
      IF v_student.academic_year_id IS NOT NULL THEN
        INSERT INTO public.student_enrollments (school_id, student_id, academic_year_id, class_id, section_id, roll_number, status, created_by)
        VALUES (v_school_id, v_student.id, v_student.academic_year_id, COALESCE(v_student.class_id, p_target_class_id), v_student.section_id, v_student.roll_number, 'promoted', v_user_id)
        ON CONFLICT (school_id, student_id, academic_year_id)
        DO UPDATE SET status = 'promoted';
      END IF;

      -- Create new enrollment record
      INSERT INTO public.student_enrollments (school_id, student_id, academic_year_id, class_id, section_id, status, created_by)
      VALUES (v_school_id, v_student.id, p_target_academic_year_id, p_target_class_id, p_target_section_id, 'enrolled', v_user_id)
      ON CONFLICT (school_id, student_id, academic_year_id)
      DO UPDATE SET class_id = EXCLUDED.class_id, section_id = EXCLUDED.section_id, status = 'enrolled';

      -- Update student's current class/section/year
      UPDATE public.students
      SET academic_year_id = p_target_academic_year_id,
          class_id = p_target_class_id,
          section_id = p_target_section_id,
          updated_by = v_user_id
      WHERE id = v_student.id;

      v_count := v_count + 1;
    END IF;
  END LOOP;

  RETURN v_count;
END;
$$;
