export class StyledText {
  constructor(
    readonly codes: string,
    readonly children: readonly Text[],
  ) {}
}

export type Text = string | StyledText;
export type Style = (value: Text) => StyledText;

type Stack = readonly string[];
interface Run {
  readonly text: string;
  readonly stack: Stack;
}

const EMPTY: Stack = [];
const RESET = "\x1b[0m";
let _segmenter: Intl.Segmenter | undefined;
function getSegmenter(): Intl.Segmenter {
  if (_segmenter === undefined) {
    _segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
  }
  return _segmenter;
}
const ZERO = /^[\p{Mn}\p{Me}\p{Cf}\p{Cc}]+$/u;
const EMOJI =
  /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|\p{Regional_Indicator}/u;

function isWideCodePoint(code: number): boolean {
  if (code < 0x1100) return false;
  return (
    code <= 0x115f ||
    (code >= 0x2e80 && code <= 0x303e) ||
    (code >= 0x3041 && code <= 0x33ff) ||
    (code >= 0x3400 && code <= 0x4dbf) ||
    (code >= 0x4e00 && code <= 0x9fff) ||
    (code >= 0xa000 && code <= 0xa4cf) ||
    (code >= 0xac00 && code <= 0xd7a3) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xfe30 && code <= 0xfe6f) ||
    (code >= 0xff00 && code <= 0xff60) ||
    (code >= 0xffe0 && code <= 0xffe6) ||
    (code >= 0x20000 && code <= 0x3fffd)
  );
}

function charWidth(grapheme: string): number {
  if (grapheme.length === 1) {
    const code = grapheme.charCodeAt(0);
    if (code >= 0x20 && code <= 0x7e) return 1;
    if (code < 0x20 || code === 0x7f) return 0;
  }
  if (ZERO.test(grapheme)) return 0;
  if (EMOJI.test(grapheme)) return 2;
  const code = grapheme.codePointAt(0) as number;
  return isWideCodePoint(code) ? 2 : 1;
}

function isPurePrintableAscii(s: string): boolean {
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x20 || c > 0x7e) return false;
  }
  return true;
}

function singleLineStringWidth(s: string): number {
  let w = 0;
  const len = s.length;
  for (let i = 0; i < len; i++) {
    const c = s.charCodeAt(i);
    if (c >= 0x20 && c <= 0x7e) {
      w++;
    } else if (c < 0x20 || c === 0x7f) {
      // zero-width control char
    } else if (
      (c >= 0x2010 && c <= 0x2027) ||
      (c >= 0x2500 && c <= 0x257f) ||
      c === 0x2713 ||
      c === 0x00d7
    ) {
      // Common BMP punctuation/box-drawing/icons (—, •, …, ─, │, ┌, ✓, ×)
      w++;
    } else if ((c >= 0x3041 && c <= 0x9fff) || (c >= 0xac00 && c <= 0xd7a3)) {
      // CJK / Kana / Hangul (double-width, non-combining)
      w += 2;
    } else {
      // Combining mark, emoji, surrogate pair, or uncommon script: use Intl.Segmenter
      let total = 0;
      for (const seg of getSegmenter().segment(s)) {
        total += charWidth(seg.segment);
      }
      return total;
    }
  }
  return w;
}

const style =
  (code: string): Style =>
  (value) =>
    new StyledText(code, [value]);

export const bold: Style = style("1");
export const dim: Style = style("2");
export const italic: Style = style("3");
export const underline: Style = style("4");
export const red: Style = style("31");
export const green: Style = style("32");
export const yellow: Style = style("33");
export const blue: Style = style("34");
export const magenta: Style = style("35");
export const cyan: Style = style("36");
export const white: Style = style("37");
export const gray: Style = style("90");

