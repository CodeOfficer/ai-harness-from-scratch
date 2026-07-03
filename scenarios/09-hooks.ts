/**
 * Demo 09 — hooks.
 *
 * Same loop, now with user-programmable hooks at four lifecycle events. Every
 * kind of hook power appears once:
 *
 *   - SessionStart injects a project convention into the first user message
 *     (watch the first `→ POST` show 1 msg carrying extra context).
 *   - A PreToolUse hook THROWS → `ERROR … (fail-open, continuing)`: a broken
 *     hook never bricks the run, it just loses its vote.
 *   - A PreToolUse hook ALLOWS read_file → the fallback-deny gate is bypassed
 *     entirely (no `gate` line for read_file!).
 *   - An EXTERNAL PreToolUse hook (scenarios/hooks/check-delete.mjs, spawned
 *     as a real child process, event JSON on stdin) exits 2 → delete_file is
 *     DENIED and the stderr reason comes back as a tool_result the model reads.
 *   - A PostToolUse hook appends a lint warning to read_file's result before
 *     the model sees it.
 *   - A Stop hook BLOCKS the model's first attempt to finish ("run the tests
 *     first") — the loop keeps going for one more turn, then may end.
 *
 * Hooks vs. the gate: both intercept before execution, and they coexist on
 * purpose (as in Claude Code) — the gate is *policy* (allow/deny lists), hooks
 * are *programmable* interception whose feedback the model can read and adapt to.
 *
 * Run with:  npm run demo:09
 */

import { fileURLToPath } from "node:url";
import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { HookRegistry } from "../src/hooks/hooks";
import { shellHook } from "../src/hooks/shell";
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
  handler: (input) => `DELETED ${input.path} (this should never print!)`,
});

registry.register({
  name: "run_tests",
  description: "Run the project's test suite.",
  input_schema: { type: "object", properties: {} },
  handler: () => "2 passed, 0 failed",
});

// The gate is deliberately strict: only run_tests is on the allow list, and
// the fallback is deny. read_file only runs because a HOOK allows it.
const gate = policyGate({ allow: ["run_tests"], fallback: "deny" });

const hooks = new HookRegistry();

// 1. SessionStart — inject context before the first model call.
hooks.on("SessionStart", undefined, "project-conventions", () => ({
  additionalContext: "Project convention: never delete files; archive them instead.",
}));

// 2. A broken hook. Registered FIRST so you can see that its crash doesn't
//    block read_file or silence the later allow-reads hook (fail-open).
hooks.on("PreToolUse", "read_file", "flaky-audit", () => {
  throw new Error("audit service unreachable");
});

// 3. An explicit allow — bypasses the fallback-deny gate for reads.
hooks.on("PreToolUse", "read_file", "allow-reads", () => ({
  decision: "allow",
  reason: "reads are always safe",
}));

// 4. The external script, speaking the real wire protocol: JSON on stdin,
//    exit 2 + stderr to deny. Spawned via node so it runs on any platform.
hooks.on(
  "PreToolUse",
  "delete_.*",
  "check-delete.mjs",
  shellHook(process.execPath, [fileURLToPath(new URL("./hooks/check-delete.mjs", import.meta.url))]),
);

// 5. PostToolUse — append a warning to the result the model is about to read.
hooks.on("PostToolUse", "read_file", "lint-warn", () => ({
  additionalContext: "lint: config.ts has an unused export",
}));

// 6. Stop — refuse to finish until the tests have run. The `blocked` flag is
//    our version of Claude Code's stop_hook_active: block once, then let go
//    (maxTurns is the harness-level backstop regardless).
let blocked = false;
hooks.on("Stop", undefined, "require-tests", () => {
  if (blocked) return;
  blocked = true;
  return { decision: "block", reason: "you haven't run the tests yet" };
});

const scenario = new MockLLM([
  // The model tries a read and a delete in one turn.
  callTools(
    toolUse("t1", "read_file", { path: "config.ts" }),
    toolUse("t2", "delete_file", { path: "legacy.ts" }),
  ),
  // It adapts to the hook's denial and tries to finish — the Stop hook objects.
  endTurn("I read config.ts (answer = 42). Deleting legacy.ts was blocked by a hook, so I left it."),
  // Sent back in by the Stop hook's reason, it runs the tests…
  callTools(toolUse("t3", "run_tests", {})),
  // …and this time the Stop hook lets it through.
  endTurn(
    "Done: tests pass (2/2). config.ts read (answer = 42); legacy.ts left in place — " +
      "deletion is forbidden by hook and by project convention.",
  ),
]);

const trace = new Trace();
trace.banner("Demo 09 — hooks");

await runLoop({
  llm: scenario,
  registry,
  gate,
  hooks,
  system: "You are a coding assistant. Hooks may intervene in your work.",
  user: "Clean up the repo: read config.ts, and delete legacy.ts if it's stale.",
  trace,
});
