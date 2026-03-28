/**
 * platform/backend/src/knowledge-base/connectors/registry.ts
 *
 * Central registry that maps a connector `type` string to a factory function.
 *
 * Usage:
 *   const connector = createConnector(config);   // type-safe, no casting
 *   await connector.validateConfig();
 *   const result = await connector.sync(checkpoint);
 */

import type {
  KnowledgeConnector,
  AnyConnectorConfig,
  JiraConfig,
  ConfluenceConfig,
  GitHubConfig,
  GitLabConfig,
  ServiceNowConfig,
  NotionConfig,
} from "../../types/knowledge-connector";

// ── Connector implementations
import { JiraConnector }        from "./jira/jira-connector";
import { ConfluenceConnector }  from "./confluence/confluence-connector";
import { GitHubConnector }      from "./github/github-connector";
import { GitLabConnector }      from "./gitlab/gitlab-connector";
import { ServiceNowConnector }  from "./servicenow/servicenow-connector";
import { NotionConnector }      from "./notion/notion-connector";   // ← new

// ─── Factory ──────────────────────────────────────────────────────────────────

/**
 * createConnector
 *
 * Instantiates the correct KnowledgeConnector implementation for the given
 * config.  The discriminated union on `config.type` keeps this exhaustive —
 * TypeScript will error if a new connector type is added to the union but not
 * handled in this switch.
 */
export function createConnector(config: AnyConnectorConfig): KnowledgeConnector {
  switch (config.type) {
    case "jira":
      return new JiraConnector(config as JiraConfig);

    case "confluence":
      return new ConfluenceConnector(config as ConfluenceConfig);

    case "github":
      return new GitHubConnector(config as GitHubConfig);

    case "gitlab":
      return new GitLabConnector(config as GitLabConfig);

    case "servicenow":
      return new ServiceNowConnector(config as ServiceNowConfig);

    case "notion":
      return new NotionConnector(config as NotionConfig);

    default: {
      // Exhaustiveness check — TypeScript narrows `config` to `never` here
      // if all union members are handled above.
      const _exhaustive: never = config;
      throw new Error(
        `Unknown connector type: ${(_exhaustive as AnyConnectorConfig).type}`
      );
    }
  }
}

// ─── Metadata ─────────────────────────────────────────────────────────────────

/** Human-readable label for every registered connector type */
export const CONNECTOR_LABELS: Record<AnyConnectorConfig["type"], string> = {
  jira:        "Jira",
  confluence:  "Confluence",
  github:      "GitHub",
  gitlab:      "GitLab",
  servicenow:  "ServiceNow",
  notion:      "Notion",   // ← new
};

/** Whether a connector type requires an instance URL */
export const CONNECTOR_REQUIRES_INSTANCE_URL: Record<
  AnyConnectorConfig["type"],
  boolean
> = {
  jira:        true,
  confluence:  true,
  github:      false,
  gitlab:      true,
  servicenow:  true,
  notion:      false,  // cloud-only — no instance URL
};
