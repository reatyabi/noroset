import { BadRequestException } from '@nestjs/common';

export interface RegisterBody {
  email: string;
  password: string;
  fullName: string;
}

export interface LoginBody {
  identifier: string;
  password: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseRegisterBody(raw: unknown): RegisterBody {
  const body = (raw ?? {}) as Record<string, unknown>;
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';
  const fullName = typeof body.fullName === 'string' ? body.fullName.trim() : '';

  if (!EMAIL_RE.test(email)) throw new BadRequestException('ایمیل معتبر وارد کنید.');
  if (password.length < 10 || password.length > 128) {
    throw new BadRequestException('رمز عبور باید حداقل ۱۰ کاراکتر باشد.');
  }
  if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/\d/.test(password)) {
    throw new BadRequestException('رمز عبور باید شامل حرف و عدد باشد.');
  }
  if (!fullName) throw new BadRequestException('نام و نام خانوادگی را وارد کنید.');

  return { email, password, fullName };
}

export function parseLoginBody(raw: unknown): LoginBody {
  const body = (raw ?? {}) as Record<string, unknown>;
  const identifier = typeof body.identifier === 'string' ? body.identifier.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!identifier) throw new BadRequestException('ایمیل یا شماره موبایل را وارد کنید.');
  if (!password) throw new BadRequestException('رمز عبور را وارد کنید.');

  return { identifier, password };
}
