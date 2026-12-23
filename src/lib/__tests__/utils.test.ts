import { describe, it, expect } from "vitest";
import { formatINR, formatDateIST, todayIST } from "../utils";

describe("SRIRAM ACADEMY formatting utilities", () => {
  it("formats monetary values in INR", () => {
    expect(formatINR(15000)).toBe("₹15,000.00");
    expect(formatINR("22500.5")).toBe("₹22,500.50");
    expect(formatINR(null)).toBe("₹0.00");
  });

  it("formats dates in Asia/Kolkata", () => {
    const formatted = formatDateIST("2026-12-15T12:00:00Z");
    expect(formatted).toContain("2026");
  });

  it("returns today in YYYY-MM-DD format for IST", () => {
    expect(todayIST()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
