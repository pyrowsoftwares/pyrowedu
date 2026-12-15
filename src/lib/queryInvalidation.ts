import type { QueryClient } from "@tanstack/react-query";

/**
 * Invalidates all student-related queries across Students, Classes, Attendance,
 * Exams, School Fees, Billing, Transport, Parents, and Dashboard.
 */
export function invalidateAllStudentData(qc: QueryClient) {
  const keys = [
    ["students"],
    ["students-mini"],
    ["students-mini-fees"],
    ["students-for-promotion"],
    ["students-class-counts"],
    ["att-students"],
    ["exam-class-students"],
    ["student-fee-assignments"],
    ["van-fees"],
    ["invoices"],
    ["guardians"],
    ["transport-assignments"],
    ["transport-active-count"],
    ["dashboard-stats"],
  ];
  for (const queryKey of keys) {
    qc.invalidateQueries({ queryKey });
  }
}

/**
 * Invalidates all finance-related queries across School Fees, Van Fees,
 * Billing, Payments, and Dashboard.
 */
export function invalidateAllFinanceData(qc: QueryClient) {
  const keys = [
    ["student-fee-assignments"],
    ["van-fees"],
    ["invoices"],
    ["invoice-payments"],
    ["payments"],
    ["pending-school-fees"],
    ["pending-van-fees"],
    ["fee-structures"],
    ["fee-categories"],
    ["fee-discounts"],
    ["dashboard-stats"],
  ];
  for (const queryKey of keys) {
    qc.invalidateQueries({ queryKey });
  }
}
