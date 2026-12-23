import { expect, test } from "vite-plus/test";
import { terminal } from "../src/memory.js";
import { setTimeout as sleep } from "node:timers/promises";

test("Unicode activity completion uses check and cross indicators", () => {
  const term = terminal();
  term.spinner("Saved").success();
  term.spinner("Failed").error();
  expect(term.stderr.text).toBe("✔  Saved\n✖  Failed\n");
});

test("groups share one indicator column with the progress bar", async () => {
  const term = terminal({ interactive: true, colors: false });
  await term.group(async (g) => {
    g.intro("Upload");
    const p = g.progress("Files", { total: 5 });
    p.update(3);
    await sleep(180);
    p.finish("Saved");
    g.outro("Done");
  });
  expect(
    term.stderr.text.startsWith(
      "╭  Upload\n⠋  Files  ████████████░░░░░░░░  60%",
    ),
  ).toBe(true);
  expect(term.stderr.text.endsWith("✔  Saved\n╰  Done\n")).toBe(true);
});

test("ASCII progress retains counts with motion disabled", async () => {
  const term = terminal({
    unicode: false,
    interactive: true,
    colors: false,
    motion: false,
  });
  const p = term.progress("Files", { total: 5 });
  p.update(3);
  await sleep(180);
  p.finish();
  expect(term.stderr.text).toContain(".  Files  ############--------  3/5");
  expect(term.stderr.text.endsWith("ok  Files\n")).toBe(true);
});

test("narrow terminals retain the percentage", async () => {
  const term = terminal({
    columns: 20,
    interactive: true,
    colors: false,
    motion: false,
  });
  const p = term.progress("Files", { total: 8 });
  p.update(4);
  await sleep(180);
  p.finish();
  expect(term.stderr.text).toContain("50%");
});

test("the Braille spinner advances on timer ticks, independent of label updates", async () => {
  const term = terminal({ interactive: true, colors: false });
  const spinner = term.spinner("Working");
  const frames: string[] = [];
  let done: () => void;
  const cycle = new Promise<void>((resolve) => {
    done = resolve;
  });
  term.stderr.write = (line) => {
    if (!line.endsWith("  Working")) return;
    frames.push(line[0] as string);
    if (frames.length === 11) done();
  };
  try {
    await cycle;
    expect(frames.join("")).toBe("⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏⠋");
    spinner.update("Working");
    expect(frames.at(-1)).toBe("⠋");
  } finally {
    spinner.stop();
  }
});
