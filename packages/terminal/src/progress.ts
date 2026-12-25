import type { PromptHost } from "./runtime.js";
import { type Text, text, width } from "./text.js";

export interface TaskOptions<T> {
  readonly success?: Text | ((value: T) => Text);
  readonly duration?: boolean;
}

export function activities(
  host: PromptHost,
  motion: boolean,
): {
  spinner: (label: Text) => {
    update(next: Text): void;
    stop: () => void;
    success(message?: Text): void;
    error(message?: Text): void;
    readonly visible: boolean;
  };
  progress: (
    label: Text,
    {
      total,
    }: {
      total: number;
    },
  ) => {
    update: (value: number) => void;
    finish: (message?: Text) => void;
    stop: () => void;
  };
  task: <T>(
    label: Text,
    operation: () => Promise<T> | T,
    options?: TaskOptions<T>,
  ) => Promise<T>;
  clear: () => void | undefined;
} {
  let stop: (() => void) | undefined;
  function spinner(label: Text) {
    stop?.();
    const frames = host.unicode ? "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏" : "|/-\\";
    let index = 0;
    let active = true;
    let visible = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    function frame() {
      if (!active) return;
      visible = true;
      host.draw([
        text(
          host.style(
            "accent",
            motion ? frames[index] : host.unicode ? "…" : ".",
          ),
          "  ",
          label,
        ),
      ]);
    }
    const timer = host.interactive
      ? setTimeout(() => {
          frame();
          if (motion)
            interval = setInterval(
              () => {
                index = (index + 1) % frames.length;
                frame();
              },
              host.unicode ? 80 : 90,
            );
        }, 150)
      : undefined;
    function end(line?: Text) {
      if (!active) return;
      active = false;
      clearTimeout(timer);
      clearInterval(interval);
      host.signal.removeEventListener("abort", cancel);
      stop = undefined;
      if (visible || line !== undefined) host.finish(line);
    }
    function cancel() {
      end();
    }
    stop = cancel;
    if (host.signal.aborted) cancel();
    else host.signal.addEventListener("abort", cancel, { once: true });
    return {
      update(next: Text) {
        label = next;
        if (visible) frame();
      },
      stop: cancel,
      success(message: Text = label) {
        end(
          text(host.style("success", host.unicode ? "✔" : "ok"), "  ", message),
        );
      },
      error(message: Text = label) {
        end(
          text(
            host.style("error", host.unicode ? "✖" : "error"),
            "  ",
            message,
          ),
        );
      },
      get visible() {
        return visible;
      },
    };
  }
  function progress(label: Text, { total }: { total: number }) {
    if (!(total > 0 && Number.isFinite(total)))
      throw new RangeError("Expected a positive total");
    const current = spinner(label);
    const reserved = host.unicode ? width(label) + 12 : 40;
    function update(value: number) {
      const count = Math.max(0, Math.min(total, value));
      const cols = Math.max(0, Math.min(20, host.columns - reserved));
      const filled = Math.round((cols * count) / total);
      const percent = Math.round((count / total) * 100);
      current.update(
        text(
          label,
          "  ",
          host.style("accent", (host.unicode ? "█" : "#").repeat(filled)),
          host.style("muted", (host.unicode ? "░" : "-").repeat(cols - filled)),
          host.unicode ? `  ${percent}%` : `  ${count}/${total}`,
        ),
      );
    }
    update(0);
    return {
      update,
      finish: (message: Text = label) => current.success(message),
      stop: current.stop,
    };
  }
  async function task<T>(
    label: Text,
    operation: () => Promise<T> | T,
    options: TaskOptions<T> = {},
  ): Promise<T> {
    const current = spinner(label);
    const start = Date.now();
    try {
      const value = await operation();
      if (
        current.visible ||
        options.success !== undefined ||
        options.duration
      ) {
        const message =
          typeof options.success === "function"
            ? options.success(value)
            : (options.success ?? label);
        current.success(
          options.duration
            ? text(message, host.style("muted", `  ${Date.now() - start}ms`))
            : message,
        );
      }
      return value;
    } finally {
      current.stop();
    }
  }
  return { spinner, progress, task, clear: () => stop?.() };
}
