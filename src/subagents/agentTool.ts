/**
 * The built-in `Agent` tool — spawns a subagent and returns its result.
 *
 * The model calls Agent(task: "..."); the handler builds a fresh sub-loop for
 * that task, runs it to completion, and returns ONLY its final answer as the
 * tool_result. Mirrors Claude Code's Agent tool.
 *
 * `buildSubAgent` is how a scenario wires up what the child can do (its tools
 * and scripted brain) for a given task. In a real harness this would hand the
 * child the same model plus a task-appropriate toolset.
 */

import type { Tool } from "../core/types";
import type { Trace } from "../core/trace";
import { runSubLoop, type SubAgentConfig } from "./spawn";

export function makeAgentTool(
  parentTrace: Trace,
  buildSubAgent: (task: string) => SubAgentConfig,
): Tool {
  return {
    name: "Agent",
    description:
      "Delegate a self-contained task to a subagent. It works in its own context and returns only a final summary.",
    input_schema: {
      type: "object",
      properties: { task: { type: "string", description: "The task to delegate." } },
      required: ["task"],
    },
    handler: async (input) => {
      const task = String(input.task ?? "");
      const config = buildSubAgent(task);
      return await runSubLoop(config, parentTrace);
    },
  };
}
