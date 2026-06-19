/**
 * The deferred tool catalog — tool search / lazy tool loading (Stage 5).
 *
 * Imagine hundreds of available tools. Putting every schema in every request
 * would bloat the context and slow the model down. So most tools start
 * DORMANT: they exist here in the catalog but are NOT in the registry, so the
 * model never sees their schemas.
 *
 * A `ToolSearch` tool lets the model find tools by keyword; the matches are
 * then registered (Stage 1's registry can grow at runtime) and become callable
 * on subsequent turns. This mirrors the ToolSearch mechanism in the live
 * Claude Code session.
 */

import type { Tool } from "../core/types";

/** The dormant pool. Full Tool objects (with handlers) — just not registered. */
export const CATALOG: Tool[] = [
  {
    name: "send_slack_message",
    description: "Send a message to a Slack channel or user.",
    input_schema: {
      type: "object",
      properties: { channel: { type: "string" }, text: { type: "string" } },
      required: ["channel", "text"],
    },
    handler: (input) => `Sent to ${input.channel}: "${input.text}"`,
  },
  {
    name: "create_calendar_event",
    description: "Create an event on the user's calendar.",
    input_schema: {
      type: "object",
      properties: { title: { type: "string" }, when: { type: "string" } },
      required: ["title", "when"],
    },
    handler: (input) => `Created event "${input.title}" at ${input.when}`,
  },
  {
    name: "open_pull_request",
    description: "Open a GitHub pull request.",
    input_schema: {
      type: "object",
      properties: { title: { type: "string" }, branch: { type: "string" } },
      required: ["title", "branch"],
    },
    handler: (input) => `Opened PR "${input.title}" from ${input.branch}`,
  },
  {
    name: "query_database",
    description: "Run a read-only SQL query against the analytics database.",
    input_schema: {
      type: "object",
      properties: { sql: { type: "string" } },
      required: ["sql"],
    },
    handler: (input) => `3 rows for: ${input.sql}`,
  },
];

/**
 * Naive keyword search: rank catalog tools by how many query terms appear in
 * their name or description. A real implementation would use embeddings, but
 * the harness wiring is identical — search returns schemas, harness registers
 * them.
 */
export function searchCatalog(query: string, limit = 3): Tool[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  return CATALOG.map((tool) => {
    const haystack = `${tool.name} ${tool.description}`.toLowerCase();
    const score = terms.reduce((n, term) => n + (haystack.includes(term) ? 1 : 0), 0);
    return { tool, score };
  })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => r.tool);
}
