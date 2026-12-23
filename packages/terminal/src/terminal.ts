import { activities } from "./progress.js";
import {
  type GroupPrompts,
  groupPrompts,
  InteractionCancelled,
  type Prompts,
  prompts,
} from "./prompts.js";
import type {
  InteractionResult,
  Output,
  PromptHost,
  Runtime,
} from "./runtime.js";
import { bold, render, type Text, text, truncate } from "./text.js";
import { defaultTheme, type Theme } from "./theme.js";

export interface TerminalOptions extends Partial<Runtime> {
  readonly theme?: Partial<Theme>;
  readonly colors?: boolean;
  readonly unicode?: boolean;
  readonly motion?: boolean;
}

type Activities = Omit<ReturnType<typeof activities>, "clear">;
export interface Group extends GroupPrompts, Activities {
  intro(title: Text): void;
  outro(message: Text): void;
}
export interface Terminal extends Prompts, Activities {
  readonly runtime: Runtime;
  readonly theme: Theme;
  readonly interactive: boolean;
  readonly signal: AbortSignal;
  write(value: Text): void;
  line(value?: Text): void;
  success(message: Text): void;
  info(message: Text): void;
  warn(message: Text): void;
  error(message: Text): void;
  group<T>(
    callback: (group: Group) => T | Promise<T>,
  ): Promise<InteractionResult<T>>;
  session<T>(
    callback: (terminal: Terminal) => Promise<T>,
    signal?: AbortSignal,
  ): Promise<T>;
  clear(): void;
}

export function createTerminal(
  base: Runtime,
  options: TerminalOptions = {},
): Terminal {
  const {
    theme: custom,
    colors,
    unicode = true,
    motion = true,
    ...overrides
  } = options;
  const theme = { ...defaultTheme, ...custom };
  const runtime = { ...base, ...overrides };
  const { stdout, stderr, stdin, env } = runtime;
  const signal = runtime.signal ?? new AbortController().signal;
  const interactive =
    stderr.interactive && stdin.interactive && !env.CI && env.TERM !== "dumb";
  const animate = stderr.interactive && !env.CI && env.TERM !== "dumb";
  const encode = (output: Output, value: Text) =>
    render(value, {
      colors:
        colors ?? (output.interactive && !env.NO_COLOR && env.TERM !== "dumb"),
    });
  const write = (value: Text) => stdout.write(encode(stdout, value));
  const log = (value: Text) => stderr.write(`${encode(stderr, value)}\n`);
  const rail = theme.muted(unicode ? "│  " : "|  ");
  let height = 0;
  function erase() {
    if (!height) return;
    stderr.write(`\r${height > 1 ? `\x1b[${height - 1}A` : ""}\x1b[J`);
    height = 0;
  }
  function host(grouped: boolean): PromptHost {
    const prefix = (value: Text) => (grouped ? text(rail, value) : value);
    return {
      signal,
      interactive,
      unicode,
      get columns() {
        return Math.max(1, (stderr.columns || 80) - (grouped ? 3 : 0));
      },
      keys: (cancel) => stdin.keys(signal, cancel),
      style: (role, value) => theme[role](value),
      draw(lines) {
        erase();
        const body = lines
          .map((line) =>
            encode(
              stderr,
              truncate(
                prefix(line),
                Math.max(1, (stderr.columns || 80) - 1),
                unicode ? "…" : ".",
              ),
            ),
          )
          .join("\r\n");
        height = body ? body.split("\n").length : 0;
        stderr.write(body);
      },
      finish(line) {
        erase();
        if (line !== undefined) log(prefix(line));
      },
    };
  }
  const screen = host(false);
  const active = activities({ ...screen, interactive: animate }, motion);
  const clear = () => {
    active.clear();
    erase();
  };
  return {
    runtime,
    theme,
    interactive,
    signal,
    write,
    line: (value = "") => write(text(value, "\n")),
    info: (value) => log(text(theme.accent("i"), "  ", value)),
    success: (value) =>
      log(text(theme.success(unicode ? "✓" : "ok"), "  ", value)),
    warn: (value) => log(text(theme.warning("!"), "  ", value)),
    error: (value) =>
      log(text(theme.error(unicode ? "×" : "error"), "  ", value)),
    ...prompts(screen),
    ...active,
    clear,
    async group(callback) {
      clear();
      const panel = host(true);
      const work = activities({ ...panel, interactive: animate }, motion);
      try {
        const data = await callback({
          ...groupPrompts(panel),
          ...work,
          intro: (title) =>
            log(text(theme.accent(unicode ? "┌" : "+"), "  ", bold(title))),
          outro: (message) =>
            log(text(theme.success(unicode ? "└" : "+"), "  ", message)),
        });
        return { success: true, data };
      } catch (error) {
        if (error instanceof InteractionCancelled)
          return { success: false, reason: error.reason };
        throw error;
      } finally {
        work.clear();
        erase();
      }
    },
    async session(callback, external = runtime.signal) {
      const controller = new AbortController();
      const interrupt = () => controller.abort();
      if (external?.aborted) interrupt();
      else external?.addEventListener("abort", interrupt, { once: true });
      const unsubscribe = runtime.onInterrupt?.(interrupt);
      const scoped = createTerminal(runtime, {
        theme,
        colors,
        unicode,
        motion,
        signal: controller.signal,
      });
      try {
        return await callback(scoped);
      } finally {
        external?.removeEventListener("abort", interrupt);
        unsubscribe?.();
        scoped.clear();
      }
    },
  };
}
