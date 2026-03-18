import { db } from "@keyforge/db";
import { usageLog } from "@keyforge/db/schema";

import { createId } from "./id";

type UsageLogInput = {
  workspaceId?: string | null;
  projectId?: string | null;
  apiKeyId?: string | null;
  requestPath?: string | null;
  requestMethod?: string | null;
  requesterIp?: string | null;
  userAgent?: string | null;
  remaining?: number;
  resetAt?: Date;
  status: "allowed" | "rate_limited" | "invalid";
  metadata?: Record<string, unknown>;
};

export async function writeUsageLog(input: UsageLogInput) {
  await db.insert(usageLog).values({
    id: createId("ulog"),
    workspaceId: input.workspaceId ?? null,
    projectId: input.projectId ?? null,
    apiKeyId: input.apiKeyId ?? null,
    requestPath: input.requestPath ?? null,
    requestMethod: input.requestMethod ?? null,
    status: input.status,
    requesterIp: input.requesterIp ?? null,
    userAgent: input.userAgent ?? null,
    remaining: input.remaining,
    resetAt: input.resetAt,
    metadata: input.metadata ?? {},
  });
}
