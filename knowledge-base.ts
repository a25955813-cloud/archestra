/**
 * platform/shared/knowledge-base.ts
 *
 * Shared constants used by both frontend and backend packages.
 * Import from here instead of hard-coding strings in components.
 */

// ─── Connector display labels ─────────────────────────────────────────────────

export const CONNECTOR_TYPE_LABELS = {
  jira:        "Jira",
  confluence:  "Confluence",
  github:      "GitHub",
  gitlab:      "GitLab",
  servicenow:  "ServiceNow",
  notion:      "Notion",   // ← new
} as const;

export type ConnectorType = keyof typeof CONNECTOR_TYPE_LABELS;

// ─── Connector categories ─────────────────────────────────────────────────────

export const CONNECTOR_DESCRIPTIONS: Record<ConnectorType, string> = {
  jira:        "Sync issues and project documentation from Jira.",
  confluence:  "Sync pages and spaces from Confluence.",
  github:      "Sync repository content and wikis from GitHub.",
  gitlab:      "Sync repository content and wikis from GitLab.",
  servicenow:  "Sync knowledge articles and records from ServiceNow.",
  notion:      "Sync pages and databases from a Notion workspace.",
};

// ─── Connectors that require an instance/host URL ─────────────────────────────

export const CONNECTOR_REQUIRES_INSTANCE_URL: Record<ConnectorType, boolean> = {
  jira:        true,
  confluence:  true,
  github:      false,
  gitlab:      true,
  servicenow:  true,
  notion:      false,  // Notion is cloud-only
};
