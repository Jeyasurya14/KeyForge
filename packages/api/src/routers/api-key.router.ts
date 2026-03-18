import { db } from "@keyforge/db";
import { apiKey, apiKeyDoc, apiKeyEvent, project, usageLog, workspace } from "@keyforge/db/schema";
import { ORPCError } from "@orpc/server";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";

import { protectedProcedure } from "../index";
import { generateApiKey } from "../services/api-key-engine";
import { queueApiKeyDocsGeneration } from "../services/ai-docs";
import { createId } from "../services/id";
import { assertApiKeyPlanLimit } from "../services/plan-enforcement";
import { assertWorkspaceMembership } from "../services/workspace-access";

const createApiKeySchema = z.object({
  workspaceId: z.string().min(1),
  projectId: z.string().min(1),
  name: z.string().min(2).max(80),
  expiresAt: z.coerce.date().optional(),
  rateLimitPerMinute: z.number().int().min(1).max(10_000).default(60),
});

const listApiKeySchema = z.object({
  workspaceId: z.string().min(1),
  projectId: z.string().min(1).optional(),
});

const revokeApiKeySchema = z.object({
  workspaceId: z.string().min(1),
  apiKeyId: z.string().min(1),
});

const rotateApiKeySchema = z.object({
  workspaceId: z.string().min(1),
  apiKeyId: z.string().min(1),
  name: z.string().min(2).max(80).optional(),
  expiresAt: z.coerce.date().optional(),
});
const apiKeyDetailSchema = z.object({
  workspaceId: z.string().min(1),
  apiKeyId: z.string().min(1),
});

