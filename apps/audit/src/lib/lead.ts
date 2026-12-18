// Pure validation and sanitization for the audit-help lead form. No framework
// imports, so this compiles standalone with plain `tsc` for `npm test`.
// /api/lead and LeadForm both import this so the allow-listed option list
// (audit type) and the validation rules live in exactly one place.
// Ported from the cdl-schools site's src/lib/lead.ts.

export const AUDIT_TYPES = [
  "Workers' comp",
  "General liability",
  "Both",
  "Not sure",
] as const;
export type AuditType = (typeof AUDIT_TYPES)[number];

const MAX_LENGTH = {
  name: 120,
  email: 254,
  phone: 32,
  business: 160,
  auditAmount: 40,
  currentCarrier: 160,
  message: 2000,
  source: 80,
} as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Real-world phone input varies (dots, dashes, "+1", "ext. 12"), so check the
// character set loosely and the digit count strictly.
const PHONE_CHARS_RE = /^[0-9+()\-.\s#extEXT:]+$/;
const MIN_PHONE_DIGITS = 10;
const MAX_PHONE_DIGITS = 15;

export interface ValidatedLead {
  name: string;
  email: string;
  phone: string;
  business: string;
  auditType: AuditType;
  auditAmount: string;
  currentCarrier: string;
  message: string;
  source: string;
}

export type LeadValidationResult =
  | { ok: true; lead: ValidatedLead }
  | { ok: false; errors: string[] };

function asString(value: unknown): string {
  // FormData entries can be File objects; never stringify those into output.
  return typeof value === "string" ? value : "";
}

function clean(value: unknown, maxLength: number): string {
  return asString(value).trim().slice(0, maxLength);
}

/** True for a honeypot field a human would leave blank but a bot fills in. */
export function isHoneypotTripped(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

/**
 * Validates and sanitizes raw form input into a typed lead. Every field is
 * trimmed and length-limited; `auditType` is checked against an allow-list
 * rather than passed through, so nothing arbitrary a caller sent reaches the
 * Mautic payload or any log line.
 */
export function validateLead(input: Record<string, unknown>): LeadValidationResult {
  const errors: string[] = [];

  const name = clean(input.name, MAX_LENGTH.name);
  if (!name) errors.push("name is required");

  const email = clean(input.email, MAX_LENGTH.email).toLowerCase();
  if (!EMAIL_RE.test(email)) errors.push("a valid email is required");

  const phone = clean(input.phone, MAX_LENGTH.phone);
  const phoneDigits = phone.replace(/\D/g, "").length;
  if (!PHONE_CHARS_RE.test(phone) || phoneDigits < MIN_PHONE_DIGITS || phoneDigits > MAX_PHONE_DIGITS) {
    errors.push("a valid phone number is required");
  }

  const business = clean(input.business, MAX_LENGTH.business);
  if (!business) errors.push("business name is required");

  const auditTypeRaw = clean(input.auditType, 40);
  const auditType = AUDIT_TYPES.find((option) => option === auditTypeRaw);
  if (!auditType) errors.push("a valid audit type is required");

  const auditAmount = clean(input.auditAmount, MAX_LENGTH.auditAmount);
  const currentCarrier = clean(input.currentCarrier, MAX_LENGTH.currentCarrier);
  const message = clean(input.message, MAX_LENGTH.message);
  const source = clean(input.source, MAX_LENGTH.source) || "unknown";

  if (errors.length > 0 || !auditType) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    lead: { name, email, phone, business, auditType, auditAmount, currentCarrier, message, source },
  };
}

export interface MauticSubmitResult {
  success?: number | boolean;
  validationErrors?: Record<string, string>;
  errorMessage?: string;
}

/**
 * Mautic's form submit, in messenger mode, answers with an HTML page that
 * calls parent.postMessage("<JSON as a JS string literal>"). Pull the JSON
 * out; anything unrecognizable comes back as an empty (failed) result.
 */
export function parseMauticMessengerResponse(html: string): MauticSubmitResult {
  const match = html.match(/postMessage\(\s*"((?:[^"\\]|\\.)*)"/);
  if (!match) return {};
  try {
    const payload = JSON.parse(`"${match[1]}"`);
    const parsed: unknown = JSON.parse(payload);
    return parsed && typeof parsed === "object" ? (parsed as MauticSubmitResult) : {};
  } catch {
    return {};
  }
}
