import { db } from "@keyforge/db";
import { workspace, workspaceSubscription } from "@keyforge/db/schema";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure } from "../index";
import { createRazorpayCheckoutOrder } from "../services/billing";
import { PLAN_CONFIG } from "../services/plans";
import { assertWorkspaceMembership } from "../services/workspace-access";

const workspaceInputSchema = z.object({
  workspaceId: z.string().min(1),
});

const checkoutInputSchema = z.object({
  workspaceId: z.string().min(1),
  plan: z.enum(["pro", "team"]),
});

export const billingRouter = {
  billingCatalog: protectedProcedure.handler(async () => {
    return {
      plans: PLAN_CONFIG,
    };
  }),

  billingWorkspaceSummary: protectedProcedure
    .input(workspaceInputSchema)
    .handler(async ({ context, input }) => {
      const membership = await assertWorkspaceMembership({
        workspaceId: input.workspaceId,
        userId: context.session.user.id,
      });

      const workspaceRecord = await db.query.workspace.findFirst({
        where: eq(workspace.id, input.workspaceId),
        columns: {
          id: true,
          name: true,
          slug: true,
          plan: true,
        },
      });

      if (!workspaceRecord) {
        throw new ORPCError("NOT_FOUND", {
          message: "Workspace not found.",
        });
      }

      const subscription = await db.query.workspaceSubscription.findFirst({
        where: eq(workspaceSubscription.workspaceId, input.workspaceId),
        columns: {
          id: true,
          plan: true,
          status: true,
          currentPeriodStart: true,
          currentPeriodEnd: true,
          cancelAtPeriodEnd: true,
          razorpayCustomerId: true,
          razorpaySubscriptionId: true,
        },
      });

      return {
        workspace: workspaceRecord,
        role: membership.role,
        subscription: subscription ?? null,
      };
    }),

  billingCreateCheckout: protectedProcedure.input(checkoutInputSchema).handler(async ({ context, input }) => {
    const membership = await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    if (!["owner", "admin", "billing"].includes(membership.role)) {
      throw new ORPCError("FORBIDDEN", {
        message: "You do not have billing permissions for this workspace.",
      });
    }

    return createRazorpayCheckoutOrder({
      workspaceId: input.workspaceId,
      requestedPlan: input.plan,
    });
  }),
};