export const apiKeyRouter = {
  apiKeyList: protectedProcedure.input(listApiKeySchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    const records = await db.query.apiKey.findMany({
      where:
        input.projectId === undefined
          ? eq(apiKey.workspaceId, input.workspaceId)
          : and(eq(apiKey.workspaceId, input.workspaceId), eq(apiKey.projectId, input.projectId)),
      columns: {
        id: true,
        workspaceId: true,
        projectId: true,
        name: true,
        keyPrefix: true,
        keyPreview: true,
        status: true,
        rateLimitPerMinute: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        createdAt: true,
      },
      orderBy: [desc(apiKey.createdAt)],
    });

    return records;
  }),

  apiKeyCreate: protectedProcedure.input(createApiKeySchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });
    await assertApiKeyPlanLimit(input.workspaceId);

    const projectRecord = await db.query.project.findFirst({
      where: and(eq(project.id, input.projectId), eq(project.workspaceId, input.workspaceId)),
      columns: {
        id: true,
        name: true,
        environment: true,
      },
    });

    if (!projectRecord) {
      throw new ORPCError("NOT_FOUND", {
        message: "Project not found for workspace.",
      });
    }

    const workspaceRecord = await db.query.workspace.findFirst({
      where: eq(workspace.id, input.workspaceId),
      columns: {
        id: true,
        name: true,
      },
    });

    if (!workspaceRecord) {
      throw new ORPCError("NOT_FOUND", {
        message: "Workspace not found.",
      });
    }

    const generated = generateApiKey(projectRecord.environment);
    const apiKeyId = createId("key");
    const apiKeyEventId = createId("akeyevt");

    await db.transaction(async (tx) => {
      await tx.insert(apiKey).values({
        id: apiKeyId,
        workspaceId: input.workspaceId,
        projectId: input.projectId,
        createdByUserId: context.session.user.id,
        name: input.name,
        keyPrefix: generated.keyPrefix,
        keyPreview: generated.keyPreview,
        hashedKey: generated.hashedKey,
        expiresAt: input.expiresAt ?? null,
        rateLimitPerMinute: input.rateLimitPerMinute,
      });

      await tx.insert(apiKeyEvent).values({
        id: apiKeyEventId,
        workspaceId: input.workspaceId,
        apiKeyId,
        actorUserId: context.session.user.id,
        eventType: "created",
      });
    });

    queueApiKeyDocsGeneration({
      apiKeyId,
      workspaceName: workspaceRecord.name,
      projectName: projectRecord.name,
      keyName: input.name,
      mode: projectRecord.environment,
    });

    return {
      id: apiKeyId,
      name: input.name,
      keyPreview: generated.keyPreview,
      keyPrefix: generated.keyPrefix,
      rawKey: generated.rawKey,
      message: "Store this key now. You will not be able to view it again.",
    };
  }),

  apiKeyDetail: protectedProcedure.input(apiKeyDetailSchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    const record = await db.query.apiKey.findFirst({
      where: and(eq(apiKey.id, input.apiKeyId), eq(apiKey.workspaceId, input.workspaceId)),
      columns: {
        id: true,
        workspaceId: true,
        projectId: true,
        name: true,
        keyPrefix: true,
        keyPreview: true,
        status: true,
        rateLimitPerMinute: true,
        expiresAt: true,
        revokedAt: true,
        lastUsedAt: true,
        createdAt: true,
      },
      with: {
        project: {
          columns: {
            id: true,
            name: true,
            slug: true,
            environment: true,
          },
        },
      },
    });

    if (!record) {
      throw new ORPCError("NOT_FOUND", {
        message: "API key not found.",
      });
    }

    const docs = await db.query.apiKeyDoc.findFirst({
      where: eq(apiKeyDoc.apiKeyId, input.apiKeyId),
      columns: {
        id: true,
        status: true,
        model: true,
        markdown: true,
        errorMessage: true,
        lastGeneratedAt: true,
        updatedAt: true,
      },
    });

    const recentUsage = await db.query.usageLog.findMany({
      where: and(eq(usageLog.workspaceId, input.workspaceId), eq(usageLog.apiKeyId, input.apiKeyId)),
      columns: {
        id: true,
        status: true,
        requestPath: true,
        requestMethod: true,
        requesterIp: true,
        createdAt: true,
      },
      orderBy: [desc(usageLog.createdAt)],
      limit: 20,
    });

    return {
      key: record,
      docs: docs ?? null,
      recentUsage,
    };
  }),

  apiKeyRevoke: protectedProcedure.input(revokeApiKeySchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    const target = await db.query.apiKey.findFirst({
      where: and(eq(apiKey.id, input.apiKeyId), eq(apiKey.workspaceId, input.workspaceId)),
      columns: {
        id: true,
        status: true,
      },
    });

    if (!target) {
      throw new ORPCError("NOT_FOUND", {
        message: "API key not found.",
      });
    }

    if (target.status !== "active") {
      throw new ORPCError("BAD_REQUEST", {
        message: "Only active keys can be revoked.",
      });
    }

    await db.transaction(async (tx) => {
      await tx
        .update(apiKey)
        .set({
          status: "revoked",
          revokedAt: new Date(),
        })
        .where(eq(apiKey.id, target.id));

      await tx.insert(apiKeyEvent).values({
        id: createId("akeyevt"),
        workspaceId: input.workspaceId,
        apiKeyId: target.id,
        actorUserId: context.session.user.id,
        eventType: "revoked",
      });
    });

    return {
      id: target.id,
      status: "revoked" as const,
    };
  }),

  apiKeyRotate: protectedProcedure.input(rotateApiKeySchema).handler(async ({ context, input }) => {
    await assertWorkspaceMembership({
      workspaceId: input.workspaceId,
      userId: context.session.user.id,
    });

    const current = await db.query.apiKey.findFirst({
      where: and(eq(apiKey.id, input.apiKeyId), eq(apiKey.workspaceId, input.workspaceId)),
      columns: {
        id: true,
        status: true,
        projectId: true,
        name: true,
        rateLimitPerMinute: true,
      },
      with: {
        project: {
          columns: {
            environment: true,
            name: true,
          },
        },
      },
    });

    if (!current) {
      throw new ORPCError("NOT_FOUND", {
        message: "API key not found.",
      });
    }

    if (current.status !== "active") {
      throw new ORPCError("BAD_REQUEST", {
        message: "Only active keys can be rotated.",
      });
    }

    const workspaceRecord = await db.query.workspace.findFirst({
      where: eq(workspace.id, input.workspaceId),
      columns: {
        id: true,
        name: true,
      },
    });

    if (!workspaceRecord) {
      throw new ORPCError("NOT_FOUND", {
        message: "Workspace not found.",
      });
    }

    const generated = generateApiKey(current.project.environment);
    const replacementKeyId = createId("key");

    await db.transaction(async (tx) => {
      await tx
        .update(apiKey)
        .set({
          status: "rotated",
          revokedAt: new Date(),
        })
        .where(eq(apiKey.id, current.id));

      await tx.insert(apiKey).values({
        id: replacementKeyId,
        workspaceId: input.workspaceId,
        projectId: current.projectId,
        createdByUserId: context.session.user.id,
        name: input.name ?? current.name,
        keyPrefix: generated.keyPrefix,
        keyPreview: generated.keyPreview,
        hashedKey: generated.hashedKey,
        expiresAt: input.expiresAt ?? null,
        rateLimitPerMinute: current.rateLimitPerMinute,
      });

      await tx.insert(apiKeyEvent).values([
        {
          id: createId("akeyevt"),
          workspaceId: input.workspaceId,
          apiKeyId: current.id,
          actorUserId: context.session.user.id,
          eventType: "rotated",
        },
        {
          id: createId("akeyevt"),
          workspaceId: input.workspaceId,
          apiKeyId: replacementKeyId,
          actorUserId: context.session.user.id,
          eventType: "created",
          metadata: {
            rotatedFrom: current.id,
          },
        },
      ]);
    });

    queueApiKeyDocsGeneration({
      apiKeyId: replacementKeyId,
      workspaceName: workspaceRecord.name,
      projectName: current.project.name,
      keyName: input.name ?? current.name,
      mode: current.project.environment,
    });

    return {
      replacedKeyId: current.id,
      id: replacementKeyId,
      rawKey: generated.rawKey,
      keyPreview: generated.keyPreview,
      keyPrefix: generated.keyPrefix,
      message: "Store this rotated key now. You will not be able to view it again.",
    };
  }),

  apiKeyRegenerateDocs: protectedProcedure
    .input(apiKeyDetailSchema)
    .handler(async ({ context, input }) => {
      await assertWorkspaceMembership({
        workspaceId: input.workspaceId,
        userId: context.session.user.id,
      });

      const record = await db.query.apiKey.findFirst({
        where: and(eq(apiKey.id, input.apiKeyId), eq(apiKey.workspaceId, input.workspaceId)),
        columns: {
          id: true,
          name: true,
        },
        with: {
          project: {
            columns: {
              name: true,
              environment: true,
            },
          },
          workspace: {
            columns: {
              name: true,
            },
          },
        },
      });

      if (!record) {
        throw new ORPCError("NOT_FOUND", {
          message: "API key not found.",
        });
      }

      queueApiKeyDocsGeneration({
        apiKeyId: record.id,
        workspaceName: record.workspace.name,
        projectName: record.project.name,
        keyName: record.name,
        mode: record.project.environment,
      });

      return {
        queued: true,
      };
    }),
};
