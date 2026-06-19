/**
 * The LLM interface — the single swap point.
 *
 * The harness only ever talks to `LLM.complete()`. The mock implements this by
 * replaying scripted responses; a real Anthropic adapter would implement the
 * SAME interface by calling the API. Nothing in the harness would change.
 */

import type { AssistantMessage, Message, ToolSchema } from "../core/types";

export interface CompletionRequest {
  system: string;
  messages: Message[];
  /** The schemas the model may call this turn. */
  tools: ToolSchema[];
}

export interface LLM {
  complete(req: CompletionRequest): Promise<AssistantMessage>;
}
