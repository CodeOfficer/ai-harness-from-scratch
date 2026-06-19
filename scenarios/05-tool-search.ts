/**
 * Demo 05 — tool search / deferred tool loading.
 *
 * The registry starts with ONE tool: ToolSearch. The four "real" tools
 * (Slack, calendar, PR, database) are dormant in the catalog — the model can't
 * see or call them yet.
 *
 * Watch the "tools available" count in the trace:
 *   - turn 1: only `ToolSearch` is available
 *   - model calls ToolSearch(query: "send slack message")
 *   - the matching tool is registered at runtime
 *   - turn 2: `send_slack_message` is NOW in the tool list and gets called
 *
 * This is how a harness can offer hundreds of tools without paying for hundreds
 * of schemas on every request.
 *
 * Run with:  npm run demo:05
 */

import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { MockLLM, callTools, endTurn } from "../src/llm/mock";
import { makeToolSearchTool } from "../src/deferred/toolSearchTool";

const registry = new ToolRegistry();
registry.register(makeToolSearchTool(registry)); // the only tool to start

const scenario = new MockLLM([
  // Can't send Slack yet — must find the tool first.
  callTools(toolUse("t1", "ToolSearch", { query: "send slack message" })),
  // Now send_slack_message is registered and callable.
  callTools(toolUse("t2", "send_slack_message", { channel: "#general", text: "Deploy finished ✅" })),
  endTurn("Found the Slack tool, loaded it, and posted to #general."),
]);

const trace = new Trace();
trace.banner("Demo 05 — tool search / deferred loading");

await runLoop({
  llm: scenario,
  registry,
  system: "You are an ops assistant. Most tools are loaded on demand — use ToolSearch to find them.",
  user: "Post 'Deploy finished ✅' to the #general Slack channel.",
  trace,
});
