import type { StandardSchemaV1 } from "@standard-schema/spec";
import type { InteractionResult, PromptHost } from "./runtime.js";
import type { Text } from "./text.js";
import { render, text, width } from "./text.js";

export class InteractionCancelled extends Error {
  constructor(readonly reason: "cancelled" | "interrupted" | "unavailable") {
    super(reason);
    this.name = "InteractionCancelled";
  }
}

export interface PromptOption<T> {
  readonly value: T;
  readonly label: Text;
  readonly hint?: Text;
  readonly disabled?: boolean;
  readonly selected?: boolean;
}

export type OptionProvider<T> = (
  query: string,
  signal: AbortSignal,
) => readonly PromptOption<T>[] | Promise<readonly PromptOption<T>[]>;

interface Validation<Output> {
  readonly schema?: StandardSchemaV1<unknown, Output>;
  readonly validateOn?: "adaptive" | "submit" | "change";
}
export interface InputConfig<Output = string> extends Validation<Output> {
  readonly initial?: string;
  readonly placeholder?: Text;
  readonly options?: readonly PromptOption<string>[] | OptionProvider<string>;
  readonly multiline?: boolean;
}
export interface ChoiceConfig<Value, Output = Value>
  extends Validation<Output> {
  readonly options: readonly PromptOption<Value>[] | OptionProvider<Value>;
  readonly initial?: NoInfer<Value>;
  readonly placeholder?: Text;
  readonly searchable?:
    | boolean
    | ((query: string, option: PromptOption<Value>) => boolean);
}
type Result<T, Grouped extends boolean> = Promise<
  Grouped extends true ? T : InteractionResult<T>
>;
export interface Prompts<Grouped extends boolean = false> {
  input<O = string>(message: Text, config?: InputConfig<O>): Result<O, Grouped>;
  password<O = string>(
    message: Text,
    config?: Omit<InputConfig<O>, "multiline" | "options">,
  ): Result<O, Grouped>;
  confirm<O = boolean>(
    message: Text,
    config?: Validation<O> & { readonly initial?: boolean },
  ): Result<O, Grouped>;
  select<const T, O = T>(
    message: Text,
    config: ChoiceConfig<T, O>,
  ): Result<O, Grouped>;
  multiselect<const T, O = T[]>(
    message: Text,
    config: Omit<ChoiceConfig<T, O>, "initial"> & {
      initial?: readonly NoInfer<T>[];
    },
  ): Result<O, Grouped>;
}
export type GroupPrompts = Prompts<true>;

type Kind = "input" | "password" | "confirm" | "select" | "multiselect";
interface Config extends Validation<unknown> {
  initial?: unknown;
  placeholder?: Text;
  multiline?: boolean;
  options?: readonly PromptOption<unknown>[] | OptionProvider<unknown>;
  searchable?:
    | boolean
    | ((query: string, option: PromptOption<unknown>) => boolean);
}
export function prompts(host: PromptHost): Prompts {
  return {
    input: (message, config) => interact(host, "input", message, config),
    password: (message, config) => interact(host, "password", message, config),
    confirm: (message, config) => interact(host, "confirm", message, config),
    select: (message, config) =>
      interact(host, "select", message, config as Config),
    multiselect: (message, config) =>
      interact(host, "multiselect", message, config as Config),
  };
}
export function groupPrompts(host: PromptHost): GroupPrompts {
  const normal = prompts(host);
  async function unwrap<T>(result: Promise<InteractionResult<T>>) {
    const value = await result;
    if (!value.success) throw new InteractionCancelled(value.reason);
    return value.data;
  }
  return {
    input: (message, config) => unwrap(normal.input(message, config)),
    password: (message, config) => unwrap(normal.password(message, config)),
    confirm: (message, config) => unwrap(normal.confirm(message, config)),
    select: (message, config) => unwrap(normal.select(message, config)),
    multiselect: (message, config) =>
      unwrap(normal.multiselect(message, config)),
  };
}

