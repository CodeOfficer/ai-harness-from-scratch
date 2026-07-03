/**
 * The shell adapter — Claude Code's actual hook wire protocol.
 *
 * In Claude Code a hook is an external command, configured in settings.json.
 * The harness spawns it, pipes the event as JSON to STDIN, and reads:
 *
 *   exit 0   →  success; stdout may contain a JSON decision (or be empty)
 *   exit 2   →  BLOCK; stderr is the reason, fed back to the model
 *   other    →  the hook itself failed; fail-open (log and continue)
 *
 * That process boundary is the point of the design: hooks are language-
 * agnostic (any executable works), crash-isolated, and owned by the user, not
 * the harness. This adapter shows the whole protocol is just a HookHandler
 * whose body happens to cross a process boundary — execution seam #6.
 */

import { spawn } from "node:child_process";
import type { HookEvent, HookHandler, HookOutput } from "./hooks";

/**
 * Wrap an external command as a HookHandler. The event is serialized to the
 * child's stdin; the exit code and streams become the HookOutput.
 *
 * Invoke scripts portably as `shellHook(process.execPath, ["path/to/hook.mjs"])`.
 */
export function shellHook(command: string, args: string[] = []): HookHandler {
  return (event: HookEvent) =>
    new Promise<HookOutput | void>((resolve, reject) => {
      const child = spawn(command, args, { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d) => (stdout += d));
      child.stderr.on("data", (d) => (stderr += d));
      child.on("error", reject); // spawn failure → the registry's fail-open catch

      child.on("close", (code) => {
        if (code === 2) {
          // The deliberate "block" signal. Stop events block; tool events deny.
          resolve({
            decision: event.type === "Stop" ? "block" : "deny",
            reason: stderr.trim() || "blocked by hook (exit 2)",
          });
        } else if (code === 0) {
          resolve(parseDecision(stdout));
        } else {
          // Any other exit code means the hook itself broke — not a decision.
          reject(new Error(`hook exited ${code}${stderr ? `: ${stderr.trim()}` : ""}`));
        }
      });

      child.stdin.write(JSON.stringify(event));
      child.stdin.end();
    });
}

/** Exit 0 with JSON on stdout is a structured decision; anything else is "no opinion". */
function parseDecision(stdout: string): HookOutput | void {
  const s = stdout.trim();
  if (!s) return;
  try {
    const parsed = JSON.parse(s) as HookOutput;
    return {
      decision: parsed.decision,
      reason: parsed.reason,
      additionalContext: parsed.additionalContext,
    };
  } catch {
    return; // non-JSON chatter on stdout is ignored, like Claude Code
  }
}
