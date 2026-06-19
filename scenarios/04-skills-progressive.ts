/**
 * Demo 04 — progressive disclosure of skills.
 *
 * The system prompt advertises skills as just name + one-line description (cheap
 * — always in context). The full instructions for a skill are NOT loaded until
 * the model calls the `Skill` tool.
 *
 * Watch the trace:
 *   1. system prompt lists "summarize" and "translate" by description only
 *   2. model calls Skill(name: "summarize")
 *   3. the tool_result contains the FULL summarize instructions (read from
 *      summarize.md on demand) — this is the "disclosure" moment
 *   4. model now follows those instructions to produce the answer
 *
 * Note "translate" is never loaded — you only pay for what you use.
 *
 * Run with:  npm run demo:04
 */

import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

import { runLoop } from "../src/core/loop";
import { ToolRegistry } from "../src/core/registry";
import { Trace } from "../src/core/trace";
import { toolUse } from "../src/core/types";
import { MockLLM, callTools, endTurn } from "../src/llm/mock";
import { SkillLibrary } from "../src/skills/loader";
import { makeSkillTool } from "../src/skills/skillTool";

const here = dirname(fileURLToPath(import.meta.url));
const library = new SkillLibrary(join(here, "../src/skills/skills"));

const registry = new ToolRegistry();
registry.register(makeSkillTool(library));

const scenario = new MockLLM([
  // The model knows summarize EXISTS (from the system prompt) but must load it.
  callTools(toolUse("s1", "Skill", { name: "summarize" })),
  // Having read the body, it produces a summary that follows those rules.
  endTurn(
    "• Harnesses are a small agentic loop\n• Features layer on as tools\n• The model only asks; the harness runs\nBottom line: it's plumbing all the way down.",
  ),
]);

const trace = new Trace();
trace.banner("Demo 04 — progressive disclosure of skills");
trace.info(`skills discovered (frontmatter only): ${library.list().map((s) => s.name).join(", ")}`);

await runLoop({
  llm: scenario,
  registry,
  // The skill list is injected as cheap name+description lines.
  system: `You are a helpful assistant.\n\n${library.systemPromptSection()}`,
  user: "Summarize this article about AI harnesses for me.",
  trace,
});
