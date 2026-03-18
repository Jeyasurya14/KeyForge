import { env } from "@keyforge/env/server";

import { redis } from "../clients/redis";

export type SlidingWindowResult = {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
  used: number;
};

type SlidingWindowInput = {
  bucket: string;
  limit?: number;
  windowMs?: number;
};

export async function checkSlidingWindowRateLimit({
  bucket,
  limit = env.PUBLIC_VERIFY_MAX_REQUESTS,
  windowMs = env.PUBLIC_VERIFY_WINDOW_SECONDS * 1000,
}: SlidingWindowInput): Promise<SlidingWindowResult> {
  const now = Date.now();
  const windowStart = now - windowMs;
  const member = `${now}:${crypto.randomUUID()}`;

  const pipeline = redis.multi();
  pipeline.zremrangebyscore(bucket, 0, windowStart);
  pipeline.zadd(bucket, { score: now, member });
  pipeline.zcard(bucket);
  pipeline.expire(bucket, Math.ceil(windowMs / 1000));

  const result = await pipeline.exec();
  const used = Number(result[2] ?? 0);
  const remaining = Math.max(0, limit - used);
  const allowed = used <= limit;
  const resetAt = new Date(now + windowMs);

  return {
    allowed,
    remaining,
    resetAt,
    used,
  };
}
