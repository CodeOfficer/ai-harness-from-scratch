/**
 * The built-in `run_skill_script` tool — executes a skill's bundled script.
 *
 * Skills can ship executable scripts, not just instructions. When the model
 * (following a skill's body) calls this tool, the harness dynamically imports
 * the skill's script module and runs its default export. That import + run is
 * genuinely ASYNCHRONOUS — which is exactly why the whole tool-execution path
 * is async-capable.
 *
 * This is the 5th and deepest async seam in the harness (after LLM completion,
 * tool handlers, the permission gate, and the compactor).
 */

import { pathToFileURL } from "node:url";

import type { Tool } from "../core/types";
import type { SkillLibrary } from "./loader";

type ScriptModule = { default: (input: Record<string, unknown>) => Promise<string> | string };

export function makeSkillScriptTool(library: SkillLibrary): Tool {
  return {
    name: "run_skill_script",
    description:
      "Execute a skill's bundled script. Pass the skill name and the input object the script expects.",
    input_schema: {
      type: "object",
      properties: {
        skill: { type: "string", description: "Name of the skill whose script to run." },
        input: { type: "object", description: "Arguments passed to the script." },
      },
      required: ["skill"],
    },
    handler: async (input) => {
      const skill = String(input.skill ?? "");
      const path = library.scriptPath(skill);
      if (!path) return `Skill "${skill}" has no bundled script.`;

      // Dynamic import = async. The script's own work is async too.
      const mod = (await import(pathToFileURL(path).href)) as ScriptModule;
      if (typeof mod.default !== "function") {
        return `Script for "${skill}" has no default export to run.`;
      }
      const scriptInput = (input.input as Record<string, unknown>) ?? {};
      return await mod.default(scriptInput);
    },
  };
}
