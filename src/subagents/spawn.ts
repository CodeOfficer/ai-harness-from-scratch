/**
 * Subagents / sub-loops (Stage 6).
 *
 * A subagent is not new machinery — it's `runLoop` called again, with its own
 * fresh transcript, tools, and (scripted) brain. The point is CONTEXT
 * ISOLATION: the child does its noisy tool-calling in its own message list and
 * returns only a final string. The parent never sees the intermediate steps,
 * so delegating keeps the parent's context small and focused.
 */

import { runLoop, type RunOptions } from "../core/loop";
import type { Trace } from "../core/trace";

/** Everything a child loop needs, minus the trace (it gets a nested one). */
export type SubAgentConfig = Omit<RunOptions, "trace">;

export async function runSubLoop(config: SubAgentConfig, parentTrace: Trace): Promise<string> {
  parentTrace.info(`↳ spawning subagent for task: "${config.user}"`);
  // A nested, indented trace makes the isolation visible in the output.
  const childTrace = parentTrace.child();
  const finalAnswer = await runLoop({ ...config, trace: childTrace });
  parentTrace.info(`↳ subagent returned (its transcript is discarded; only this string comes back)`);
  return finalAnswer;
}
