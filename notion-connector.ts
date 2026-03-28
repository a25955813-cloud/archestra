/**
 * NotionConnector
 *
 * Syncs pages and databases from a Notion workspace using the official
 * Notion REST API v1 — no third-party SDK dependency.
 *
 * Sync modes (evaluated in priority order):
 *  1. Explicit pageIds list
 *  2. databaseIds list → queries each database and collects page IDs
 *  3. Full-workspace search via POST /v1/search
 *
 * Incremental sync: pages whose last_edited_time ≤ checkpoint.lastSyncedAt
 * are skipped automatically.
 *
 * Blocks are fetched recursively up to MAX_BLOCK_DEPTH levels and converted
 * to clean Markdown suitable for RAG ingestion.
 */

import type {
  KnowledgeConnector,
  SyncResult,
  SyncedDocument,
  NotionConfig,
  NotionCheckpoint,
} from "../../../types/knowledge-connector";

// ─── Constants ────────────────────────────────────────────────────────────────

const NOTION_API_BASE = "https://api.notion.com/v1";
const NOTION_VERSION = "2022-06-28";
const MAX_BLOCK_DEPTH = 3;
const MAX_RETRIES = 5;
const BASE_BACKOFF_MS = 2_000;

// ─── Notion API shapes ────────────────────────────────────────────────────────

type RichTextItem = {
  plain_text: string;
  annotations?: Record<string, boolean>;
};

interface NotionPage {
  id: string;
  url: string;
  last_edited_time: string; // ISO 8601
  properties: Record<string, unknown>;
}

interface NotionBlock {
  id: string;
  type: string;
  has_children: boolean;
  [blockTypeKey: string]: unknown; // data under block.type key
  _children?: NotionBlock[];       // populated locally
}

interface PaginatedList<T> {
  results: T[];
  has_more: boolean;
  next_cursor: string | null;
}

// ─── Connector ────────────────────────────────────────────────────────────────

export class NotionConnector implements KnowledgeConnector {
  constructor(private readonly config: NotionConfig) {}

  // ── Public interface ──────────────────────────────────────────────────────

  async validateConfig(): Promise<void> {
    const token = this.config.credentials?.integrationToken ?? "";
    if (!token.startsWith("secret_")) {
      throw new Error(
        "Notion Integration Token must start with 'secret_'. " +
          "Create one at https://www.notion.so/my-integrations."
      );
    }
  }

  async testConnection(): Promise<{ success: boolean; message: string }> {
    try {
      await this.get<unknown>("/users/me");
      return { success: true, message: "Successfully connected to Notion." };
    } catch (err) {
      return {
        success: false,
        message: `Could not reach Notion API: ${(err as Error).message}`,
      };
    }
  }

  async sync(checkpoint?: NotionCheckpoint): Promise<SyncResult> {
    const lastSyncedAt = checkpoint?.lastSyncedAt ?? null;
    const documents: SyncedDocument[] = [];
    const errors: string[] = [];

    const pageIds = await this.resolvePageIds();

    for (const pageId of pageIds) {
      try {
        const page = await this.get<NotionPage>(`/pages/${pageId}`);

        // Skip pages untouched since the last checkpoint
        if (
          lastSyncedAt &&
          new Date(page.last_edited_time) <= new Date(lastSyncedAt)
        ) {
          continue;
        }

        const title = this.extractTitle(page);
        const blocks = await this.fetchBlocksRecursively(pageId, 0);
        const content = this.renderMarkdown(blocks);

        documents.push({
          id: pageId,
          title,
          content,
          url: page.url,
          updatedAt: page.last_edited_time,
          metadata: { source: "notion", pageId },
        });
      } catch (err) {
        const msg = `[page ${pageId}] ${(err as Error).message}`;
        console.error("[NotionConnector]", msg);
        errors.push(msg);
      }
    }

    return {
      documents,
      errors,
      checkpoint: { lastSyncedAt: new Date().toISOString() },
    };
  }

  // ── Page-ID resolution ────────────────────────────────────────────────────

