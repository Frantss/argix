export const EMPTY_STRING_ARRAY: readonly string[] = Object.freeze([]);

const isUpperNonAscii = (c: string): boolean => c !== c.toLowerCase();
const isLowerNonAscii = (c: string): boolean => c !== c.toUpperCase();

export function kebab(input: string): string {
  const len = input.length;
  let i = 0;
  // Fast path: check if already lowercase ASCII (most common case for keys like "port", "host", "verbose")
  for (; i < len; i++) {
    const code = input.charCodeAt(i);
    if ((code >= 65 && code <= 90) || code >= 128) break;
  }
  if (i === len) return input;

  let out = i > 0 ? input.slice(0, i) : "";
  for (; i < len; i++) {
    const code = input.charCodeAt(i);
    if (code < 128) {
      if (code >= 65 && code <= 90) {
        if (i > 0) {
          const prev = input.charCodeAt(i - 1);
          const prevUpper = prev >= 65 && prev <= 90;
          const afterWord =
            !prevUpper &&
            prev !== 45 &&
            prev !== 95 &&
            (prev < 128 || !isUpperNonAscii(input.charAt(i - 1)));
          let endsAcronym = false;
          if (prevUpper && i + 1 < len) {
            const next = input.charCodeAt(i + 1);
            endsAcronym =
              (next >= 97 && next <= 122) ||
              (next >= 128 && isLowerNonAscii(input.charAt(i + 1)));
          }
          if (afterWord || endsAcronym) out += "-";
        }
        out += String.fromCharCode(code + 32);
      } else {
        out += input.charAt(i);
      }
    } else {
      const c = input.charAt(i);
      if (isUpperNonAscii(c) && i > 0) {
        const prev = input.charAt(i - 1);
        const next = i + 1 < len ? input.charAt(i + 1) : undefined;
        const afterWord =
          !isUpperNonAscii(prev) && prev !== "-" && prev !== "_";
        const endsAcronym =
          isUpperNonAscii(prev) && next !== undefined && isLowerNonAscii(next);
        if (afterWord || endsAcronym) out += "-";
      }
      out += c.toLowerCase();
    }
  }
  return out;
}

export function isSingleCodePoint(name: string): boolean {
  const len = name.length;
  if (len === 1) return true;
  if (len === 2) {
    const c0 = name.charCodeAt(0);
    const c1 = name.charCodeAt(1);
    return c0 >= 0xd800 && c0 <= 0xdbff && c1 >= 0xdc00 && c1 <= 0xdfff;
  }
  return false;
}

export function spell(name: string): string {
  return isSingleCodePoint(name) ? `-${name}` : `--${name}`;
}

const INVALID_NAME_UNICODE = /[\s=]/u;

export function validName(name: unknown): name is string {
  if (typeof name !== "string") return false;
  const len = name.length;
  if (len === 0 || name.charCodeAt(0) === 45) return false;
  for (let i = 0; i < len; i++) {
    const c = name.charCodeAt(i);
    if (c <= 32 || c === 61) return false;
    if (c >= 128) return !INVALID_NAME_UNICODE.test(name);
  }
  return true;
}

export function toList(
  value: string | readonly string[] | undefined,
): readonly string[] {
  if (value === undefined) return EMPTY_STRING_ARRAY;
  return typeof value === "string" ? [value] : value;
}
