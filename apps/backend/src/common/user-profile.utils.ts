import { BadRequestException } from '@nestjs/common';

const GENDERS = ['male', 'female', 'other', 'unspecified'] as const;
export type Gender = (typeof GENDERS)[number];

export function normalizeFullName(value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new BadRequestException('نام و نام خانوادگی معتبر نیست.');
  const fullName = value.trim();
  if (fullName.length > 80) throw new BadRequestException('نام و نام خانوادگی بیش از حد طولانی است.');
  return fullName || null;
}

export function normalizeNamePart(value: unknown, label: string) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new BadRequestException(`${label} معتبر نیست.`);
  const text = value.trim();
  if (text.length > 40) throw new BadRequestException(`${label} بیش از حد طولانی است.`);
  return text || null;
}

export function normalizeGender(value: unknown): Gender | null {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new BadRequestException('جنسیت معتبر نیست.');
  const gender = value.trim().toLowerCase();
  if (!GENDERS.includes(gender as Gender)) {
    throw new BadRequestException('جنسیت معتبر نیست.');
  }
  return gender as Gender;
}

export function requirePassword(value: unknown, label = 'رمز عبور') {
  const password = requireString(value, label);
  if (password.length < 10) {
    throw new BadRequestException(`${label} باید حداقل ۱۰ کاراکتر باشد.`);
  }
  if (password.length > 128) {
    throw new BadRequestException(`${label} بیش از حد طولانی است.`);
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) {
    throw new BadRequestException(`${label} باید شامل حرف و عدد باشد.`);
  }
  return password;
}

export function requireString(value: unknown, label: string) {
  if (typeof value !== 'string' || !value.trim()) throw new BadRequestException(`${label} الزامی است.`);
  return value.trim();
}

function toAsciiDigits(value: string) {
  return value
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - '۰'.charCodeAt(0)))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - '٠'.charCodeAt(0)));
}

export function extractPhoneDigits(value: string) {
  return toAsciiDigits(value.trim()).replace(/[^\d]/g, '');
}

/** Best-effort phone normalization for lookups (+98 / 98 / 9… → 09xxxxxxxxx). */
export function normalizePhoneLookup(value: string): string | null {
  let digits = extractPhoneDigits(value);
  if (!digits) return null;
  if (digits.startsWith('98') && digits.length === 12) {
    digits = `0${digits.slice(2)}`;
  } else if (digits.startsWith('9') && digits.length === 10) {
    digits = `0${digits}`;
  }
  return /^09\d{9}$/.test(digits) ? digits : null;
}

export function normalizeLoginIdentifierForAuth(value: string) {
  const trimmed = value.trim().replace(/\s+/g, '');
  return normalizePhoneLookup(trimmed) ?? toAsciiDigits(trimmed).replace(/\s+/g, '').toLowerCase();
}

export function normalizePhone(value: unknown) {
  const phone = normalizePhoneLookup(requireString(value, 'شماره همراه').replace(/\s+/g, ''));
  if (!phone) {
    throw new BadRequestException('شماره همراه باید با قالب 09xxxxxxxxx وارد شود.');
  }
  return phone;
}

export function normalizeEmail(value: unknown) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') throw new BadRequestException('ایمیل معتبر نیست.');
  const email = value.trim().toLowerCase();
  if (!email) return null;
  if (email.length > 160) throw new BadRequestException('ایمیل بیش از حد طولانی است.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new BadRequestException('ایمیل معتبر نیست.');
  }
  return email;
}
