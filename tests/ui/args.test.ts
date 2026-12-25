import { describe, expect, it } from "vitest";
import { parseArgs, shouldUseAscii } from "../../src/ui/args.js";

describe("parseArgs", () => {
  it("defaults everything off", () => {
    expect(parseArgs([])).toEqual({
      command: "tui",
      demo: false,
      ascii: false,
      offline: false,
      creator: null,
      minQuality: null,
      maxCost: null,
      cheap: false,
      help: false,
      version: false,
      json: false,
      slugs: [],
      sort: null,
      plotSort: null,
      top: null,
      y: null,
      x: null,
      width: null,
      height: null,
      error: null,
    });
  });

  it("parses boolean flags", () => {
    const args = parseArgs(["--demo", "--ascii", "--offline", "--cheap", "--help"]);
    expect(args.demo).toBe(true);
    expect(args.ascii).toBe(true);
    expect(args.offline).toBe(true);
    expect(args.cheap).toBe(true);
    expect(args.help).toBe(true);
    expect(parseArgs(["-h"]).help).toBe(true);
  });

  it("parses --version and -v, with or without a command", () => {
    expect(parseArgs(["--version"])).toMatchObject({ version: true, error: null });
    expect(parseArgs(["-v"])).toMatchObject({ version: true, error: null });
    expect(parseArgs(["plot", "--version"])).toMatchObject({ version: true, error: null });
    // Like --help, it is not a usage error to give compare no slugs with it.
    expect(parseArgs(["compare", "-v"])).toMatchObject({ version: true, error: null });
  });

  it("parses value flags", () => {
    const args = parseArgs(["--creator", "openai", "--min-quality", "60", "--max-cost", "2.5"]);
    expect(args.creator).toBe("openai");
    expect(args.minQuality).toBe(60);
    expect(args.maxCost).toBe(2.5);
  });

  it("rejects malformed numeric values with a usage error", () => {
    const abc = parseArgs(["models", "--min-quality", "abc"]);
    expect(abc.minQuality).toBeNull();
    expect(abc.error).toBe(`--min-quality needs a number, got "abc"`);
    expect(abc.command).toBe("models");

    const missing = parseArgs(["--max-cost"]);
    expect(missing.maxCost).toBeNull();
    expect(missing.error).toBe("--max-cost needs a number");

    expect(parseArgs(["--max-cost", "--demo"]).error).toBe("--max-cost needs a number");
    expect(parseArgs(["--min-quality", ""]).error).toBe(`--min-quality needs a number, got ""`);
    expect(parseArgs(["--max-cost", "-1"]).maxCost).toBe(-1);
  });

  it("rejects --creator without a name", () => {
    expect(parseArgs(["models", "--creator"]).error).toBe("--creator needs a name");
    expect(parseArgs(["models", "--creator", ""]).error).toBe("--creator needs a name");
    expect(parseArgs(["models", "--creator", " "]).error).toBe("--creator needs a name");
    expect(parseArgs(["models", "--creator", "--json"])).toMatchObject({
      creator: null,
      json: true,
      error: "--creator needs a name",
    });
    expect(parseArgs(["--creator", "-h"])).toMatchObject({ creator: null, help: true });
  });
});

