/**
 * Demo 08 — skill script execution (the deepest async seam).
 *
 * The `wordcount` skill bundles an executable script (wordcount.mjs). This run
 * combines progressive disclosure with async execution:
 *
 *   1. system prompt lists `wordcount` by description only
 *   2. model calls Skill(name: "wordcount") → full instructions disclosed
 *   3. following those instructions, model calls run_skill_script(skill:
 *      "wordcount", input: { text }) → the harness dynamically imports and
 *      runs the bundled script ASYNCHRONOUSLY
 *   4. model reports the script's result
 *
 * Both the skill-body read (Skill tool) and the script run (run_skill_script)
 * are async — proving the tool-execution path supports real I/O end to end.
 *
 * Run with:  npm run demo:08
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
import { makeSkillScriptTool } from "../src/skills/skillScriptTool";

const here = dirname(fileURLToPath(import.meta.url));
const library = new SkillLibrary(join(here, "../src/skills/skills"));

const registry = new ToolRegistry();
registry.register(makeSkillTool(library));
registry.register(makeSkillScriptTool(library));

const TEXT = "the quick brown fox jumps over the lazy dog";

const scenario = new MockLLM([
  callTools(toolUse("k1", "Skill", { name: "wordcount" })),
  callTools(toolUse("k2", "run_skill_script", { skill: "wordcount", input: { text: TEXT } })),
  endTurn('The wordcount script reports 9 words and 43 characters for that sentence.'),
]);

const trace = new Trace();
trace.banner("Demo 08 — skill script execution");
trace.info(`wordcount declares a bundled script: ${library.scriptPath("wordcount") ? "yes" : "no"}`);

await runLoop({
  llm: scenario,
  registry,
  system: `You are a text assistant.\n\n${library.systemPromptSection()}`,
  user: `How many words are in: "${TEXT}"?`,
  trace,
});
