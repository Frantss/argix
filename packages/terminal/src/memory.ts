import type { Output } from "./runtime.js";
import {
  createTerminal,
  type Terminal,
  type TerminalOptions,
} from "./terminal.js";

export interface MemoryOptions
  extends Omit<TerminalOptions, "stdout" | "stderr" | "stdin"> {
  readonly keys?: readonly string[];
  readonly interactive?: boolean;
  readonly columns?: number;
}
export interface MemoryTerminal extends Terminal {
  readonly stdout: Output & { text: string };
  readonly stderr: Output & { text: string };
  readonly exitCode: number;
}
export function terminal({
  keys = [],
  interactive = keys.length > 0,
  columns = 80,
  ...options
}: MemoryOptions = {}): MemoryTerminal {
  function capture() {
    return {
      interactive,
      columns,
      text: "",
      write(value: string) {
        this.text += value;
      },
    } satisfies Output & { text: string };
  }
  const stdout = capture(),
    stderr = capture();
  let exitCode = 0;
  let index = 0;
  const term = createTerminal(
    {
      argv: [],
      env: {},
      stdout,
      stderr,
      stdin: {
        interactive,
        async *keys(signal) {
          while (!signal.aborted && index < keys.length) yield keys[index++];
        },
      },
      setExitCode(code) {
        exitCode = code;
      },
    },
    options,
  );
  return {
    ...term,
    stdout,
    stderr,
    get exitCode() {
      return exitCode;
    },
  };
}
