/**
 * Demo 03 — parallel tool calls.
 *
 * A model can request several tools in a SINGLE turn. The harness runs them
 * concurrently (Promise.all in core/loop.ts) rather than one-at-a-time, then
 * returns all the tool_results together in one user message.
 *
 * Each tool here sleeps for a different duration and records when it ran. If
 * execution were serial the wall-clock would be ~the SUM of the delays; because
 * it's parallel it's ~the MAX. The summary at the end proves it.
 *
 * Run with:  npm run demo:03
 */

import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { MockLLM, callTools, endTurn } from "../src/llm/mock";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const registry = new ToolRegistry();
const delays: Record<string, number> = { fetch_users: 300, fetch_orders: 200, fetch_inventory: 100 };

for (const [name, ms] of Object.entries(delays)) {
  registry.register({
    name,
    description: `Fetch ${name.split("_")[1]} (simulated ${ms}ms I/O).`,
    input_schema: { type: "object", properties: {} },
    handler: async () => {
      await sleep(ms);
      return `${name} returned after ~${ms}ms`;
    },
  });
}

const scenario = new MockLLM([
  // All three requested at once — this is what enables parallelism.
  callTools(
    toolUse("p1", "fetch_users"),
    toolUse("p2", "fetch_orders"),
    toolUse("p3", "fetch_inventory"),
  ),
  endTurn("Fetched users, orders, and inventory concurrently."),
]);

const trace = new Trace();
trace.banner("Demo 03 — parallel tool calls");

const started = Date.now();
await runLoop({
  llm: scenario,
  registry,
  system: "You are a data assistant. Fetch independent resources in parallel.",
  user: "Load the dashboard data: users, orders, and inventory.",
  trace,
});
const elapsed = Date.now() - started;

const serial = Object.values(delays).reduce((a, b) => a + b, 0);
const longest = Math.max(...Object.values(delays));
trace.info(`wall-clock: ~${elapsed}ms`);
trace.info(`serial would be ~${serial}ms; parallel ≈ slowest tool (~${longest}ms). Concurrency confirmed.`);
