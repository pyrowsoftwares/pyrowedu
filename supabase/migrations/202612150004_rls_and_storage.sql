-- Migration 0004: Row Level Security (RLS) Policies & Private Storage Buckets

-- Helper functions for parent & student scoped access
CREATE OR REPLACE FUNCTION public.is_parent_of_student(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.student_guardians sg
    JOIN public.guardians g ON g.id = sg.guardian_id
    WHERE sg.student_id = p_student_id
      AND g.user_id = auth.uid()
      AND g.school_id = public.current_school_id()
  );
$$;

CREATE OR REPLACE FUNCTION public.is_own_student_record(p_student_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.students s
    WHERE s.id = p_student_id
      AND s.user_id = auth.uid()
      AND s.school_id = public.current_school_id()
  );
$$;

-- Enable RLS on all tables
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.school_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_enrollments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exams ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exam_subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_marks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_structure_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_fee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.fee_installments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_routes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_stops ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_fee_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transport_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.van_fee_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.document_sequences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;

-- Reference tables readable by authenticated users
CREATE POLICY roles_select_auth ON public.roles FOR SELECT TO authenticated USING (true);
CREATE POLICY permissions_select_auth ON public.permissions FOR SELECT TO authenticated USING (true);
CREATE POLICY role_permissions_select_auth ON public.role_permissions FOR SELECT TO authenticated USING (true);

-- Schools
CREATE POLICY schools_select_own ON public.schools FOR SELECT TO authenticated
  USING (id = public.current_school_id() OR public.has_role('super_admin'));
CREATE POLICY schools_update_admin ON public.schools FOR UPDATE TO authenticated
  USING ((id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal'])) OR public.has_role('super_admin'));

-- User Profiles
CREATE POLICY user_profiles_select ON public.user_profiles FOR SELECT TO authenticated
  USING (id = auth.uid() OR school_id = public.current_school_id() OR public.has_role('super_admin'));
CREATE POLICY user_profiles_update_self_or_admin ON public.user_profiles FOR UPDATE TO authenticated
  USING (id = auth.uid() OR (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'super_admin'])));

-- User Roles
CREATE POLICY user_roles_select ON public.user_roles FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR school_id = public.current_school_id() OR public.has_role('super_admin'));
CREATE POLICY user_roles_manage ON public.user_roles FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'super_admin']));

-- School Settings & Audit Logs
CREATE POLICY school_settings_select ON public.school_settings FOR SELECT TO authenticated
  USING (school_id = public.current_school_id());
CREATE POLICY school_settings_manage ON public.school_settings FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'super_admin']));

CREATE POLICY audit_logs_select ON public.audit_logs FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin', 'accountant']));

-- Generic school-scoped read + staff-managed tables
CREATE POLICY academic_years_select ON public.academic_years FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY academic_years_manage ON public.academic_years FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']));

CREATE POLICY classes_select ON public.classes FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY classes_manage ON public.classes FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']));

CREATE POLICY sections_select ON public.sections FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY sections_manage ON public.sections FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']));

CREATE POLICY subjects_select ON public.subjects FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY subjects_manage ON public.subjects FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']));

-- Staff & Departments
CREATE POLICY departments_select ON public.departments FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY departments_manage ON public.departments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']));

CREATE POLICY staff_select ON public.staff FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'accountant', 'transport_manager', 'receptionist', 'super_admin']) OR user_id = auth.uid()));
CREATE POLICY staff_manage ON public.staff FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']));

CREATE POLICY staff_attendance_select ON public.staff_attendance FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']));
CREATE POLICY staff_attendance_manage ON public.staff_attendance FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']));

CREATE POLICY staff_leaves_select ON public.staff_leaves FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']));
CREATE POLICY staff_leaves_manage ON public.staff_leaves FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']));

-- Students (Parents only see linked children; Students only see self)
CREATE POLICY students_select ON public.students FOR SELECT TO authenticated
  USING (
    school_id = public.current_school_id() AND (
      public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'accountant', 'transport_manager', 'receptionist', 'super_admin'])
      OR user_id = auth.uid()
      OR public.is_parent_of_student(id)
    )
  );
CREATE POLICY students_manage ON public.students FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']));

CREATE POLICY guardians_select ON public.guardians FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'receptionist', 'accountant', 'super_admin']) OR user_id = auth.uid()));
CREATE POLICY guardians_manage ON public.guardians FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']));

CREATE POLICY student_guardians_select ON public.student_guardians FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id)));
CREATE POLICY student_guardians_manage ON public.student_guardians FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']));

CREATE POLICY student_enrollments_select ON public.student_enrollments FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));
CREATE POLICY student_enrollments_manage ON public.student_enrollments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin']));

CREATE POLICY student_documents_select ON public.student_documents FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id)));
CREATE POLICY student_documents_manage ON public.student_documents FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'receptionist', 'super_admin']));

CREATE POLICY student_attendance_select ON public.student_attendance FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));
CREATE POLICY student_attendance_manage ON public.student_attendance FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'receptionist', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'receptionist', 'super_admin']));

-- Exams & Marks
CREATE POLICY exams_select ON public.exams FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY exams_manage ON public.exams FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']));

CREATE POLICY exam_subjects_select ON public.exam_subjects FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY exam_subjects_manage ON public.exam_subjects FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']));

