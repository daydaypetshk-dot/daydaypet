/**
 * Masks Hong Kong phone numbers (8-digit numbers starting with 2-9, with optional +852/852 prefix
 * and optional spaces/hyphens) inside free-text descriptions so full numbers are never publicly exposed
 * when privacy protection is enabled.
 */
const HK_PHONE_IN_TEXT_RE =
  /(?:\+?852[\s\-]?)?(?<!\d)([2-9]\d)[\s\-]?(\d{2})[\s\-]?(\d{2})(\d{2})(?!\d)/g;

export function maskPhoneNumbersInText(text: string | null | undefined): string {
  if (!text) return "";
  return String(text).replace(HK_PHONE_IN_TEXT_RE, (match, p1: string, _p2: string, _p3: string, p4: string) => {
    // Avoid masking 8-digit dates like 20261217 or 20250820
    const digitsOnly = match.replace(/\D/g, "");
    const core8 = digitsOnly.length > 8 ? digitsOnly.slice(-8) : digitsOnly;
    if (/^20[12]\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(core8)) {
      return match;
    }
    return `${p1}****${p4}`;
  });
}

export function maskPhoneDisplay(phone: string | null | undefined): string {
  const digits = String(phone || "").replace(/\D/g, "");
  const core8 = digits.length >= 8 ? digits.slice(-8) : digits;
  if (core8.length === 8) {
    return `${core8.slice(0, 2)}****${core8.slice(-2)}`;
  }
  return phone ? "（已隱藏）" : "";
}