describe("parseArgs one-shot commands", () => {
  it("parses models with --json, --sort and --top", () => {
    const args = parseArgs(["models", "--json", "--sort", "intel", "--top", "5", "--demo"]);
    expect(args.command).toBe("models");
    expect(args.json).toBe(true);
    expect(args.sort).toBe("intel");
    expect(args.top).toBe(5);
    expect(args.error).toBeNull();
  });

  it("parses plot axes, sort and canvas size", () => {
    const args = parseArgs([
      "plot",
      "--y",
      "engineering",
      "--x",
      "output-price",
      "--sort",
      "value",
      "--width",
      "80",
      "--height",
      "30",
    ]);
    expect(args.command).toBe("plot");
    expect(args.y).toBe("engineering");
    expect(args.x).toBe("output_price");
    expect(args.plotSort).toBe("value");
    expect(args.sort).toBeNull();
    expect(args.width).toBe(80);
    expect(args.height).toBe(30);
    expect(args.error).toBeNull();
  });

  it("takes the v5 axis and sort names and rejects the retired ones", () => {
    expect(parseArgs(["plot", "--x", "task-cost"]).x).toBe("task_cost");
    expect(parseArgs(["plot", "--x", "task_cost"]).x).toBe("task_cost");
    expect(parseArgs(["plot", "--sort", "engineering"]).plotSort).toBe("engineering");
    expect(parseArgs(["models", "--sort", "eng"]).sort).toBe("eng");

    expect(parseArgs(["plot", "--x", "index-run-cost"]).error).toBe(
      "--x must be one of task-cost|output-price",
    );
    expect(parseArgs(["plot", "--x", "constructor"]).error).toMatch(/--x must be one of/);
    for (const y of ["coding", "agentic"]) {
      expect(parseArgs(["plot", "--y", y]).error).toBe(
        "--y must be one of intelligence|engineering|speed",
      );
      expect(parseArgs(["plot", "--sort", y]).error).toBe(
        "--sort must be one of intelligence|engineering|speed|value",
      );
    }
    expect(parseArgs(["models", "--sort", "code"]).error).toBe(
      "--sort must be one of intel|eng|value|cost|speed|release",
    );
  });

  it("collects compare slugs in order", () => {
    const args = parseArgs(["compare", "kestrel-1", "--json", "nimbus-omni"]);
    expect(args.command).toBe("compare");
    expect(args.slugs).toEqual(["kestrel-1", "nimbus-omni"]);
    expect(args.json).toBe(true);
    expect(args.error).toBeNull();
  });

  it("reports usage errors", () => {
    expect(parseArgs(["frobnicate"]).error).toBe("unknown command frobnicate");
    expect(parseArgs(["--json"]).error).toMatch(/needs a command/);
    expect(parseArgs(["compare"]).error).toMatch(/at least one model slug/);
    expect(parseArgs(["models", "--sort", "intelligence"]).error).toMatch(/--sort must be one of/);
    expect(parseArgs(["plot", "--sort", "intel"]).error).toMatch(/--sort must be one of/);
    expect(parseArgs(["plot", "--y", "vibes"]).error).toMatch(/--y must be one of/);
    expect(parseArgs(["plot", "--x", "free"]).error).toMatch(/--x must be one of/);
    expect(parseArgs(["models", "--top", "0"]).error).toMatch(/positive integer/);
    expect(parseArgs(["models", "extra"]).error).toBe("unexpected argument extra");
    expect(parseArgs(["--bogus"]).error).toBe("unknown option --bogus");
    expect(parseArgs(["compare", "--help"]).error).toBeNull();
  });
});

describe("shouldUseAscii", () => {
  it("honors --ascii on every platform", () => {
    expect(shouldUseAscii(true, { WT_SESSION: "1", TERM_PROGRAM: "vscode" }, "win32")).toBe(true);
    expect(shouldUseAscii(true, { TERM: "xterm-256color" }, "linux")).toBe(true);
  });

  it("uses ASCII on TERM=dumb", () => {
    expect(shouldUseAscii(false, { TERM: "dumb" }, "linux")).toBe(true);
  });

  it("uses braille in Windows Terminal and VS Code", () => {
    expect(shouldUseAscii(false, { WT_SESSION: "1" }, "win32")).toBe(false);
    expect(shouldUseAscii(false, { TERM_PROGRAM: "vscode" }, "win32")).toBe(false);
  });

  it("uses ASCII on other Windows consoles", () => {
    expect(shouldUseAscii(false, { TERM: "xterm-256color" }, "win32")).toBe(true);
  });

  it("uses braille on Unix terminals that are not dumb", () => {
    expect(shouldUseAscii(false, { TERM: "xterm-256color" }, "linux")).toBe(false);
    expect(shouldUseAscii(false, { TERM: "xterm-256color" }, "darwin")).toBe(false);
  });
});