CREATE POLICY student_marks_select ON public.student_marks FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));
CREATE POLICY student_marks_manage ON public.student_marks FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'teacher', 'super_admin']));

-- Notifications
CREATE POLICY notifications_select ON public.notifications FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (recipient_user_id IS NULL OR recipient_user_id = auth.uid() OR public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin'])));
CREATE POLICY notifications_manage ON public.notifications FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'super_admin']));

-- School Fees
CREATE POLICY fee_categories_select ON public.fee_categories FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY fee_categories_manage ON public.fee_categories FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY fee_structures_select ON public.fee_structures FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY fee_structures_manage ON public.fee_structures FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY fee_structure_items_select ON public.fee_structure_items FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY fee_structure_items_manage ON public.fee_structure_items FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY fee_discounts_select ON public.fee_discounts FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY fee_discounts_manage ON public.fee_discounts FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY student_fee_assignments_select ON public.student_fee_assignments FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));
CREATE POLICY student_fee_assignments_manage ON public.student_fee_assignments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY fee_installments_select ON public.fee_installments FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY fee_installments_manage ON public.fee_installments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

-- Transport & Van Fees
CREATE POLICY drivers_select ON public.drivers FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY drivers_manage ON public.drivers FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']));

CREATE POLICY vehicles_select ON public.vehicles FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY vehicles_manage ON public.vehicles FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']));

CREATE POLICY transport_routes_select ON public.transport_routes FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY transport_routes_manage ON public.transport_routes FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']));

CREATE POLICY transport_stops_select ON public.transport_stops FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY transport_stops_manage ON public.transport_stops FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']));

CREATE POLICY transport_fee_structures_select ON public.transport_fee_structures FOR SELECT TO authenticated USING (school_id = public.current_school_id());
CREATE POLICY transport_fee_structures_manage ON public.transport_fee_structures FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'accountant', 'super_admin']));

CREATE POLICY transport_assignments_select ON public.transport_assignments FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'transport_manager', 'accountant', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));
CREATE POLICY transport_assignments_manage ON public.transport_assignments FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'super_admin']));

CREATE POLICY van_fee_records_select ON public.van_fee_records FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'transport_manager', 'accountant', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));
CREATE POLICY van_fee_records_manage ON public.van_fee_records FOR ALL TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'accountant', 'super_admin']))
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'transport_manager', 'accountant', 'super_admin']));

-- Billing, Invoices, Payments, Receipts, Refunds
CREATE POLICY document_sequences_select ON public.document_sequences FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY invoices_select ON public.invoices FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));
CREATE POLICY invoices_manage ON public.invoices FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));
CREATE POLICY invoices_update ON public.invoices FOR UPDATE TO authenticated
  USING (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY invoice_items_select ON public.invoice_items FOR SELECT TO authenticated
  USING (school_id = public.current_school_id());
CREATE POLICY invoice_items_manage ON public.invoice_items FOR INSERT TO authenticated
  WITH CHECK (school_id = public.current_school_id() AND public.has_any_role(ARRAY['school_admin', 'accountant', 'super_admin']));

CREATE POLICY payments_select ON public.payments FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));

CREATE POLICY payment_allocations_select ON public.payment_allocations FOR SELECT TO authenticated
  USING (school_id = public.current_school_id());

CREATE POLICY receipts_select ON public.receipts FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'receptionist', 'super_admin']) OR public.is_parent_of_student(student_id) OR public.is_own_student_record(student_id)));

CREATE POLICY refunds_select ON public.refunds FOR SELECT TO authenticated
  USING (school_id = public.current_school_id() AND (public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'super_admin']) OR public.is_parent_of_student(student_id)));

-- Private Storage Buckets
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES
  ('student-photos', 'student-photos', false, 5242880),
  ('staff-photos', 'staff-photos', false, 5242880),
  ('student-documents', 'student-documents', false, 10485760),
  ('staff-documents', 'staff-documents', false, 10485760),
  ('school-logos', 'school-logos', false, 2097152),
  ('generated-invoices', 'generated-invoices', false, 10485760),
  ('generated-receipts', 'generated-receipts', false, 10485760)
ON CONFLICT (id) DO NOTHING;

-- Storage RLS scoped by school_id prefix: <school_id>/filename
CREATE POLICY storage_school_read ON storage.objects FOR SELECT TO authenticated
  USING (
    bucket_id IN ('student-photos', 'staff-photos', 'student-documents', 'staff-documents', 'school-logos', 'generated-invoices', 'generated-receipts')
    AND (storage.foldername(name))[1] = public.current_school_id()::text
  );

CREATE POLICY storage_school_insert ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id IN ('student-photos', 'staff-photos', 'student-documents', 'staff-documents', 'school-logos', 'generated-invoices', 'generated-receipts')
    AND (storage.foldername(name))[1] = public.current_school_id()::text
    AND public.has_any_role(ARRAY['school_admin', 'principal', 'accountant', 'receptionist', 'teacher', 'super_admin'])
  );

CREATE POLICY storage_school_delete ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id IN ('student-photos', 'staff-photos', 'student-documents', 'staff-documents', 'school-logos', 'generated-invoices', 'generated-receipts')
    AND (storage.foldername(name))[1] = public.current_school_id()::text
    AND public.has_any_role(ARRAY['school_admin', 'principal', 'super_admin'])
  );
