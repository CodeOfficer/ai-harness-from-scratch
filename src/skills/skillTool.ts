/**
 * The built-in `Skill` tool — the mechanism that performs the disclosure.
 *
 * This mirrors the real `Skill` tool in Claude Code: the model calls it with a
 * skill name, and the tool_result is the skill's full body. That body is now in
 * the transcript, so the model can follow the instructions on the next turn.
 *
 * The tool is just a normal registry tool whose handler happens to read a file.
 */

import type { Tool } from "../core/types";
import type { SkillLibrary } from "./loader";

export function makeSkillTool(library: SkillLibrary): Tool {
  return {
    name: "Skill",
    description:
      "Load a skill's full instructions by name. Call this before using a skill listed in the system prompt.",
    input_schema: {
      type: "object",
      properties: { name: { type: "string", description: "The skill's name." } },
      required: ["name"],
    },
    handler: async (input) => {
      const name = String(input.name ?? "");
      if (!library.has(name)) {
        return `No skill named "${name}". Available: ${library.list().map((s) => s.name).join(", ")}.`;
      }
      // The disclosure: the full body enters context now, on demand.
      // (await: reading the body is async I/O.)
      return `--- skill: ${name} ---\n${await library.body(name)}`;
    },
  };
}
