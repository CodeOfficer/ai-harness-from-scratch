/**
 * An EXTERNAL hook script — what a user would actually write for Claude Code.
 *
 * Plain Node, no imports from the harness: it only knows the wire protocol.
 * Event JSON arrives on stdin; exit 0 approves, exit 2 blocks with the reason
 * on stderr. The harness runs this via `shellHook` (src/hooks/shell.ts).
 */

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const event = JSON.parse(raw);

if (event.type === "PreToolUse" && event.toolUse.name === "delete_file") {
  process.stderr.write(
    `deleting files is forbidden by the check-delete hook (tried: ${event.toolUse.input.path})`,
  );
  process.exit(2);
}

process.exit(0);
