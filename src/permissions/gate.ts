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
  check(toolUse: ToolUseBlock): GateDecision;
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
