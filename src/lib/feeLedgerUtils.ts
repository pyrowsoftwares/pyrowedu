import type { FeeInstallment, StudentFeeAssignment } from "@/types/database";

export const TERM_SLOTS = [
  { number: 1, key: "INITIAL", label: "Initial", dueDate: "2026-06-15" },
  { number: 2, key: "TERM-I", label: "Term-I", dueDate: "2026-08-31" },
  { number: 3, key: "TERM-II", label: "Term-II", dueDate: "2026-11-30" },
  { number: 4, key: "TERM-III", label: "Term-III", dueDate: "2027-02-28" },
] as const;

export const VAN_ACADEMIC_MONTHS = [
  { month: 6, short: "JUN", label: "June", yearOffset: 0 },
  { month: 7, short: "JUL", label: "July", yearOffset: 0 },
  { month: 8, short: "AUG", label: "August", yearOffset: 0 },
  { month: 9, short: "SEP", label: "September", yearOffset: 0 },
  { month: 10, short: "OCT", label: "October", yearOffset: 0 },
  { month: 11, short: "NOV", label: "November", yearOffset: 0 },
  { month: 12, short: "DEC", label: "December", yearOffset: 0 },
  { month: 1, short: "JAN", label: "January", yearOffset: 1 },
  { month: 2, short: "FEB", label: "February", yearOffset: 1 },
  { month: 3, short: "MAR", label: "March", yearOffset: 1 },
] as const;

export function getInstallmentByNumber(
  installments: FeeInstallment[] | undefined,
  slotNumber: number
): FeeInstallment | undefined {
  return (installments ?? []).find((i) => i.installment_number === slotNumber);
}

/**
 * Computes raw balance (netAmount - totalPaid).
 * Unlike DB's GREATEST(0, ...) generated column, negative values preserve
 * overpayments / advance credits just like the FEES 2026-27 Excel sheet.
 */
export function computeRawBalance(assignment: Pick<StudentFeeAssignment, "base_amount" | "discount_amount" | "late_fee_amount" | "paid_amount" | "fee_installments">): {
  netAmount: number;
  totalPaid: number;
  rawBalance: number;
  isAdvance: boolean;
  isSettled: boolean;
} {
  const netAmount = Math.max(
    0,
    Number(assignment.base_amount || 0) -
      Number(assignment.discount_amount || 0) +
      Number(assignment.late_fee_amount || 0)
  );
  const installmentSum = (assignment.fee_installments ?? []).reduce(
    (sum, i) => sum + Number(i.paid_amount || 0),
    0
  );
  const totalPaid =
    (assignment.fee_installments?.length ?? 0) > 0
      ? installmentSum
      : Number(assignment.paid_amount || 0);
  const rawBalance = Math.round((netAmount - totalPaid) * 100) / 100;
  return {
    netAmount,
    totalPaid,
    rawBalance,
    isAdvance: rawBalance < 0,
    isSettled: rawBalance === 0,
  };
}

export function formatShortDateDot(isoDate: string | null | undefined): string {
  if (!isoDate) return "";
  const m = String(isoDate).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return String(isoDate);
  return `${m[3]}.${m[2]}.${m[1].slice(2)}`;
}

export function formatStudentFullName(student?: { first_name?: string; last_name?: string } | null): string {
  if (!student) return "-";
  const first = (student.first_name ?? "").trim();
  const last = (student.last_name ?? "").trim();
  if (!last || last === ".") return first;
  return `${first} ${last}`.trim();
}
