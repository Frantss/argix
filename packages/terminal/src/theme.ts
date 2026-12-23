import { cyan, dim, green, red, type Text, yellow } from "./text.js";

export type Theme = Readonly<
  Record<
    "accent" | "muted" | "success" | "warning" | "error",
    (value: Text) => Text
  >
>;
export const defaultTheme: Theme = Object.freeze({
  accent: cyan,
  muted: dim,
  success: green,
  warning: yellow,
  error: red,
});
