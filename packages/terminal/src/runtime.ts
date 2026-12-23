import type { Text } from "./text.js";

export type InteractionResult<T> =
  | { success: true; data: T }
  | { success: false; reason: "cancelled" | "interrupted" | "unavailable" };

export interface Output {
  readonly interactive: boolean;
  readonly columns?: number;
  write(value: string): void;
}

type Cancel = (reason: "cancelled" | "interrupted") => void;
export interface Input {
  readonly interactive: boolean;
  keys(signal: AbortSignal, cancel?: Cancel): AsyncIterable<string>;
}

export interface Runtime {
  readonly stdin: Input;
  readonly stdout: Output;
  readonly stderr: Output;
  readonly argv: readonly string[];
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly signal?: AbortSignal;
  onInterrupt?(interrupt: () => void): () => void;
  setExitCode(code: number): void;
}

export interface PromptHost {
  readonly signal: AbortSignal;
  readonly interactive: boolean;
  readonly unicode: boolean;
  readonly columns: number;
  keycap(key: string): Text;
  keys(cancel: Cancel): AsyncIterable<string>;
  draw(lines: readonly Text[]): void;
  finish(line?: Text): void;
  style(role: "accent" | "success" | "error" | "muted", value: Text): Text;
}
