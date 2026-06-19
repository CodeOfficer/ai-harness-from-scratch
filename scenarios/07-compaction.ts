/**
 * Demo 07 — context-window management / compaction.
 *
 * A tool returns a big blob of text. The model reads several chunks across
 * turns, so the transcript balloons. A compactor (token budget) runs at the
 * start of each turn; once the estimate exceeds the budget it summarizes the
 * older messages into one synthetic message and keeps only recent turns.
 *
 * Watch for:
 *   - the message count climbing turn over turn
 *   - a "compaction: N msgs (~X tok) → M msgs (~Y tok)" line when it triggers
 *   - the message count DROPPING right after, then the run continuing normally
 *
 * Run with:  npm run demo:07
 */

import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { MockLLM, callTools, endTurn } from "../src/llm/mock";
import { makeCompactor } from "../src/context/compaction";

const registry = new ToolRegistry();

// Each chunk is a big blob — reading a few of them blows past a small budget.
const BLOB = "lorem ipsum dolor sit amet ".repeat(40); // ~1080 chars ≈ 270 tokens
registry.register({
  name: "read_chunk",
  description: "Read a large chunk of a log file.",
  input_schema: { type: "object", properties: { n: { type: "number" } }, required: ["n"] },
  handler: (input) => `chunk #${input.n}: ${BLOB}`,
});

// Read four chunks across four turns, then answer.
const scenario = new MockLLM([
  callTools(toolUse("r1", "read_chunk", { n: 1 })),
  callTools(toolUse("r2", "read_chunk", { n: 2 })),
  callTools(toolUse("r3", "read_chunk", { n: 3 })),
  callTools(toolUse("r4", "read_chunk", { n: 4 })),
  endTurn("Read four log chunks; nothing alarming in them."),
]);

const trace = new Trace();
trace.banner("Demo 07 — context compaction");

await runLoop({
  llm: scenario,
  registry,
  system: "You are a log analyst. Read the chunks and report anything alarming.",
  user: "Scan the log file for errors.",
  trace,
  // Small budget so compaction triggers after a couple of chunks.
  compactor: makeCompactor({ budgetTokens: 400, keepRecent: 3 }),
});
