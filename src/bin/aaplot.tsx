#!/usr/bin/env node
import { packageVersion } from "../core/version.js";
import { parseArgs, shouldUseAscii, USAGE } from "../ui/args.js";

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  process.stdout.write(USAGE);
  process.exit(0);
}
if (args.version) {
  process.stdout.write(`${packageVersion() ?? "unknown"}\n`);
  process.exit(0);
}
if (args.error !== null) {
  process.stderr.write(`aaplot: ${args.error}\nRun aaplot --help for usage.\n`);
  process.exit(2);
}

if (args.command !== "tui") {
  // `aaplot models | head` closes the pipe before all output is written.
  process.stdout.on("error", (error: NodeJS.ErrnoException) => {
    if (error.code === "EPIPE") process.exit(0);
    throw error;
  });
  const { runOneShot } = await import("../ui/oneshot.js");
  process.exitCode = await runOneShot(args, { stdout: process.stdout, stderr: process.stderr });
} else if (!process.stdin.isTTY || !process.stdout.isTTY) {
  process.stderr.write(
    "aaplot: the TUI needs a terminal; in scripts use aaplot models, plot or compare\n",
  );
  process.exitCode = 2;
} else {
  const [{ render }, React, { default: App }] = await Promise.all([
    import("ink"),
    import("react"),
    import("../ui/app.js"),
  ]);
  render(
    React.createElement(App, {
      demo: args.demo,
      offline: args.offline,
      ascii: shouldUseAscii(args.ascii),
      creator: args.creator,
      minQuality: args.minQuality,
      maxCost: args.maxCost,
      cheap: args.cheap,
    }),
    {
      alternateScreen: true,
      exitOnCtrlC: true,
    },
  );
}
