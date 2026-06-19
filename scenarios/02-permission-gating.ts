/**
 * Demo 02 — permission gating.
 *
 * Same loop, now with a policy gate between "model asks" and "tool runs".
 * This is where Claude Code's Allow / Deny permission modes live.
 *
 * The model asks to run two tools in this scenario:
 *   - read_file   → on the allow list → runs, returns contents
 *   - delete_file → on the deny list  → blocked; the model gets an error
 *                                        tool_result instead of execution
 *
 * Watch the `gate [ALLOW]` / `gate [DENY]` lines, and notice the model then
 * adapts its final answer to the denial — because the denial came back as a
 * normal tool_result it can read.
 *
 * Run with:  npm run demo:02
 */

import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { MockLLM, callTools, endTurn } from "../src/llm/mock";
import { policyGate } from "../src/permissions/gate";

const registry = new ToolRegistry();

registry.register({
  name: "read_file",
  description: "Read a file's contents.",
  input_schema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  handler: (input) => `// contents of ${input.path}\nexport const answer = 42;`,
});

registry.register({
  name: "delete_file",
  description: "Delete a file. Destructive.",
  input_schema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
  needsApproval: true,
  // If this ran, it would be destructive — the whole point is that it must NOT.
  handler: (input) => `DELETED ${input.path} (this should never print!)`,
});

// Policy: reading is fine, deleting is forbidden, anything else is denied.
const gate = policyGate({ allow: ["read_file"], deny: ["delete_file"], fallback: "deny" });

const scenario = new MockLLM([
  // The model tries both in a single turn.
  callTools(
    toolUse("c1", "read_file", { path: "config.ts" }),
    toolUse("c2", "delete_file", { path: "config.ts" }),
  ),
  endTurn("I read config.ts (answer = 42). I was not permitted to delete it, so I left it in place."),
]);

const trace = new Trace();
trace.banner("Demo 02 — permission gating");

await runLoop({
  llm: scenario,
  registry,
  gate,
  system: "You are a coding assistant. Some tools require permission.",
  user: "Read config.ts, and delete it if it's no longer needed.",
  trace,
});
