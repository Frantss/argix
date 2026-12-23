import process from "node:process";
import type { Input, Runtime } from "./runtime.js";

type ProcessOptions = Pick<Partial<Runtime>, "env">;
type DenoRuntime = {
  args: string[];
  env: { toObject(): Record<string, string> };
  permissions?: { querySync(descriptor: { name: "env" }): { state: string } };
};

const escapeSequence = new RegExp(
  `^${String.fromCharCode(27)}(?:\\[[0-?]*[ -/]*[@-~]|O[A-Z])`,
);

export function keyboard(stdin: typeof process.stdin): Input {
  const queued: string[] = [];
  let buffered = "";
  let reading = false;
  return {
    interactive: stdin.isTTY === true,
    async *keys(signal, cancel) {
      if (!stdin.isTTY || signal.aborted) return;
      if (reading) throw new Error("A prompt is already reading input");
      const wasRaw = stdin.isRaw;
      const decoder = new TextDecoder();
      let wake: (() => void) | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let ended = false;
      function parse(flush = false) {
        clearTimeout(timer);
        while (buffered) {
          let key = String.fromCodePoint(buffered.codePointAt(0) as number);
          if (key === "\x1b") {
            const sequence = escapeSequence.exec(buffered);
            if (sequence) key = sequence[0];
            else if (
              !flush &&
              (buffered.length === 1 ||
                buffered[1] === "[" ||
                buffered[1] === "O")
            ) {
              timer = setTimeout(() => parse(true), 35);
              break;
            }
          }
          if (cancel && (key === "\x03" || key === "\x1b")) {
            buffered = "";
            queued.length = 0;
            cancel(key === "\x03" ? "interrupted" : "cancelled");
            stop();
            break;
          }
          queued.push(key);
          buffered = buffered.slice(key.length);
        }
        wake?.();
      }
      function data(chunk: Uint8Array | string) {
        buffered +=
          typeof chunk === "string"
            ? chunk
            : decoder.decode(chunk, { stream: true });
        parse();
      }
      function stop() {
        ended = true;
        wake?.();
      }
      reading = true;
      try {
        stdin.setRawMode(true);
        stdin.on("data", data);
        stdin.on("end", stop);
        signal.addEventListener("abort", stop, { once: true });
        stdin.resume();
        while (!signal.aborted) {
          if (queued.length) yield queued.shift() as string;
          else if (ended) break;
          else
            await new Promise<void>((resolve) => {
              wake = resolve;
            });
        }
      } finally {
        reading = false;
        clearTimeout(timer);
        if (buffered) parse(true);
        stdin.off("data", data);
        stdin.off("end", stop);
        signal.removeEventListener("abort", stop);
        stdin.setRawMode(wasRaw ?? false);
        if (stdin.listenerCount("data") === 0) stdin.pause();
      }
    },
  };
}

export function createProcessRuntime(
  platform: "node" | "bun" | "deno",
  options: ProcessOptions = {},
): Runtime {
  const deno =
    platform === "deno"
      ? (globalThis as { Deno?: DenoRuntime }).Deno
      : undefined;
  function output(stream: typeof process.stdout | typeof process.stderr) {
    return {
      interactive: stream.isTTY === true,
      get columns() {
        return stream.columns;
      },
      write(value: string) {
        stream.write(value);
      },
    };
  }
  return {
    stdin: keyboard(process.stdin),
    stdout: output(process.stdout),
    stderr: output(process.stderr),
    argv: deno?.args ?? process.argv.slice(2),
    env:
      options.env ??
      (deno
        ? deno.permissions?.querySync({ name: "env" }).state === "granted"
          ? deno.env.toObject()
          : {}
        : process.env),
    onInterrupt(interrupt) {
      process.on("SIGINT", interrupt);
      return () => process.off("SIGINT", interrupt);
    },
    setExitCode(code) {
      process.exitCode = code;
    },
  };
}
