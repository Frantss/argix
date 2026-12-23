export class StyledText {
  constructor(
    readonly codes: string,
    readonly children: readonly Text[],
  ) {}
}

export type Text = string | StyledText;
export type Style = (value: Text) => StyledText;

type Stack = readonly string[];
type Atom = { readonly char: string; readonly stack: Stack };

const EMPTY: Stack = [];
const RESET = "\x1b[0m";
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
const ZERO = /^[\p{Mn}\p{Me}\p{Cf}\p{Cc}]+$/u;
const EMOJI =
  /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Regional_Indicator}/u;
const WIDE: readonly (readonly [number, number])[] = [
  [0x1100, 0x115f],
  [0x2e80, 0x303e],
  [0x3041, 0x33ff],
  [0x3400, 0x4dbf],
  [0x4e00, 0x9fff],
  [0xa000, 0xa4cf],
  [0xac00, 0xd7a3],
  [0xf900, 0xfaff],
  [0xfe30, 0xfe6f],
  [0xff00, 0xff60],
  [0xffe0, 0xffe6],
  [0x20000, 0x3fffd],
];

const style =
  (code: string): Style =>
  (value) =>
    new StyledText(code, [value]);

export const bold = style("1");
export const dim = style("2");
export const italic = style("3");
export const underline = style("4");
export const red = style("31");
export const green = style("32");
export const yellow = style("33");
export const blue = style("34");
export const magenta = style("35");
export const cyan = style("36");
export const white = style("37");
export const gray = style("90");

export function text(
  strings: TemplateStringsArray,
  ...values: (Text | number)[]
): StyledText;
export function text(...parts: (Text | number)[]): StyledText;
export function text(...args: unknown[]): StyledText {
  const first = args[0];
  if (Array.isArray(first) && "raw" in first) {
    const strings = first as readonly string[];
    const values = args.slice(1) as (Text | number)[];
    const children: Text[] = [];
    strings.forEach((string, i) => {
      children.push(string);
      if (i < values.length) children.push(part(values[i] as Text | number));
    });
    return new StyledText("", children);
  }
  return new StyledText("", (args as (Text | number)[]).map(part));
}

const part = (value: Text | number): Text =>
  typeof value === "number" ? String(value) : value;

export function render(
  value: Text,
  options: { colors?: boolean } = {},
): string {
  return emit(value, EMPTY, options.colors ?? false);
}

function emit(value: Text, active: Stack, colors: boolean): string {
  if (typeof value === "string") return value;
  const styled = colors && value.codes !== "";
  const next = styled ? [...active, value.codes] : active;
  let out = styled ? `\x1b[${value.codes}m` : "";
  for (const child of value.children) out += emit(child, next, colors);
  if (styled) out += RESET + (active.length ? `\x1b[${active.join(";")}m` : "");
  return out;
}

function toAtoms(value: Text, stack: Stack = EMPTY): Atom[] {
  if (typeof value === "string") {
    return Array.from(segmenter.segment(value), (s) => ({
      char: s.segment,
      stack,
    }));
  }
  const next = value.codes === "" ? stack : [...stack, value.codes];
  return value.children.flatMap((child) => toAtoms(child, next));
}

function fromAtoms(atoms: readonly Atom[]): Text {
  const runs: { stack: Stack; chars: string }[] = [];
  for (const atom of atoms) {
    const last = runs[runs.length - 1];
    if (last && last.stack === atom.stack) last.chars += atom.char;
    else runs.push({ stack: atom.stack, chars: atom.char });
  }
  const nodes = runs.map((run) => {
    let node: Text = run.chars;
    for (let i = run.stack.length - 1; i >= 0; i--) {
      node = new StyledText(run.stack[i] as string, [node]);
    }
    return node;
  });
  if (nodes.length === 0) return "";
  if (nodes.length === 1) return nodes[0] as Text;
  return new StyledText("", nodes);
}

function charWidth(grapheme: string): number {
  if (ZERO.test(grapheme)) return 0;
  if (EMOJI.test(grapheme)) return 2;
  const code = grapheme.codePointAt(0) as number;
  return WIDE.some(([from, to]) => code >= from && code <= to) ? 2 : 1;
}

const atomsWidth = (atoms: readonly Atom[]) =>
  atoms.reduce((sum, a) => sum + charWidth(a.char), 0);

function splitLines(atoms: readonly Atom[]): Atom[][] {
  const lines: Atom[][] = [[]];
  for (const atom of atoms) {
    if (atom.char === "\n" || atom.char === "\r\n") lines.push([]);
    else (lines[lines.length - 1] as Atom[]).push(atom);
  }
  return lines;
}

