import { activities } from "./progress.js";
import {
  type GroupPrompts,
  groupPrompts,
  InteractionCancelled,
  type Prompts,
  prompts,
} from "./prompts.js";
import type { InteractionResult, PromptHost, Runtime } from "./runtime.js";
import { bold, render, type Text, text, truncate } from "./text.js";
import { keycapStyle, type Theme, terminalTheme } from "./theme.js";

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

const NEVER_ABORTED = new AbortController().signal;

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
  const runtime =
    Object.keys(overrides).length === 0 ? base : { ...base, ...overrides };
  const { stdout, stderr, stdin, env } = runtime;
  const palette = terminalTheme(env);
  const theme = custom === undefined ? palette : { ...palette, ...custom };
  const signal = runtime.signal ?? NEVER_ABORTED;
  const notDumb = env.TERM !== "dumb";
  const interactive =
    stderr.interactive && stdin.interactive && !env.CI && notDumb;
  const animate = stderr.interactive && !env.CI && notDumb;
  const stdoutColors =
    colors ?? (stdout.interactive && !env.NO_COLOR && notDumb);
  const stderrColors =
    colors ?? (stderr.interactive && !env.NO_COLOR && notDumb);
  const encodeStdout = (value: Text) =>
    typeof value === "string" ? value : render(value, { colors: stdoutColors });
  const encodeStderr = (value: Text) =>
    typeof value === "string" ? value : render(value, { colors: stderrColors });
  const write = (value: Text) => stdout.write(encodeStdout(value));
  const log = (value: Text) => stderr.write(`${encodeStderr(value)}\n`);
  let height = 0;
  function erase() {
    if (!height) return;
    stderr.write(`\r${height > 1 ? `\x1b[${height - 1}A` : ""}\x1b[J`);
    height = 0;
  }
  function host(grouped: boolean): PromptHost {
    const rail = grouped ? theme.muted(unicode ? "│  " : "|  ") : undefined;
    const prefix = (value: Text, row = 0) =>
      rail !== undefined && (!unicode || row > 0) ? text(rail, value) : value;
    return {
      signal,
      interactive,
      unicode,
      get columns() {
        return Math.max(
          1,
          (stderr.columns || 80) - (grouped && !unicode ? 3 : 0),
        );
      },
      keycap: keycapStyle(palette, stderrColors),
      keys: (cancel) => stdin.keys(signal, cancel),
      style: (role, value) => theme[role](value),
      draw(lines) {
        erase();
        const body = lines
          .map((line, row) =>
            encodeStderr(
              truncate(
                prefix(line, row),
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
  let _screen: PromptHost | undefined;
  let _prompts: Prompts | undefined;
  let _active: ReturnType<typeof activities> | undefined;
  const getScreen = () => (_screen ??= host(false));
  const getPrompts = () => (_prompts ??= prompts(getScreen()));
  const getActive = () =>
    (_active ??= activities({ ...getScreen(), interactive: animate }, motion));
  const clear = () => {
    _active?.clear();
    erase();
  };
  const self: Terminal = {
    runtime,
    theme,
    interactive,
    signal,
    write,
    line: (value = "") => stdout.write(`${encodeStdout(value)}\n`),
    info: (value) => log(text(theme.accent(unicode ? "●" : "i"), "  ", value)),
    success: (value) =>
      log(text(theme.success(unicode ? "✔" : "ok"), "  ", value)),
    warn: (value) => log(text(theme.warning(unicode ? "▲" : "!"), "  ", value)),
    error: (value) =>
      log(text(theme.error(unicode ? "✖" : "error"), "  ", value)),
    input: (message, config) => getPrompts().input(message, config),
    password: (message, config) => getPrompts().password(message, config),
    confirm: (message, config) => getPrompts().confirm(message, config),
    select: (message, config) => getPrompts().select(message, config),
    multiselect: (message, config) => getPrompts().multiselect(message, config),
    spinner: (label) => getActive().spinner(label),
    progress: (label, opts) => getActive().progress(label, opts),
    task: (label, op, opts) => getActive().task(label, op, opts),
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
            log(text(theme.accent(unicode ? "╭" : "+"), "  ", bold(title))),
          outro: (message) =>
            log(text(theme.success(unicode ? "╰" : "+"), "  ", message)),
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
      if (external === undefined && runtime.onInterrupt === undefined) {
        try {
          return await callback(self);
        } finally {
          self.clear();
        }
      }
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
  return self;
}
