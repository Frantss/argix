import { expect, test } from "vite-plus/test";
import { bold, red, text } from "../src/index.js";
import { terminal } from "../src/memory.js";
import { setTimeout as sleep } from "node:timers/promises";

test("formatting follows the output stream and feedback stays on stderr", () => {
  const term = terminal();
  term.write(text("one", bold(" two")));
  term.line(" three");
  term.info("loaded");
  term.warn("warning");
  term.success("done");
  term.error("failed");
  expect(term.stdout.text).toBe("one two three\n");
  expect(term.stderr.text).toBe("●  loaded\n▲  warning\n✔  done\n✖  failed\n");
  const mono = terminal({
    interactive: true,
    env: { NO_COLOR: "1" },
    unicode: false,
  });
  mono.success(red("ok"));
  expect(mono.stderr.text).toBe("ok  ok\n");
  const custom = terminal({ interactive: true, theme: { accent: red } });
  custom.info("origin");
  expect(custom.stderr.text).toContain("\x1b[31m");
});

test("groups collect typed responses and stop on cancellation", async () => {
  const term = terminal({ keys: ["a", "\r", "\x1b"], colors: false });
  const result = await term.group(async (g) => {
    g.intro("Setup");
    const name = await g.input("Name");
    const valid = await g.confirm("Create?");
    g.outro("Created");
    return { name, valid };
  });
  expect(result).toEqual({ success: false, reason: "cancelled" });
  expect(term.stderr.text).toContain("╭  Setup");
  expect(term.stderr.text).toContain("│");
  expect(term.stderr.text).not.toContain("Created");
  expect(term.stdout.text).toBe("");
  const ok = terminal({ keys: ["a", "\r"], colors: false });
  expect(
    await ok.group(async (g) => {
      const value = await g.input("Name");
      g.outro(value);
      return value;
    }),
  ).toEqual({ success: true, data: "a" });
  expect(ok.stderr.text.endsWith("╰  a\n")).toBe(true);
  await expect(
    ok.group(() => {
      throw new Error("fault");
    }),
  ).rejects.toThrow("fault");
});

test("noninteractive input never reads keys or exposes passwords", async () => {
  const term = terminal({ interactive: false, keys: ["s", "\r"] });
  expect(await term.password("Password")).toEqual({
    success: false,
    reason: "unavailable",
  });
  expect(term.stderr.text).toBe("");
  const tty = terminal({ keys: Array.from("secret\r") });
  expect(await tty.password("Token")).toEqual({
    success: true,
    data: "secret",
  });
  expect(tty.stderr.text).not.toContain("secret");
});

test("quick tasks stay quiet and explicit summaries survive pipes", async () => {
  const term = terminal();
  expect(await term.task("Loading", async () => 42)).toBe(42);
  expect(term.stderr.text).toBe("");
  await term.task("Loading", async () => 42, {
    success: (n) => text("Loaded ", n),
  });
  const progress = term.progress("Files", { total: 8 });
  progress.update(4);
  progress.finish("Saved");
  progress.finish("Twice");
  const spinner = term.spinner("Check");
  spinner.update("Check 2");
  spinner.error("Failed");
  expect(term.stderr.text).toBe("✔  Loaded 42\n✔  Saved\n✖  Failed\n");
  expect(() => term.progress("bad", { total: 0 })).toThrow(RangeError);
  await expect(
    term.task("fails", async () => {
      throw new Error("fault");
    }),
  ).rejects.toThrow("fault");
});

test("active progress clears on completion and abort", async () => {
  const term = terminal({ interactive: true, colors: false });
  const controller = new AbortController();
  await term.session(async (scoped) => {
    const bar = scoped.progress("Files", { total: 10 });
    bar.update(4);
    await sleep(180);
    bar.finish();
    expect(term.stderr.text).toContain("40%");
    expect(term.stderr.text.endsWith("✔  Files\n")).toBe(true);
    scoped.spinner("Working");
    controller.abort();
  }, controller.signal);
  const final = term.stderr.text;
  await sleep(180);
  expect(term.stderr.text).toBe(final);
  expect(term.stdout.text).toBe("");
});

test("truecolor terminals use the site palette and respect theme overrides", () => {
  const env = { COLORTERM: "truecolor" };
  const term = terminal({ interactive: true, env });
  term.info("preview");
  term.success("ready");
  expect(term.stderr.text).toContain("\x1b[38;2;255;153;89m");
  expect(term.stderr.text).toContain("\x1b[38;2;184;217;150m");
  const light = terminal({
    interactive: true,
    env: { COLORTERM: "24bit", COLORFGBG: "0;15" },
    theme: { success: red },
  });
  light.info("preview");
  light.success("ready");
  expect(light.stderr.text).toContain("\x1b[38;2;164;58;0m");
  expect(light.stderr.text).toContain("\x1b[31m");
  const plain = terminal({ interactive: true, env: { ...env, NO_COLOR: "1" } });
  plain.info("preview");
  expect(plain.stderr.text).not.toContain("\x1b");
  const basic = terminal({ interactive: true });
  basic.info("preview");
  expect(basic.stderr.text).toContain("\x1b[33m");
});
