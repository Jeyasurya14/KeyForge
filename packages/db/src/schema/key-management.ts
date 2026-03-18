import { relations } from "drizzle-orm";
import { index, integer, jsonb, pgEnum, pgTable, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

import { user } from "./auth";
import { project, workspace } from "./workspace";

export const apiKeyStatusEnum = pgEnum("api_key_status", ["active", "revoked", "rotated"]);
export const apiKeyEventTypeEnum = pgEnum("api_key_event_type", ["created", "rotated", "revoked"]);
export const usageLogStatusEnum = pgEnum("usage_log_status", ["allowed", "rate_limited", "invalid"]);
export const apiKeyDocStatusEnum = pgEnum("api_key_doc_status", ["pending", "completed", "failed"]);

export const apiKey = pgTable(
  "api_key",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    createdByUserId: text("created_by_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyPrefix: text("key_prefix").notNull(),
    keyPreview: text("key_preview").notNull(),
    hashedKey: text("hashed_key").notNull(),
    status: apiKeyStatusEnum("status").default("active").notNull(),
    expiresAt: timestamp("expires_at"),
    revokedAt: timestamp("revoked_at"),
    lastUsedAt: timestamp("last_used_at"),
    rateLimitPerMinute: integer("rate_limit_per_minute").default(60).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("api_key_hashed_key_unique").on(table.hashedKey),
    index("api_key_workspace_idx").on(table.workspaceId),
    index("api_key_project_idx").on(table.projectId),
    index("api_key_status_idx").on(table.status),
    index("api_key_created_by_idx").on(table.createdByUserId),
  ],
);

export const apiKeyEvent = pgTable(
  "api_key_event",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => workspace.id, { onDelete: "cascade" }),
    apiKeyId: text("api_key_id")
      .notNull()
      .references(() => apiKey.id, { onDelete: "cascade" }),
    actorUserId: text("actor_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    eventType: apiKeyEventTypeEnum("event_type").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("api_key_event_api_key_idx").on(table.apiKeyId)],
);

export const usageLog = pgTable(
  "usage_log",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").references(() => workspace.id, { onDelete: "set null" }),
    projectId: text("project_id").references(() => project.id, { onDelete: "set null" }),
    apiKeyId: text("api_key_id").references(() => apiKey.id, { onDelete: "set null" }),
    requestPath: text("request_path"),
    requestMethod: text("request_method"),
    status: usageLogStatusEnum("status").notNull(),
    remaining: integer("remaining"),
    resetAt: timestamp("reset_at"),
    requesterIp: text("requester_ip"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("usage_log_api_key_idx").on(table.apiKeyId),
    index("usage_log_workspace_idx").on(table.workspaceId),
    index("usage_log_created_at_idx").on(table.createdAt),
  ],
);

export const apiKeyDoc = pgTable(
  "api_key_doc",
  {
    id: text("id").primaryKey(),
    apiKeyId: text("api_key_id")
      .notNull()
      .references(() => apiKey.id, { onDelete: "cascade" }),
    status: apiKeyDocStatusEnum("status").default("pending").notNull(),
    model: text("model"),
    markdown: text("markdown"),
    errorMessage: text("error_message"),
    lastGeneratedAt: timestamp("last_generated_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [uniqueIndex("api_key_doc_api_key_unique").on(table.apiKeyId)],
);

export const apiKeyRelations = relations(apiKey, ({ one, many }) => ({
  workspace: one(workspace, {
    fields: [apiKey.workspaceId],
    references: [workspace.id],
  }),
  project: one(project, {
    fields: [apiKey.projectId],
    references: [project.id],
  }),
  createdBy: one(user, {
    fields: [apiKey.createdByUserId],
    references: [user.id],
  }),
  events: many(apiKeyEvent),
  docs: many(apiKeyDoc),
  usageLogs: many(usageLog),
}));

export const apiKeyEventRelations = relations(apiKeyEvent, ({ one }) => ({
  apiKey: one(apiKey, {
    fields: [apiKeyEvent.apiKeyId],
    references: [apiKey.id],
  }),
  workspace: one(workspace, {
    fields: [apiKeyEvent.workspaceId],
    references: [workspace.id],
  }),
  actor: one(user, {
    fields: [apiKeyEvent.actorUserId],
    references: [user.id],
  }),
}));

export const usageLogRelations = relations(usageLog, ({ one }) => ({
  apiKey: one(apiKey, {
    fields: [usageLog.apiKeyId],
    references: [apiKey.id],
  }),
  workspace: one(workspace, {
    fields: [usageLog.workspaceId],
    references: [workspace.id],
  }),
  project: one(project, {
    fields: [usageLog.projectId],
    references: [project.id],
  }),
}));

export const apiKeyDocRelations = relations(apiKeyDoc, ({ one }) => ({
  apiKey: one(apiKey, {
    fields: [apiKeyDoc.apiKeyId],
    references: [apiKey.id],
  }),
}));
