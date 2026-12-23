export type AppRoleName =
  | "super_admin"
  | "school_admin"
  | "principal"
  | "teacher"
  | "accountant"
  | "transport_manager"
  | "receptionist"
  | "parent"
  | "student";

export const ROLE_LABELS: Record<AppRoleName, string> = {
  super_admin: "Super Admin",
  school_admin: "School Admin",
  principal: "Principal",
  teacher: "Teacher",
  accountant: "Accountant",
  transport_manager: "Transport Manager",
  receptionist: "Receptionist",
  parent: "Parent",
  student: "Student",
};

export interface School {
  id: string;
  name: string;
  code: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  city: string | null;
  state: string | null;
  pincode: string | null;
  website: string | null;
  logo_path: string | null;
  timezone: string;
  currency: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UserProfile {
  id: string;
  school_id: string | null;
  full_name: string;
  email: string;
  phone: string | null;
  avatar_path: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Role {
  id: string;
  name: AppRoleName;
  display_name: string;
  description: string | null;
}

export interface AcademicYear {
  id: string;
  school_id: string;
  name: string;
  start_date: string;
  end_date: string;
  is_current: boolean;
  is_active: boolean;
  created_at: string;
}

export interface SchoolClass {
  id: string;
  school_id: string;
  name: string;
  code: string;
  display_order: number;
  is_active: boolean;
}

export interface Section {
  id: string;
  school_id: string;
  class_id: string;
  name: string;
  capacity: number;
  class_teacher_id: string | null;
  is_active: boolean;
  classes?: { id: string; name: string };
  staff?: { id: string; full_name: string } | null;
}

export interface Subject {
  id: string;
  school_id: string;
  class_id: string | null;
  name: string;
  code: string;
  max_marks: number;
  pass_marks: number;
  is_active: boolean;
}

export interface Student {
  id: string;
  school_id: string;
  user_id: string | null;
  admission_number: string;
  first_name: string;
  last_name: string;
  date_of_birth: string | null;
  gender: "Male" | "Female" | "Other" | null;
  blood_group: string | null;
  class_id: string | null;
  section_id: string | null;
  roll_number: string | null;
  academic_year_id: string | null;
  admission_date: string;
  father_name: string | null;
  mother_name: string | null;
  guardian_contact: string | null;
  emergency_contact: string | null;
  address: string | null;
  photo_path: string | null;
  transport_required: boolean;
  status: "active" | "inactive" | "archived" | "graduated" | "transferred";
  created_at: string;
  updated_at: string;
  classes?: { id: string; name: string } | null;
  sections?: { id: string; name: string } | null;
  academic_years?: { id: string; name: string } | null;
}

export interface Department {
  id: string;
  school_id: string;
  name: string;
  description: string | null;
}

export interface Staff {
  id: string;
  school_id: string;
  user_id: string | null;
  employee_code: string;
  full_name: string;
  mobile: string;
  email: string | null;
  department_id: string | null;
  designation: string;
  qualification: string | null;
  joining_date: string;
  salary: number;
  address: string | null;
  employment_status: "active" | "on_leave" | "resigned" | "terminated" | "archived";
  photo_path: string | null;
  is_teacher: boolean;
  created_at: string;
  departments?: { id: string; name: string } | null;
}

export interface FeeCategory {
  id: string;
  school_id: string;
  name: string;
  description: string | null;
  is_active: boolean;
}

export interface FeeStructure {
  id: string;
  school_id: string;
  academic_year_id: string;
  class_id: string;
  name: string;
  frequency: "monthly" | "quarterly" | "annual" | "one_time";
  total_amount: number;
  late_fee_per_day: number;
  is_active: boolean;
  classes?: { name: string };
  academic_years?: { name: string };
  fee_structure_items?: Array<{
    id: string;
    fee_category_id: string;
    amount: number;
    fee_categories?: { name: string };
  }>;
}

export interface FeeInstallment {
  id: string;
  school_id: string;
  student_fee_assignment_id: string;
  installment_number: number;
  title: string;
  due_date: string;
  amount: number;
  paid_amount: number;
  paid_date: string | null;
  status: "pending" | "partial" | "paid" | "overdue";
}

export interface StudentFeeAssignment {
  id: string;
  school_id: string;
  student_id: string;
  academic_year_id: string;
  fee_structure_id: string | null;
  fee_category_id: string | null;
  title: string;
  frequency: "monthly" | "quarterly" | "annual" | "one_time";
  base_amount: number;
  discount_amount: number;
  late_fee_amount: number;
  net_amount: number;
  paid_amount: number;
  balance_amount: number;
  due_date: string | null;
  status: "pending" | "partial" | "paid" | "overdue" | "waived";
  old_balance_amount?: number;
  fee_tag?: string | null;
  account_closed_date?: string | null;
  ledger_notes?: string | null;
  fee_installments?: FeeInstallment[];
  students?: {
    id: string;
    admission_number: string;
    first_name: string;
    last_name: string;
    roll_number?: string | null;
    class_id?: string | null;
    classes?: { id?: string; name: string; display_order?: number } | null;
    sections?: { name: string } | null;
  };
}

export interface Driver {
  id: string;
  school_id: string;
  full_name: string;
  mobile: string;
  license_number: string;
  license_expiry: string | null;
  address: string | null;
  status: "active" | "inactive";
}

export interface Vehicle {
  id: string;
  school_id: string;
  vehicle_number: string;
  vehicle_type: string;
  seating_capacity: number;
  driver_id: string | null;
  insurance_expiry: string | null;
  fitness_expiry: string | null;
  permit_expiry: string | null;
  last_maintenance_date: string | null;
  next_maintenance_date: string | null;
  status: "active" | "maintenance" | "inactive";
  drivers?: Driver | null;
}

export interface TransportRoute {
  id: string;
  school_id: string;
  route_name: string;
  starting_point: string;
  ending_point: string;
  monthly_fee: number;
  vehicle_id: string | null;
  is_active: boolean;
  vehicles?: Vehicle | null;
  transport_stops?: TransportStop[];
}

export interface TransportStop {
  id: string;
  school_id: string;
  route_id: string;
  stop_name: string;
  pickup_time: string | null;
  drop_time: string | null;
  monthly_fee_override: number | null;
  stop_order: number;
}

export interface TransportAssignment {
  id: string;
  school_id: string;
  student_id: string;
  route_id: string;
  stop_id: string | null;
  vehicle_id: string | null;
  billing_frequency: "monthly" | "quarterly" | "annual";
  monthly_fee: number;
  start_date: string;
  end_date: string | null;
  status: "active" | "inactive";
  sibling_group_label?: string | null;
  sibling_classes_label?: string | null;
  students?: {
    id: string;
    admission_number: string;
    first_name: string;
    last_name: string;
    classes?: { name: string } | null;
  };
  transport_routes?: { id: string; route_name: string } | null;
  transport_stops?: { id: string; stop_name: string } | null;
  vehicles?: { id: string; vehicle_number: string; seating_capacity: number } | null;
}

export interface VanFeeRecord {
  id: string;
  school_id: string;
  student_id: string;
  transport_assignment_id: string;
  route_id: string;
  billing_month: number;
  billing_year: number;
  billing_period_label: string;
  frequency: "monthly" | "quarterly" | "annual";
  base_amount: number;
  discount_amount: number;
  late_fee_amount: number;
  net_amount: number;
  paid_amount: number;
  balance_amount: number;
  due_date: string | null;
  status: "pending" | "partial" | "paid" | "overdue" | "waived";
  students?: {
    id: string;
    admission_number: string;
    first_name: string;
    last_name: string;
    classes?: { name: string } | null;
  };
  transport_routes?: { route_name: string } | null;
}

export interface Invoice {
  id: string;
  school_id: string;
  student_id: string;
  academic_year_id: string | null;
  invoice_number: string;
  invoice_type: "school_fee" | "van_fee" | "combined";
  invoice_date: string;
  due_date: string | null;
  subtotal: number;
  discount_amount: number;
  fine_amount: number;
  total_amount: number;
  paid_amount: number;
  balance_amount: number;
  status: "unpaid" | "partial" | "paid" | "cancelled" | "refunded";
  notes: string | null;
  created_at: string;
  students?: {
    id: string;
    admission_number: string;
    first_name: string;
    last_name: string;
    classes?: { name: string } | null;
    sections?: { name: string } | null;
  };
  invoice_items?: InvoiceItem[];
}

export interface InvoiceItem {
  id: string;
  invoice_id: string;
  item_type: "school_fee" | "van_fee" | "other";
  student_fee_assignment_id: string | null;
  van_fee_id: string | null;
  description: string;
  amount: number;
  discount_amount: number;
  fine_amount: number;
  total_amount: number;
}

export interface Payment {
  id: string;
  school_id: string;
  student_id: string;
  invoice_id: string | null;
  idempotency_key: string;
  amount: number;
  payment_method: "cash" | "upi" | "bank_transfer" | "cheque" | "card";
  reference_number: string | null;
  payment_date: string;
  status: "completed" | "refunded" | "partially_refunded";
  notes: string | null;
  created_at: string;
  students?: {
    id: string;
    admission_number: string;
    first_name: string;
    last_name: string;
  };
  invoices?: { invoice_number: string } | null;
  receipts?: { id: string; receipt_number: string }[];
}

export interface Receipt {
  id: string;
  school_id: string;
  payment_id: string;
  student_id: string;
  invoice_id: string | null;
  receipt_number: string;
  receipt_date: string;
  amount: number;
  payment_method: string;
  created_at: string;
}

export interface AuditLog {
  id: string;
  school_id: string;
  actor_user_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  details: Record<string, unknown>;
  created_at: string;
}
