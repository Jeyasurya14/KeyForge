import { db } from "@keyforge/db";
import { workspaceMember } from "@keyforge/db/schema";
import { ORPCError } from "@orpc/server";
import { and, eq } from "drizzle-orm";

export async function assertWorkspaceMembership(params: { workspaceId: string; userId: string }) {
  const membership = await db.query.workspaceMember.findFirst({
    where: and(
      eq(workspaceMember.workspaceId, params.workspaceId),
      eq(workspaceMember.userId, params.userId),
    ),
    columns: {
      workspaceId: true,
      role: true,
      userId: true,
    },
  });

  if (!membership) {
    throw new ORPCError("FORBIDDEN", {
      message: "You do not have access to this workspace.",
    });
  }

  return membership;
}
