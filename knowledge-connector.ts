/**
 * platform/backend/src/types/knowledge-connector.ts
 *
 * Central type definitions for all knowledge-base connectors.
 * Each connector contributes:
 *   - A Zod config schema  (validated at API ingress)
 *   - A Zod checkpoint schema  (persisted between syncs)
 *   - TypeScript types derived from those schemas
 *
 * Discriminated unions keep the registry and API handler type-safe
 * without casting.
 */

import { z } from "zod";

// ═══════════════════════════════════════════════════════════════════════════════
// Shared primitives
// ═══════════════════════════════════════════════════════════════════════════════

/** Non-empty trimmed string — reusable across schemas */
const NonEmptyString = z.string().trim().min(1);

// ═══════════════════════════════════════════════════════════════════════════════
// Synced document (output of every connector)
// ═══════════════════════════════════════════════════════════════════════════════

export interface SyncedDocument {
  /** Stable unique ID within the source system */
  id: string;
  title: string;
  /** Full plain-text / Markdown content for embedding */
  content: string;
  /** Canonical URL back to the source */
  url: string;
  /** ISO 8601 last-modified timestamp from the source system */
  updatedAt: string;
  metadata: Record<string, unknown>;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Sync result
// ═══════════════════════════════════════════════════════════════════════════════

export interface SyncResult {
  documents: SyncedDocument[];
  errors?: string[];
  /** Opaque checkpoint written back to the DB; passed into the next sync */
  checkpoint: Record<string, unknown>;
}

// ═══════════════════════════════════════════════════════════════════════════════
// Connector interface
// ═══════════════════════════════════════════════════════════════════════════════

export interface KnowledgeConnector {
  /** Throws a descriptive error if the provided config is invalid */
  validateConfig(): Promise<void>;
  /** Performs a cheap live-connection check */
  testConnection(): Promise<{ success: boolean; message: string }>;
  /** Fetches and returns documents, advancing the checkpoint */
  sync(checkpoint?: Record<string, unknown>): Promise<SyncResult>;
}

// ═══════════════════════════════════════════════════════════════════════════════
// ── Jira ──────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export const JiraConfigSchema = z.object({
  type: z.literal("jira"),
  instanceUrl: z.string().url(),
  credentials: z.object({
    email: z.string().email(),
    apiToken: NonEmptyString,
  }),
  projectKeys: z.array(NonEmptyString).optional(),
});

export const JiraCheckpointSchema = z.object({
  lastSyncedAt: z.string().datetime().optional(),
});

export type JiraConfig = z.infer<typeof JiraConfigSchema>;
export type JiraCheckpoint = z.infer<typeof JiraCheckpointSchema>;

// ═══════════════════════════════════════════════════════════════════════════════
// ── Confluence ────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export const ConfluenceConfigSchema = z.object({
  type: z.literal("confluence"),
  instanceUrl: z.string().url(),
  credentials: z.object({
    email: z.string().email(),
    apiToken: NonEmptyString,
  }),
  spaceKeys: z.array(NonEmptyString).optional(),
});

export const ConfluenceCheckpointSchema = z.object({
  lastSyncedAt: z.string().datetime().optional(),
});

export type ConfluenceConfig = z.infer<typeof ConfluenceConfigSchema>;
export type ConfluenceCheckpoint = z.infer<typeof ConfluenceCheckpointSchema>;

// ═══════════════════════════════════════════════════════════════════════════════
// ── GitHub ────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export const GitHubConfigSchema = z.object({
  type: z.literal("github"),
  credentials: z.object({
    personalAccessToken: NonEmptyString,
  }),
  repositories: z.array(NonEmptyString).optional(),
});

export const GitHubCheckpointSchema = z.object({
  lastSyncedAt: z.string().datetime().optional(),
  etags: z.record(z.string()).optional(),
});

export type GitHubConfig = z.infer<typeof GitHubConfigSchema>;
export type GitHubCheckpoint = z.infer<typeof GitHubCheckpointSchema>;