export function text(
  strings: TemplateStringsArray,
  ...values: (Text | number)[]
): StyledText;
export function text(...parts: (Text | number)[]): StyledText;
export function text(...args: unknown[]): StyledText {
  const first = args[0];
  if (Array.isArray(first) && "raw" in first) {
    const strings = first as readonly string[];
    const sLen = strings.length;
    const vLen = args.length - 1;
    const children: Text[] = new Array(sLen + vLen);
    let idx = 0;
    for (let i = 0; i < sLen; i++) {
      children[idx++] = strings[i] as string;
      if (i < vLen) {
        const v = args[i + 1] as Text | number;
        children[idx++] = typeof v === "number" ? String(v) : v;
      }
    }
    return new StyledText("", children);
  }
  const len = args.length;
  const children: Text[] = new Array(len);
  for (let i = 0; i < len; i++) {
    const v = args[i] as Text | number;
    children[i] = typeof v === "number" ? String(v) : v;
  }
  return new StyledText("", children);
}

export function render(
  value: Text,
  options: { colors?: boolean } = {},
): string {
  if (typeof value === "string") return value;
  return options.colors ? emitColored(value, "") : emitPlain(value);
}

function emitPlain(value: Text): string {
  if (typeof value === "string") return value;
  const children = value.children;
  const len = children.length;
  if (len === 0) return "";
  if (len === 1) return emitPlain(children[0] as Text);
  let out = "";
  for (let i = 0; i < len; i++) {
    const c = children[i] as Text;
    out += typeof c === "string" ? c : emitPlain(c);
  }
  return out;
}

function emitColored(value: Text, active: string): string {
  if (typeof value === "string") return value;
  const codes = value.codes;
  const styled = codes !== "";
  const next = styled ? (active === "" ? codes : `${active};${codes}`) : active;
  let out = styled ? `\x1b[${codes}m` : "";
  const children = value.children;
  for (let i = 0; i < children.length; i++) {
    const c = children[i] as Text;
    out += typeof c === "string" ? c : emitColored(c, next);
  }
  if (styled) out += active === "" ? RESET : `${RESET}\x1b[${active}m`;
  return out;
}

function wrapStack(str: string, stack: Stack): Text {
  let node: Text = str;
  for (let i = stack.length - 1; i >= 0; i--) {
    node = new StyledText(stack[i] as string, [node]);
  }
  return node;
}

function fromRuns(runs: readonly Run[]): Text {
  const len = runs.length;
  if (len === 0) return "";
  if (len === 1) {
    const r = runs[0] as Run;
    return wrapStack(r.text, r.stack);
  }
  const nodes: Text[] = [];
  let accStack = (runs[0] as Run).stack;
  let accText = (runs[0] as Run).text;
  for (let i = 1; i < len; i++) {
    const r = runs[i] as Run;
    if (r.stack === accStack) {
      accText += r.text;
    } else {
      nodes.push(wrapStack(accText, accStack));
      accStack = r.stack;
      accText = r.text;
    }
  }
  nodes.push(wrapStack(accText, accStack));
  return nodes.length === 1 ? (nodes[0] as Text) : new StyledText("", nodes);
}

function collectLineRuns(value: Text, stack: Stack, lines: Run[][]): void {
  if (typeof value === "string") {
    if (value.length === 0) return;
    let start = 0;
    let nl = value.indexOf("\n");
    if (nl === -1) {
      (lines[lines.length - 1] as Run[]).push({ text: value, stack });
      return;
    }
    while (nl !== -1) {
      const end = nl > start && value.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
      if (end > start) {
        (lines[lines.length - 1] as Run[]).push({
          text: value.slice(start, end),
          stack,
        });
      }
      lines.push([]);
      start = nl + 1;
      nl = value.indexOf("\n", start);
    }
    if (start < value.length) {
      (lines[lines.length - 1] as Run[]).push({
        text: value.slice(start),
        stack,
      });
    }
    return;
  }
  const next = value.codes === "" ? stack : [...stack, value.codes];
  const children = value.children;
  for (let i = 0; i < children.length; i++) {
    collectLineRuns(children[i] as Text, next, lines);
  }
}

function splitToLineRuns(value: Text): Run[][] {
  const lines: Run[][] = [[]];
  collectLineRuns(value, EMPTY, lines);
  return lines;
}

function runsWidth(runs: readonly Run[]): number {
  let w = 0;
  for (let i = 0; i < runs.length; i++) {
    w += singleLineStringWidth((runs[i] as Run).text);
  }
  return w;
}

