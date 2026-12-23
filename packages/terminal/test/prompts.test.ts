import { expect, expectTypeOf, test } from "vite-plus/test";
import { PassThrough } from "node:stream";
import * as v from "valibot";
import { keyboard } from "../src/process.js";
import { groupPrompts, InteractionCancelled, prompts } from "../src/prompts.js";
import type { PromptHost } from "../src/runtime.js";
import type { Text } from "../src/text.js";
import { render, text } from "../src/text.js";
import { setTimeout as sleep } from "node:timers/promises";

function host(keys: readonly string[], interactive = true) {
  let position = 0;
  const frames: Text[][] = [];
  const finished: (Text | undefined)[] = [];
  const promptHost: PromptHost = {
    signal: new AbortController().signal,
    interactive,
    unicode: true,
    columns: 80,
    keycap: (key) => `[${key}]`,
    keys: async function* () {
      while (position < keys.length) yield keys[position++];
    },
    draw: (lines) => frames.push([...lines]),
    finish: (line) => finished.push(line),
    style: (_role, value) => value,
  };
  return { promptHost, frames, finished };
}

test("input validates, transforms, and commits a collapsed line", async () => {
  const fake = host(["4", "2", "\r"]);
  const result = await prompts(fake.promptHost).input(text("Port"), {
    schema: {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value) =>
          typeof value === "string" && value.length === 2
            ? { value: Number(value) }
            : { issues: [{ message: "Enter two digits" }] },
      },
    },
  });
  expect(result).toEqual({ success: true, data: 42 });
  expect(fake.finished).toHaveLength(1);
});

test("failed validation remains open for a corrected submission", async () => {
  const fake = host(["x", "\r", "y", "\r"]);
  const result = await prompts(fake.promptHost).input(text("Name"), {
    schema: {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: (value) =>
          value === "xy" ? { value } : { issues: [{ message: "Use xy" }] },
      },
    },
  });
  expect(result).toEqual({ success: true, data: "xy" });
  expect(
    fake.frames.some((frame) =>
      frame.some((line) => render(line).includes("Use xy")),
    ),
  ).toBe(true);
});

test("selection moves past disabled options and returns the chosen value", async () => {
  const fake = host(["\u001b[B", "\r"]);
  const result = await prompts(fake.promptHost).select(text("Mode"), {
    options: [
      { value: "one", label: "One" },
      { value: "two", label: "Two", disabled: true },
      { value: "three", label: "Three" },
    ],
  });
  expect(result).toEqual({ success: true, data: "three" });
});

test("normal prompts report cancellation and non-interactive use", async () => {
  expect(
    await prompts(host(["\u001b"]).promptHost).confirm(text("Continue?")),
  ).toEqual({
    success: false,
    reason: "cancelled",
  });
  expect(
    await prompts(host([], false).promptHost).confirm(text("Continue?")),
  ).toEqual({
    success: false,
    reason: "unavailable",
  });
});

test("grouped prompts throw InteractionCancelled", async () => {
  const grouped = groupPrompts(host(["\u001b"]).promptHost);
  await expect(grouped.confirm(text("Continue?"))).rejects.toBeInstanceOf(
    InteractionCancelled,
  );
});

test("choices share literal inference, search, transforms and initial values", async () => {
  const result = await prompts(host(["k", "\r"]).promptHost).select("Mode", {
    searchable: (query, item) => render(item.label).startsWith(query),
    options: [
      { value: "uno", label: "one" },
      { value: "dos", label: "kind" },
    ],
  });
  if (!result.success) throw new Error(result.reason);
  expectTypeOf(result.data).toEqualTypeOf<"uno" | "dos">();
  expect(result.data).toBe("dos");
  const g = groupPrompts(host([" ", "\r", "y", "\r"]).promptHost);
  const count = await g.multiselect("Tags", {
    options: [
      { value: "one", label: "One" },
      { value: "two", label: "Two" },
    ],
    initial: ["two"],
    schema: v.pipe(
      v.array(v.string()),
      v.transform((items) => items.length),
    ),
  });
  expectTypeOf(count).toEqualTypeOf<number>();
  expect(count).toBe(2);
  const answer = await g.confirm("Save?", {
    schema: v.pipe(
      v.boolean(),
      v.transform((value) => (value ? "yes" : "no")),
    ),
  });
  expect(answer).toBe("yes");
});

