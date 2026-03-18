import { createHash, createHmac, timingSafeEqual } from "node:crypto";

import { db } from "@keyforge/db";
import { billingWebhookEvent, workspace, workspaceSubscription } from "@keyforge/db/schema";
import { env } from "@keyforge/env/server";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";

import { razorpay } from "../clients/razorpay";
import { createId } from "./id";
import { assertPaidPlan, canUpgradeTo, PLAN_CONFIG, type WorkspacePlan } from "./plans";

type CheckoutOrderInput = {
  workspaceId: string;
  requestedPlan: WorkspacePlan;
};

type WebhookEntity = {
  id?: string;
  created_at?: number;
  customer_id?: string;
  subscription_id?: string;
  notes?: Record<string, unknown>;
};

type RazorpayWebhookPayload = {
  event: string;
  payload?: {
    payment?: { entity?: WebhookEntity };
    order?: { entity?: WebhookEntity };
    subscription?: { entity?: WebhookEntity };
  };
};

function extractPlan(value: unknown): WorkspacePlan | null {
  if (value === "free" || value === "pro" || value === "team") {
    return value;
  }
  return null;
}

function getWebhookMetadata(payload: RazorpayWebhookPayload) {
  const orderEntity = payload.payload?.order?.entity;
  const paymentEntity = payload.payload?.payment?.entity;
  const subscriptionEntity = payload.payload?.subscription?.entity;
  const notes =
    orderEntity?.notes ??
    paymentEntity?.notes ??
    subscriptionEntity?.notes ??
    ({} as Record<string, unknown>);

  const workspaceId = typeof notes.workspaceId === "string" ? notes.workspaceId : null;
  const requestedPlan = extractPlan(notes.plan);
  const customerId =
    typeof paymentEntity?.customer_id === "string"
      ? paymentEntity.customer_id
      : typeof subscriptionEntity?.customer_id === "string"
        ? subscriptionEntity.customer_id
        : null;
  const subscriptionId =
    typeof paymentEntity?.subscription_id === "string"
      ? paymentEntity.subscription_id
      : typeof subscriptionEntity?.id === "string"
        ? subscriptionEntity.id
        : null;

  const createdAtUnix =
    paymentEntity?.created_at ?? orderEntity?.created_at ?? subscriptionEntity?.created_at ?? null;

  return {
    workspaceId,
    requestedPlan,
    customerId,
    subscriptionId,
    createdAtUnix,
  };
}

function verifyRazorpaySignature(rawBody: string, signature: string | null) {
  if (!signature) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Missing Razorpay webhook signature header.",
    });
  }

  const expected = createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex");
  const expectedBuffer = Buffer.from(expected, "utf8");
  const receivedBuffer = Buffer.from(signature, "utf8");

  if (expectedBuffer.length !== receivedBuffer.length) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Invalid Razorpay signature.",
    });
  }

  if (!timingSafeEqual(expectedBuffer, receivedBuffer)) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Invalid Razorpay signature.",
    });
  }
}

export async function createRazorpayCheckoutOrder(input: CheckoutOrderInput) {
  const workspaceRecord = await db.query.workspace.findFirst({
    where: eq(workspace.id, input.workspaceId),
    columns: {
      id: true,
      plan: true,
      name: true,
    },
  });

  if (!workspaceRecord) {
    throw new ORPCError("NOT_FOUND", {
      message: "Workspace not found.",
    });
  }

  assertPaidPlan(input.requestedPlan);

  if (!canUpgradeTo(workspaceRecord.plan, input.requestedPlan)) {
    throw new ORPCError("BAD_REQUEST", {
      message: "Target plan must be higher than current plan.",
    });
  }

  const planConfig = PLAN_CONFIG[input.requestedPlan];
  const order = await razorpay.orders.create({
    amount: planConfig.amountInPaise,
    currency: "INR",
    receipt: createId("receipt"),
    notes: {
      workspaceId: workspaceRecord.id,
      plan: input.requestedPlan,
    },
  });

  return {
    orderId: order.id,
    amount: order.amount,
    currency: order.currency,
    workspaceId: workspaceRecord.id,
    workspaceName: workspaceRecord.name,
    currentPlan: workspaceRecord.plan,
    requestedPlan: input.requestedPlan,
    keyId: env.RAZORPAY_KEY_ID,
  };
}

type ProcessWebhookInput = {
  rawBody: string;
  signature: string | null;
  providerEventId: string;
};