function joinTextLines(lines: readonly Text[]): Text {
  const len = lines.length;
  if (len === 0) return "";
  if (len === 1) return lines[0] as Text;
  const out: Text[] = new Array(len * 2 - 1);
  out[0] = lines[0] as Text;
  let idx = 1;
  for (let i = 1; i < len; i++) {
    out[idx++] = "\n";
    out[idx++] = lines[i] as Text;
  }
  return new StyledText("", out);
}

function hasNewline(value: Text): boolean {
  if (typeof value === "string") return value.indexOf("\n") !== -1;
  const children = value.children;
  for (let i = 0; i < children.length; i++) {
    if (hasNewline(children[i] as Text)) return true;
  }
  return false;
}

function singleLineTextWidth(value: Text): number {
  if (typeof value === "string") return singleLineStringWidth(value);
  let w = 0;
  const children = value.children;
  for (let i = 0; i < children.length; i++) {
    const c = children[i] as Text;
    w +=
      typeof c === "string" ? singleLineStringWidth(c) : singleLineTextWidth(c);
  }
  return w;
}

export function width(value: Text): number {
  if (typeof value === "string") {
    if (value.indexOf("\n") === -1) return singleLineStringWidth(value);
    let max = 0;
    let start = 0;
    let nl = value.indexOf("\n");
    while (nl !== -1) {
      const end = nl > start && value.charCodeAt(nl - 1) === 13 ? nl - 1 : nl;
      const w = singleLineStringWidth(value.slice(start, end));
      if (w > max) max = w;
      start = nl + 1;
      nl = value.indexOf("\n", start);
    }
    const lastW = singleLineStringWidth(value.slice(start));
    return Math.max(lastW, max);
  }
  if (!hasNewline(value)) return singleLineTextWidth(value);
  const lines = splitToLineRuns(value);
  let max = 0;
  for (let i = 0; i < lines.length; i++) {
    const w = runsWidth(lines[i] as Run[]);
    if (w > max) max = w;
  }
  return max;
}

function cutString(
  s: string,
  columns: number,
): { text: string; width: number } {
  if (columns <= 0 || s.length === 0) return { text: "", width: 0 };
  if (isPurePrintableAscii(s)) {
    if (s.length <= columns) return { text: s, width: s.length };
    return { text: s.slice(0, columns), width: columns };
  }
  let out = "";
  let used = 0;
  for (const seg of getSegmenter().segment(s)) {
    const w = charWidth(seg.segment);
    if (used + w > columns) break;
    out += seg.segment;
    used += w;
  }
  return { text: out, width: used };
}

function cutRuns(runs: readonly Run[], columns: number): Run[] {
  const out: Run[] = [];
  let remaining = columns;
  for (let i = 0; i < runs.length && remaining > 0; i++) {
    const run = runs[i] as Run;
    const w = singleLineStringWidth(run.text);
    if (w <= remaining) {
      out.push(run);
      remaining -= w;
    } else {
      const cut = cutString(run.text, remaining);
      if (cut.text.length > 0) out.push({ text: cut.text, stack: run.stack });
      break;
    }
  }
  return out;
}

export function truncate(value: Text, columns: number, marker = "…"): Text {
  const limit = Math.max(0, columns);
  if (!hasNewline(value)) {
    if (singleLineTextWidth(value) <= limit) return value;
    const markerW = singleLineStringWidth(marker);
    const room = limit - markerW;
    if (room < 0) return cutString(marker, limit).text;
    if (typeof value === "string") {
      return cutString(value, room).text + marker;
    }
    const runs = splitToLineRuns(value)[0] as Run[];
    const cut = cutRuns(runs, room);
    if (marker.length > 0) cut.push({ text: marker, stack: EMPTY });
    return fromRuns(cut);
  }
  const markerW = singleLineStringWidth(marker);
  const lines = splitToLineRuns(value);
  const outLines: Text[] = new Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as Run[];
    if (runsWidth(line) <= limit) {
      outLines[i] = fromRuns(line);
    } else {
      const room = limit - markerW;
      if (room < 0) {
        outLines[i] = cutString(marker, limit).text;
      } else {
        const cut = cutRuns(line, room);
        if (marker.length > 0) cut.push({ text: marker, stack: EMPTY });
        outLines[i] = fromRuns(cut);
      }
    }
  }
  return joinTextLines(outLines);
}

