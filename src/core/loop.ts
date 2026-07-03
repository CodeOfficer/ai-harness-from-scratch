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
import { HookRegistry } from "../hooks/hooks";
import { Trace } from "./trace";
import type { ToolRegistry } from "./registry";
import type { ContentBlock, Message, ToolResultBlock } from "./types";
import { assistantText, text, toolUses } from "./types";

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
  /** Lifecycle hooks (Stage 9). Empty registry by default — every fire is a no-op. */
  hooks?: HookRegistry;
  /** Safety cap so a misbehaving script can't loop forever. */
  maxTurns?: number;
}

export async function runLoop(opts: RunOptions): Promise<string> {
  const { llm, registry, system, user } = opts;
  const gate = opts.gate ?? allowAll;
  const trace = opts.trace ?? new Trace();
  const hooks = opts.hooks ?? new HookRegistry();
  const maxTurns = opts.maxTurns ?? 12;

  let messages: Message[] = [{ role: "user", content: user }];

  // (Stage 9) SessionStart hooks may inject context before the first model call.
  const start = await hooks.fire({ type: "SessionStart", system, user }, trace);
  if (start.additionalContext) {
    messages[0] = { role: "user", content: [text(user), text(start.additionalContext)] };
  }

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
      // (Stage 9) A Stop hook can refuse to let the loop end: its reason goes
      // back as a user message and the model gets another turn. maxTurns is
      // the backstop against a hook that never lets go.
      const stop = await hooks.fire({ type: "Stop", finalText: answer, turn }, trace);
      if (stop.decision === "block") {
        messages.push({ role: "user", content: `A Stop hook blocked ending the turn: ${stop.reason}` });
        continue;
      }
      trace.final(answer);
      return answer;
    }

    // (Stage 3) Multiple tool_use blocks in one turn run concurrently. Each
    // first passes the PreToolUse hooks (Stage 9), then the permission gate
    // (Stage 2) — unless a hook already decided.
    const resultBlocks: ToolResultBlock[] = await Promise.all(
      requested.map(async (tu): Promise<ToolResultBlock> => {
        // A hook "deny" blocks with model-visible feedback; an explicit
        // "allow" bypasses the gate; no opinion falls through to the gate.
        const pre = await hooks.fire({ type: "PreToolUse", toolUse: tu }, trace);
        if (pre.decision === "deny") {
          return {
            type: "tool_result",
            tool_use_id: tu.id,
            content: `Blocked by hook: ${pre.reason}.`,
            is_error: true,
          };
        }
        if (pre.decision !== "allow") {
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
        }
        let { content, isError } = await registry.execute(tu.name, tu.input);
        // (Stage 9) PostToolUse hooks may append context to the result the
        // model is about to read.
        const post = await hooks.fire({ type: "PostToolUse", toolUse: tu, content, isError }, trace);
        if (post.additionalContext) content += `\n\n[hook] ${post.additionalContext}`;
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
