import { z } from "zod";

export const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const INDIA_MOBILE_REGEX = /^[6-9]\d{9}$/;
export const INDIA_PINCODE_REGEX = /^[1-9]\d{5}$/;
export const CODE_REGEX = /^[A-Za-z0-9_-]+$/;
export const PREFIX_REGEX = /^[A-Za-z0-9-]+$/;
export const VEHICLE_NUMBER_REGEX = /^[A-Za-z0-9\s-]{4,20}$/;

/** Extract digits from a phone string. */
export function normalizePhoneDigits(value: string): string {
  return value.replace(/\D/g, "");
}

/** Extract only the local 10-digit Indian mobile number from a stored or pasted value (strips +91 / 91 / leading 0 and non-digits). */
export function extractPhone10Digits(value: string): string {
  const trimmed = value.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+91") && digits.length >= 12) {
    digits = digits.slice(2);
  } else if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  } else if (trimmed.startsWith("+91") && digits.length >= 2) {
    digits = digits.slice(2);
  }
  return digits.slice(0, 10);
}

/** Format a 10-digit phone number with default +91 prefix (empty string if no digits). */
export function formatIndianPhone(value: string): string {
  const digits = extractPhone10Digits(value);
  return digits ? `+91 ${digits}` : "";
}

/** Validate an Indian mobile number (strictly 10 digits starting with 6, 7, 8, or 9; optional +91/0 prefix). */
export function isValidPhone(value: string): boolean {
  const trimmed = value.trim();
  let digits = normalizePhoneDigits(trimmed);
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }
  return INDIA_MOBILE_REGEX.test(digits);
}

/** Validate an email address. */
export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

/** Validate an optional http(s) URL. */
export function isValidUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

/** Validate a 6-digit Indian pincode. */
export function isValidPincode(value: string): boolean {
  return INDIA_PINCODE_REGEX.test(value.trim());
}

/** Parse and validate a non-negative finite number. */
export function parseNonNegativeNumber(value: string | number): number | null {
  const str = String(value).trim();
  if (str === "") return null;
  const num = Number(str);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

/** Parse and validate a strictly positive finite number (> 0). */
export function parsePositiveNumber(value: string | number): number | null {
  const num = parseNonNegativeNumber(value);
  if (num === null || num <= 0) return null;
  return num;
}

/** Parse and validate a positive integer (>= 1). */
export function parsePositiveInteger(value: string | number): number | null {
  const num = parsePositiveNumber(value);
  if (num === null || !Number.isInteger(num)) return null;
  return num;
}

/** Parse and validate a non-negative integer (>= 0). */
export function parseNonNegativeInteger(value: string | number): number | null {
  const num = parseNonNegativeNumber(value);
  if (num === null || !Number.isInteger(num)) return null;
  return num;
}

/** Check YYYY-MM-DD date string validity. */
export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Check whether a date is not in the future (allowing today). */
export function isNotFutureDate(value: string): boolean {
  if (!isValidIsoDate(value)) return false;
  const today = new Date();
  const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
  return value <= todayStr;
}

/** Validate a required text field and return error message if invalid. */
export function validateRequiredText(value: string, label: string, minLength = 1, maxLength = 200): string | null {
  const trimmed = value.trim();
  if (!trimmed) return `${label} is required.`;
  if (trimmed.length < minLength) return `${label} must be at least ${minLength} characters.`;
  if (trimmed.length > maxLength) return `${label} must be at most ${maxLength} characters.`;
  return null;
}

/** Reusable Zod building blocks */
export const zRequiredString = (label: string, min = 1, max = 200) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .min(min, `${label} must be at least ${min} characters.`)
    .max(max, `${label} must be at most ${max} characters.`);

export const zEmail = z
  .string()
  .trim()
  .min(1, "Email address is required.")
  .refine(isValidEmail, "Enter a valid email address.");

export const zOptionalEmail = z
  .string()
  .trim()
  .refine((v) => v === "" || isValidEmail(v), "Enter a valid email address.");

export const zRequiredPhone = z
  .string()
  .trim()
  .min(1, "Phone number is required.")
  .refine(isValidPhone, "Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.");

export const zOptionalPhone = z
  .string()
  .trim()
  .refine((v) => v === "" || isValidPhone(v), "Enter a valid 10-digit mobile number starting with 6, 7, 8, or 9.");

export const zOptionalPincode = z
  .string()
  .trim()
  .refine((v) => v === "" || isValidPincode(v), "Enter a valid 6-digit pincode.");

export const zOptionalUrl = z
  .string()
  .trim()
  .refine(isValidUrl, "Enter a valid URL starting with http:// or https://");

export const zPassword = (min = 6) =>
  z.string().min(min, `Password must be at least ${min} characters.`);

export const zPositiveAmount = (label: string) =>
  z
    .string()
    .trim()
    .min(1, `${label} is required.`)
    .refine((v) => parsePositiveNumber(v) !== null, `${label} must be greater than 0.`);

export const zNonNegativeAmount = (label: string) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || parseNonNegativeNumber(v) !== null, `${label} must be 0 or greater.`);

/** Validate a schema and return the first user-friendly error message (or null if valid). */
export function getFirstZodError<T>(schema: z.ZodType<T>, data: unknown): string | null {
  const result = schema.safeParse(data);
  if (result.success) return null;
  return result.error.issues[0]?.message ?? "Please check your input values.";
}

/** Validate an uploaded file's MIME type and size in MB. */
export function validateFileUpload(
  file: File,
  allowedTypes: string[],
  maxSizeMB: number
): string | null {
  if (!allowedTypes.some((type) => (type.endsWith("/*") ? file.type.startsWith(type.slice(0, -1)) : file.type === type))) {
    return "Unsupported file format.";
  }
  const maxBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxBytes) {
    return `File size must be ${maxSizeMB} MB or smaller.`;
  }
  return null;
}

/** Keep only valid phone characters while typing. */
export function sanitizePhoneInput(value: string): string {
  return value.replace(/[^0-9+\-\s()]/g, "").slice(0, 16);
}

/** Keep only digits (optionally bounded length). */
export function sanitizeDigitsInput(value: string, maxLength = 20): string {
  return value.replace(/\D/g, "").slice(0, maxLength);
}