interface Word {
  readonly runs: Run[];
  readonly width: number;
}

function splitRunsIntoWords(line: readonly Run[]): Word[] {
  const words: Word[] = [];
  let currentRuns: Run[] = [];
  let currentWidth = 0;
  for (let r = 0; r < line.length; r++) {
    const run = line[r] as Run;
    const s = run.text;
    let start = 0;
    let sp = s.indexOf(" ");
    if (sp === -1) {
      if (s.length > 0) {
        currentRuns.push(run);
        currentWidth += singleLineStringWidth(s);
      }
      continue;
    }
    while (sp !== -1) {
      if (sp > start) {
        const part = s.slice(start, sp);
        currentRuns.push({ text: part, stack: run.stack });
        currentWidth += singleLineStringWidth(part);
      }
      if (currentRuns.length > 0) {
        words.push({ runs: currentRuns, width: currentWidth });
        currentRuns = [];
        currentWidth = 0;
      }
      start = sp + 1;
      sp = s.indexOf(" ", start);
    }
    if (start < s.length) {
      const part = s.slice(start);
      currentRuns.push({ text: part, stack: run.stack });
      currentWidth += singleLineStringWidth(part);
    }
  }
  if (currentRuns.length > 0) {
    words.push({ runs: currentRuns, width: currentWidth });
  }
  return words;
}

function sliceRunsPrefix(
  runs: readonly Run[],
  limit: number,
): { head: Run[]; rest: Run[]; restWidth: number } {
  const head: Run[] = [];
  const rest: Run[] = [];
  let remaining = limit;
  let tookAny = false;
  let i = 0;
  for (; i < runs.length; i++) {
    const run = runs[i] as Run;
    const s = run.text;
    if (isPurePrintableAscii(s)) {
      if (s.length <= remaining) {
        head.push(run);
        remaining -= s.length;
        tookAny = true;
      } else {
        const take = !tookAny && remaining === 0 ? 1 : remaining;
        if (take > 0) {
          head.push({ text: s.slice(0, take), stack: run.stack });
          tookAny = true;
        }
        if (take < s.length) {
          rest.push({ text: s.slice(take), stack: run.stack });
        }
        i++;
        break;
      }
    } else {
      let headStr = "";
      let restStart = -1;
      let idx = 0;
      for (const seg of getSegmenter().segment(s)) {
        const w = charWidth(seg.segment);
        if (w > remaining) {
          if (!tookAny && headStr.length === 0) {
            headStr += seg.segment;
            idx += seg.segment.length;
            tookAny = true;
            restStart = idx;
            break;
          }
          restStart = idx;
          break;
        }
        headStr += seg.segment;
        remaining -= w;
        idx += seg.segment.length;
        tookAny = true;
      }
      if (headStr.length > 0) head.push({ text: headStr, stack: run.stack });
      if (restStart !== -1 && restStart < s.length) {
        rest.push({ text: s.slice(restStart), stack: run.stack });
        i++;
        break;
      }
    }
  }
  for (; i < runs.length; i++) {
    rest.push(runs[i] as Run);
  }
  return { head, rest, restWidth: runsWidth(rest) };
}

const SPACE_RUN: Run = { text: " ", stack: EMPTY };

export function wrap(value: Text, columns: number): Text {
  const limit = Math.max(1, columns);
  const inputLines = splitToLineRuns(value);
  const outLines: Text[] = [];
  for (let l = 0; l < inputLines.length; l++) {
    const words = splitRunsIntoWords(inputLines[l] as Run[]);
    if (words.length === 0) {
      outLines.push("");
      continue;
    }
    let current: Run[] = [];
    let used = 0;
    const place = (wordRuns: Run[], wordWidth: number) => {
      let rest = wordRuns;
      let restW = wordWidth;
      while (restW > limit) {
        const split = sliceRunsPrefix(rest, limit);
        outLines.push(fromRuns(split.head));
        rest = split.rest;
        restW = split.restWidth;
      }
      current = rest;
      used = restW;
    };
    for (let w = 0; w < words.length; w++) {
      const word = words[w] as Word;
      if (current.length === 0) {
        place(word.runs, word.width);
      } else if (used + 1 + word.width <= limit) {
        current.push(SPACE_RUN);
        for (let k = 0; k < word.runs.length; k++) {
          current.push(word.runs[k] as Run);
        }
        used += 1 + word.width;
      } else {
        outLines.push(fromRuns(current));
        place(word.runs, word.width);
      }
    }
    outLines.push(fromRuns(current));
  }
  return joinTextLines(outLines);
}

