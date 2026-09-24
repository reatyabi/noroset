import { BadRequestException } from '@nestjs/common';
import { assertPlainObject, rejectUnknownKeys } from '../common/parse-dto.pipe';
import { requireString } from '../common/user-profile.utils';

const BILLING_CYCLES = ['monthly', 'yearly', 'lifetime'] as const;
const BUSINESS_SUBSCRIPTION_STATUSES = ['trialing', 'active', 'past_due', 'canceled'] as const;
const INVOICE_STATUSES = ['pending', 'paid', 'failed', 'refunded'] as const;

export type CreateSubscriptionPlanDto = {
  name: string;
  slug: string;
  price: string;
  billingCycle?: (typeof BILLING_CYCLES)[number];
  features?: Record<string, unknown>;
};

export type UpsertBusinessSubscriptionDto = {
  planId?: string | null;
  status?: (typeof BUSINESS_SUBSCRIPTION_STATUSES)[number];
  startDate?: string | null;
  endDate?: string | null;
  autoRenew?: boolean;
};

export type CreateInvoiceDto = {
  amount: string;
  subscriptionId?: string | null;
  paymentGateway?: string | null;
  transactionRef?: string | null;
  invoiceDetails?: Record<string, unknown>;
};

export type UpdateInvoiceDto = Partial<{
  status: (typeof INVOICE_STATUSES)[number];
  paidAt: string | null;
  transactionRef: string | null;
}>;

function requireEnum<T extends readonly string[]>(value: unknown, values: T, label: string): T[number] {
  const text = requireString(value, label);
  if (!values.includes(text)) {
    throw new BadRequestException(`${label} نامعتبر است. مقادیر مجاز: ${values.join(', ')}`);
  }
  return text as T[number];
}

function requireNumeric(value: unknown, label: string): string {
  const text = requireString(value, label);
  if (!/^\d+(\.\d+)?$/.test(text)) {
    throw new BadRequestException(`${label} باید یک عدد معتبر باشد.`);
  }
  return text;
}

function optionalDate(value: unknown, label: string): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const text = requireString(value, label);
  if (Number.isNaN(Date.parse(text))) throw new BadRequestException(`${label} تاریخ معتبری نیست.`);
  return text;
}

export function parseCreateSubscriptionPlanDto(body: unknown): CreateSubscriptionPlanDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['name', 'slug', 'price', 'billingCycle', 'features']);
  return {
    name: requireString(raw.name, 'نام پلن'),
    slug: requireString(raw.slug, 'شناسه پلن').toLowerCase(),
    price: requireNumeric(raw.price, 'قیمت'),
    billingCycle: raw.billingCycle === undefined ? undefined : requireEnum(raw.billingCycle, BILLING_CYCLES, 'دوره صورتحساب'),
    features: raw.features === undefined ? undefined : assertPlainObject(raw.features),
  };
}

export function parseUpsertBusinessSubscriptionDto(body: unknown): UpsertBusinessSubscriptionDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['planId', 'status', 'startDate', 'endDate', 'autoRenew']);
  const dto: UpsertBusinessSubscriptionDto = {};
  if (raw.planId !== undefined) dto.planId = raw.planId === null ? null : requireString(raw.planId, 'شناسه پلن');
  if (raw.status !== undefined) dto.status = requireEnum(raw.status, BUSINESS_SUBSCRIPTION_STATUSES, 'وضعیت اشتراک');
  if (raw.startDate !== undefined) dto.startDate = optionalDate(raw.startDate, 'تاریخ شروع');
  if (raw.endDate !== undefined) dto.endDate = optionalDate(raw.endDate, 'تاریخ پایان');
  if (raw.autoRenew !== undefined) {
    if (typeof raw.autoRenew !== 'boolean') throw new BadRequestException('autoRenew باید مقدار boolean باشد.');
    dto.autoRenew = raw.autoRenew;
  }
  return dto;
}

export function parseCreateInvoiceDto(body: unknown): CreateInvoiceDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['amount', 'subscriptionId', 'paymentGateway', 'transactionRef', 'invoiceDetails']);
  return {
    amount: requireNumeric(raw.amount, 'مبلغ'),
    subscriptionId: raw.subscriptionId === undefined || raw.subscriptionId === null ? null : requireString(raw.subscriptionId, 'شناسه اشتراک'),
    paymentGateway: raw.paymentGateway === undefined || raw.paymentGateway === null ? null : requireString(raw.paymentGateway, 'درگاه پرداخت'),
    transactionRef: raw.transactionRef === undefined || raw.transactionRef === null ? null : requireString(raw.transactionRef, 'کد پیگیری تراکنش'),
    invoiceDetails: raw.invoiceDetails === undefined ? undefined : assertPlainObject(raw.invoiceDetails),
  };
}

export function parseUpdateInvoiceDto(body: unknown): UpdateInvoiceDto {
  const raw = assertPlainObject(body);
  rejectUnknownKeys(raw, ['status', 'paidAt', 'transactionRef']);
  const dto: UpdateInvoiceDto = {};
  if (raw.status !== undefined) dto.status = requireEnum(raw.status, INVOICE_STATUSES, 'وضعیت فاکتور');
  if (raw.paidAt !== undefined) dto.paidAt = optionalDate(raw.paidAt, 'تاریخ پرداخت') ?? null;
  if (raw.transactionRef !== undefined) {
    dto.transactionRef = raw.transactionRef === null ? null : requireString(raw.transactionRef, 'کد پیگیری تراکنش');
  }
  return dto;
}
