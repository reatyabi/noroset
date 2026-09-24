/**
 * Drizzle relational-query definitions for the Noroset core schema.
 * These enable `db.query.nsBusinesses.findMany({ with: { workspaces: true } })`
 * style reads; they do not add any database objects themselves.
 */
import { relations } from "drizzle-orm";
import {
  nsBusinesses,
  nsBusinessMembers,
  nsBusinessSubscriptions,
  nsInvoices,
  nsSubscriptionPlans,
  nsUsers,
  nsWorkspaceMembers,
  nsWorkspaces,
} from "./tables.js";

export const nsUsersRelations = relations(nsUsers, ({ many }) => ({
  businessMemberships: many(nsBusinessMembers),
  workspaceMemberships: many(nsWorkspaceMembers),
  createdWorkspaces: many(nsWorkspaces),
}));

export const nsBusinessesRelations = relations(nsBusinesses, ({ many, one }) => ({
  workspaces: many(nsWorkspaces),
  members: many(nsBusinessMembers),
  subscription: one(nsBusinessSubscriptions, {
    fields: [nsBusinesses.businessId],
    references: [nsBusinessSubscriptions.businessId],
  }),
  invoices: many(nsInvoices),
}));

export const nsWorkspacesRelations = relations(nsWorkspaces, ({ one, many }) => ({
  business: one(nsBusinesses, {
    fields: [nsWorkspaces.businessId],
    references: [nsBusinesses.businessId],
  }),
  createdByUser: one(nsUsers, {
    fields: [nsWorkspaces.createdBy],
    references: [nsUsers.userId],
  }),
  members: many(nsWorkspaceMembers),
}));

export const nsBusinessMembersRelations = relations(nsBusinessMembers, ({ one }) => ({
  business: one(nsBusinesses, {
    fields: [nsBusinessMembers.businessId],
    references: [nsBusinesses.businessId],
  }),
  user: one(nsUsers, {
    fields: [nsBusinessMembers.userId],
    references: [nsUsers.userId],
  }),
  invitedByUser: one(nsUsers, {
    fields: [nsBusinessMembers.invitedBy],
    references: [nsUsers.userId],
  }),
}));

export const nsWorkspaceMembersRelations = relations(nsWorkspaceMembers, ({ one }) => ({
  workspace: one(nsWorkspaces, {
    fields: [nsWorkspaceMembers.workspaceId],
    references: [nsWorkspaces.workspaceId],
  }),
  user: one(nsUsers, {
    fields: [nsWorkspaceMembers.userId],
    references: [nsUsers.userId],
  }),
  addedByUser: one(nsUsers, {
    fields: [nsWorkspaceMembers.addedBy],
    references: [nsUsers.userId],
  }),
}));

export const nsSubscriptionPlansRelations = relations(nsSubscriptionPlans, ({ many }) => ({
  businessSubscriptions: many(nsBusinessSubscriptions),
}));

export const nsBusinessSubscriptionsRelations = relations(nsBusinessSubscriptions, ({ one, many }) => ({
  business: one(nsBusinesses, {
    fields: [nsBusinessSubscriptions.businessId],
    references: [nsBusinesses.businessId],
  }),
  plan: one(nsSubscriptionPlans, {
    fields: [nsBusinessSubscriptions.planId],
    references: [nsSubscriptionPlans.subscriptionPlanId],
  }),
  invoices: many(nsInvoices),
}));

export const nsInvoicesRelations = relations(nsInvoices, ({ one }) => ({
  business: one(nsBusinesses, {
    fields: [nsInvoices.businessId],
    references: [nsBusinesses.businessId],
  }),
  subscription: one(nsBusinessSubscriptions, {
    fields: [nsInvoices.subscriptionId],
    references: [nsBusinessSubscriptions.businessSubscriptionId],
  }),
}));
