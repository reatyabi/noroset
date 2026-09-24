import { BadRequestException } from '@nestjs/common';
import { assertPlainObject, rejectUnknownKeys } from '../common/parse-dto.pipe';
import {
  normalizeEmail,
  normalizeGender,
  normalizeNamePart,
  normalizePhone,
  requirePassword,
  requireString,
} from '../common/user-profile.utils';
import { isReservedUsername, normalizeReservedUsername } from '../common/reserved-usernames';

export type RegisterDto = {
  email: string;
  password: string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  phoneNumber?: string | null;
  gender?: string | null;
};

export type LoginDto = {
  identifier: string;
  password: string;
};

function normalizeUsername(value: unknown): string | null {
  if (value === undefined || value === null || value === '') return null;
  const username = requireString(value, 'شناسه کاربری').toLowerCase();
  if (!/^[a-z0-9_]{3,50}$/.test(username)) {
    throw new BadRequestException('شناسه کاربری باید ۳ تا ۵۰ کاراکتر انگلیسی، عدد یا زیرخط باشد.');
  }
  if (isReservedUsername(normalizeReservedUsername(username))) {
    throw new BadRequestException('این شناسه کاربری قابل استفاده نیست.');
  }
  return username;
}

export function parseRegisterDto(body: unknown): RegisterDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['email', 'password', 'username', 'firstName', 'lastName', 'phoneNumber', 'gender']);
  return {
    email: requireString(normalizeEmail(raw.email) ?? raw.email, 'ایمیل'),
    password: requirePassword(raw.password),
    username: normalizeUsername(raw.username),
    firstName: normalizeNamePart(raw.firstName, 'نام'),
    lastName: normalizeNamePart(raw.lastName, 'نام خانوادگی'),
    phoneNumber: raw.phoneNumber === undefined || raw.phoneNumber === null || raw.phoneNumber === '' ? null : normalizePhone(raw.phoneNumber),
    gender: normalizeGender(raw.gender),
  };
}

export function parseLoginDto(body: unknown): LoginDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['identifier', 'password']);
  return {
    identifier: requireString(raw.identifier, 'ایمیل یا شناسه کاربری'),
    password: requireString(raw.password, 'رمز عبور'),
  };
}
