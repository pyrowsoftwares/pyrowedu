-- Sample Data Seeder for Pyrow School (PYROW)
DO $$
DECLARE
  v_school_id UUID;
  v_admin_id UUID;
  v_year_id UUID;
  v_dept_acad UUID;
  v_dept_admin UUID;
  v_dept_trans UUID;

  v_c1 UUID; v_c5 UUID; v_c8 UUID; v_c10 UUID;
  v_s5a UUID; v_s5b UUID; v_s8a UUID; v_s10a UUID; v_s1a UUID;

  v_t1 UUID; v_t2 UUID; v_t3 UUID; v_st4 UUID; v_st5 UUID;

  v_stu1 UUID; v_stu2 UUID; v_stu3 UUID; v_stu4 UUID;
  v_stu5 UUID; v_stu6 UUID; v_stu7 UUID; v_stu8 UUID;

  v_drv1 UUID; v_drv2 UUID;
  v_veh1 UUID; v_veh2 UUID;
  v_rt1 UUID; v_rt2 UUID; v_rt3 UUID;
  v_ta1 UUID; v_ta2 UUID; v_ta3 UUID; v_ta4 UUID;

  v_cat_tuition UUID; v_cat_annual UUID; v_cat_exam UUID;
  v_sfa1 UUID; v_sfa2 UUID; v_sfa3 UUID; v_sfa4 UUID; v_sfa5 UUID;
  v_vfr1 UUID; v_vfr2 UUID; v_vfr3 UUID; v_vfr4 UUID;

  v_inv1 UUID; v_inv2 UUID; v_inv3 UUID;
  v_pay1 UUID; v_pay2 UUID; v_pay3 UUID;
  v_inv_num TEXT; v_rec_num TEXT;

  v_sub_math UUID; v_sub_sci UUID; v_sub_eng UUID;
  v_exam1 UUID;
  v_g1 UUID; v_g2 UUID; v_g3 UUID;
  v_day DATE;