// ═══════════════════════════════════════════════════════════════════════════════
// ── GitLab ────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export const GitLabConfigSchema = z.object({
  type: z.literal("gitlab"),
  instanceUrl: z.string().url().default("https://gitlab.com"),
  credentials: z.object({
    personalAccessToken: NonEmptyString,
  }),
  projectIds: z.array(z.number().int().positive()).optional(),
});

export const GitLabCheckpointSchema = z.object({
  lastSyncedAt: z.string().datetime().optional(),
});

export type GitLabConfig = z.infer<typeof GitLabConfigSchema>;
export type GitLabCheckpoint = z.infer<typeof GitLabCheckpointSchema>;

// ═══════════════════════════════════════════════════════════════════════════════
// ── ServiceNow ────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

export const ServiceNowConfigSchema = z.object({
  type: z.literal("servicenow"),
  instanceUrl: z.string().url(),
  credentials: z.object({
    username: NonEmptyString,
    password: NonEmptyString,
  }),
  tables: z.array(NonEmptyString).optional(),
});

export const ServiceNowCheckpointSchema = z.object({
  lastSyncedAt: z.string().datetime().optional(),
});

export type ServiceNowConfig = z.infer<typeof ServiceNowConfigSchema>;
export type ServiceNowCheckpoint = z.infer<typeof ServiceNowCheckpointSchema>;

// ═══════════════════════════════════════════════════════════════════════════════
// ── Notion ────────────────────────────────────────────────────────────────────
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * NotionConfigSchema
 *
 * Notion is cloud-only — no instanceUrl required.
 *
 * credentials.integrationToken must start with "secret_".
 * (enforced here at the schema level and again inside the connector)
 *
 * Sync scope (optional — if omitted, the full workspace is synced):
 *   databaseIds — UUIDs of specific Notion databases to query
 *   pageIds     — UUIDs of specific Notion pages to sync directly
 */
export const NotionConfigSchema = z.object({
  type: z.literal("notion"),

  credentials: z.object({
    integrationToken: z
      .string()
      .trim()
      .startsWith("secret_", {
        message:
          "Notion Integration Token must start with 'secret_'. " +
          "Create one at https://www.notion.so/my-integrations.",
      }),
  }),

  /**
   * Restrict sync to specific Notion databases.
   * Each entry is a Notion database UUID (with or without dashes).
   * If omitted, all pages accessible to the integration are synced.
   */
  databaseIds: z
    .array(NonEmptyString)
    .optional()
    .describe("Notion database UUIDs to sync (optional)"),

  /**
   * Sync a specific list of Notion page UUIDs.
   * Takes precedence over databaseIds and workspace-wide search.
   */
  pageIds: z
    .array(NonEmptyString)
    .optional()
    .describe("Specific Notion page UUIDs to sync (optional)"),
});

/**
 * NotionCheckpointSchema
 *
 * Written back after every successful sync and passed into the next run.
 * The connector uses lastSyncedAt to skip pages that have not been
 * modified since the previous sync (incremental sync).
 */
export const NotionCheckpointSchema = z.object({
  /** ISO 8601 timestamp of when the last sync completed */
  lastSyncedAt: z.string().datetime().optional(),
});

export type NotionConfig = z.infer<typeof NotionConfigSchema>;
export type NotionCheckpoint = z.infer<typeof NotionCheckpointSchema>;

// ═══════════════════════════════════════════════════════════════════════════════
// Discriminated unions — add every connector here
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * AnyConnectorConfig
 *
 * The discriminant field is `type`. The API handler can call
 * AnyConnectorConfigSchema.parse(body) and receive a fully typed union.
 */
export const AnyConnectorConfigSchema = z.discriminatedUnion("type", [
  JiraConfigSchema,
  ConfluenceConfigSchema,
  GitHubConfigSchema,
  GitLabConfigSchema,
  ServiceNowConfigSchema,
  NotionConfigSchema,   // ← Notion registered here
]);

export type AnyConnectorConfig = z.infer<typeof AnyConnectorConfigSchema>;

/**
 * ConnectorType
 *
 * String-literal union of all valid connector type values.
 * Useful for switch/case exhaustiveness checks.
 */
export type ConnectorType = AnyConnectorConfig["type"];
