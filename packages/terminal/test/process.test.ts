import { describe, expect, test } from "vite-plus/test";
import process from "node:process";
import { PassThrough } from "node:stream";
import { createProcessRuntime, keyboard } from "../src/process.js";

describe("process runtime", () => {
  test("uses process arguments and explicit environment overrides", () => {
    const runtime = createProcessRuntime("node", {
      env: { TEST_VALUE: "set" },
    });
    expect(runtime.argv).toEqual(process.argv.slice(2));
    expect(runtime.env).toEqual({ TEST_VALUE: "set" });
  });

  test("exposes process environment when no override is supplied", () => {
    const runtime = createProcessRuntime("bun");
    expect(runtime.env.PATH).toBe(process.env.PATH);
  });

  test("does not read environment while constructing a Deno runtime with overrides", () => {
    const previous = (globalThis as { Deno?: unknown }).Deno;
    (globalThis as { Deno?: unknown }).Deno = {
      args: ["deno-arg"],
      env: {
        toObject: () => {
          throw new Error("permission denied");
        },
      },
      stdin: { isTerminal: () => false },
      stdout: { isTerminal: () => false, writeSync: () => 0 },
      stderr: { isTerminal: () => false, writeSync: () => 0 },
    };
    try {
      const runtime = createProcessRuntime("deno", { env: { SAFE: "yes" } });
      expect(runtime.argv).toEqual(["deno-arg"]);
      expect(runtime.env).toEqual({ SAFE: "yes" });
    } finally {
      (globalThis as { Deno?: unknown }).Deno = previous;
    }
  });
});

test("raw input buffers paste across prompts, handles split escape sequences and restores the terminal", async () => {
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    isRaw: false,
    setRawMode(raw: boolean) {
      this.isRaw = raw;
      return this;
    },
  });
  const keys = keyboard(input as unknown as typeof process.stdin);
  const ctrl = new AbortController();
  const first = keys.keys(ctrl.signal)[Symbol.asyncIterator]();
  const next = first.next();
  input.write("\x1b[");
  input.write("A\r😇\x1b");
  expect((await next).value).toBe("\x1b[A");
  expect(input.isRaw).toBe(true);
  expect((await first.next()).value).toBe("\r");
  await first.return?.();
  expect(input.isRaw).toBe(false);
  const second = keys.keys(ctrl.signal)[Symbol.asyncIterator]();
  expect((await second.next()).value).toBe("😇");
  expect((await second.next()).value).toBe("\x1b");
  const cancelled = second.next();
  ctrl.abort();
  expect((await cancelled).done).toBe(true);
  expect(input.isRaw).toBe(false);
  expect(input.listenerCount("data")).toBe(0);
});

test("a lone escape is delivered without typing a second character", async () => {
  const input = Object.assign(new PassThrough(), {
    isTTY: true,
    isRaw: false,
    setRawMode() {
      return this;
    },
  });
  const keys = keyboard(input as unknown as typeof process.stdin);
  const seq = keys.keys(new AbortController().signal)[Symbol.asyncIterator]();
  const next = seq.next();
  input.write("\x1b");
  expect((await next).value).toBe("\x1b");
  await seq.return?.();
});
