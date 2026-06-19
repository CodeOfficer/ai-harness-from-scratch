/**
 * The agentic loop — the heart of the harness.
 *
 * This is the whole game, and it's small on purpose: send the transcript to
 * the model, and if the model asks to run tools, run them and feed the results
 * back, then ask again. Repeat until the model answers in plain text.
 *
 *   user → [model → tool_use → execute → tool_result] → … → model → text
 *
 * Everything else in this project (skills, tool search, subagents, compaction)
 * is a tool or a wrapper layered around THIS loop. The loop itself never grows.
 */

import type { LLM } from "../llm/types";
import type { PermissionGate } from "../permissions/gate";
import { allowAll } from "../permissions/gate";
import { Trace } from "./trace";
import type { ToolRegistry } from "./registry";
import type { ContentBlock, Message, ToolResultBlock } from "./types";
import { assistantText, toolUses } from "./types";

/** Optional context-management hook (Stage 7). Returns the messages to use.
 *  Sync OR async: our deterministic compactor is sync, but real compaction
 *  awaits an LLM call to write the summary — so the loop awaits this. */
export interface Compactor {
  maybeCompact(messages: Message[], trace: Trace): Message[] | Promise<Message[]>;
}

export interface RunOptions {
  llm: LLM;
  registry: ToolRegistry;
  system: string;
  /** The opening user message. */
  user: string;
  gate?: PermissionGate;
  trace?: Trace;
  compactor?: Compactor;
  /** Safety cap so a misbehaving script can't loop forever. */
  maxTurns?: number;
}

export async function runLoop(opts: RunOptions): Promise<string> {
  const { llm, registry, system, user } = opts;
  const gate = opts.gate ?? allowAll;
  const trace = opts.trace ?? new Trace();
  const maxTurns = opts.maxTurns ?? 12;

  let messages: Message[] = [{ role: "user", content: user }];

  for (let turn = 0; turn < maxTurns; turn++) {
    // (Stage 7) Give the compactor a chance to shrink history before sending.
    // Awaited because a real compactor summarizes via an async LLM call.
    if (opts.compactor) messages = await opts.compactor.maybeCompact(messages, trace);

    trace.send(system, messages, registry.schemas());
    const assistant = await llm.complete({ system, messages, tools: registry.schemas() });
    messages.push(assistant);
    trace.assistant(assistant);

    const requested = toolUses(assistant);
    if (requested.length === 0) {
      const answer = assistantText(assistant);
      trace.final(answer);
      return answer;
    }

    // (Stage 3) Multiple tool_use blocks in one turn run concurrently. Each
    // first passes the permission gate (Stage 2).
    const resultBlocks: ToolResultBlock[] = await Promise.all(
      requested.map(async (tu): Promise<ToolResultBlock> => {
        // Awaited because a real "ask" gate prompts a human asynchronously.
        const decision = await gate.check(tu);
        trace.gate(tu.name, decision.allow ? "allow" : "deny", decision.reason);
        if (!decision.allow) {
          return {
            type: "tool_result",
            tool_use_id: tu.id,
            content: `Permission denied: ${decision.reason}.`,
            is_error: true,
          };
        }
        const { content, isError } = await registry.execute(tu.name, tu.input);
        trace.toolResult(tu.name, tu.id, content, isError);
        return { type: "tool_result", tool_use_id: tu.id, content, is_error: isError };
      }),
    );

    // Tool outputs are handed back to the model AS A USER MESSAGE.
    messages.push({ role: "user", content: resultBlocks as ContentBlock[] });
  }

  trace.info(`hit maxTurns (${maxTurns}) — stopping.`);
  return "(stopped: max turns reached)";
}
