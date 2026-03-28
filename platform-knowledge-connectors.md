# Platform Knowledge Connectors

Archestra's knowledge-base connectors pull documentation from external systems
and make it available for RAG (Retrieval-Augmented Generation) queries.

---

## Supported connectors

| Connector   | Auth method               | Instance URL required |
|-------------|---------------------------|-----------------------|
| Jira        | Email + API Token         | ✅                    |
| Confluence  | Email + API Token         | ✅                    |
| GitHub      | Personal Access Token     | ❌ (cloud)            |
| GitLab      | Personal Access Token     | ✅ (default: gitlab.com) |
| ServiceNow  | Username + Password       | ✅                    |
| **Notion**  | **Integration Token**     | **❌ (cloud-only)**   |

---

## Notion

### Overview

The Notion connector syncs pages and database entries from a Notion workspace
using the [official Notion REST API v1](https://developers.notion.com/reference).
No third-party SDK is required.

### Prerequisites

1. Go to [notion.so/my-integrations](https://www.notion.so/my-integrations).
2. Create a new **Internal Integration** and copy the **Integration Token**
   (`secret_…`).
3. Open each Notion page (or the root database) you want to sync, click
   **⋯ → Connections → Add connection**, and select your integration.

### Configuration

| Field              | Required | Description |
|--------------------|----------|-------------|
| `integrationToken` | ✅        | Notion Integration Token (`secret_…`) |
| `databaseIds`      | ❌        | Comma-separated Notion database UUIDs. Restricts sync to entries in these databases. |
| `pageIds`          | ❌        | Comma-separated Notion page UUIDs. Syncs only these pages (takes precedence over `databaseIds`). |

If neither `databaseIds` nor `pageIds` is specified, the connector performs a
full-workspace search and syncs **all pages** accessible to the integration.

### Sync modes (priority order)

1. **Explicit pages** — `pageIds` is set → fetches those pages only.
2. **Database-scoped** — `databaseIds` is set → queries each database and
   syncs all its entries.
3. **Full workspace** — neither is set → `POST /v1/search` discovers all
   accessible pages.

### Incremental sync

After each successful sync, the connector records a `lastSyncedAt` timestamp.
On the next run, pages whose `last_edited_time ≤ lastSyncedAt` are skipped,
keeping the sync fast and idempotent.

### Block → Markdown conversion

Block content is fetched recursively up to **3 levels deep** and converted to
clean Markdown:

| Notion block type     | Markdown output                     |
|-----------------------|-------------------------------------|
| `heading_1/2/3`       | `# / ## / ###`                      |
| `paragraph`           | plain text                          |
| `bulleted_list_item`  | `- item`                            |
| `numbered_list_item`  | `1. item`                           |
| `to_do`               | `- [ ] / [x] item`                  |
| `quote`               | `> text`                            |
| `callout`             | `> 💡 **text**`                     |
| `code`                | fenced code block with language tag |
| `equation`            | `$$…$$`                             |
| `divider`             | `---`                               |
| `image`               | `![caption](url)`                   |
| `table`               | GFM table                           |
| `bookmark` / `embed`  | `[url](url)`                        |

### Rate limiting

The connector handles HTTP `429` responses with exponential back-off (up to
5 retries), respecting the `Retry-After` header when present.

### Example config (API payload)

```json
{
  "type": "notion",
  "credentials": {
    "integrationToken": "secret_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
  },
  "databaseIds": ["a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6"],
  "pageIds": []
}
```

---

## Common connector options

All connectors share the following behaviour:

- **Incremental sync** — only documents modified since the last sync are
  re-ingested.
- **Error isolation** — a failure on a single document does not abort the
  entire sync; errors are reported in the sync result.
- **Checkpoint persistence** — the platform stores the checkpoint returned by
  each sync and passes it into the next run automatically.
