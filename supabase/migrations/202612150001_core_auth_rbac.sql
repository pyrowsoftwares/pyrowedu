-- Migration 0001: Core Auth, Schools, RBAC, Settings, Audit Logs
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Generic updated_at trigger function
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

-- 1. Schools
CREATE TABLE IF NOT EXISTS public.schools (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,
  email TEXT,
  phone TEXT,
  address TEXT,
  city TEXT,
  state TEXT,
  pincode TEXT,
  website TEXT,
  logo_path TEXT,
  timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata',
  currency TEXT NOT NULL DEFAULT 'INR',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID,
  updated_by UUID
);

CREATE TRIGGER trg_schools_updated_at
  BEFORE UPDATE ON public.schools
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2. User Profiles (linked 1:1 with auth.users)
CREATE TABLE IF NOT EXISTS public.user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  school_id UUID REFERENCES public.schools(id) ON DELETE SET NULL,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT,
  avatar_path TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID,
  updated_by UUID
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_school_id ON public.user_profiles(school_id);

CREATE TRIGGER trg_user_profiles_updated_at
  BEFORE UPDATE ON public.user_profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Roles & Permissions
CREATE TABLE IF NOT EXISTS public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT NOT NULL UNIQUE,
  module TEXT NOT NULL,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.user_profiles(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID,
  UNIQUE(user_id, role_id)
);

CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_school_id ON public.user_roles(school_id);

-- 4. School Settings
CREATE TABLE IF NOT EXISTS public.school_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID NOT NULL UNIQUE REFERENCES public.schools(id) ON DELETE CASCADE,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV',
  receipt_prefix TEXT NOT NULL DEFAULT 'REC',
  admission_prefix TEXT NOT NULL DEFAULT 'ADM',
  employee_prefix TEXT NOT NULL DEFAULT 'EMP',
  default_late_fee_per_day NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  auto_generate_van_fees BOOLEAN NOT NULL DEFAULT TRUE,
  sms_notifications_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  email_notifications_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  academic_year_label TEXT DEFAULT '2026-2027',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_by UUID,
  updated_by UUID
);

CREATE TRIGGER trg_school_settings_updated_at
  BEFORE UPDATE ON public.school_settings
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
  actor_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_school_created ON public.audit_logs(school_id, created_at DESC);

-- Seed system roles
INSERT INTO public.roles (name, display_name, description) VALUES
  ('super_admin', 'Super Admin', 'Platform-wide administrator across schools'),
  ('school_admin', 'School Admin', 'Full administrative access for their school'),
  ('principal', 'Principal', 'Academic and operational oversight'),
  ('teacher', 'Teacher', 'Class, attendance, and examination management'),
  ('accountant', 'Accountant', 'Fees, billing, payments, refunds, and financial reports'),
  ('transport_manager', 'Transport Manager', 'Vehicles, drivers, routes, and van fees'),
  ('receptionist', 'Receptionist', 'Front-desk admissions, inquiries, and attendance'),
  ('parent', 'Parent', 'View linked children records, fees, attendance, and results'),
  ('student', 'Student', 'View own profile, attendance, fees, and exam results')
ON CONFLICT (name) DO NOTHING;

-- Seed permissions
INSERT INTO public.permissions (code, module, description) VALUES
  ('dashboard.view', 'dashboard', 'View dashboard analytics'),
  ('students.view', 'students', 'View student directory and profiles'),
  ('students.manage', 'students', 'Create, edit, and archive students'),
  ('staff.view', 'staff', 'View staff directory'),
  ('staff.manage', 'staff', 'Create, edit, and manage staff & leaves'),
  ('classes.view', 'classes', 'View classes, sections, and subjects'),
  ('classes.manage', 'classes', 'Manage academic years, classes, sections, promotions'),
  ('fees.view', 'fees', 'View school fees and assignments'),
  ('fees.manage', 'fees', 'Manage fee structures, discounts, and assignments'),
  ('transport.view', 'transport', 'View vehicles, routes, and assignments'),
  ('transport.manage', 'transport', 'Manage vehicles, drivers, routes, and assignments'),
  ('van_fees.view', 'van_fees', 'View van fee records'),
  ('van_fees.manage', 'van_fees', 'Generate and manage van fees'),
  ('billing.view', 'billing', 'View invoices, payments, and receipts'),
  ('billing.manage', 'billing', 'Generate invoices, record payments, process refunds'),
  ('attendance.view', 'attendance', 'View student and staff attendance'),
  ('attendance.manage', 'attendance', 'Mark student and staff attendance'),
  ('exams.view', 'exams', 'View exams and marks'),
  ('exams.manage', 'exams', 'Create exams and enter student marks'),
  ('parents.view', 'parents', 'View parents and guardian links'),
  ('parents.manage', 'parents', 'Manage parent records and child links'),
  ('reports.view', 'reports', 'View and export reports'),
  ('notifications.manage', 'notifications', 'Send and manage notifications'),
  ('settings.manage', 'settings', 'Manage school settings'),
  ('users.manage', 'users', 'Manage users, roles, and permissions')
