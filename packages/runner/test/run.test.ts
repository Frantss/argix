import { expect, expectTypeOf, test } from "vite-plus/test";
import {
  command,
  flag,
  help as helpBuiltin,
  meta,
  option,
  version as versionBuiltin,
} from "@argix/describe";
import { terminal } from "@argix/terminal/memory";
import * as v from "valibot";
import { run } from "../src/index.js";

const cli = command({
  ...meta({ name: "forge" }),
  ...helpBuiltin(),
  ...versionBuiltin("1.2"),
  quiet: flag({ deprecated: { replacement: "silent" } }),
  serve: command({
    port: option(v.pipe(v.string(), v.toNumber()), {
      env: "PORT",
      required: true,
    }),
  }),
  build: command({}),
});

test("help, version and usage failures bypass execution and keep streams separate", async () => {
  let called = false;
  for (const [argv, code, fragment] of [
    [["serve", "--help"], 0, "--port"],
    [["-V"], 0, "forge 1.2"],
    [["serbe"], 2, "Did you mean"],
    [["serve"], 2, "port"],
  ] as const) {
    const term = terminal({ argv });
    expect(
      await run({
        cli,
        terminal: term,
        execute() {
          called = true;
        },
      }),
    ).toBe(code);
    expect(term.exitCode).toBe(code);
    expect((code === 0 ? term.stdout : term.stderr).text).toContain(fragment);
    expect((code === 0 ? term.stderr : term.stdout).text).toBe("");
  }
  expect(called).toBe(false);
});

test("custom help receives the resolved command and render context", async () => {
  const term = terminal({ argv: ["serve", "--help"] });
  let received:
    | { name: string | undefined; path: readonly string[]; width: number }
    | undefined;
  await run({
    cli,
    terminal: term,
    help(command, context) {
      received = {
        name: command.name,
        path: context.path,
        width: context.width,
      };
      return "custom help";
    },
    execute() {},
  });
  expect(received).toEqual({ name: "serve", path: ["serve"], width: 80 });
  expect(term.stdout.text).toContain("custom help");
});

test("passes narrowed data and metadata and applies explicit overrides", async () => {
  const term = terminal({ env: { PORT: "0" }, argv: ["build"] });
  await run({
    cli,
    terminal: term,
    argv: ["serve", "--quiet"],
    env: { PORT: "8090" },
    config: { port: 8000 },
    execute(data, ctx) {
      if (data.command !== "serve") throw new Error("expected serve");
      expectTypeOf(data.port).toEqualTypeOf<number>();
      expect(ctx.signal).toBe(ctx.terminal.signal);
      expect(ctx.sources.port).toBe("env");
      expect(ctx.warnings).toHaveLength(1);
      ctx.terminal.line(JSON.stringify(data));
      return 7;
    },
  });
  expect(term.exitCode).toBe(7);
  expect(term.stderr.text).toContain("deprecated");
  expect(JSON.parse(term.stdout.text).port).toBe(8090);
});

test("maps callback errors and interaction results to process status", async () => {
  for (const [keys, code] of [
    [[], 1],
    [["\x1b"], 0],
    [["\x03"], 130],
    [["x", "\r"], 0],
  ] as const) {
    const term = terminal({ argv: ["build"], keys });
    const result = await run({
      cli,
      terminal: term,
      execute: (_, ctx) => ctx.terminal.group((g) => g.input("Name")),
    });
    expect(result).toBe(code);
    expect(term.exitCode).toBe(code);
    if (!keys.length) expect(term.stderr.text).toContain("interactive");
  }
  const term = terminal({ argv: ["build"] });
  await run({
    cli,
    terminal: term,
    execute() {
      throw new Error("Checkout failed");
    },
  });
  expect(term.stderr.text).toContain("Checkout failed");
  expect(term.exitCode).toBe(1);
});

test("interrupts cooperatively and always releases signal listeners", async () => {
  let interrupt = () => {};
  let disposed = false;
  const term = terminal({
    argv: ["build"],
    onInterrupt(fn) {
      interrupt = fn;
      return () => {
        disposed = true;
      };
    },
  });
  const code = await run({
    cli,
    terminal: term,
    execute(_, ctx) {
      ctx.terminal.spinner("pending");
      interrupt();
      ctx.signal.throwIfAborted();
    },
  });
  expect(code).toBe(130);
  expect(disposed).toBe(true);
  expect(term.stderr.text).toBe("");
  const controller = new AbortController();
  controller.abort();
  let called = false;
  expect(
    await run({
      cli,
      terminal: term,
      signal: controller.signal,
      execute() {
        called = true;
      },
    }),
  ).toBe(130);
  expect(called).toBe(false);
});

test("help depth is relative to the selected command", async () => {
  const tree = command({
    tools: command({
      repo: command({ init: command({ ...meta({ alias: "i" }) }) }),
    }),
    internal: command({ ...meta({ hidden: true }), leak: command({}) }),
  });
  for (const [path, depth, shown, hidden] of [
    [[], 2, "tools repo", "tools repo init"],
    [[], 3, "tools repo init", "internal"],
    [["tools"], 2, "repo init, repo i", "tools repo init"],
  ] as const) {
    const term = terminal({ argv: [...path, "--help"] });
    const status = await run({
      cli: tree,
      terminal: term,
      help: { depth },
      execute() {
        throw new Error("Unexpected execution");
      },
    });
    expect(status).toBe(0);
    expect(term.stdout.text).toContain(shown);
    expect(term.stdout.text).not.toContain(hidden);
    expect(term.stdout.text).not.toContain("leak");
  }
});

test("version uses the selected command's effective declaration", async () => {
  const cli = command({
    ...meta({ name: "tool" }),
    ...versionBuiltin("1"),
    first: command({}),
    second: command({ ...versionBuiltin("2", { alias: "v" }) }),
  });
  for (const [argv, value] of [
    [["first", "-V"], "1"],
    [["second", "-v"], "2"],
  ] as const) {
    const term = terminal({ argv });
    expect(
      await run({
        cli,
        terminal: term,
        execute() {
          throw new Error("Unexpected execution");
        },
      }),
    ).toBe(0);
    expect(term.stdout.text.trim()).toBe("tool " + value);
  }
});
