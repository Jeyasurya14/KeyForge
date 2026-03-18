import { db } from "@keyforge/db";
import { project, workspace, workspaceMember, workspaceSubscription } from "@keyforge/db/schema";
import { ORPCError } from "@orpc/server";
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure } from "../index";
import { createId } from "../services/id";
import { toSlug } from "../services/slug";
import { assertWorkspaceMembership } from "../services/workspace-access";

const createWorkspaceSchema = z.object({
  name: z.string().min(2).max(80),
  slug: z.string().min(2).max(80).optional(),
});

const createProjectSchema = z.object({
  workspaceId: z.string().min(1),
  name: z.string().min(2).max(80),
  slug: z.string().min(2).max(80).optional(),
  environment: z.enum(["live", "test"]).default("live"),
  description: z.string().max(500).optional(),
});
const workspaceIdSchema = z.object({
  workspaceId: z.string().min(1),
});

export const workspaceRouter = {
  workspaceList: protectedProcedure.handler(async ({ context }) => {
    return db
      .select({
        workspaceId: workspace.id,
        workspaceName: workspace.name,
        workspaceSlug: workspace.slug,
        plan: workspace.plan,
        role: workspaceMember.role,
      })
      .from(workspaceMember)
      .innerJoin(workspace, eq(workspace.id, workspaceMember.workspaceId))
      .where(eq(workspaceMember.userId, context.session.user.id))
      .orderBy(asc(workspace.createdAt));
  }),

  workspaceCreate: protectedProcedure.input(createWorkspaceSchema).handler(async ({ context, input }) => {
    const slug = toSlug(input.slug ?? input.name);

    const existing = await db.query.workspace.findFirst({
      where: eq(workspace.slug, slug),
      columns: { id: true },
    });

    if (existing) {
      throw new ORPCError("CONFLICT", {
        message: "Workspace slug already exists.",
      });
    }

    const workspaceId = createId("ws");
    const memberId = createId("wsm");

    await db.transaction(async (tx) => {
      await tx.insert(workspace).values({
        id: workspaceId,
        name: input.name,
        slug,
        ownerUserId: context.session.user.id,
      });

      await tx.insert(workspaceMember).values({
        id: memberId,
        workspaceId,
        userId: context.session.user.id,
        role: "owner",
      });

      await tx.insert(workspaceSubscription).values({
        id: createId("sub"),
        workspaceId,
        plan: "free",
        status: "trialing",
      });
    });

    return {
      id: workspaceId,
      name: input.name,
      slug,
    };
  }),

  projectList: protectedProcedure.input(workspaceIdSchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    return db.query.project.findMany({
      where: and(eq(project.workspaceId, input.workspaceId), eq(project.isArchived, false)),
      columns: {
        id: true,
        workspaceId: true,
        name: true,
        slug: true,
        environment: true,
        description: true,
        createdAt: true,
      },
      orderBy: [asc(project.createdAt)],
    });
  }),

  projectCreate: protectedProcedure.input(createProjectSchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    const slug = toSlug(input.slug ?? input.name);

    const existing = await db.query.project.findFirst({
      where: and(eq(project.workspaceId, input.workspaceId), eq(project.slug, slug)),
      columns: { id: true },
    });

    if (existing) {
      throw new ORPCError("CONFLICT", {
        message: "Project slug already exists in this workspace.",
      });
    }

    const projectId = createId("prj");

    await db.insert(project).values({
      id: projectId,
      workspaceId: input.workspaceId,
      name: input.name,
      slug,
      environment: input.environment,
      description: input.description ?? null,
    });

    return {
      id: projectId,
      workspaceId: input.workspaceId,
      name: input.name,
      slug,
      environment: input.environment,
    };
  }),
};