ON CONFLICT (code) DO NOTHING;

-- Assign default permissions to roles
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
CROSS JOIN public.permissions p
WHERE r.name IN ('super_admin', 'school_admin', 'principal')
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard.view', 'students.view', 'classes.view', 'attendance.view',
  'attendance.manage', 'exams.view', 'exams.manage', 'reports.view'
)
WHERE r.name = 'teacher'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard.view', 'students.view', 'fees.view', 'fees.manage',
  'van_fees.view', 'van_fees.manage', 'billing.view', 'billing.manage', 'reports.view'
)
WHERE r.name = 'accountant'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard.view', 'students.view', 'transport.view', 'transport.manage',
  'van_fees.view', 'van_fees.manage', 'reports.view'
)
WHERE r.name = 'transport_manager'
ON CONFLICT DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.code IN (
  'dashboard.view', 'students.view', 'students.manage', 'parents.view',
  'parents.manage', 'attendance.view', 'attendance.manage', 'billing.view'
)
WHERE r.name = 'receptionist'
ON CONFLICT DO NOTHING;

-- Security helper functions (never trust frontend school_id or role)
CREATE OR REPLACE FUNCTION public.current_school_id()
RETURNS UUID
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT school_id FROM public.user_profiles WHERE id = auth.uid() LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_role(p_role_name TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.name = p_role_name
  );
$$;

CREATE OR REPLACE FUNCTION public.has_any_role(p_role_names TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.name = ANY(p_role_names)
  );
$$;

CREATE OR REPLACE FUNCTION public.has_permission(p_code TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.role_permissions rp ON rp.role_id = ur.role_id
    JOIN public.permissions p ON p.id = rp.permission_id
    WHERE ur.user_id = auth.uid()
      AND p.code = p_code
  );
$$;

-- Trigger to auto-create user_profile when a user signs up in auth.users
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.user_profiles (id, full_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', split_part(NEW.email, '@', 1)),
    COALESCE(NEW.email, '')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Onboarding RPC: lets an authenticated user with no school create their first school
CREATE OR REPLACE FUNCTION public.bootstrap_school_admin(
  p_school_name TEXT,
  p_school_code TEXT,
  p_phone TEXT DEFAULT NULL,
  p_city TEXT DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID := auth.uid();
  v_existing_school UUID;
  v_school_id UUID;
  v_admin_role_id UUID;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT school_id INTO v_existing_school FROM public.user_profiles WHERE id = v_user_id;
  IF v_existing_school IS NOT NULL THEN
    RETURN v_existing_school;
  END IF;

  INSERT INTO public.schools (name, code, phone, city, created_by, updated_by)
  VALUES (p_school_name, upper(trim(p_school_code)), p_phone, p_city, v_user_id, v_user_id)
  RETURNING id INTO v_school_id;

  INSERT INTO public.school_settings (school_id, created_by, updated_by)
  VALUES (v_school_id, v_user_id, v_user_id);

  UPDATE public.user_profiles
  SET school_id = v_school_id, updated_by = v_user_id
  WHERE id = v_user_id;

  SELECT id INTO v_admin_role_id FROM public.roles WHERE name = 'school_admin';
  INSERT INTO public.user_roles (school_id, user_id, role_id, created_by)
  VALUES (v_school_id, v_user_id, v_admin_role_id, v_user_id)
  ON CONFLICT DO NOTHING;

  PERFORM public.seed_school_defaults(v_school_id);

  RETURN v_school_id;
END;
$$;
