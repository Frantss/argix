import type { Output } from "./runtime.js";
import {
  createTerminal,
  type Terminal,
  type TerminalOptions,
} from "./terminal.js";

export interface MemoryOptions extends Omit<
  TerminalOptions,
  "stdout" | "stderr" | "stdin"
> {
  readonly keys?: readonly string[];
  readonly interactive?: boolean;
  readonly columns?: number;
}
export interface MemoryTerminal extends Terminal {
  readonly stdout: Output & { text: string };
  readonly stderr: Output & { text: string };
  readonly exitCode: number;
}

const EMPTY_ARGV: readonly string[] = [];
const EMPTY_ENV: Readonly<Record<string, string | undefined>> = {};

export function terminal(opts?: MemoryOptions): MemoryTerminal {
  const keys = opts?.keys;
  const interactive =
    opts?.interactive ?? (keys !== undefined && keys.length > 0);
  const columns = opts?.columns ?? 80;
  const stdout: Output & { text: string } = {
    interactive,
    columns,
    text: "",
    write(value: string) {
      this.text += value;
    },
  };
  const stderr: Output & { text: string } = {
    interactive,
    columns,
    text: "",
    write(value: string) {
      this.text += value;
    },
  };
  let exitCode = 0;
  let index = 0;
  let forward: TerminalOptions | undefined;
  if (opts !== undefined) {
    const { keys: _k, interactive: _i, columns: _c, ...rest } = opts;
    forward = rest;
  }
  const term = createTerminal(
    {
      argv: EMPTY_ARGV,
      env: EMPTY_ENV,
      stdout,
      stderr,
      stdin: {
        interactive,
        async *keys(signal) {
          if (keys === undefined) return;
          while (!signal.aborted && index < keys.length) {
            yield keys[index++] as string;
          }
        },
      },
      setExitCode(code) {
        exitCode = code;
      },
    },
    forward,
  );
  const mem = term as unknown as Record<string, unknown>;
  mem.stdout = stdout;
  mem.stderr = stderr;
  Object.defineProperty(mem, "exitCode", {
    enumerable: true,
    get() {
      return exitCode;
    },
  });
  return term as MemoryTerminal;
}