const NEWLINE: Atom = { char: "\n", stack: EMPTY };
const SPACE: Atom = { char: " ", stack: EMPTY };

function joinLines(lines: readonly (readonly Atom[])[]): Text {
  const atoms: Atom[] = [];
  lines.forEach((line, i) => {
    if (i > 0) atoms.push(NEWLINE);
    atoms.push(...line);
  });
  return fromAtoms(atoms);
}

const mapLines = (value: Text, fn: (line: Atom[]) => Atom[][]) =>
  joinLines(splitLines(toAtoms(value)).flatMap(fn));

const plainAtoms = (value: string): Atom[] => toAtoms(value);

export function width(value: Text): number {
  return Math.max(...splitLines(toAtoms(value)).map(atomsWidth));
}

function cut(atoms: readonly Atom[], columns: number): Atom[] {
  const out: Atom[] = [];
  let used = 0;
  for (const atom of atoms) {
    const w = charWidth(atom.char);
    if (used + w > columns) break;
    out.push(atom);
    used += w;
  }
  return out;
}

export function truncate(value: Text, columns: number, marker = "…"): Text {
  const limit = Math.max(0, columns);
  const markerAtoms = plainAtoms(marker);
  return mapLines(value, (line) => {
    if (atomsWidth(line) <= limit) return [line];
    const room = limit - atomsWidth(markerAtoms);
    if (room < 0) return [cut(markerAtoms, limit)];
    return [[...cut(line, room), ...markerAtoms]];
  });
}

function splitWords(line: readonly Atom[]): Atom[][] {
  const words: Atom[][] = [];
  let current: Atom[] = [];
  for (const atom of line) {
    if (atom.char === " ") {
      if (current.length) words.push(current);
      current = [];
    } else current.push(atom);
  }
  if (current.length) words.push(current);
  return words;
}

export function wrap(value: Text, columns: number): Text {
  const limit = Math.max(1, columns);
  return mapLines(value, (line) => {
    const out: Atom[][] = [];
    let current: Atom[] = [];
    let used = 0;
    const place = (word: Atom[]) => {
      let rest = word;
      while (atomsWidth(rest) > limit) {
        let head = cut(rest, limit);
        if (head.length === 0) head = rest.slice(0, 1);
        out.push(head);
        rest = rest.slice(head.length);
      }
      current = rest;
      used = atomsWidth(rest);
    };
    for (const word of splitWords(line)) {
      const w = atomsWidth(word);
      if (current.length === 0) place(word);
      else if (used + 1 + w <= limit) {
        current = [...current, SPACE, ...word];
        used += 1 + w;
      } else {
        out.push(current);
        place(word);
      }
    }
    out.push(current);
    return out;
  });
}

export function indent(value: Text, spaces = 2): Text {
  const pad = Array.from({ length: Math.max(0, spaces) }, () => SPACE);
  return mapLines(value, (line) => [line.length ? [...pad, ...line] : line]);
}

export function list(items: readonly Text[]): Text {
  return joinLines(
    items.flatMap((item) =>
      splitLines(toAtoms(item)).map((line, i) => [
        ...plainAtoms(i === 0 ? "• " : "  "),
        ...line,
      ]),
    ),
  );
}

export function table(rows: readonly (readonly Text[])[]): Text {
  const cells = rows.map((row) => row.map((cell) => toAtoms(cell)));
  const widths: number[] = [];
  for (const row of cells) {
    row.forEach((cell, i) => {
      widths[i] = Math.max(widths[i] ?? 0, atomsWidth(cell));
    });
  }
  return joinLines(
    cells.map((row) => {
      const line: Atom[] = [];
      row.forEach((cell, i) => {
        line.push(...cell);
        if (i < row.length - 1) {
          const gap = (widths[i] as number) - atomsWidth(cell) + 2;
          for (let n = 0; n < gap; n++) line.push(SPACE);
        }
      });
      return line;
    }),
  );
}

export function box(value: Text): Text {
  const lines = splitLines(toAtoms(value));
  const inner = Math.max(...lines.map(atomsWidth));
  const bar = "─".repeat(inner + 2);
  const body = lines.map((line) => {
    const fill = Array.from(
      { length: inner - atomsWidth(line) + 1 },
      () => SPACE,
    );
    return [...plainAtoms("│ "), ...line, ...fill, ...plainAtoms("│")];
  });
  return joinLines([plainAtoms(`┌${bar}┐`), ...body, plainAtoms(`└${bar}┘`)]);
}

export function divider(columns: number): Text {
  return "─".repeat(Math.max(0, columns));
}