async function interact<T>(
  host: PromptHost,
  kind: Kind,
  message: Text,
  config: Config = {},
): Promise<InteractionResult<T>> {
  if (host.signal.aborted) return { success: false, reason: "interrupted" };
  if (!host.interactive) return { success: false, reason: "unavailable" };
  const multiple = kind === "multiselect";
  const choice = multiple || kind === "select";
  const secret = kind === "password";
  const confirm = kind === "confirm";
  const provider =
    typeof config.options === "function" ? config.options : undefined;
  const searchable = config.searchable ?? (!choice || !!provider);
  const accent = (v: Text) => host.style("accent", v);
  const muted = (v: Text) => host.style("muted", v);
  const pointer = host.unicode ? "❯" : ">";
  const radio = host.unicode && kind === "select";
  const bulk = searchable
    ? { all: "\x01", none: "\x0e", invert: "\x12" }
    : { all: "a", none: "n", invert: "i" };
  const checked = host.style("success", host.unicode ? "■ " : "[x] ");
  const unchecked = muted(host.unicode ? "□ " : "[ ] ");
  const bullet = host.unicode ? "•" : "*";
  const selected = new Map<unknown, Text>();
  let query =
    typeof config.initial === "string" && !choice ? config.initial : "";
  let answer = config.initial === true;
  let matches: readonly PromptOption<unknown>[] = [];
  let cursor = -1;
  let submitted = false;
  let error = "";
  let loading = false;
  let failed = false;
  let closed = false;
  let loadController: AbortController | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let validationTimer: ReturnType<typeof setTimeout> | undefined;
  let revision = 0;
  let pending: Promise<void> | undefined;
  let committed: Text | undefined;
  function current() {
    if (confirm) return answer;
    if (multiple) return [...selected.keys()];
    if (choice) return matches[cursor]?.value;
    return matches[cursor]?.value ?? query;
  }
  function summary(): Text {
    if (secret) return bullet.repeat(4);
    if (confirm) return answer ? "Yes" : "No";
    if (multiple)
      return [...selected.values()].map((v) => render(v)).join(", ");
    return matches[cursor]?.label ?? query;
  }
  function paint() {
    if (closed || host.signal.aborted) return;
    const lines: Text[] = [
      host.unicode ? accent(text("◆  ", message)) : accent(message),
    ];
    if (confirm)
      lines.push(
        host.unicode
          ? text(
              answer ? accent("● Yes") : "○ Yes",
              "   ",
              answer ? "○ No" : accent("● No"),
            )
          : text(
              answer ? accent(`${pointer} Yes`) : "  Yes",
              "   ",
              answer ? "  No" : accent(`${pointer} No`),
            ),
      );
    else if (!choice || searchable) {
      const value = secret ? bullet.repeat([...query].length) : query;
      lines.push(
        text(
          accent(`${pointer} `),
          value || muted(config.placeholder ?? (choice ? "Search" : "")),
        ),
      );
    }
    if (loading) lines.push(muted("Searching..."));
    else if (failed)
      lines.push(
        host.style(
          "error",
          "Could not load choices. Edit the search to retry.",
        ),
      );
    else if (choice && !matches.length) lines.push(muted("No matches"));
    const start = Math.max(0, Math.min(cursor - 3, matches.length - 7));
    for (let i = start; i < Math.min(start + 7, matches.length); i++) {
      const option = matches[i];
      const active = cursor === i;
      const mark = multiple
        ? selected.has(option.value)
          ? checked
          : unchecked
        : "";
      const lead = radio
        ? active
          ? "● "
          : "○ "
        : active
          ? `${pointer} `
          : "  ";
      const row = text(lead, mark, option.label);
      lines.push(
        text(
          active ? accent(row) : option.disabled ? muted(row) : row,
          option.hint ? muted(text("  ", option.hint)) : "",
          option.disabled ? muted(" (disabled)") : "",
        ),
      );
    }
    if (error) lines.push(host.style("error", error));
    function hints(...pairs: [string, string][]) {
      let line: Text = "";
      for (const [key, action] of pairs) {
        const hint = text(host.keycap(key), " ", muted(action));
        const next: Text = line === "" ? hint : text(line, "  ", hint);
        if (line !== "" && width(next) > host.columns - 4) {
          lines.push(line);
          line = hint;
        } else line = next;
      }
      lines.push(line);
    }
    lines.push("");
    const submit: [string, string] = [
      config.multiline ? "ctrl+d" : "enter",
      "submit",
    ];
    const cancel: [string, string] = ["esc", "cancel"];
    if (multiple) {
      hints(
        ["space", "toggle"],
        [searchable ? "ctrl+a" : "a", "all"],
        [searchable ? "ctrl+n" : "n", "none"],
        [searchable ? "ctrl+r" : "i", "invert"],
        submit,
        cancel,
      );
    } else if (confirm) hints(["y/n", "choose"], submit, cancel);
    else if (choice || matches.length)
      hints([host.unicode ? "↑↓" : "arrows", "move"], submit, cancel);
    else hints(submit, cancel);
    host.draw(lines);
  }
  function populate(items: readonly PromptOption<unknown>[], initial: boolean) {
    matches = items.filter((item) => {
      if (typeof searchable === "function") return searchable(query, item);
      if (provider || !searchable || !query) return true;
      return render(text(item.label, " ", item.hint ?? ""))
        .toLowerCase()
        .includes(query.toLowerCase());
    });
    if (multiple && initial)
      for (const item of items) {
        if (
          !item.disabled &&
          (item.selected ||
            (Array.isArray(config.initial) &&
              config.initial.includes(item.value)))
        )
          selected.set(item.value, item.label);
      }
    cursor = choice
      ? matches.findIndex(
          (item) =>
            !item.disabled &&
            initial &&
            (Object.is(item.value, config.initial) || item.selected),
        )
      : -1;
    if (choice && cursor < 0)
      cursor = matches.findIndex((item) => !item.disabled);
  }
  function search(initial = false, immediate = initial) {
    if (!provider) {
      if (typeof config.options !== "function")
        populate(config.options ?? [], initial);
      return;
    }
    loadController?.abort();
    clearTimeout(timer);
    const controller = new AbortController();
    loadController = controller;
    cursor = -1;
    matches = [];
    failed = false;
    loading = true;
    const load = async () => {
      try {
        const items = await provider(query, controller.signal);
        if (!controller.signal.aborted) populate(items, initial);
      } catch {
        if (!controller.signal.aborted) failed = true;
      } finally {
        if (!controller.signal.aborted) {
          loading = false;
          paint();
        }
      }
    };
    pending = undefined;
    if (immediate) pending = load();
    else
      timer = setTimeout(() => {
        pending = load();
      }, 120);
  }
  function move(direction: number) {
    const from = cursor < 0 && direction < 0 ? 0 : cursor;
    for (let step = 1; step <= matches.length; step++) {
      const i = (from + direction * step + matches.length) % matches.length;
      if (!matches[i].disabled) {
        cursor = i;
        return;
      }
    }
  }
  const validate = async () => {
    const value = current();
    return config.schema
      ? await config.schema["~standard"].validate(value)
      : { value };
  };
  function change() {
    const id = ++revision;
    clearTimeout(validationTimer);
    error = "";
    if (
      config.schema &&
      (config.validateOn === "change" ||
        (submitted && config.validateOn !== "submit"))
    ) {
      validationTimer = setTimeout(async () => {
        try {
          const result = await validate();
          if (id === revision) {
            error =
              secret && result.issues
                ? "Invalid password"
                : (result.issues?.[0]?.message ?? "");
            paint();
          }
        } catch {
          if (id === revision) {
            error = "Could not validate this value.";
            paint();
          }
        }
      }, 120);
    }
    paint();
  }
  let stop: () => void;
  const interrupted = new Promise<undefined>((resolve) => {
    stop = () => resolve(undefined);
  });
  let cancelled: "cancelled" | "interrupted" | undefined;
  const abort = () => {
    loadController?.abort();
    stop();
  };
  host.signal.addEventListener("abort", abort, { once: true });
  try {
    search(true);
    const keys = host.keys((reason) => {
      cancelled = reason;
      abort();
    });
    queueMicrotask(paint);
    for await (const key of keys) {
      if (host.signal.aborted || key === "\x03")
        return { success: false, reason: "interrupted" };
      if (key === "\x1b") return { success: false, reason: "cancelled" };
      const enter = key === "\r" || key === "\n";
      const bulkKey =
        multiple &&
        (key === bulk.all || key === bulk.none || key === bulk.invert);
      if (
        bulkKey ||
        (enter && !config.multiline) ||
        (key === "\x04" && config.multiline)
      ) {
        if (choice && loading) {
          if (!pending) search(false, true);
          await Promise.race([pending, interrupted]);
        }
        if (cancelled || host.signal.aborted) break;
        if (choice && (failed || (!multiple && cursor < 0))) continue;
        if (bulkKey) {
          for (const item of matches) {
            if (item.disabled) continue;
            if (
              key === bulk.none ||
              (key === bulk.invert && selected.has(item.value))
            )
              selected.delete(item.value);
            else selected.set(item.value, item.label);
          }
          change();
          continue;
        }
        submitted = true;
        ++revision;
        clearTimeout(validationTimer);
        const result = await Promise.race([validate(), interrupted]);
        if (!result || cancelled || host.signal.aborted) break;
        if (result.issues) {
          error = secret
            ? "Invalid password"
            : (result.issues[0]?.message ?? "Invalid value");
          paint();
          continue;
        }
        committed = text(
          host.unicode ? muted("◇") : host.style("success", "ok"),
          "  ",
          message,
          "  ",
          muted(summary()),
        );
        return { success: true, data: result.value as T };
      }
      if (confirm) {
        if (key.toLowerCase() === "y") answer = true;
        else if (key.toLowerCase() === "n") answer = false;
        else if ([" ", "\t", "\x1b[C", "\x1b[D"].includes(key))
          answer = !answer;
      } else if (key === "\x1b[A" || key === "\x1b[Z") move(-1);
      else if (key === "\x1b[B" || key === "\t") move(1);
      else if (key === " " && multiple) {
        const item = matches[cursor];
        if (item) {
          if (selected.has(item.value)) selected.delete(item.value);
          else selected.set(item.value, item.label);
        }
      } else if (searchable) {
        if (key === "\x7f" || key === "\b")
          query = Array.from(query).slice(0, -1).join("");
        else if (enter && config.multiline) query += "\n";
        else if ([...key].length === 1 && key >= " ") query += key;
        else continue;
        search();
      }
      change();
    }
    return {
      success: false,
      reason: cancelled ?? (host.signal.aborted ? "interrupted" : "cancelled"),
    };
  } finally {
    closed = true;
    ++revision;
    host.signal.removeEventListener("abort", abort);
    abort();
    clearTimeout(timer);
    clearTimeout(validationTimer);
    host.finish(committed);
  }
}
