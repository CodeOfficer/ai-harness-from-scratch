/**
 * Permission gating (Stage 2).
 *
 * Before the harness runs a tool, it can consult a gate. This is where
 * Claude Code's "Allow / Deny / Ask" permission modes live. In a real CLI the
 * "ask" case prompts a human; in our deterministic scenario runner the policy
 * is data, so demos stay reproducible.
 *
 * The loop always has a gate — Stage 1 just uses `allowAll`.
 */

import type { ToolUseBlock } from "../core/types";

export interface GateDecision {
  allow: boolean;
  reason: string;
}

export interface PermissionGate {
  /**
   * May be sync OR async. Our policy gates decide from in-memory data
   * (sync), but a real interactive "ask" mode must await a human prompt —
   * so the interface allows a Promise and the loop awaits it.
   */
  check(toolUse: ToolUseBlock): GateDecision | Promise<GateDecision>;
}

/** Default: everything is allowed. Used by the early stages. */
export const allowAll: PermissionGate = {
  check: () => ({ allow: true, reason: "no policy" }),
};

export interface PolicyConfig {
  /** Tool names that are always allowed without prompting. */
  allow?: string[];
  /** Tool names that are always denied. */
  deny?: string[];
  /** Default when a tool matches neither list. */
  fallback?: "allow" | "deny";
}

/**
 * A simple allow/deny policy. Mirrors how a settings.json permission list
 * works: explicit allow wins, explicit deny blocks, everything else falls back.
 */
export function policyGate(config: PolicyConfig): PermissionGate {
  const allow = new Set(config.allow ?? []);
  const deny = new Set(config.deny ?? []);
  const fallback = config.fallback ?? "deny";
  return {
    check(toolUse) {
      if (deny.has(toolUse.name)) return { allow: false, reason: "on deny list" };
      if (allow.has(toolUse.name)) return { allow: true, reason: "on allow list" };
      return fallback === "allow"
        ? { allow: true, reason: "fallback allow" }
        : { allow: false, reason: "not on allow list (fallback deny)" };
    },
  };
}

/**
 * An ASYNC gate — proves the interface really supports awaiting. In a CLI the
 * `approve` callback would prompt the human and resolve when they answer; here
 * it can be any async function (e.g. a check against a remote policy service).
 */
export function asyncApprovalGate(
  approve: (toolUse: ToolUseBlock) => Promise<boolean>,
): PermissionGate {
  return {
    async check(toolUse) {
      const ok = await approve(toolUse);
      return ok
        ? { allow: true, reason: "approved (async)" }
        : { allow: false, reason: "rejected (async)" };
    },
  };
}
