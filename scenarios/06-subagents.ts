/**
 * Demo 06 — subagents / sub-loops.
 *
 * The parent agent delegates a research task to a subagent via the `Agent`
 * tool. The subagent runs its OWN loop (indented in the trace), calls its own
 * web_search tool a couple of times, and returns a single summary string. The
 * parent receives only that string — none of the subagent's tool chatter.
 *
 * Watch the indentation: the nested block is a completely separate transcript.
 * The parent's context stays tiny (one tool_result) no matter how much work the
 * child did.
 *
 * Run with:  npm run demo:06
 */

import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { MockLLM, callTools, endTurn } from "../src/llm/mock";
import { makeAgentTool } from "../src/subagents/agentTool";
import type { SubAgentConfig } from "../src/subagents/spawn";

const trace = new Trace();

// How to build a research subagent for a given task: its own tools + brain.
function buildResearcher(task: string): SubAgentConfig {
  const subRegistry = new ToolRegistry();
  subRegistry.register({
    name: "web_search",
    description: "Search the web.",
    input_schema: { type: "object", properties: { q: { type: "string" } }, required: ["q"] },
    handler: (input) => `Top result for "${input.q}": harnesses are thin agentic loops.`,
  });

  // The child does two searches, then summarizes — all in its own context.
  const subLlm = new MockLLM([
    callTools(toolUse("w1", "web_search", { q: "what is an ai harness" })),
    callTools(toolUse("w2", "web_search", { q: "ai harness vs framework" })),
    endTurn("Summary: an AI harness is a thin agentic loop that wires tools, skills, and context around a model."),
  ]);

  return {
    llm: subLlm,
    registry: subRegistry,
    system: "You are a focused research subagent. Search, then return one tight summary.",
    user: task,
  };
}

const registry = new ToolRegistry();
registry.register(makeAgentTool(trace, buildResearcher));

// The parent delegates, then answers using only the returned summary.
const parentLlm = new MockLLM([
  callTools(toolUse("a1", "Agent", { task: "Research what an AI harness is and report back." })),
  endTurn("Based on my researcher's findings: an AI harness is a thin agentic loop around a model — that's the whole idea."),
]);

trace.banner("Demo 06 — subagents / sub-loops");

await runLoop({
  llm: parentLlm,
  registry,
  system: "You are a manager. Delegate research to subagents via the Agent tool.",
  user: "Find out what an AI harness is and explain it to me.",
  trace,
});
