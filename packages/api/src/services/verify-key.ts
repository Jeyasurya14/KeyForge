import { db } from "@keyforge/db";
import { apiKey } from "@keyforge/db/schema";
import { and, eq, gt, isNull, or } from "drizzle-orm";

import { hashIncomingApiKey } from "./api-key-engine";
import { checkSlidingWindowRateLimit } from "./rate-limit";
import { writeUsageLog } from "./usage-log";

type VerifyApiKeyInput = {
  rawKey: string;
  requestPath?: string;
  requestMethod?: string;
  requesterIp?: string | null;
  userAgent?: string | null;
};

export type VerifyApiKeyResult = {
  valid: boolean;
  reason?: "INVALID_KEY" | "RATE_LIMITED";
  keyId?: string;
  workspaceId?: string;
  projectId?: string;
  remaining?: number;
  resetAt?: Date;
};

export async function verifyApiKey(input: VerifyApiKeyInput): Promise<VerifyApiKeyResult> {
  const hashedKey = hashIncomingApiKey(input.rawKey);
  const now = new Date();

  const keyRecord = await db.query.apiKey.findFirst({
    where: and(
      eq(apiKey.hashedKey, hashedKey),
      eq(apiKey.status, "active"),
      or(isNull(apiKey.expiresAt), gt(apiKey.expiresAt, now)),
    ),
    columns: {
      id: true,
      workspaceId: true,
      projectId: true,
      rateLimitPerMinute: true,
    },
  });

  if (!keyRecord) {
    await writeUsageLog({
      status: "invalid",
      requestPath: input.requestPath,
      requestMethod: input.requestMethod,
      requesterIp: input.requesterIp,
      userAgent: input.userAgent,
      metadata: {
        reason: "missing_or_inactive_key",
      },
    });

    return {
      valid: false,
      reason: "INVALID_KEY",
    };
  }

  const bucket = `rl:api-key:${keyRecord.id}`;
  const rateLimit = await checkSlidingWindowRateLimit({
    bucket,
    limit: keyRecord.rateLimitPerMinute,
  });

  if (!rateLimit.allowed) {
    await writeUsageLog({
      status: "rate_limited",
      workspaceId: keyRecord.workspaceId,
      projectId: keyRecord.projectId,
      apiKeyId: keyRecord.id,
      requestPath: input.requestPath,
      requestMethod: input.requestMethod,
      requesterIp: input.requesterIp,
      userAgent: input.userAgent,
      remaining: rateLimit.remaining,
      resetAt: rateLimit.resetAt,
    });

    return {
      valid: false,
      reason: "RATE_LIMITED",
      keyId: keyRecord.id,
      workspaceId: keyRecord.workspaceId,
      projectId: keyRecord.projectId,
      remaining: rateLimit.remaining,
      resetAt: rateLimit.resetAt,
    };
  }

  await db.update(apiKey).set({ lastUsedAt: now }).where(eq(apiKey.id, keyRecord.id));

  await writeUsageLog({
    status: "allowed",
    workspaceId: keyRecord.workspaceId,
    projectId: keyRecord.projectId,
    apiKeyId: keyRecord.id,
    requestPath: input.requestPath,
    requestMethod: input.requestMethod,
    requesterIp: input.requesterIp,
    userAgent: input.userAgent,
    remaining: rateLimit.remaining,
    resetAt: rateLimit.resetAt,
  });

  return {
    valid: true,
    keyId: keyRecord.id,
    workspaceId: keyRecord.workspaceId,
    projectId: keyRecord.projectId,
    remaining: rateLimit.remaining,
    resetAt: rateLimit.resetAt,
  };
}
