import { db } from "@keyforge/db";
import { apiKey, workspace } from "@keyforge/db/schema";
import { ORPCError } from "@orpc/server";
import { and, eq, sql } from "drizzle-orm";

import { PLAN_CONFIG } from "./plans";

export async function assertApiKeyPlanLimit(workspaceId: string) {
  const workspaceRecord = await db.query.workspace.findFirst({
    where: eq(workspace.id, workspaceId),
    columns: {
      id: true,
      plan: true,
    },
  });

  if (!workspaceRecord) {
    throw new ORPCError("NOT_FOUND", {
      message: "Workspace not found.",
    });
  }

  const rows = await db
    .select({
      activeKeyCount: sql<number>`cast(count(*) as int)`,
    })
    .from(apiKey)
    .where(and(eq(apiKey.workspaceId, workspaceId), eq(apiKey.status, "active")));
  const activeKeyCount = rows[0]?.activeKeyCount ?? 0;

  const maxAllowed = PLAN_CONFIG[workspaceRecord.plan].maxActiveKeys;

  if (activeKeyCount >= maxAllowed) {
    throw new ORPCError("FORBIDDEN", {
      message: `Plan limit reached. ${PLAN_CONFIG[workspaceRecord.plan].name} allows up to ${maxAllowed} active API keys.`,
    });
  }
}
