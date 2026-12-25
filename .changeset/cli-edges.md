---
"aaplot": patch
---

Fixes for use in scripts and pipes.

- **Closed pipe.** `aaplot models --json | head -1` ends quietly with exit 0. It used to print a Node stack trace (`write EPIPE`) and exit 1.
- **`--creator` without a name.** A missing or empty name, or another option in its place, is a usage error: `--creator needs a name`, exit 2. It used to be ignored, or to take the next option (`--creator --json`) as the name, with exit 0.
- **No terminal.** Starting the TUI with stdin or stdout redirected prints one line on stderr and exits 2. It used to print a React stack trace and exit 0.