export function indent(value: Text, spaces = 2): Text {
  const n = Math.max(0, spaces);
  if (n === 0) return value;
  const pad = " ".repeat(n);
  if (typeof value === "string") {
    if (value.length === 0) return "";
    if (value.indexOf("\n") === -1) return pad + value;
    const parts = value.split(/\r?\n/);
    for (let i = 0; i < parts.length; i++) {
      if ((parts[i] as string).length > 0) parts[i] = pad + parts[i];
    }
    return parts.join("\n");
  }
  if (!hasNewline(value)) {
    return emitPlain(value).length === 0
      ? value
      : new StyledText("", [pad, value]);
  }
  const lines = splitToLineRuns(value);
  const outLines: Text[] = new Array(lines.length);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] as Run[];
    outLines[i] =
      line.length === 0 ? "" : new StyledText("", [pad, fromRuns(line)]);
  }
  return joinTextLines(outLines);
}

export function list(items: readonly Text[]): Text {
  const outLines: Text[] = [];
  for (let i = 0; i < items.length; i++) {
    const item = items[i] as Text;
    if (!hasNewline(item)) {
      outLines.push(new StyledText("", ["• ", item]));
    } else {
      const lines = splitToLineRuns(item);
      for (let j = 0; j < lines.length; j++) {
        outLines.push(
          new StyledText("", [
            j === 0 ? "• " : "  ",
            fromRuns(lines[j] as Run[]),
          ]),
        );
      }
    }
  }
  return joinTextLines(outLines);
}

export function table(rows: readonly (readonly Text[])[]): Text {
  const rowCount = rows.length;
  if (rowCount === 0) return "";
  const cellWidths: number[][] = new Array(rowCount);
  const colWidths: number[] = [];
  for (let r = 0; r < rowCount; r++) {
    const row = rows[r] as readonly Text[];
    const rw: number[] = new Array(row.length);
    for (let c = 0; c < row.length; c++) {
      const w = width(row[c] as Text);
      rw[c] = w;
      if (w > (colWidths[c] ?? 0)) colWidths[c] = w;
    }
    cellWidths[r] = rw;
  }
  const out: Text[] = [];
  for (let r = 0; r < rowCount; r++) {
    if (r > 0) out.push("\n");
    const row = rows[r] as readonly Text[];
    const rw = cellWidths[r] as number[];
    for (let c = 0; c < row.length; c++) {
      out.push(row[c] as Text);
      if (c < row.length - 1) {
        const gap = (colWidths[c] as number) - (rw[c] as number) + 2;
        out.push(" ".repeat(gap));
      }
    }
  }
  return new StyledText("", out);
}

export function box(value: Text): Text {
  const lines = splitToLineRuns(value);
  const lineWidths: number[] = new Array(lines.length);
  let inner = 0;
  for (let i = 0; i < lines.length; i++) {
    const w = runsWidth(lines[i] as Run[]);
    lineWidths[i] = w;
    if (w > inner) inner = w;
  }
  const bar = "─".repeat(inner + 2);
  const out: Text[] = [`┌${bar}┐`];
  for (let i = 0; i < lines.length; i++) {
    out.push("\n│ ");
    const line = lines[i] as Run[];
    if (line.length > 0) out.push(fromRuns(line));
    out.push(`${" ".repeat(inner - (lineWidths[i] as number) + 1)}│`);
  }
  out.push(`\n└${bar}┘`);
  return new StyledText("", out);
}

export function divider(columns: number): Text {
  return "─".repeat(Math.max(0, columns));
}
