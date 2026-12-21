const FAKE_SEQUENCES = new Set([
  "01234567",
  "12345678",
  "23456789",
  "87654321",
  "98765432",
  "12341234",
  "11223344",
]);

/**
 * Validates Hong Kong 8-digit phone numbers (rejecting 00000000, all-identical digits,
 * invalid prefixes, and obvious dummy sequences).
 */
export function validateHkPhone(raw: string): { ok: true; cleaned: string } | { ok: false; error: string } {
  const trimmed = String(raw || "").trim();
  if (!trimmed) {
    return { ok: false, error: "請填寫聯絡電話。" };
  }
  let digits = trimmed.replace(/\D/g, "");
  if (digits.startsWith("852") && digits.length === 11) {
    digits = digits.slice(3);
  }
  if (digits.length !== 8) {
    return { ok: false, error: "請輸入有效的 8 位香港電話號碼（例如 9123 4567）。" };
  }
  if (/^(\d)\1{7}$/.test(digits)) {
    return { ok: false, error: "聯絡電話不能全部為相同數字（例如 00000000），請輸入真實聯絡電話。" };
  }
  if (FAKE_SEQUENCES.has(digits)) {
    return { ok: false, error: "請輸入真實有效的 8 位香港電話號碼。" };
  }
  if (!/^[2356789]\d{7}$/.test(digits)) {
    return { ok: false, error: "香港電話號碼須以 2、3、5、6、7、8 或 9 開頭，請檢查後重試。" };
  }
  return { ok: true, cleaned: digits };
}
