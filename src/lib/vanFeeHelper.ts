import { supabase } from "@/lib/supabase";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

/**
 * Ensures a van_fee_records row exists for the current month/year
 * when a student is assigned to a transport route.
 */
export async function ensureCurrentMonthVanFee(params: {
  schoolId: string;
  studentId: string;
  transportAssignmentId: string;
  routeId: string;
  frequency: "monthly" | "quarterly" | "annual";
  monthlyFee: number;
  userId?: string;
}) {
  const now = new Date();
  const billingMonth = now.getMonth() + 1;
  const billingYear = now.getFullYear();
  const billingPeriodLabel = `${MONTHS[billingMonth - 1]} ${billingYear}`;
  const dueDate = `${billingYear}-${String(billingMonth).padStart(2, "0")}-10`;

  const { data: existing } = await supabase
    .from("van_fee_records")
    .select("id")
    .eq("school_id", params.schoolId)
    .eq("student_id", params.studentId)
    .eq("billing_month", billingMonth)
    .eq("billing_year", billingYear)
    .maybeSingle();

  if (!existing) {
    await supabase.from("van_fee_records").insert({
      school_id: params.schoolId,
      student_id: params.studentId,
      transport_assignment_id: params.transportAssignmentId,
      route_id: params.routeId,
      billing_month: billingMonth,
      billing_year: billingYear,
      billing_period_label: billingPeriodLabel,
      frequency: params.frequency,
      base_amount: params.monthlyFee,
      due_date: dueDate,
      status: "pending",
      created_by: params.userId,
      updated_by: params.userId,
    });
  }
}
