const isUpper = (c: string): boolean => c !== c.toLowerCase();
const isLowerLetter = (c: string): boolean => c !== c.toUpperCase();

/** camelCase / PascalCase to kebab-case; mirrors the `Kebab` type. */
export function kebab(input: string): string {
  let out = "";
  for (let i = 0; i < input.length; i++) {
    const c = input[i]!;
    if (isUpper(c) && i > 0) {
      const prev = input[i - 1]!;
      const next = input[i + 1];
      const afterWord = !isUpper(prev) && prev !== "-" && prev !== "_";
      const endsAcronym =
        isUpper(prev) && next !== undefined && isLowerLetter(next);
      if (afterWord || endsAcronym) out += "-";
    }
    out += c.toLowerCase();
  }
  return out;
}

export function spell(name: string): string {
  return [...name].length === 1 ? `-${name}` : `--${name}`;
}

export function validName(name: unknown): name is string {
  return (
    typeof name === "string" &&
    name.length > 0 &&
    !name.startsWith("-") &&
    !/[\s=]/u.test(name)
  );
}

export function toList(
  value: string | readonly string[] | undefined,
): readonly string[] {
  if (value === undefined) return [];
  return typeof value === "string" ? [value] : value;
}
