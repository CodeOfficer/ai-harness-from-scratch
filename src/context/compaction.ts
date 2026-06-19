/**
 * Context-window management / compaction (Stage 7).
 *
 * A real context window is finite. As a conversation grows, old turns must be
 * summarized away to make room. The loop calls `maybeCompact` at the start of
 * every turn; when the estimated size exceeds the budget, we replace older
 * messages with one synthetic summary and keep only the most recent turns.
 *
 * The one rule you cannot break: a `tool_result` block must have its matching
 * `tool_use` earlier in the transcript. So we never cut mid-pair — the kept
 * window always starts on an ASSISTANT message (a clean turn boundary).
 */

import type { Compactor } from "../core/loop";
import type { Trace } from "../core/trace";
import type { Message } from "../core/types";

/** Crude token estimate: ~4 characters per token, summed over all content. */
export function estimateTokens(messages: Message[]): number {
  let chars = 0;
  for (const m of messages) {
    if (typeof m.content === "string") {
      chars += m.content.length;
    } else {
      for (const block of m.content) {
        if (block.type === "text") chars += block.text.length;
        else if (block.type === "tool_result") chars += block.content.length;
        else if (block.type === "tool_use") chars += JSON.stringify(block.input).length;
      }
    }
  }
  return Math.ceil(chars / 4);
}

/** Deterministic stand-in for an LLM-written summary. */
function summarize(messages: Message[]): string {
  const toolNames = new Set<string>();
  let firstUserText = "";
  for (const m of messages) {
    if (typeof m.content === "string") {
      if (m.role === "user" && !firstUserText) firstUserText = m.content;
      continue;
    }
    for (const block of m.content) {
      if (block.type === "tool_use") toolNames.add(block.name);
      if (block.type === "text" && m.role === "user" && !firstUserText) firstUserText = block.text;
    }
  }
  const tools = [...toolNames].join(", ") || "none";
  return `Earlier (${messages.length} msgs): user asked "${firstUserText}". Tools used: ${tools}.`;
}

export interface CompactorConfig {
  /** Token budget that triggers compaction. */
  budgetTokens: number;
  /** How many of the most recent messages to preserve verbatim. */
  keepRecent?: number;
}

export function makeCompactor(config: CompactorConfig): Compactor {
  const keepRecent = config.keepRecent ?? 3;

  return {
    maybeCompact(messages: Message[], trace: Trace): Message[] {
      const before = estimateTokens(messages);
      if (before <= config.budgetTokens) return messages;
      if (messages.length <= keepRecent + 1) return messages; // too small to help

      // Choose a cut point near `keepRecent` from the end, then snap forward to
      // the next assistant message so we never split a tool_use/tool_result pair.
      let cut = messages.length - keepRecent;
      while (cut < messages.length && messages[cut]!.role !== "assistant") cut++;
      if (cut >= messages.length) return messages; // no clean boundary; skip

      const summary = summarize(messages.slice(0, cut));
      const synthetic: Message = {
        role: "user",
        content: `[Context compacted to save space. ${summary}]`,
      };
      const compacted = [synthetic, ...messages.slice(cut)];

      const after = estimateTokens(compacted);
      trace.info(
        `compaction: ${messages.length} msgs (~${before} tok) → ${compacted.length} msgs (~${after} tok), budget ${config.budgetTokens}`,
      );
      return compacted;
    },
  };
}