  private async resolvePageIds(): Promise<string[]> {
    if (this.config.pageIds?.length) {
      return this.config.pageIds;
    }
    if (this.config.databaseIds?.length) {
      return this.fetchPagesFromDatabases(this.config.databaseIds);
    }
    return this.searchAllPages();
  }

  /** POST /v1/search — returns all page IDs accessible to the integration */
  private async searchAllPages(): Promise<string[]> {
    return this.paginate<{ id: string }>(
      "/search",
      { filter: { value: "page", property: "object" } },
      "POST"
    ).then((items) => items.map((p) => p.id));
  }

  /** POST /v1/databases/:id/query — returns page IDs inside each database */
  private async fetchPagesFromDatabases(ids: string[]): Promise<string[]> {
    const results: string[] = [];
    for (const dbId of ids) {
      const pages = await this.paginate<{ id: string }>(
        `/databases/${dbId}/query`,
        {},
        "POST"
      );
      results.push(...pages.map((p) => p.id));
    }
    return results;
  }

  // ── Block fetching ────────────────────────────────────────────────────────

  private async fetchBlocksRecursively(
    blockId: string,
    depth: number
  ): Promise<NotionBlock[]> {
    if (depth >= MAX_BLOCK_DEPTH) return [];

    const blocks = await this.paginate<NotionBlock>(
      `/blocks/${blockId}/children`,
      {},
      "GET"
    );

    for (const block of blocks) {
      if (block.has_children) {
        block._children = await this.fetchBlocksRecursively(block.id, depth + 1);
      }
    }

    return blocks;
  }

  // ── Markdown rendering ────────────────────────────────────────────────────

  private renderMarkdown(blocks: NotionBlock[]): string {
    return blocks
      .map((b) => this.blockToMarkdown(b))
      .filter(Boolean)
      .join("\n\n");
  }

  private blockToMarkdown(block: NotionBlock, indent = 0): string {
    const pad = "  ".repeat(indent);
    const data = block[block.type] as Record<string, unknown> | undefined;

    /** Extract plain text from a rich_text array. */
    const rich = (field = "rich_text"): string =>
      ((data?.[field] as RichTextItem[]) ?? [])
        .map((t) => t.plain_text)
        .join("");

    const childMd = block._children?.length
      ? "\n" +
        block._children
          .map((c) => this.blockToMarkdown(c, indent + 1))
          .filter(Boolean)
          .join("\n")
      : "";

    switch (block.type) {
      // ── Headings
      case "heading_1": return `${pad}# ${rich()}`;
      case "heading_2": return `${pad}## ${rich()}`;
      case "heading_3": return `${pad}### ${rich()}`;

      // ── Text
      case "paragraph": {
        const t = rich();
        return t ? `${pad}${t}${childMd}` : childMd;
      }

      // ── Lists
      case "bulleted_list_item": return `${pad}- ${rich()}${childMd}`;
      case "numbered_list_item": return `${pad}1. ${rich()}${childMd}`;
      case "to_do": {
        const box = data?.checked ? "[x]" : "[ ]";
        return `${pad}- ${box} ${rich()}${childMd}`;
      }

      // ── Callouts / quotes
      case "quote":   return `${pad}> ${rich()}${childMd}`;
      case "callout": {
        const icon = (data?.icon as { emoji?: string })?.emoji ?? "💡";
        return `${pad}> ${icon} **${rich()}**${childMd}`;
      }

      // ── Code
      case "code": {
        const lang = (data?.language as string) ?? "";
        return `${pad}\`\`\`${lang}\n${rich()}\n${pad}\`\`\``;
      }
      case "equation":
        return `${pad}$$${data?.expression as string ?? ""}$$`;

      // ── Structure
      case "divider":           return `${pad}---`;
      case "toggle":            return `${pad}**${rich()}**${childMd}`;
      case "column_list":
      case "column":
      case "synced_block":
      case "template":          return childMd;
      case "table_of_contents": return "";

      // ── Media / links
      case "image": {
        const src =
          (data?.external as { url?: string })?.url ??
          (data?.file     as { url?: string })?.url ?? "";
        const cap = ((data?.caption as RichTextItem[]) ?? [])
          .map((t) => t.plain_text)
          .join("");
        return src ? `${pad}![${cap}](${src})` : "";
      }
      case "video":
      case "file":
      case "pdf": {
        const url =
          (data?.external as { url?: string })?.url ??
          (data?.file     as { url?: string })?.url ?? "";
        return url ? `${pad}[Attachment](${url})` : "";
      }
      case "bookmark":
      case "link_preview":
      case "embed": {
        const url = data?.url as string ?? "";
        return url ? `${pad}[${url}](${url})` : "";
      }

      // ── Tables
      case "table": {
        if (!block._children?.length) return "";
        const rows = block._children.map((row) => {
          const rowData = row[row.type] as Record<string, unknown> | undefined;
          const cells = (rowData?.cells as RichTextItem[][]) ?? [];
          return `| ${cells.map((c) => c.map((t) => t.plain_text).join("")).join(" | ")} |`;
        });
        if (rows.length > 1) {
          const colCount =
            ((block._children[0][block._children[0].type] as Record<string, unknown>)
              ?.cells as unknown[])?.length ?? 1;
          rows.splice(1, 0, `| ${Array<string>(colCount).fill("---").join(" | ")} |`);
        }
        return rows.join("\n");
      }

      default:
        return childMd;
    }
  }

