import { Body, Controller, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { ParseDto } from '../common/parse-dto.pipe';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { SubscriptionService } from './subscription.service';
import {
  parseCreateInvoiceDto,
  parseCreateSubscriptionPlanDto,
  parseUpdateInvoiceDto,
  parseUpsertBusinessSubscriptionDto,
  type CreateInvoiceDto,
  type CreateSubscriptionPlanDto,
  type UpdateInvoiceDto,
  type UpsertBusinessSubscriptionDto,
} from './subscription.dto';

@Controller()
export class SubscriptionController {
  constructor(private readonly subscriptionService: SubscriptionService) {}

  @Get('subscription-plans')
  listPlans() {
    return this.subscriptionService.listPlans();
  }

  @Post('subscription-plans')
  createPlan(@CurrentUser() user: AuthenticatedUser, @Body(ParseDto(parseCreateSubscriptionPlanDto)) body: CreateSubscriptionPlanDto) {
    return this.subscriptionService.createPlan(user, body);
  }

  @Get('businesses/:businessId/subscription')
  getBusinessSubscription(@CurrentUser() user: AuthenticatedUser, @Param('businessId') businessId: string) {
    return this.subscriptionService.getBusinessSubscription(businessId, user.userId);
  }

  @Put('businesses/:businessId/subscription')
  upsertBusinessSubscription(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Body(ParseDto(parseUpsertBusinessSubscriptionDto)) body: UpsertBusinessSubscriptionDto,
  ) {
    return this.subscriptionService.upsertBusinessSubscription(businessId, user.userId, body);
  }

  @Get('businesses/:businessId/invoices')
  listInvoices(@CurrentUser() user: AuthenticatedUser, @Param('businessId') businessId: string) {
    return this.subscriptionService.listInvoices(businessId, user.userId);
  }

  @Post('businesses/:businessId/invoices')
  createInvoice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Body(ParseDto(parseCreateInvoiceDto)) body: CreateInvoiceDto,
  ) {
    return this.subscriptionService.createInvoice(businessId, user.userId, body);
  }

  @Patch('businesses/:businessId/invoices/:invoiceId')
  updateInvoice(
    @CurrentUser() user: AuthenticatedUser,
    @Param('businessId') businessId: string,
    @Param('invoiceId') invoiceId: string,
    @Body(ParseDto(parseUpdateInvoiceDto)) body: UpdateInvoiceDto,
  ) {
    return this.subscriptionService.updateInvoice(businessId, user.userId, invoiceId, body);
  }
}
