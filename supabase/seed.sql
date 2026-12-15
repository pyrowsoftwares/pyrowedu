-- Seed helper function: populates sample classes (LKG to Class 12), fee categories, departments, and academic year for a school
CREATE OR REPLACE FUNCTION public.seed_school_defaults(p_school_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_year_id UUID;
BEGIN
  -- 1. Academic Year
  INSERT INTO public.academic_years (school_id, name, start_date, end_date, is_current, is_active)
  VALUES (p_school_id, '2026-2027', '2026-06-01', '2027-04-30', true, true)
  ON CONFLICT (school_id, name) DO NOTHING
  RETURNING id INTO v_year_id;

  -- 2. Classes LKG to Class 12
  INSERT INTO public.classes (school_id, name, code, display_order) VALUES
    (p_school_id, 'LKG', 'LKG', 1),
    (p_school_id, 'UKG', 'UKG', 2),
    (p_school_id, 'Class 1', 'C1', 3),
    (p_school_id, 'Class 2', 'C2', 4),
    (p_school_id, 'Class 3', 'C3', 5),
    (p_school_id, 'Class 4', 'C4', 6),
    (p_school_id, 'Class 5', 'C5', 7),
    (p_school_id, 'Class 6', 'C6', 8),
    (p_school_id, 'Class 7', 'C7', 9),
    (p_school_id, 'Class 8', 'C8', 10),
    (p_school_id, 'Class 9', 'C9', 11),
    (p_school_id, 'Class 10', 'C10', 12),
    (p_school_id, 'Class 11', 'C11', 13),
    (p_school_id, 'Class 12', 'C12', 14)
  ON CONFLICT (school_id, name) DO NOTHING;

  -- Default Section A & B for each class
  INSERT INTO public.sections (school_id, class_id, name, capacity)
  SELECT p_school_id, c.id, sec.name, 40
  FROM public.classes c
  CROSS JOIN (VALUES ('A'), ('B')) AS sec(name)
  WHERE c.school_id = p_school_id
  ON CONFLICT (school_id, class_id, name) DO NOTHING;

  -- 3. Default Departments
  INSERT INTO public.departments (school_id, name, description) VALUES
    (p_school_id, 'Academics', 'Teaching and curriculum staff'),
    (p_school_id, 'Administration', 'Front office, principal, and admin'),
    (p_school_id, 'Accounts & Finance', 'Fee collection and accounting'),
    (p_school_id, 'Transport', 'Drivers and fleet management')
  ON CONFLICT (school_id, name) DO NOTHING;

  -- 4. Default Fee Categories
  INSERT INTO public.fee_categories (school_id, name, description) VALUES
    (p_school_id, 'Admission Fee', 'One-time admission fee'),
    (p_school_id, 'Tuition Fee', 'Core academic tuition fee'),
    (p_school_id, 'Annual Fee', 'Annual development & maintenance fee'),
    (p_school_id, 'Term Fee', 'Term-wise academic fee'),
    (p_school_id, 'Examination Fee', 'Internal and board examination fee'),
    (p_school_id, 'Library Fee', 'Library and reading room fee'),
    (p_school_id, 'Sports Fee', 'Sports and physical education fee'),
    (p_school_id, 'Computer Fee', 'Computer lab and IT fee'),
    (p_school_id, 'Other Fees', 'Miscellaneous school charges')
  ON CONFLICT (school_id, name) DO NOTHING;
END;
$$;