test("multiline submission and suggestion navigation preserve raw input", async () => {
  const g = groupPrompts(
    host(["a", "\r", "🌍", "\x04", "\x1b[B", "\r"]).promptHost,
  );
  expect(await g.input("Notes", { multiline: true })).toBe("a\n🌍");
  expect(
    await g.input("Name", {
      options: [
        { label: "skip", value: "no", disabled: true },
        { label: "World", value: "yes" },
      ],
    }),
  ).toBe("yes");
});

test("dynamic providers cancel stale requests and debounce rapid edits", async () => {
  const calls: string[] = [];
  const signals: AbortSignal[] = [];
  const p = prompts(host(["a", "b", "\r"]).promptHost);
  const result = await p.select("Search", {
    options: async (query, signal) => {
      calls.push(query);
      signals.push(signal);
      if (!query)
        await new Promise<void>((done) =>
          signal.addEventListener("abort", () => done(), { once: true }),
        );
      return [{ value: query, label: "Remote match" }];
    },
  });
  expect(result).toEqual({ success: true, data: "ab" });
  expect(calls).toEqual(["", "ab"]);
  expect(signals.every((signal) => signal.aborted)).toBe(true);
});

test("adaptive validation starts after an invalid submit and ignores stale results", async () => {
  const fake = host([]);
  const calls: unknown[] = [];
  const p = prompts({
    ...fake.promptHost,
    async *keys() {
      yield "a";
      await sleep(140);
      expect(calls).toEqual([]);
      yield "\r";
      yield "b";
      await sleep(140);
      yield "c";
      yield "\r";
    },
  });
  const result = await p.input("Value", {
    schema: {
      "~standard": {
        version: 1,
        vendor: "test",
        async validate(value) {
          calls.push(value);
          return value === "a"
            ? { issues: [{ message: "Too short" }] }
            : { value };
        },
      },
    },
  });
  expect(calls).toEqual(["a", "ab", "abc"]);
  expect(result).toEqual({ success: true, data: "abc" });
});

test("abort interrupts submission even when an async provider ignores its signal", async () => {
  const controller = new AbortController();
  const p = prompts({ ...host(["\r"]).promptHost, signal: controller.signal });
  const response = p.select("Search", {
    options: async () => {
      await new Promise<void>(() => {});
      return [];
    },
  });
  setTimeout(() => controller.abort(), 5);
  expect(await response).toEqual({ success: false, reason: "interrupted" });
});

test("raw Ctrl+C interrupts a pending provider and releases the stream", async () => {
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    isRaw: false,
    setRawMode(raw: boolean) {
      this.isRaw = raw;
      return this;
    },
  });
  const stream = keyboard(input as unknown as typeof process.stdin);
  const screen = host([]);
  const p = prompts({
    ...screen.promptHost,
    keys: (cancel) => stream.keys(screen.promptHost.signal, cancel),
  });
  let aborted = false;
  const prompt = p.select("Name", {
    options: (_, signal) => {
      signal.addEventListener("abort", () => {
        aborted = true;
      });
      return new Promise<never>(() => {});
    },
  });
  input.write("\r");
  await sleep(10);
  input.write("\x03");
  expect(await prompt).toEqual({ success: false, reason: "interrupted" });
  expect(input.isRaw).toBe(false);
  expect(aborted).toBe(true);
});

test("raw escape dismisses an in-flight schema check", async () => {
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    isRaw: false,
    setRawMode(raw: boolean) {
      this.isRaw = raw;
      return this;
    },
  });
  const stream = keyboard(input as unknown as typeof process.stdin);
  const screen = host([]);
  const p = prompts({
    ...screen.promptHost,
    keys: (cancel) => stream.keys(screen.promptHost.signal, cancel),
  });
  const prompt = p.input("Name", {
    schema: {
      "~standard": {
        version: 1,
        vendor: "test",
        validate: () => new Promise<never>(() => {}),
      },
    },
  });
  input.write("hello\r");
  await sleep(10);
  input.write("\x1b");
  expect(await prompt).toEqual({ success: false, reason: "cancelled" });
  expect(input.isRaw).toBe(false);
});
