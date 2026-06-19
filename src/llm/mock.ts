/**
 * The mock LLM — the deterministic "brain".
 *
 * A real model decides, each turn, whether to call a tool or answer. We can't
 * (and don't want to) reproduce that reasoning; instead a SCENARIO scripts the
 * exact sequence of assistant turns. The mock simply pops the next one on each
 * `complete()` call.
 *
 * The important property: the mock's OUTPUT is wire-identical to a real
 * model's. The harness can't tell the difference, so the harness code is real.
 *
 * To prove the harness actually feeds tool results back (rather than the
 * scenario being a no-op script), a scripted turn may be a *function* of the
 * conversation so far — see `ScriptedTurn`.
 */

import type { AssistantMessage, ContentBlock, Message } from "../core/types";
import type { CompletionRequest, LLM } from "./types";

/**
 * One scripted turn. Either a fixed assistant message, or a function that
 * computes the next message from the conversation so far (useful for showing
 * that the model "sees" prior tool results).
 */
export type ScriptedTurn =
  | AssistantMessage
  | ((messages: Message[]) => AssistantMessage);

export type Scenario = ScriptedTurn[];

export class MockLLM implements LLM {
  private turn = 0;

  constructor(private script: Scenario) {}

  async complete(req: CompletionRequest): Promise<AssistantMessage> {
    const next = this.script[this.turn++];
    if (!next) {
      // Safety net: if a scenario under-scripts, end gracefully instead of looping.
      return endTurn("(mock ran out of scripted turns)");
    }
    return typeof next === "function" ? next(req.messages) : next;
  }
}

// --- tiny builders so scenario files read like a screenplay -----------------

/** A turn where the model just wants to run tools (no final text yet). */
export function callTools(...blocks: ContentBlock[]): AssistantMessage {
  return { role: "assistant", content: blocks, stop_reason: "tool_use" };
}

/** A turn where the model is done and answers in plain text. */
export function endTurn(answer: string): AssistantMessage {
  return { role: "assistant", content: [{ type: "text", text: answer }], stop_reason: "end_turn" };
}