BEGIN
  SELECT id INTO v_school_id FROM public.schools WHERE code = 'PYROW' LIMIT 1;
  IF v_school_id IS NULL THEN
    SELECT id INTO v_school_id FROM public.schools LIMIT 1;
  END IF;
  IF v_school_id IS NULL THEN
    RAISE EXCEPTION 'No school found to seed';
  END IF;

  SELECT id INTO v_admin_id FROM public.user_profiles WHERE school_id = v_school_id LIMIT 1;
  SELECT id INTO v_year_id FROM public.academic_years WHERE school_id = v_school_id AND is_current = TRUE LIMIT 1;

  SELECT id INTO v_dept_acad FROM public.departments WHERE school_id = v_school_id AND name = 'Academics' LIMIT 1;
  SELECT id INTO v_dept_admin FROM public.departments WHERE school_id = v_school_id AND name = 'Administration' LIMIT 1;
  SELECT id INTO v_dept_trans FROM public.departments WHERE school_id = v_school_id AND name = 'Transport' LIMIT 1;

  SELECT id INTO v_c1 FROM public.classes WHERE school_id = v_school_id AND name = 'Class 1' LIMIT 1;
  SELECT id INTO v_c5 FROM public.classes WHERE school_id = v_school_id AND name = 'Class 5' LIMIT 1;
  SELECT id INTO v_c8 FROM public.classes WHERE school_id = v_school_id AND name = 'Class 8' LIMIT 1;
  SELECT id INTO v_c10 FROM public.classes WHERE school_id = v_school_id AND name = 'Class 10' LIMIT 1;

  SELECT id INTO v_s1a FROM public.sections WHERE class_id = v_c1 AND name = 'A' LIMIT 1;
  SELECT id INTO v_s5a FROM public.sections WHERE class_id = v_c5 AND name = 'A' LIMIT 1;
  SELECT id INTO v_s5b FROM public.sections WHERE class_id = v_c5 AND name = 'B' LIMIT 1;
  SELECT id INTO v_s8a FROM public.sections WHERE class_id = v_c8 AND name = 'A' LIMIT 1;
  SELECT id INTO v_s10a FROM public.sections WHERE class_id = v_c10 AND name = 'A' LIMIT 1;

  -- 1. Staff
  INSERT INTO public.staff (school_id, employee_code, full_name, mobile, email, department_id, designation, qualification, joining_date, salary, employment_status, is_teacher, created_by)
  VALUES
    (v_school_id, 'EMP-001', 'Lakshmi Narayanan', '+91 98401 11001', 'lakshmi@pyrow.in', v_dept_acad, 'Senior Mathematics Teacher', 'M.Sc, B.Ed', '2021-06-01', 45000, 'active', true, v_admin_id),
    (v_school_id, 'EMP-002', 'Suresh Babu', '+91 98401 11002', 'suresh@pyrow.in', v_dept_acad, 'Science Teacher', 'M.Sc, B.Ed', '2022-06-15', 40000, 'active', true, v_admin_id),
    (v_school_id, 'EMP-003', 'Meenakshi Sundaram', '+91 98401 11003', 'meenakshi@pyrow.in', v_dept_acad, 'English Teacher', 'M.A, B.Ed', '2020-07-01', 42000, 'active', true, v_admin_id),
    (v_school_id, 'EMP-004', 'Ramesh Kumar', '+91 98401 11004', 'ramesh@pyrow.in', v_dept_admin, 'Senior Accountant', 'M.Com', '2019-04-10', 38000, 'active', false, v_admin_id),
    (v_school_id, 'EMP-005', 'Kavitha Raj', '+91 98401 11005', 'kavitha@pyrow.in', v_dept_admin, 'Front Office Receptionist', 'B.B.A', '2023-01-12', 25000, 'active', false, v_admin_id)
  ON CONFLICT (school_id, employee_code) DO NOTHING;

  SELECT id INTO v_t1 FROM public.staff WHERE school_id = v_school_id AND employee_code = 'EMP-001';
  SELECT id INTO v_t2 FROM public.staff WHERE school_id = v_school_id AND employee_code = 'EMP-002';
  SELECT id INTO v_t3 FROM public.staff WHERE school_id = v_school_id AND employee_code = 'EMP-003';
  SELECT id INTO v_st4 FROM public.staff WHERE school_id = v_school_id AND employee_code = 'EMP-004';
  SELECT id INTO v_st5 FROM public.staff WHERE school_id = v_school_id AND employee_code = 'EMP-005';

  UPDATE public.sections SET class_teacher_id = v_t1 WHERE id = v_s5a;
  UPDATE public.sections SET class_teacher_id = v_t2 WHERE id = v_s8a;
  UPDATE public.sections SET class_teacher_id = v_t3 WHERE id = v_s10a;

  -- Staff Attendance (today)
  INSERT INTO public.staff_attendance (school_id, staff_id, attendance_date, status, check_in_time, check_out_time, created_by)
  VALUES
    (v_school_id, v_t1, CURRENT_DATE, 'present', '08:20', '16:05', v_admin_id),
    (v_school_id, v_t2, CURRENT_DATE, 'present', '08:25', '16:00', v_admin_id),
    (v_school_id, v_t3, CURRENT_DATE, 'late', '09:05', '16:10', v_admin_id),
    (v_school_id, v_st4, CURRENT_DATE, 'present', '08:30', '16:30', v_admin_id),
    (v_school_id, v_st5, CURRENT_DATE, 'leave', NULL, NULL, v_admin_id)
  ON CONFLICT (school_id, staff_id, attendance_date) DO NOTHING;

  -- 2. Subjects
  INSERT INTO public.subjects (school_id, class_id, name, code, max_marks, pass_marks, created_by)
  VALUES
    (v_school_id, v_c5, 'Mathematics', 'MATH5', 100, 35, v_admin_id),
    (v_school_id, v_c5, 'Science', 'SCI5', 100, 35, v_admin_id),
    (v_school_id, v_c5, 'English', 'ENG5', 100, 35, v_admin_id)
  ON CONFLICT (school_id, class_id, code) DO NOTHING;

  SELECT id INTO v_sub_math FROM public.subjects WHERE school_id = v_school_id AND code = 'MATH5' LIMIT 1;
  SELECT id INTO v_sub_sci FROM public.subjects WHERE school_id = v_school_id AND code = 'SCI5' LIMIT 1;
  SELECT id INTO v_sub_eng FROM public.subjects WHERE school_id = v_school_id AND code = 'ENG5' LIMIT 1;

  -- 3. Students
  INSERT INTO public.students (school_id, admission_number, first_name, last_name, date_of_birth, gender, blood_group, class_id, section_id, roll_number, academic_year_id, admission_date, father_name, mother_name, guardian_contact, emergency_contact, address, transport_required, status, created_by)
  VALUES
    (v_school_id, 'ADM-2026-001', 'Arun', 'Kumar', '2016-04-12', 'Male', 'O+', v_c5, v_s5a, '01', v_year_id, '2026-06-01', 'Selvam Kumar', 'Revathi Selvam', '+91 98410 22001', '+91 98410 22002', '12 Anna Nagar West, Chennai', true, 'active', v_admin_id),
    (v_school_id, 'ADM-2026-002', 'Priya', 'Nair', '2016-08-22', 'Female', 'A+', v_c5, v_s5a, '02', v_year_id, '2026-06-01', 'Rajesh Nair', 'Deepa Nair', '+91 98410 22003', '+91 98410 22004', '45 Velachery Main Rd, Chennai', true, 'active', v_admin_id),
    (v_school_id, 'ADM-2026-003', 'Karthik', 'Raja', '2016-02-10', 'Male', 'B+', v_c5, v_s5b, '03', v_year_id, '2026-06-02', 'Raja Sekar', 'Anitha Raja', '+91 98410 22005', '+91 98410 22006', '8 Adyar 2nd Street, Chennai', false, 'active', v_admin_id),
    (v_school_id, 'ADM-2026-004', 'Divya', 'Krishnan', '2013-11-05', 'Female', 'AB+', v_c8, v_s8a, '01', v_year_id, '2026-06-02', 'Krishnan Iyer', 'Vasanthi Iyer', '+91 98410 22007', '+91 98410 22008', '19 T. Nagar, Chennai', true, 'active', v_admin_id),
    (v_school_id, 'ADM-2026-005', 'Rohan', 'Verma', '2011-07-18', 'Male', 'O-', v_c10, v_s10a, '01', v_year_id, '2026-06-03', 'Manoj Verma', 'Sunita Verma', '+91 98410 22009', '+91 98410 22010', '72 Mylapore, Chennai', false, 'active', v_admin_id),
    (v_school_id, 'ADM-2026-006', 'Ananya', 'Iyer', '2020-03-14', 'Female', 'A+', v_c1, v_s1a, '01', v_year_id, '2026-06-05', 'Subramanian Iyer', 'Latha Iyer', '+91 98410 22011', '+91 98410 22012', '24 Besant Nagar, Chennai', true, 'active', v_admin_id),
    (v_school_id, 'ADM-2026-007', 'Vikram', 'Singh', '2013-09-30', 'Male', 'B-', v_c8, v_s8a, '02', v_year_id, '2026-06-06', 'Harpreet Singh', 'Gurpreet Kaur', '+91 98410 22013', '+91 98410 22014', '33 Guindy, Chennai', false, 'active', v_admin_id),
    (v_school_id, 'ADM-2026-008', 'Meera', 'Sundar', '2011-12-01', 'Female', 'O+', v_c10, v_s10a, '02', v_year_id, '2026-06-07', 'Sundar Rajan', 'Padma Sundar', '+91 98410 22015', '+91 98410 22016', '51 Kilpauk, Chennai', false, 'active', v_admin_id)
  ON CONFLICT (school_id, admission_number) DO NOTHING;

  SELECT id INTO v_stu1 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-001';
  SELECT id INTO v_stu2 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-002';
  SELECT id INTO v_stu3 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-003';
  SELECT id INTO v_stu4 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-004';
  SELECT id INTO v_stu5 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-005';
  SELECT id INTO v_stu6 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-006';
  SELECT id INTO v_stu7 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-007';
  SELECT id INTO v_stu8 FROM public.students WHERE school_id = v_school_id AND admission_number = 'ADM-2026-008';

  -- Guardians & Links
  INSERT INTO public.guardians (school_id, full_name, relation, mobile, email, occupation, created_by)
  VALUES
    (v_school_id, 'Selvam Kumar', 'Father', '+91 98410 22001', 'selvam.kumar@example.com', 'Software Engineer', v_admin_id),
    (v_school_id, 'Rajesh Nair', 'Father', '+91 98410 22003', 'rajesh.nair@example.com', 'Architect', v_admin_id),
    (v_school_id, 'Krishnan Iyer', 'Father', '+91 98410 22007', 'krishnan.iyer@example.com', 'Chartered Accountant', v_admin_id)
  ON CONFLICT DO NOTHING;

  SELECT id INTO v_g1 FROM public.guardians WHERE school_id = v_school_id AND mobile = '+91 98410 22001' LIMIT 1;
  SELECT id INTO v_g2 FROM public.guardians WHERE school_id = v_school_id AND mobile = '+91 98410 22003' LIMIT 1;
  SELECT id INTO v_g3 FROM public.guardians WHERE school_id = v_school_id AND mobile = '+91 98410 22007' LIMIT 1;

  IF v_g1 IS NOT NULL AND v_stu1 IS NOT NULL THEN
    INSERT INTO public.student_guardians (school_id, student_id, guardian_id, is_primary) VALUES (v_school_id, v_stu1, v_g1, true) ON CONFLICT DO NOTHING;
  END IF;
  IF v_g2 IS NOT NULL AND v_stu2 IS NOT NULL THEN
    INSERT INTO public.student_guardians (school_id, student_id, guardian_id, is_primary) VALUES (v_school_id, v_stu2, v_g2, true) ON CONFLICT DO NOTHING;
  END IF;
  IF v_g3 IS NOT NULL AND v_stu4 IS NOT NULL THEN
    INSERT INTO public.student_guardians (school_id, student_id, guardian_id, is_primary) VALUES (v_school_id, v_stu4, v_g3, true) ON CONFLICT DO NOTHING;
  END IF;

  -- 4. Student Attendance (Last 5 days)
  FOR i IN 0..4 LOOP
    v_day := CURRENT_DATE - i;
    INSERT INTO public.student_attendance (school_id, student_id, class_id, section_id, attendance_date, status, created_by) VALUES
      (v_school_id, v_stu1, v_c5, v_s5a, v_day, 'present', v_admin_id),
      (v_school_id, v_stu2, v_c5, v_s5a, v_day, CASE WHEN i = 2 THEN 'absent' ELSE 'present' END, v_admin_id),
      (v_school_id, v_stu3, v_c5, v_s5b, v_day, 'present', v_admin_id),
      (v_school_id, v_stu4, v_c8, v_s8a, v_day, CASE WHEN i = 1 THEN 'late' ELSE 'present' END, v_admin_id),
      (v_school_id, v_stu5, v_c10, v_s10a, v_day, 'present', v_admin_id),
      (v_school_id, v_stu6, v_c1, v_s1a, v_day, CASE WHEN i = 0 THEN 'absent' ELSE 'present' END, v_admin_id),
      (v_school_id, v_stu7, v_c8, v_s8a, v_day, 'present', v_admin_id),
      (v_school_id, v_stu8, v_c10, v_s10a, v_day, 'present', v_admin_id)
    ON CONFLICT (school_id, student_id, attendance_date) DO NOTHING;
  END LOOP;

  -- 5. Transport (Drivers, Vehicles, Routes, Assignments)
  INSERT INTO public.drivers (school_id, full_name, mobile, license_number, license_expiry, status, created_by)
  VALUES
    (v_school_id, 'Murugan Vel', '+91 98422 33001', 'TN01-2020-001122', '2029-05-20', 'active', v_admin_id),
    (v_school_id, 'Senthil Nathan', '+91 98422 33002', 'TN01-2021-003344', '2030-08-15', 'active', v_admin_id)
  ON CONFLICT (school_id, license_number) DO NOTHING;

  SELECT id INTO v_drv1 FROM public.drivers WHERE school_id = v_school_id AND license_number = 'TN01-2020-001122';
  SELECT id INTO v_drv2 FROM public.drivers WHERE school_id = v_school_id AND license_number = 'TN01-2021-003344';

  INSERT INTO public.vehicles (school_id, vehicle_number, vehicle_type, seating_capacity, driver_id, insurance_expiry, fitness_expiry, status, created_by)
  VALUES
    (v_school_id, 'TN-01-AB-4521', 'School Van', 24, v_drv1, '2027-03-31', '2027-06-30', 'active', v_admin_id),
    (v_school_id, 'TN-01-CD-8890', 'School Bus', 40, v_drv2, '2027-05-15', '2027-08-20', 'active', v_admin_id)
  ON CONFLICT (school_id, vehicle_number) DO NOTHING;

  SELECT id INTO v_veh1 FROM public.vehicles WHERE school_id = v_school_id AND vehicle_number = 'TN-01-AB-4521';
  SELECT id INTO v_veh2 FROM public.vehicles WHERE school_id = v_school_id AND vehicle_number = 'TN-01-CD-8890';

  INSERT INTO public.transport_routes (school_id, route_name, starting_point, ending_point, monthly_fee, vehicle_id, is_active, created_by)
  VALUES
    (v_school_id, 'Anna Nagar', 'Anna Nagar Roundtana', 'Pyrow School Campus', 1500.00, v_veh1, true, v_admin_id),
    (v_school_id, 'Velachery', 'Velachery Vijayanagar', 'Pyrow School Campus', 1800.00, v_veh2, true, v_admin_id),
    (v_school_id, 'Adyar & Besant Nagar', 'Adyar Signal', 'Pyrow School Campus', 1600.00, v_veh2, true, v_admin_id)
  ON CONFLICT (school_id, route_name) DO NOTHING;

  SELECT id INTO v_rt1 FROM public.transport_routes WHERE school_id = v_school_id AND route_name = 'Anna Nagar';
  SELECT id INTO v_rt2 FROM public.transport_routes WHERE school_id = v_school_id AND route_name = 'Velachery';
  SELECT id INTO v_rt3 FROM public.transport_routes WHERE school_id = v_school_id AND route_name = 'Adyar & Besant Nagar';

  INSERT INTO public.transport_assignments (school_id, student_id, route_id, vehicle_id, billing_frequency, monthly_fee, start_date, status, created_by)
  VALUES
    (v_school_id, v_stu1, v_rt1, v_veh1, 'monthly', 1500.00, '2026-06-01', 'active', v_admin_id),
    (v_school_id, v_stu2, v_rt2, v_veh2, 'monthly', 1800.00, '2026-06-01', 'active', v_admin_id),
    (v_school_id, v_stu4, v_rt1, v_veh1, 'monthly', 1500.00, '2026-06-01', 'active', v_admin_id),
    (v_school_id, v_stu6, v_rt3, v_veh2, 'monthly', 1600.00, '2026-06-05', 'active', v_admin_id)
  ON CONFLICT DO NOTHING;

  SELECT id INTO v_ta1 FROM public.transport_assignments WHERE school_id = v_school_id AND student_id = v_stu1 AND status = 'active' LIMIT 1;
  SELECT id INTO v_ta2 FROM public.transport_assignments WHERE school_id = v_school_id AND student_id = v_stu2 AND status = 'active' LIMIT 1;
  SELECT id INTO v_ta3 FROM public.transport_assignments WHERE school_id = v_school_id AND student_id = v_stu4 AND status = 'active' LIMIT 1;
  SELECT id INTO v_ta4 FROM public.transport_assignments WHERE school_id = v_school_id AND student_id = v_stu6 AND status = 'active' LIMIT 1;

  -- 6. School Fees & Van Fees
  SELECT id INTO v_cat_tuition FROM public.fee_categories WHERE school_id = v_school_id AND name = 'Tuition Fee' LIMIT 1;
  SELECT id INTO v_cat_annual FROM public.fee_categories WHERE school_id = v_school_id AND name = 'Annual Fee' LIMIT 1;
  SELECT id INTO v_cat_exam FROM public.fee_categories WHERE school_id = v_school_id AND name = 'Examination Fee' LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.student_fee_assignments WHERE school_id = v_school_id) THEN
    INSERT INTO public.student_fee_assignments (school_id, student_id, academic_year_id, fee_category_id, title, frequency, base_amount, discount_amount, late_fee_amount, paid_amount, due_date, status, created_by)
    VALUES
      (v_school_id, v_stu1, v_year_id, v_cat_tuition, 'Tuition Fee (2026-27)', 'annual', 15000.00, 0, 0, 12000.00, '2026-12-30', 'partial', v_admin_id),
      (v_school_id, v_stu1, v_year_id, v_cat_annual, 'Annual Fee (2026-27)', 'annual', 5000.00, 0, 0, 5000.00, '2026-07-15', 'paid', v_admin_id),
      (v_school_id, v_stu1, v_year_id, v_cat_exam, 'Examination Fee', 'annual', 2000.00, 0, 0, 0.00, '2026-12-20', 'pending', v_admin_id),
      (v_school_id, v_stu2, v_year_id, v_cat_tuition, 'Tuition Fee (2026-27)', 'annual', 15000.00, 1500.00, 0, 13500.00, '2026-07-15', 'paid', v_admin_id),
      (v_school_id, v_stu3, v_year_id, v_cat_tuition, 'Tuition Fee (2026-27)', 'annual', 15000.00, 0, 500.00, 0.00, '2026-11-15', 'overdue', v_admin_id),
      (v_school_id, v_stu4, v_year_id, v_cat_tuition, 'Tuition Fee (2026-27)', 'annual', 18000.00, 0, 0, 10000.00, '2026-12-31', 'partial', v_admin_id),
      (v_school_id, v_stu5, v_year_id, v_cat_tuition, 'Board Exam & Tuition Fee', 'annual', 22000.00, 0, 0, 22000.00, '2026-08-01', 'paid', v_admin_id);
  END IF;

  -- Van Fees (Nov Paid, Dec Pending)
  INSERT INTO public.van_fee_records (school_id, student_id, transport_assignment_id, route_id, billing_month, billing_year, billing_period_label, frequency, base_amount, paid_amount, due_date, status, created_by)
  VALUES
    (v_school_id, v_stu1, v_ta1, v_rt1, 11, 2026, 'November 2026', 'monthly', 1500.00, 1500.00, '2026-11-10', 'paid', v_admin_id),
    (v_school_id, v_stu1, v_ta1, v_rt1, 12, 2026, 'December 2026', 'monthly', 1500.00, 0.00, '2026-12-25', 'pending', v_admin_id),
    (v_school_id, v_stu2, v_ta2, v_rt2, 11, 2026, 'November 2026', 'monthly', 1800.00, 1800.00, '2026-11-10', 'paid', v_admin_id),
    (v_school_id, v_stu2, v_ta2, v_rt2, 12, 2026, 'December 2026', 'monthly', 1800.00, 900.00, '2026-12-25', 'partial', v_admin_id),
    (v_school_id, v_stu4, v_ta3, v_rt1, 12, 2026, 'December 2026', 'monthly', 1500.00, 0.00, '2026-12-25', 'pending', v_admin_id)
  ON CONFLICT (school_id, student_id, billing_month, billing_year) DO NOTHING;

  -- 7. Sample Invoices, Payments, and Receipts
  IF NOT EXISTS (SELECT 1 FROM public.invoices WHERE school_id = v_school_id) THEN
    v_inv_num := public.next_document_number(v_school_id, 'INV', 2026);
    INSERT INTO public.invoices (school_id, student_id, academic_year_id, invoice_number, invoice_type, invoice_date, due_date, subtotal, total_amount, paid_amount, status, created_by)
    VALUES (v_school_id, v_stu1, v_year_id, v_inv_num, 'combined', '2026-11-05', '2026-11-20', 16500.00, 16500.00, 13500.00, 'partial', v_admin_id)
    RETURNING id INTO v_inv1;

    INSERT INTO public.invoice_items (school_id, invoice_id, item_type, description, amount, total_amount)
    VALUES
      (v_school_id, v_inv1, 'school_fee', 'Tuition Fee (2026-27)', 15000.00, 15000.00),
      (v_school_id, v_inv1, 'van_fee', 'Van Fee - Anna Nagar (November 2026)', 1500.00, 1500.00);

    INSERT INTO public.payments (school_id, student_id, invoice_id, idempotency_key, amount, payment_method, reference_number, payment_date, status, created_by)
    VALUES (v_school_id, v_stu1, v_inv1, 'seed-pay-001', 13500.00, 'upi', 'UPI-634890123', '2026-11-08T10:30:00+05:30', 'completed', v_admin_id)
    RETURNING id INTO v_pay1;

    v_rec_num := public.next_document_number(v_school_id, 'REC', 2026);
    INSERT INTO public.receipts (school_id, payment_id, student_id, invoice_id, receipt_number, receipt_date, amount, payment_method, created_by)
    VALUES (v_school_id, v_pay1, v_stu1, v_inv1, v_rec_num, '2026-11-08T10:30:00+05:30', 13500.00, 'upi', v_admin_id);

    -- Invoice 2 (Paid)
    v_inv_num := public.next_document_number(v_school_id, 'INV', 2026);
    INSERT INTO public.invoices (school_id, student_id, academic_year_id, invoice_number, invoice_type, invoice_date, due_date, subtotal, discount_amount, total_amount, paid_amount, status, created_by)
    VALUES (v_school_id, v_stu2, v_year_id, v_inv_num, 'school_fee', '2026-12-01', '2026-12-15', 15000.00, 1500.00, 13500.00, 13500.00, 'paid', v_admin_id)
    RETURNING id INTO v_inv2;

    INSERT INTO public.invoice_items (school_id, invoice_id, item_type, description, amount, discount_amount, total_amount)
    VALUES (v_school_id, v_inv2, 'school_fee', 'Tuition Fee (2026-27)', 15000.00, 1500.00, 13500.00);

    INSERT INTO public.payments (school_id, student_id, invoice_id, idempotency_key, amount, payment_method, reference_number, payment_date, status, created_by)
    VALUES (v_school_id, v_stu2, v_inv2, 'seed-pay-002', 13500.00, 'bank_transfer', 'NEFT-9928172', '2026-12-03T14:15:00+05:30', 'completed', v_admin_id)
    RETURNING id INTO v_pay2;

    v_rec_num := public.next_document_number(v_school_id, 'REC', 2026);
    INSERT INTO public.receipts (school_id, payment_id, student_id, invoice_id, receipt_number, receipt_date, amount, payment_method, created_by)
    VALUES (v_school_id, v_pay2, v_stu2, v_inv2, v_rec_num, '2026-12-03T14:15:00+05:30', 13500.00, 'bank_transfer', v_admin_id);

    -- Invoice 3 (Unpaid)
    v_inv_num := public.next_document_number(v_school_id, 'INV', 2026);
    INSERT INTO public.invoices (school_id, student_id, academic_year_id, invoice_number, invoice_type, invoice_date, due_date, subtotal, fine_amount, total_amount, paid_amount, status, created_by)
    VALUES (v_school_id, v_stu3, v_year_id, v_inv_num, 'school_fee', '2026-10-15', '2026-11-15', 15000.00, 500.00, 15500.00, 0.00, 'unpaid', v_admin_id)
    RETURNING id INTO v_inv3;

    INSERT INTO public.invoice_items (school_id, invoice_id, item_type, description, amount, fine_amount, total_amount)
    VALUES (v_school_id, v_inv3, 'school_fee', 'Tuition Fee (2026-27) + Late Fine', 15000.00, 500.00, 15500.00);
  END IF;

  -- 8. Exams & Student Marks
  IF NOT EXISTS (SELECT 1 FROM public.exams WHERE school_id = v_school_id) THEN
    INSERT INTO public.exams (school_id, academic_year_id, name, exam_type, start_date, end_date, is_published, created_by)
    VALUES (v_school_id, v_year_id, 'Term 1 Examination', 'term', '2026-10-10', '2026-10-18', true, v_admin_id)
    RETURNING id INTO v_exam1;

    INSERT INTO public.student_marks (school_id, exam_id, student_id, subject_id, marks_obtained, max_marks, grade, created_by)
    VALUES
      (v_school_id, v_exam1, v_stu1, v_sub_math, 92, 100, 'A+', v_admin_id),
      (v_school_id, v_exam1, v_stu1, v_sub_sci, 86, 100, 'A', v_admin_id),
      (v_school_id, v_exam1, v_stu1, v_sub_eng, 81, 100, 'A', v_admin_id),
      (v_school_id, v_exam1, v_stu2, v_sub_math, 95, 100, 'A+', v_admin_id),
      (v_school_id, v_exam1, v_stu2, v_sub_sci, 89, 100, 'A', v_admin_id),
      (v_school_id, v_exam1, v_stu3, v_sub_math, 74, 100, 'B+', v_admin_id)
    ON CONFLICT DO NOTHING;
  END IF;

  -- 9. Notifications
  IF NOT EXISTS (SELECT 1 FROM public.notifications WHERE school_id = v_school_id) THEN
    INSERT INTO public.notifications (school_id, title, message, category, created_by)
    VALUES
      (v_school_id, 'Welcome to PyrowEdu Pro', 'Pyrow School academic year 2026-2027 portal is now live.', 'announcement', v_admin_id),
      (v_school_id, 'December Van Fee Due', 'Monthly van fees for December 2026 are due on 25-12-2026.', 'fee_reminder', v_admin_id),
      (v_school_id, 'Term 1 Results Published', 'Term 1 Examination marks and report cards are now available.', 'exam', v_admin_id);
  END IF;
END $$;
