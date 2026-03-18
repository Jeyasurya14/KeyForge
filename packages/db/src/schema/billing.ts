import { relations } from "drizzle-orm";
import { boolean, index, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { workspace, workspacePlanEnum } from "./workspace";

export const billingStatusEnum = pgEnum("billing_status", [
  "trialing",
  "active",
  "past_due",
  "cancelled",
]);
export const billingWebhookStatusEnum = pgEnum("billing_webhook_status", ["received", "processed", "failed"]);

export const workspaceSubscription = pgTable(
  "workspace_subscription",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    plan: workspacePlanEnum("plan").default("free").notNull(),
    status: billingStatusEnum("status").default("trialing").notNull(),
    razorpayCustomerId: text("razorpay_customer_id"),
    razorpaySubscriptionId: text("razorpay_subscription_id"),
    currentPeriodStart: timestamp("current_period_start"),
    currentPeriodEnd: timestamp("current_period_end"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("workspace_subscription_workspace_unique").on(table.workspaceId),
    index("workspace_subscription_plan_idx").on(table.plan),
  ],
);

export const billingWebhookEvent = pgTable(
  "billing_webhook_event",
  {
    id: text("id").primaryKey(),
    providerEventId: text("provider_event_id").notNull(),
    eventType: text("event_type").notNull(),
    status: billingWebhookStatusEnum("status").default("received").notNull(),
    signature: text("signature"),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    errorMessage: text("error_message"),
    processedAt: timestamp("processed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("billing_webhook_provider_event_unique").on(table.providerEventId),
    index("billing_webhook_event_type_idx").on(table.eventType),
  ],
);

export const workspaceSubscriptionRelations = relations(workspaceSubscription, ({ one }) => ({
  workspace: one(workspace, {
    fields: [workspaceSubscription.workspaceId],
    references: [workspace.id],
  }),
}));
