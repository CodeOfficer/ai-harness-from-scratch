/**
 * Runs every demo in order — a smoke test for the whole harness.
 *
 *   npm run demo:all
 *
 * Each scenario module runs its loop on import, so we just import them in
 * sequence (awaited so their traces don't interleave).
 */

const demos = [
  "01-basic-loop",
  "02-permission-gating",
  "03-parallel-tools",
  "04-skills-progressive",
  "05-tool-search",
  "06-subagents",
  "07-compaction",
  "08-skill-scripts",
  "09-hooks",
];

for (const demo of demos) {
  await import(`./${demo}.ts`);
}

console.log("\nAll demos completed.");

export {}; // make this file a module so top-level await is allowed