export async function processRazorpayWebhook(input: ProcessWebhookInput) {
  verifyRazorpaySignature(input.rawBody, input.signature);

  const parsed = JSON.parse(input.rawBody) as unknown;
  if (!parsed || typeof parsed !== "object") {
    throw new ORPCError("BAD_REQUEST", {
      message: "Invalid webhook payload.",
    });
  }

  const payload = parsed as RazorpayWebhookPayload;

  const existing = await db.query.billingWebhookEvent.findFirst({
    where: eq(billingWebhookEvent.providerEventId, input.providerEventId),
    columns: {
      id: true,
      status: true,
    },
  });

  if (existing) {
    return {
      duplicate: true,
      status: existing.status,
    };
  }

  const webhookEventId = createId("webhook");

  await db.insert(billingWebhookEvent).values({
    id: webhookEventId,
    providerEventId: input.providerEventId,
    eventType: payload.event,
    status: "received",
    signature: input.signature,
    payload: parsed as Record<string, unknown>,
  });

  try {
    const { workspaceId, requestedPlan, customerId, subscriptionId, createdAtUnix } =
      getWebhookMetadata(payload);

    if (!workspaceId) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Webhook payload is missing workspace metadata.",
      });
    }

    const workspaceRecord = await db.query.workspace.findFirst({
      where: eq(workspace.id, workspaceId),
      columns: {
        id: true,
        plan: true,
      },
    });

    if (!workspaceRecord) {
      throw new ORPCError("NOT_FOUND", {
        message: "Workspace for webhook not found.",
      });
    }

    if (payload.event === "payment.captured" || payload.event === "order.paid") {
      if (!requestedPlan) {
        throw new ORPCError("BAD_REQUEST", {
          message: "Webhook payload is missing plan metadata.",
        });
      }

      const periodStart = createdAtUnix ? new Date(createdAtUnix * 1000) : new Date();
      const periodEnd = new Date(periodStart.getTime() + 30 * 24 * 60 * 60 * 1000);

      await db.transaction(async (tx) => {
        await tx
          .update(workspace)
          .set({
            plan: requestedPlan,
          })
          .where(eq(workspace.id, workspaceId));

        const existingSubscription = await tx.query.workspaceSubscription.findFirst({
          where: eq(workspaceSubscription.workspaceId, workspaceId),
          columns: { id: true },
        });

        if (existingSubscription) {
          await tx
            .update(workspaceSubscription)
            .set({
              plan: requestedPlan,
              status: "active",
              razorpayCustomerId: customerId,
              razorpaySubscriptionId: subscriptionId,
              currentPeriodStart: periodStart,
              currentPeriodEnd: periodEnd,
              cancelAtPeriodEnd: false,
            })
            .where(eq(workspaceSubscription.workspaceId, workspaceId));
        } else {
          await tx.insert(workspaceSubscription).values({
            id: createId("sub"),
            workspaceId,
            plan: requestedPlan,
            status: "active",
            razorpayCustomerId: customerId,
            razorpaySubscriptionId: subscriptionId,
            currentPeriodStart: periodStart,
            currentPeriodEnd: periodEnd,
            cancelAtPeriodEnd: false,
          });
        }
      });
    }

    if (payload.event === "subscription.cancelled" || payload.event === "subscription.completed") {
      await db.transaction(async (tx) => {
        await tx
          .update(workspace)
          .set({
            plan: "free",
          })
          .where(eq(workspace.id, workspaceId));

        await tx
          .update(workspaceSubscription)
          .set({
            status: "cancelled",
            plan: "free",
            cancelAtPeriodEnd: false,
          })
          .where(eq(workspaceSubscription.workspaceId, workspaceId));
      });
    }

    await db
      .update(billingWebhookEvent)
      .set({
        status: "processed",
        processedAt: new Date(),
        errorMessage: null,
      })
      .where(
        and(
          eq(billingWebhookEvent.id, webhookEventId),
          eq(billingWebhookEvent.providerEventId, input.providerEventId),
        ),
      );

    return {
      duplicate: false,
      status: "processed" as const,
      event: payload.event,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Webhook processing failed";

    await db
      .update(billingWebhookEvent)
      .set({
        status: "failed",
        errorMessage: message,
      })
      .where(eq(billingWebhookEvent.id, webhookEventId));

    throw error;
  }
}

export function createWebhookEventId(rawBody: string, headerEventId: string | null) {
  if (headerEventId) {
    return headerEventId;
  }
  const digest = createHash("sha256").update(rawBody).digest("hex");
  return `sha256:${digest}`;
}
