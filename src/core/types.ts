/**
 * The shared contract for the whole harness.
 *
 * These shapes deliberately mirror Anthropic's Messages API wire format
 * (https://docs.anthropic.com/en/api/messages). Because the harness and the
 * (mock) model speak this real protocol, every other module is authentic
 * harness code — only the "brain" inside the LLM is faked.
 *
 * The one shape that surprises people: a `tool_result` block lives inside a
 * *user* message. After the model asks to call a tool (an assistant
 * `tool_use` block), the HARNESS replies as the "user" with the tool's
 * output. The model never runs anything itself; it only ever asks.
 */

// ---------------------------------------------------------------------------
// Content blocks — the atoms a message is made of.
// ---------------------------------------------------------------------------

/** Plain text from the model (or a plain-text user turn). */
export interface TextBlock {
  type: "text";
  text: string;
}

/** The model asking the harness to run a tool. `input` is the tool's args. */
export interface ToolUseBlock {
  type: "tool_use";
  id: string; // correlates with the tool_result that answers it
  name: string;
  input: Record<string, unknown>;
}

/** The harness handing a tool's output back to the model. */
export interface ToolResultBlock {
  type: "tool_result";
  tool_use_id: string; // must match a prior ToolUseBlock.id
  content: string;
  is_error?: boolean;
}

export type ContentBlock = TextBlock | ToolUseBlock | ToolResultBlock;

// ---------------------------------------------------------------------------
// Messages — the conversation transcript.
// ---------------------------------------------------------------------------

export interface UserMessage {
  role: "user";
  /** A bare string is sugar for a single TextBlock. tool_results go here too. */
  content: string | ContentBlock[];
}

export interface AssistantMessage {
  role: "assistant";
  content: ContentBlock[];
  /** Why the model stopped. "tool_use" => it wants tools run before continuing. */
  stop_reason: "tool_use" | "end_turn";
}

export type Message = UserMessage | AssistantMessage;

// ---------------------------------------------------------------------------
// Tools — what the model is told it can call, and what we actually run.
// ---------------------------------------------------------------------------

/** The schema the model sees. No implementation — just the advertised shape. */
export interface ToolSchema {
  name: string;
  description: string;
  /** A JSON-Schema-ish object describing `input`. Kept loose for the demos. */
  input_schema: Record<string, unknown>;
}

/** A registered tool: its advertised schema plus the code that runs it. */
export interface Tool extends ToolSchema {
  /** Executes the tool. Receives the model's `input`, returns a string result. */
  handler: (input: Record<string, unknown>) => Promise<string> | string;
  /** When true, the permission gate is consulted before running (Stage 2). */
  needsApproval?: boolean;
}

// ---------------------------------------------------------------------------
// Small helpers for building blocks (keeps scenario files readable).
// ---------------------------------------------------------------------------

export const text = (s: string): TextBlock => ({ type: "text", text: s });

export const toolUse = (
  id: string,
  name: string,
  input: Record<string, unknown> = {},
): ToolUseBlock => ({ type: "tool_use", id, name, input });

/** Convenience: pull the concatenated text out of an assistant message. */
export function assistantText(msg: AssistantMessage): string {
  return msg.content
    .filter((b): b is TextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");
}

/** Convenience: the tool_use blocks the model emitted this turn. */
export function toolUses(msg: AssistantMessage): ToolUseBlock[] {
  return msg.content.filter((b): b is ToolUseBlock => b.type === "tool_use");
}
