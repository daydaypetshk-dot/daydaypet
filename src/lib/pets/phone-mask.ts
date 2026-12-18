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

/**
 * Returns true if a case is a Facebook / public social media repost whose original post already
 * publicly lists contact details (so we label it "原帖公開聯絡方法" and do NOT hide/mask numbers).
 */
export function isPublicRepostCase(pet: {
  source_type?: string | null;
  source_link?: string | null;
  source_url?: string | null;
  user_id?: string | null;
}): boolean {
  const st = String(pet.source_type || "").trim().toLowerCase();
  if (st.startsWith("repost_")) return true;
  if (!pet.user_id && /^https?:\/\//i.test(String(pet.source_link || pet.source_url || "").trim())) {
    return true;
  }
  return false;
}

/**
 * Returns true ONLY when a user-submitted case explicitly chose to hide their phone number.
 */
export function shouldHidePetPhone(pet: {
  enable_privacy?: boolean | null;
  source_type?: string | null;
  source_link?: string | null;
  source_url?: string | null;
  user_id?: string | null;
}): boolean {
  if (isPublicRepostCase(pet)) return false;
  return pet.enable_privacy === true;
}
