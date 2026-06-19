---
name: wordcount
description: Count words and characters in a text using a bundled script.
script: wordcount.mjs
---

# Wordcount skill

This skill bundles an executable script (`wordcount.mjs`). To use it:

1. Call the `run_skill_script` tool with `skill: "wordcount"` and pass the
   text as `input: { text: "<the text>" }`.
2. Report the counts the script returns. Do not count by hand — run the script.
