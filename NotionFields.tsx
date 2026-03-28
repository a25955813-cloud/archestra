/**
 * platform/frontend/src/components/knowledge-base/connector-fields/NotionFields.tsx
 *
 * Rendered inside the create/edit connector dialog when the user selects "Notion".
 *
 * Fields:
 *  - Integration Token (required)   — secret_…
 *  - Database IDs     (optional)    — comma-separated list
 *  - Page IDs         (optional)    — comma-separated list
 */

import React from "react";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface NotionFieldValues {
  integrationToken: string;
  databaseIds: string;   // raw comma-separated string; split before submitting
  pageIds: string;       // raw comma-separated string; split before submitting
}

interface NotionFieldsProps {
  values: NotionFieldValues;
  onChange: (next: Partial<NotionFieldValues>) => void;
  errors?: Partial<Record<keyof NotionFieldValues, string>>;
  disabled?: boolean;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function NotionFields({
  values,
  onChange,
  errors = {},
  disabled = false,
}: NotionFieldsProps) {
  return (
    <div className="space-y-4">
      {/* Integration Token */}
      <div>
        <label
          htmlFor="notion-token"
          className="block text-sm font-medium text-gray-700"
        >
          Integration Token
          <span className="ml-1 text-red-500" aria-hidden="true">*</span>
        </label>
        <input
          id="notion-token"
          type="password"
          autoComplete="off"
          placeholder="secret_xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx"
          value={values.integrationToken}
          disabled={disabled}
          onChange={(e) => onChange({ integrationToken: e.target.value })}
          className={fieldCx(!!errors.integrationToken)}
        />
        {errors.integrationToken && (
          <p className="mt-1 text-xs text-red-600">{errors.integrationToken}</p>
        )}
        <p className="mt-1 text-xs text-gray-500">
          Create an internal integration at{" "}
          <a
            href="https://www.notion.so/my-integrations"
            target="_blank"
            rel="noopener noreferrer"
            className="underline"
          >
            notion.so/my-integrations
          </a>{" "}
          and share it with the pages you want to sync.
        </p>
      </div>

      {/* Database IDs */}
      <div>
        <label
          htmlFor="notion-db-ids"
          className="block text-sm font-medium text-gray-700"
        >
          Database IDs
          <span className="ml-1 text-gray-400 font-normal">(optional)</span>
        </label>
        <input
          id="notion-db-ids"
          type="text"
          placeholder="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx, yyyyyyyy…"
          value={values.databaseIds}
          disabled={disabled}
          onChange={(e) => onChange({ databaseIds: e.target.value })}
          className={fieldCx(false)}
        />
        <p className="mt-1 text-xs text-gray-500">
          Restrict the sync to specific Notion databases. Comma-separated UUIDs.
          Leave blank to sync all pages accessible to the integration.
        </p>
      </div>

      {/* Page IDs */}
      <div>
        <label
          htmlFor="notion-page-ids"
          className="block text-sm font-medium text-gray-700"
        >
          Page IDs
          <span className="ml-1 text-gray-400 font-normal">(optional)</span>
        </label>
        <input
          id="notion-page-ids"
          type="text"
          placeholder="xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx, yyyyyyyy…"
          value={values.pageIds}
          disabled={disabled}
          onChange={(e) => onChange({ pageIds: e.target.value })}
          className={fieldCx(false)}
        />
        <p className="mt-1 text-xs text-gray-500">
          Sync only the listed pages (takes precedence over Database IDs).
          Comma-separated UUIDs.
        </p>
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Splits a raw comma-separated ID string into a clean string array */
export function parseIdList(raw: string): string[] {
  return raw
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

function fieldCx(hasError: boolean) {
  return [
    "mt-1 block w-full rounded-md border px-3 py-2 text-sm shadow-sm",
    "focus:outline-none focus:ring-2 focus:ring-indigo-500",
    hasError
      ? "border-red-400 focus:ring-red-500"
      : "border-gray-300",
  ].join(" ");
}
