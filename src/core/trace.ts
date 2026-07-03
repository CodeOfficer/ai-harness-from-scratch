/**
 * Observability — the most important "feature" of a learning harness.
 *
 * Every step of the loop is printed so you can literally watch the machinery:
 * what the model was sent, what it asked for, what ran, and what got fed back.
 * Nothing here affects behavior; it only narrates it.
 */

import type { AssistantMessage, Message, ToolSchema } from "./types";
import { assistantText, toolUses } from "./types";

const dim = (s: string) => `\x1b[2m${s}\x1b[0m`;
const bold = (s: string) => `\x1b[1m${s}\x1b[0m`;
const cyan = (s: string) => `\x1b[36m${s}\x1b[0m`;
const green = (s: string) => `\x1b[32m${s}\x1b[0m`;
const yellow = (s: string) => `\x1b[33m${s}\x1b[0m`;
const magenta = (s: string) => `\x1b[35m${s}\x1b[0m`;

export class Trace {
  constructor(private depth = 0) {}

  /** A nested tracer, indented — used by subagents (Stage 6). */
  child(): Trace {
    return new Trace(this.depth + 1);
  }

  private pad(s: string): string {
    const indent = "  ".repeat(this.depth);
    return s
      .split("\n")
      .map((line) => indent + line)
      .join("\n");
  }

  private line(s = ""): void {
    console.log(this.pad(s));
  }

  banner(title: string): void {
    this.line();
    this.line(bold(`━━━ ${title} ${"━".repeat(Math.max(0, 50 - title.length))}`));
  }

  /** Step 1: what we're about to send to the model. */
  send(system: string, messages: Message[], tools: ToolSchema[]): void {
    this.line(dim(`→ POST /messages  (${messages.length} msgs, ${tools.length} tools available)`));
    this.line(dim(`  system: ${truncate(system, 70)}`));
    this.line(dim(`  tools:  ${tools.map((t) => t.name).join(", ") || "(none)"}`));
  }

  /** Step 2: what the model replied. */
  assistant(msg: AssistantMessage): void {
    const txt = assistantText(msg);
    if (txt) this.line(cyan(`← assistant: ${txt}`));
    for (const tu of toolUses(msg)) {
      this.line(magenta(`← tool_use   ${tu.name}(${JSON.stringify(tu.input)})  [${tu.id}]`));
    }
    this.line(dim(`  stop_reason: ${msg.stop_reason}`));
  }

  gate(toolName: string, decision: "allow" | "deny", reason: string): void {
    const tag = decision === "allow" ? green("ALLOW") : yellow("DENY ");
    this.line(`  gate  [${tag}] ${toolName} — ${reason}`);
  }

  /** A hook fired (Stage 9): which event, which hook, what it decided. */
  hook(event: string, name: string, outcome: string): void {
    const color = outcome.startsWith("DENY") || outcome.startsWith("BLOCK")
      ? yellow
      : outcome.startsWith("ERROR")
        ? magenta
        : dim;
    this.line(`  hook  [${event}] ${name} → ${color(outcome)}`);
  }

  /** Step 3: a tool ran and produced output (fed back as a tool_result). */
  toolResult(toolName: string, id: string, content: string, isError = false): void {
    const head = isError ? yellow(`✗ ${toolName}`) : green(`✓ ${toolName}`);
    this.line(`  ${head} → ${truncate(content, 80)}  ${dim(`[${id}]`)}`);
  }

  info(s: string): void {
    this.line(dim(`  · ${s}`));
  }

  final(answer: string): void {
    this.line(bold(green(`\n✓ FINAL: ${answer}`)));
  }
}

function truncate(s: string, n: number): string {
  const flat = s.replace(/\s+/g, " ").trim();
  return flat.length > n ? flat.slice(0, n) + "…" : flat;
}
