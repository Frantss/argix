import type { Runtime } from "./runtime.js";
import { dim, green, red, StyledText, type Text, yellow } from "./text.js";

export type Theme = Readonly<
  Record<
    "accent" | "muted" | "success" | "warning" | "error",
    (value: Text) => Text
  >
>;
export const defaultTheme: Theme = Object.freeze({
  accent: yellow,
  muted: dim,
  success: green,
  warning: yellow,
  error: red,
});

const rgb = (r: number, g: number, b: number) => (value: Text) =>
  new StyledText(`38;2;${r};${g};${b}`, [value]);

const dark: Theme = Object.freeze({
  ...defaultTheme,
  accent: rgb(255, 153, 89),
  muted: rgb(182, 182, 173),
  success: rgb(184, 217, 150),
});

const light: Theme = Object.freeze({
  ...defaultTheme,
  accent: rgb(164, 58, 0),
  muted: rgb(87, 87, 80),
  success: rgb(52, 96, 17),
});

export function terminalTheme(env: Runtime["env"]): Theme {
  if (env.COLORTERM !== "truecolor" && env.COLORTERM !== "24bit")
    return defaultTheme;
  const background = env.COLORFGBG?.split(";").at(-1);
  return background === "7" || background === "15" ? light : dark;
}
