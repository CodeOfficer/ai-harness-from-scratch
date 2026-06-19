/**
 * A skill's bundled, EXECUTABLE script.
 *
 * In Claude Code a skill can ship helper scripts alongside its SKILL.md. Here
 * the skill bundles this module; the harness runs it via the run_skill_script
 * tool. It exports a default async function — script execution is async I/O.
 */
export default async function run(input) {
  const text = String(input.text ?? "");
  // (Pretend this does real async work — read a file, hit an API, etc.)
  await new Promise((r) => setTimeout(r, 10));
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const chars = text.length;
  return `script result → words: ${words}, chars: ${chars}`;
}
