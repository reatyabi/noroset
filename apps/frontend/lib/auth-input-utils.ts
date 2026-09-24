const persianDigits = "۰۱۲۳۴۵۶۷۸۹";
const arabicDigits = "٠١٢٣٤٥٦٧٨٩";

export function normalizePersianDigits(value: string) {
  return value.replace(/[۰-۹٠-٩]/g, (digit) => {
    const persianIndex = persianDigits.indexOf(digit);
    if (persianIndex >= 0) return String(persianIndex);
    const arabicIndex = arabicDigits.indexOf(digit);
    return arabicIndex >= 0 ? String(arabicIndex) : digit;
  });
}

export function normalizeDigits(value: string) {
  return normalizePersianDigits(value).replace(/[^\d]/g, "");
}

export function normalizeLoginIdentifier(value: string) {
  return normalizePersianDigits(value).trim().replace(/\s+/g, "");
}

export function normalizePhoneInput(value: string) {
  const digits = normalizeDigits(value);
  if (digits.startsWith("0098")) return `0${digits.slice(4)}`.slice(0, 11);
  if (digits.startsWith("98")) return `0${digits.slice(2)}`.slice(0, 11);
  if (digits.startsWith("9")) return `0${digits}`.slice(0, 11);
  return digits.slice(0, 11);
}

export function normalizeOtpInput(value: string) {
  return normalizeDigits(value).slice(0, 6);
}

export function identifierForAuthApi(value: string) {
  const normalized = normalizeLoginIdentifier(value);
  const phone = normalizePhoneInput(normalized);
  return /^09\d{9}$/.test(phone) ? phone : normalized.toLowerCase();
}

export function maskPhone(phone: string) {
  const normalized = normalizePhoneInput(phone);
  if (!/^09\d{9}$/.test(normalized)) return phone;
  return `${normalized.slice(0, 4)}•••${normalized.slice(-4)}`;
}

export function validatePassword(value: string) {
  if (value.length < 10) return "رمز عبور باید حداقل ۱۰ کاراکتر باشد.";
  if (!/[A-Za-z\u0600-\u06FF]/.test(value) || !/\d/.test(value)) {
    return "رمز عبور باید شامل حرف و عدد باشد.";
  }
  return null;
}
