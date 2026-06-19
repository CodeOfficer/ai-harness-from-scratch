/**
 * Demo 01 — the core loop + dynamic tool calling.
 *
 * The smallest possible end-to-end run. Watch the trace:
 *
 *   1. harness sends the system prompt + user question + tool schemas
 *   2. mock "decides" to call get_weather (a scripted tool_use)
 *   3. harness runs the real handler and feeds the result back
 *   4. mock now "sees" the result and answers in plain text
 *
 * The model never runs code — it only ever asks. The harness does the running.
 *
 * Run with:  npm run demo:01
 */

import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { MockLLM, callTools, endTurn } from "../src/llm/mock";

const registry = new ToolRegistry();

// A single real tool. Its handler is ordinary code — the harness runs it.
registry.register({
  name: "get_weather",
  description: "Get the current weather for a city.",
  input_schema: {
    type: "object",
    properties: { city: { type: "string" } },
    required: ["city"],
  },
  handler: (input) => {
    const city = String(input.city ?? "unknown");
    return `18°C and sunny in ${city}.`;
  },
});

// The scripted "brain": call the tool, then (seeing the result) answer.
const scenario = new MockLLM([
  callTools(toolUse("call_1", "get_weather", { city: "Lisbon" })),
  endTurn("It's 18°C and sunny in Lisbon — a great day to be outside."),
]);

const trace = new Trace();
trace.banner("Demo 01 — core loop + tool calling");

await runLoop({
  llm: scenario,
  registry,
  system: "You are a helpful assistant. Use tools when they help.",
  user: "What's the weather in Lisbon?",
  trace,
});
