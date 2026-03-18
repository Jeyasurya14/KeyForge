import { db } from "@keyforge/db";
import { usageLog } from "@keyforge/db/schema";
import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure } from "../index";
import { assertWorkspaceMembership } from "../services/workspace-access";

const usageOverviewInputSchema = z.object({
  workspaceId: z.string().min(1),
  days: z.number().int().min(1).max(60).default(14),
});

const usageByKeyInputSchema = z.object({
  workspaceId: z.string().min(1),
  apiKeyId: z.string().min(1),
  days: z.number().int().min(1).max(60).default(14),
});

type DailyPoint = {
  day: string;
  allowed: number;
  rateLimited: number;
  invalid: number;
};

function buildDailySeries(params: {
  rows: Array<{ day: string; status: "allowed" | "rate_limited" | "invalid"; total: number }>;
  days: number;
}) {
  const pointsByDay = new Map<string, DailyPoint>();
  const today = new Date();

  for (let i = params.days - 1; i >= 0; i -= 1) {
    const date = new Date(today);
    date.setDate(today.getDate() - i);
    const day = date.toISOString().slice(0, 10);
    pointsByDay.set(day, {
      day,
      allowed: 0,
      rateLimited: 0,
      invalid: 0,
    });
  }

  for (const row of params.rows) {
    const existing = pointsByDay.get(row.day);
    if (!existing) {
      continue;
    }
    if (row.status === "allowed") {
      existing.allowed = row.total;
    }
    if (row.status === "rate_limited") {
      existing.rateLimited = row.total;
    }
    if (row.status === "invalid") {
      existing.invalid = row.total;
    }
  }

  return Array.from(pointsByDay.values());
}

export const analyticsRouter = {
  usageOverview: protectedProcedure.input(usageOverviewInputSchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    const startDate = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000);
    const dayBucket = sql<string>`to_char(date_trunc('day', ${usageLog.createdAt}), 'YYYY-MM-DD')`;
    const totalCount = sql<number>`cast(count(*) as int)`;

    const rows = await db
      .select({
        day: dayBucket,
        status: usageLog.status,
        total: totalCount,
      })
      .from(usageLog)
      .where(and(eq(usageLog.workspaceId, input.workspaceId), gte(usageLog.createdAt, startDate)))
      .groupBy(dayBucket, usageLog.status)
      .orderBy(dayBucket);

    const series = buildDailySeries({
      rows,
      days: input.days,
    });

    const totals = series.reduce(
      (acc, point) => {
        acc.allowed += point.allowed;
        acc.rateLimited += point.rateLimited;
        acc.invalid += point.invalid;
        return acc;
      },
      { allowed: 0, rateLimited: 0, invalid: 0 },
    );

    return {
      totals,
      series,
    };
  }),

  usageByKey: protectedProcedure.input(usageByKeyInputSchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    const startDate = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000);
    const dayBucket = sql<string>`to_char(date_trunc('day', ${usageLog.createdAt}), 'YYYY-MM-DD')`;
    const totalCount = sql<number>`cast(count(*) as int)`;

    const rows = await db
      .select({
        day: dayBucket,
        status: usageLog.status,
        total: totalCount,
      })
      .from(usageLog)
      .where(
        and(
          eq(usageLog.workspaceId, input.workspaceId),
          eq(usageLog.apiKeyId, input.apiKeyId),
          gte(usageLog.createdAt, startDate),
        ),
      )
      .groupBy(dayBucket, usageLog.status)
      .orderBy(dayBucket);

    return {
      series: buildDailySeries({
        rows,
        days: input.days,
      }),
    };
  }),
};
