import { createProcessRuntime } from "./process.js";
import {
  createTerminal,
  type Terminal,
  type TerminalOptions,
} from "./terminal.js";

export function terminal(options: TerminalOptions = {}): Terminal {
  return createTerminal(createProcessRuntime("deno", options), options);
}
