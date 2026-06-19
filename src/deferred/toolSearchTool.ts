/**
 * The built-in `ToolSearch` tool — performs deferred tool loading.
 *
 * The model calls it with a query; the handler finds matching catalog tools,
 * REGISTERS them into the live registry, and returns their schemas as the
 * tool_result. From the next turn on, those tools appear in the request's tool
 * list and are callable — the registry grew at runtime.
 */

import type { Tool } from "../core/types";
import type { ToolRegistry } from "../core/registry";
import { searchCatalog } from "./catalog";

export function makeToolSearchTool(registry: ToolRegistry): Tool {
  return {
    name: "ToolSearch",
    description:
      "Find tools by keyword and load them so they become callable. Use this before calling a tool that isn't already available.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "Keywords describing the tool you need." } },
      required: ["query"],
    },
    handler: (input) => {
      const matches = searchCatalog(String(input.query ?? ""));
      if (matches.length === 0) return "No matching tools found.";

      // The disclosure: register matches so future turns can call them.
      for (const tool of matches) registry.register(tool);

      const lines = matches.map(
        (t) => `- ${t.name}(${Object.keys((t.input_schema as any).properties ?? {}).join(", ")}): ${t.description}`,
      );
      return `Loaded ${matches.length} tool(s), now callable:\n${lines.join("\n")}`;
    },
  };
}
