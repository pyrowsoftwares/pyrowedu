import { describe, expect, it } from "vitest";
import {
  extractPhone10Digits,
  formatIndianPhone,
  isNotFutureDate,
  isValidEmail,
  isValidIsoDate,
  isValidPhone,
  isValidPincode,
  isValidUrl,
  parseNonNegativeInteger,
  parseNonNegativeNumber,
  parsePositiveInteger,
  parsePositiveNumber,
  sanitizeDigitsInput,
  sanitizePhoneInput,
  validateRequiredText,
} from "../validation";

describe("validation helpers", () => {
  it("validates emails properly", () => {
    expect(isValidEmail("admin@pyrow.in")).toBe(true);
    expect(isValidEmail("  user.name+1@school.edu.in  ")).toBe(true);
    expect(isValidEmail("invalid-email")).toBe(false);
    expect(isValidEmail("a@b")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });

  it("validates phone numbers properly", () => {
    expect(isValidPhone("9876543210")).toBe(true);
    expect(isValidPhone("6123456789")).toBe(true);
    expect(isValidPhone("7123456789")).toBe(true);
    expect(isValidPhone("8123456789")).toBe(true);
    expect(isValidPhone("+91 98765 43210")).toBe(true);
    expect(isValidPhone("09876543210")).toBe(true);
    expect(isValidPhone("5876543210")).toBe(false);
    expect(isValidPhone("1234567890")).toBe(false);
    expect(isValidPhone("12345")).toBe(false);
    expect(isValidPhone("9876543210123")).toBe(false);
    expect(isValidPhone("abcdefghij")).toBe(false);
  });

  it("validates pincodes and urls", () => {
    expect(isValidPincode("600001")).toBe(true);
    expect(isValidPincode("012345")).toBe(false);
    expect(isValidPincode("60001")).toBe(false);

    expect(isValidUrl("")).toBe(true);
    expect(isValidUrl("https://sriramacademy.edu.in")).toBe(true);
    expect(isValidUrl("http://localhost:5173")).toBe(true);
    expect(isValidUrl("javascript:alert(1)")).toBe(false);
    expect(isValidUrl("not-a-url")).toBe(false);
  });

  it("validates numbers and integers", () => {
    expect(parseNonNegativeNumber("0")).toBe(0);
    expect(parseNonNegativeNumber("125.50")).toBe(125.5);
    expect(parseNonNegativeNumber("-1")).toBeNull();
    expect(parseNonNegativeNumber("")).toBeNull();

    expect(parsePositiveNumber("0")).toBeNull();
    expect(parsePositiveNumber("10")).toBe(10);

    expect(parsePositiveInteger("40")).toBe(40);
    expect(parsePositiveInteger("40.5")).toBeNull();
    expect(parsePositiveInteger("0")).toBeNull();

    expect(parseNonNegativeInteger("0")).toBe(0);
    expect(parseNonNegativeInteger("-1")).toBeNull();
  });

  it("validates dates and text", () => {
    expect(isValidIsoDate("2026-06-01")).toBe(true);
    expect(isValidIsoDate("2026-02-30")).toBe(false);
    expect(isValidIsoDate("01-06-2026")).toBe(false);
    expect(isNotFutureDate("2020-01-01")).toBe(true);
    expect(isNotFutureDate("2099-01-01")).toBe(false);

    expect(validateRequiredText("   ", "Name")).toBe("Name is required.");
    expect(validateRequiredText("A", "Name", 2)).toBe("Name must be at least 2 characters.");
    expect(validateRequiredText("Sriram", "Name", 2)).toBeNull();
  });

  it("sanitizes phone and digit inputs", () => {
    expect(sanitizePhoneInput("+91 98765-abc43210")).toBe("+91 98765-43210");
    expect(sanitizeDigitsInput("60a0b00199", 6)).toBe("600001");
    expect(extractPhone10Digits("+91 9")).toBe("9");
    expect(extractPhone10Digits("+91 91")).toBe("91");
    expect(extractPhone10Digits("+91 918")).toBe("918");
    expect(extractPhone10Digits("+91 ")).toBe("");
    expect(extractPhone10Digits("+91 98765 43210")).toBe("9876543210");
    expect(extractPhone10Digits("09876543210")).toBe("9876543210");
    expect(extractPhone10Digits("9876543210999")).toBe("9876543210");
    expect(formatIndianPhone("9876543210")).toBe("+91 9876543210");
    expect(formatIndianPhone("")).toBe("");
  });
});
