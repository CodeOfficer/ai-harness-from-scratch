/**
 * Hooks (Stage 9) — user-programmable interception of the loop's lifecycle.
 *
 * The harness already has two *hard-coded* hooks: the permission gate (Stage 2)
 * intercepts before tools run, and Trace narrates everything but can't affect
 * behavior. A hooks system generalizes both: at each lifecycle EVENT, run
 * user-registered handlers that can observe, inject context, or change what
 * happens next — and crucially, their feedback flows back INTO the
 * conversation, where the model can read it and adapt.
 *
 * Four events, one per distinct kind of power:
 *
 *   SessionStart  inject context before the first model call
 *   PreToolUse    allow / deny a tool call (deny reason is model-visible)
 *   PostToolUse   append context to a tool result before the model sees it
 *   Stop          refuse to let the loop end; force another turn
 *
 * A hook is just an async function `(event) => output`. That an actual Claude
 * Code hook is an external shell script is an implementation detail — see
 * shell.ts, which wraps a spawned command into this same function shape.
 *
 * FAIL-OPEN: a hook that throws is reported and treated as "no opinion" — the
 * tool still runs, the loop still stops. Claude Code makes the same choice
 * (only a *deliberate* exit code 2 blocks; a crash does not). Trade-off: a
 * flaky hook can't brick your session, but you must not treat a PreToolUse
 * hook as a security boundary — that's what the permission gate is for. A
 * fail-CLOSED design flips both properties.
 */

import type { ToolUseBlock } from "../core/types";
import type { Trace } from "../core/trace";

// ---------------------------------------------------------------------------
// Events — what the loop tells hooks about.
// ---------------------------------------------------------------------------

export type HookEvent =
  | { type: "SessionStart"; system: string; user: string }
  | { type: "PreToolUse"; toolUse: ToolUseBlock }
  | { type: "PostToolUse"; toolUse: ToolUseBlock; content: string; isError: boolean }
  | { type: "Stop"; finalText: string; turn: number };

export type HookEventType = HookEvent["type"];

// ---------------------------------------------------------------------------
// Outputs — what a hook may decide. Returning nothing means "no opinion".
// ---------------------------------------------------------------------------

export interface HookOutput {
  /** "allow"/"deny" for PreToolUse (allow also bypasses the permission gate);
   *  "block" for Stop (the loop must keep going). */
  decision?: "allow" | "deny" | "block";
  /** Fed back to the MODEL (as a tool_result error or a user message) — not
   *  just logged. This feedback loop is what makes hooks more than a firewall. */
  reason?: string;
  /** Extra text injected into the conversation (SessionStart / PostToolUse). */
  additionalContext?: string;
}

/** A hook: sync or async, may return an output or nothing. */
export type HookHandler = (event: HookEvent) => HookOutput | void | Promise<HookOutput | void>;

// ---------------------------------------------------------------------------
// Registry — register hooks per event (with a tool-name matcher), fire them.
// ---------------------------------------------------------------------------

interface Registration {
  name: string;
  matcher?: RegExp;
  handler: HookHandler;
}

export class HookRegistry {
  private hooks = new Map<HookEventType, Registration[]>();

  /**
   * Register a hook. `matcher` is a regex tested against the TOOL NAME and is
   * only meaningful for PreToolUse / PostToolUse (pass undefined to match
   * everything; SessionStart / Stop ignore it). `name` is for the trace.
   */
  on(event: HookEventType, matcher: string | undefined, name: string, handler: HookHandler): void {
    const list = this.hooks.get(event) ?? [];
    list.push({ name, matcher: matcher ? new RegExp(matcher) : undefined, handler });
    this.hooks.set(event, list);
  }

  /**
   * Run every matching hook for `event`, in registration order, SEQUENTIALLY —
   * a "deny"/"block" must be able to pre-empt later hooks (deny wins, like
   * Claude Code). An "allow" is remembered but later hooks still get a say;
   * additionalContext strings from multiple hooks concatenate.
   */
  async fire(event: HookEvent, trace: Trace): Promise<HookOutput> {
    const combined: HookOutput = {};
    for (const reg of this.hooks.get(event.type) ?? []) {
      if (reg.matcher && "toolUse" in event && !reg.matcher.test(event.toolUse.name)) continue;

      let out: HookOutput | void;
      try {
        out = await reg.handler(event);
      } catch (err) {
        // Fail-open: report it, pretend the hook had no opinion (see header).
        trace.hook(event.type, reg.name, `ERROR ${String(err)} (fail-open, continuing)`);
        continue;
      }

      if (!out || !out.decision && !out.reason && !out.additionalContext) {
        trace.hook(event.type, reg.name, "ok (no opinion)");
        continue;
      }
      trace.hook(event.type, reg.name, describe(out));

      if (out.additionalContext) {
        combined.additionalContext = combined.additionalContext
          ? combined.additionalContext + "\n" + out.additionalContext
          : out.additionalContext;
      }
      if (out.decision === "deny" || out.decision === "block") {
        combined.decision = out.decision;
        combined.reason = out.reason ?? `${out.decision} by hook "${reg.name}"`;
        return combined; // deny wins — later hooks don't run
      }
      if (out.decision === "allow" && !combined.decision) {
        combined.decision = "allow";
        combined.reason = out.reason ?? `allowed by hook "${reg.name}"`;
      }
    }
    return combined;
  }
}

function describe(out: HookOutput): string {
  const parts: string[] = [];
  if (out.decision) parts.push(out.decision.toUpperCase() + (out.reason ? ` (${out.reason})` : ""));
  if (out.additionalContext) parts.push(`+context "${out.additionalContext}"`);
  return parts.join(", ") || "ok (no opinion)";
}
