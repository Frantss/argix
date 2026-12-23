import type { CommandInfo, OptionLikeInfo } from "@argix/describe";
import { words } from "./execute";

function spellings(option: OptionLikeInfo) {
  const flags = [
    `--${option.name}`,
    ...option.aliases.map((a) => (a.length === 1 ? `-${a}` : `--${a}`)),
  ];
  if (option.kind === "flag" && option.negatable)
    flags.push(`--no-${option.name}`);
  return flags;
}

export function complete(
  value: string,
  names: string[],
  lookup: (index: number) => CommandInfo,
): string[] {
  const partial = value.match(/\S*$/)?.[0] ?? "";
  if (!value.trim() || /["'\\]/.test(partial)) return [];
  const matches = (options: string[]) =>
    [...new Set(options)].filter((s) => s.startsWith(partial) && s !== partial);
  try {
    const parts = words(value.slice(0, value.length - partial.length));
    while (/^[A-Za-z_]\w*=/.test(parts[0] ?? "")) parts.shift();
    const cmd = parts.shift();
    if (!cmd) return matches(names);
    const i = names.indexOf(cmd);
    if (i < 0) return [];
    let info = lookup(i);
    const used = new Set<OptionLikeInfo>();
    for (let j = 0; j < parts.length; j++) {
      const part = parts[j];
      if (part === "--" || part === "--help") return [];
      const child = info.commands.find(
        (c) => c.name === part || c.aliases.includes(part),
      );
      if (child?.kind === "command") {
        info = child;
        continue;
      }
      const option = info.options.find((o) =>
        spellings(o).includes(part.split("=")[0]),
      );
      if (!option) continue;
      if (
        option.kind === "option" &&
        !part.includes("=") &&
        ++j >= parts.length
      )
        return [];
      if (
        option.kind === "flag" ||
        (option.kind === "option" && !option.multiple)
      )
        used.add(option);
    }
    const subcommands = info.commands
      .filter((c) => !c.hidden)
      .flatMap((c) => [c.name ?? "", ...c.aliases]);
    const flags = info.options
      .filter((o) => !o.hidden && !used.has(o))
      .flatMap(spellings);
    return matches([...subcommands, ...flags, "--help"]);
  } catch {
    return [];
  }
}
