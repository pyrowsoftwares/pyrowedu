import { describe, expect, it } from "vitest";
import {
  computeRawBalance,
  formatShortDateDot,
  formatStudentFullName,
} from "@/lib/feeLedgerUtils";

describe("feeLedgerUtils", () => {
  it("computes normal pending balance from installments", () => {
    const res = computeRawBalance({
      base_amount: 20300,
      discount_amount: 0,
      late_fee_amount: 0,
      paid_amount: 9300,
      fee_installments: [
        {
          id: "1",
          school_id: "s1",
          student_fee_assignment_id: "a1",
          installment_number: 1,
          title: "INITIAL",
          due_date: "2026-06-15",
          amount: 9300,
          paid_amount: 9300,
          paid_date: "2026-04-21",
          status: "paid",
        },
        {
          id: "2",
          school_id: "s1",
          student_fee_assignment_id: "a1",
          installment_number: 2,
          title: "TERM-I",
          due_date: "2026-08-31",
          amount: 4000,
          paid_amount: 4000,
          paid_date: "2026-08-07",
          status: "paid",
        },
      ],
    });
    expect(res.totalPaid).toBe(13300);
    expect(res.rawBalance).toBe(7000);
    expect(res.isAdvance).toBe(false);
    expect(res.isSettled).toBe(false);
  });

  it("preserves negative balance as advance credit on overpayment", () => {
    const res = computeRawBalance({
      base_amount: 21000,
      discount_amount: 0,
      late_fee_amount: 0,
      paid_amount: 21500,
      fee_installments: [],
    });
    expect(res.totalPaid).toBe(21500);
    expect(res.rawBalance).toBe(-500);
    expect(res.isAdvance).toBe(true);
    expect(res.isSettled).toBe(false);
  });

  it("formats ISO dates as dd.mm.yy", () => {
    expect(formatShortDateDot("2026-11-03")).toBe("03.11.26");
    expect(formatShortDateDot(null)).toBe("");
  });

  it("hides placeholder dot last name", () => {
    expect(formatStudentFullName({ first_name: "NAKSHATRA", last_name: "." })).toBe("NAKSHATRA");
    expect(formatStudentFullName({ first_name: "HARI", last_name: "PRASAD.K" })).toBe("HARI PRASAD.K");
  });
});
