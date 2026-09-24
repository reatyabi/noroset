import { BadRequestException, PipeTransform } from '@nestjs/common';

/** Require a plain JSON object (not array/null/primitive). Empty body → `{}`. */
export function assertPlainObject(body: unknown): Record<string, unknown> {
  if (body === undefined || body === null) return {};
  if (typeof body !== 'object' || Array.isArray(body)) {
    throw new BadRequestException('بدنه درخواست باید یک شیء JSON باشد.');
  }
  return body as Record<string, unknown>;
}

/** Reject unexpected keys (forbidNonWhitelisted equivalent). */
export function rejectUnknownKeys(body: Record<string, unknown>, allowed: readonly string[]): void {
  const allowedSet = new Set(allowed);
  const unknown = Object.keys(body).filter((key) => !allowedSet.has(key));
  if (unknown.length > 0) {
    throw new BadRequestException(`فیلدهای ناشناخته مجاز نیستند: ${unknown.join(', ')}`);
  }
}

/**
 * Nest pipe factory — lightweight stand-in for ValidationPipe + class-validator
 * (those packages are unavailable on the private npm mirror).
 */
export function ParseDto<T>(parse: (body: unknown) => T): PipeTransform<unknown, T> {
  return {
    transform(value: unknown) {
      return parse(value);
    },
  };
}

/** Strict: body must be a plain object (used for complex nested payloads validated in services). */
export function parseJsonObjectDto(body: unknown): Record<string, unknown> {
  return assertPlainObject(body);
}
