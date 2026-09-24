import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { nsBusinessSubscriptions, nsInvoices, nsSubscriptionPlans } from '@noroset/db';
import type { AuthenticatedUser } from '../auth/current-user.decorator';
import { BusinessService } from '../business/business.service';
import { assertPlatformSuperAdmin } from '../common/role-hierarchy';
import { DatabaseService } from '../database/database.service';
import type {
  CreateInvoiceDto,
  CreateSubscriptionPlanDto,
  UpdateInvoiceDto,
  UpsertBusinessSubscriptionDto,
} from './subscription.dto';

/** Business roles allowed to view/manage billing for a business. */
const BILLING_ROLES = new Set(['owner', 'billing_admin']);

@Injectable()
export class SubscriptionService {
  constructor(
    private readonly database: DatabaseService,
    private readonly businessService: BusinessService,
  ) {}

  // --- Global plan catalogue (super_admin only writes; any authenticated user reads) ---

  listPlans() {
    return this.database.db.select().from(nsSubscriptionPlans).where(eq(nsSubscriptionPlans.isActive, true));
  }

  async createPlan(actor: AuthenticatedUser, dto: CreateSubscriptionPlanDto) {
    assertPlatformSuperAdmin(actor);
    const [plan] = await this.database.db
      .insert(nsSubscriptionPlans)
      .values({
        name: dto.name,
        slug: dto.slug,
        price: dto.price,
        billingCycle: dto.billingCycle,
        features: dto.features,
      })
      .returning();
    return plan;
  }

  // --- Per-business subscription (one row per business) ---

  async getBusinessSubscription(businessId: string, userId: string) {
    await this.requireBillingAccess(businessId, userId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      const [subscription] = await tx
        .select()
        .from(nsBusinessSubscriptions)
        .where(eq(nsBusinessSubscriptions.businessId, businessId));
      return subscription ?? null;
    });
  }

  async upsertBusinessSubscription(businessId: string, userId: string, dto: UpsertBusinessSubscriptionDto) {
    await this.requireBillingAccess(businessId, userId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      const [subscription] = await tx
        .insert(nsBusinessSubscriptions)
        .values({
          businessId,
          planId: dto.planId ?? undefined,
          status: dto.status ?? 'trialing',
          startDate: dto.startDate ? new Date(dto.startDate) : new Date(),
          endDate: dto.endDate ? new Date(dto.endDate) : undefined,
          autoRenew: dto.autoRenew ?? false,
        })
        .onConflictDoUpdate({
          target: nsBusinessSubscriptions.businessId,
          set: {
            ...(dto.planId !== undefined ? { planId: dto.planId } : {}),
            ...(dto.status !== undefined ? { status: dto.status } : {}),
            ...(dto.startDate !== undefined ? { startDate: dto.startDate ? new Date(dto.startDate) : null } : {}),
            ...(dto.endDate !== undefined ? { endDate: dto.endDate ? new Date(dto.endDate) : null } : {}),
            ...(dto.autoRenew !== undefined ? { autoRenew: dto.autoRenew } : {}),
            updatedAt: new Date(),
          },
        })
        .returning();
      return subscription;
    });
  }

  // --- Invoices ---

  async listInvoices(businessId: string, userId: string) {
    await this.requireBillingAccess(businessId, userId);
    return this.database.withBusinessContext(businessId, (tx) =>
      tx.select().from(nsInvoices).where(eq(nsInvoices.businessId, businessId)),
    );
  }

  async createInvoice(businessId: string, userId: string, dto: CreateInvoiceDto) {
    await this.requireBillingAccess(businessId, userId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      const [invoice] = await tx
        .insert(nsInvoices)
        .values({
          businessId,
          subscriptionId: dto.subscriptionId ?? undefined,
          amount: dto.amount,
          status: 'pending',
          paymentGateway: dto.paymentGateway ?? undefined,
          transactionRef: dto.transactionRef ?? undefined,
          invoiceDetails: dto.invoiceDetails,
        })
        .returning();
      return invoice;
    });
  }

  async updateInvoice(businessId: string, userId: string, invoiceId: string, dto: UpdateInvoiceDto) {
    await this.requireBillingAccess(businessId, userId);
    return this.database.withBusinessContext(businessId, async (tx) => {
      if (Object.keys(dto).length === 0) {
        const [invoice] = await tx
          .select()
          .from(nsInvoices)
          .where(and(eq(nsInvoices.businessId, businessId), eq(nsInvoices.invoiceId, invoiceId)));
        if (!invoice) throw new NotFoundException('فاکتور پیدا نشد.');
        return invoice;
      }
      const [invoice] = await tx
        .update(nsInvoices)
        .set({
          ...dto,
          paidAt: dto.paidAt === undefined ? undefined : dto.paidAt ? new Date(dto.paidAt) : null,
          ...(dto.status === 'paid' && dto.paidAt === undefined ? { paidAt: new Date() } : {}),
        })
        .where(and(eq(nsInvoices.businessId, businessId), eq(nsInvoices.invoiceId, invoiceId)))
        .returning();
      if (!invoice) throw new NotFoundException('فاکتور پیدا نشد.');
      return invoice;
    });
  }

  private async requireBillingAccess(businessId: string, userId: string) {
    const membership = await this.businessService.requireMembership(businessId, userId);
    if (!BILLING_ROLES.has(membership.businessRole ?? '')) {
      throw new ForbiddenException('مجوز مدیریت اشتراک/صورتحساب این کسب‌وکار را ندارید.');
    }
    return membership;
  }
}
