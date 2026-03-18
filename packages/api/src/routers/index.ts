import type { RouterClient } from "@orpc/server";

import { apiKeyRouter } from "./api-key.router";
import { analyticsRouter } from "./analytics.router";
import { billingRouter } from "./billing.router";
import { systemRouter } from "./system.router";
import { verifyRouter } from "./verify.router";
import { workspaceRouter } from "./workspace.router";

export const appRouter = {
  ...systemRouter,
  ...workspaceRouter,
  ...apiKeyRouter,
  ...analyticsRouter,
  ...billingRouter,
  ...verifyRouter,
};

export type AppRouter = typeof appRouter;
export type AppRouterClient = RouterClient<typeof appRouter>;