  // ── Metadata helpers ──────────────────────────────────────────────────────

  private extractTitle(page: NotionPage): string {
    for (const key of ["title", "Title", "Name", "name"]) {
      const prop = page.properties[key] as { title?: RichTextItem[] } | undefined;
      const text = prop?.title?.map((t) => t.plain_text).join("").trim();
      if (text) return text;
    }
    return page.id;
  }

  // ── HTTP helpers ──────────────────────────────────────────────────────────

  /** Automatically paginates through all pages of a Notion list endpoint. */
  private async paginate<T>(
    path: string,
    body: Record<string, unknown>,
    method: "GET" | "POST"
  ): Promise<T[]> {
    const items: T[] = [];
    let cursor: string | undefined;

    do {
      const payload = cursor ? { ...body, start_cursor: cursor } : body;
      const res = await this.request<PaginatedList<T>>(path, method, payload);
      items.push(...res.results);
      cursor = res.has_more && res.next_cursor ? res.next_cursor : undefined;
    } while (cursor);

    return items;
  }

  private get<T>(path: string): Promise<T> {
    return this.request<T>(path, "GET", {});
  }

  /**
   * Core fetch wrapper with:
   *  - Notion auth headers
   *  - Exponential back-off on 429 (rate limit)
   *  - Structured error messages
   */
  private async request<T>(
    path: string,
    method: "GET" | "POST",
    body: Record<string, unknown>
  ): Promise<T> {
    const url = `${NOTION_API_BASE}${path}`;
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.config.credentials.integrationToken}`,
      "Notion-Version": NOTION_VERSION,
      "Content-Type": "application/json",
    };

    for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
      const res = await fetch(url, {
        method,
        headers,
        ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
      });

      if (res.status === 429) {
        const retryAfter =
          Number(res.headers.get("Retry-After") ?? 0) * 1_000 ||
          BASE_BACKOFF_MS * Math.pow(2, attempt);
        console.warn(
          `[NotionConnector] rate-limited on ${path}. ` +
            `Retry ${attempt + 1}/${MAX_RETRIES} in ${retryAfter}ms…`
        );
        await sleep(retryAfter);
        continue;
      }

      if (!res.ok) {
        let detail = "";
        try {
          detail = ((await res.json()) as { message?: string }).message ?? "";
        } catch {
          detail = await res.text();
        }
        throw new Error(`HTTP ${res.status} on ${method} ${path}: ${detail}`);
      }

      return res.json() as Promise<T>;
    }

    throw new Error(
      `[NotionConnector] Exceeded ${MAX_RETRIES} retries for ${method} ${path}`
    );
  }
}

// ─── Utilities ────────────────────────────────────────────────────────────────

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));
