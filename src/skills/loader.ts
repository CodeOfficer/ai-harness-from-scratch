/**
 * The skill library — progressive disclosure of skills (Stage 4).
 *
 * Skills are markdown files with YAML frontmatter, exactly like Claude Code's
 * skills (and the ones in the live session that produced this project):
 *
 *   ---
 *   name: summarize
 *   description: Condense long text into key bullet points.
 *   ---
 *   <full instructions in the body…>
 *
 * On startup we scan the folder and read ONLY the frontmatter (name +
 * description). That cheap list goes into the system prompt. The expensive
 * body is read from disk lazily — only when the model calls the `Skill` tool.
 *
 * We hand-parse the frontmatter (≈15 lines) instead of pulling in a YAML
 * dependency, so you can see there's no magic.
 */

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export interface SkillMeta {
  name: string;
  description: string;
  path: string; // where the body lives — not read until needed
}

/** Split a markdown file into its frontmatter map and its body. */
function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  if (!raw.startsWith("---")) return { meta: {}, body: raw };
  const end = raw.indexOf("\n---", 3);
  if (end === -1) return { meta: {}, body: raw };

  const header = raw.slice(3, end).trim();
  const body = raw.slice(end + 4).replace(/^\r?\n/, "");

  const meta: Record<string, string> = {};
  for (const line of header.split("\n")) {
    const idx = line.indexOf(":");
    if (idx === -1) continue;
    const key = line.slice(0, idx).trim();
    const value = line.slice(idx + 1).trim();
    if (key) meta[key] = value;
  }
  return { meta, body };
}

export class SkillLibrary {
  private metas = new Map<string, SkillMeta>();

  constructor(private dir: string) {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".md")) continue;
      const path = join(dir, file);
      const { meta } = parseFrontmatter(readFileSync(path, "utf8"));
      if (!meta.name || !meta.description) continue; // skip malformed skills
      this.metas.set(meta.name, { name: meta.name, description: meta.description, path });
    }
  }

  /** The cheap list that goes into the system prompt (no bodies). */
  list(): SkillMeta[] {
    return [...this.metas.values()];
  }

  has(name: string): boolean {
    return this.metas.has(name);
  }

  /** Lazily read a skill's full body from disk — the "disclosure" moment. */
  body(name: string): string {
    const meta = this.metas.get(name);
    if (!meta) throw new Error(`Unknown skill "${name}".`);
    const { body } = parseFrontmatter(readFileSync(meta.path, "utf8"));
    return body;
  }

  /** Render the skill list as a system-prompt block. */
  systemPromptSection(): string {
    const lines = this.list().map((s) => `- ${s.name}: ${s.description}`);
    return [
      "Available skills (call the `Skill` tool with a skill's name to load its full instructions before using it):",
      ...lines,
    ].join("\n");
  }
}
