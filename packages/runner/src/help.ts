import {
  type AnyCommand,
  type ArgumentInfo,
  type CommandInfo,
  type Deprecated,
  type Issue,
  inspect,
  type LazyInfo,
  type OptionLikeInfo,
  resolveCommand,
} from "@argix/describe";
import {
  bold,
  defaultTheme,
  indent,
  type Text,
  type Theme,
  table,
  text,
  width,
  wrap,
} from "@argix/terminal";

type Row = readonly [Text, Text];

interface Entry {
  readonly section: string;
  readonly group: string | undefined;
  readonly row: Row;
}

const sections = ["Commands", "Arguments", "Options", "Global options"];

function lines(values: readonly Text[]): Text {
  const len = values.length;
  if (len === 0) return "";
  if (len === 1) return values[0] as Text;
  const out: Text[] = new Array(len * 2 - 1);
  out[0] = values[0] as Text;
  let idx = 1;
  for (let i = 1; i < len; i++) {
    out[idx++] = "\n";
    out[idx++] = values[i] as Text;
  }
  return text(...out);
}

function joined(values: readonly Text[], separator: string): Text {
  const len = values.length;
  if (len === 0) return "";
  if (len === 1) return values[0] as Text;
  const out: Text[] = new Array(len * 2 - 1);
  out[0] = values[0] as Text;
  let idx = 1;
  for (let i = 1; i < len; i++) {
    out[idx++] = separator;
    out[idx++] = values[i] as Text;
  }
  return text(...out);
}

function isSingleCodePoint(name: string): boolean {
  const len = name.length;
  if (len === 1) return true;
  if (len === 2) {
    const c0 = name.charCodeAt(0);
    const c1 = name.charCodeAt(1);
    return c0 >= 0xd800 && c0 <= 0xdbff && c1 >= 0xdc00 && c1 <= 0xdfff;
  }
  return false;
}

function spell(name: string): string {
  return isSingleCodePoint(name) ? `-${name}` : `--${name}`;
}

function spellingsOf(option: OptionLikeInfo): string[] {
  const aliases = option.aliases;
  const out: string[] = [spell(option.name)];
  for (let i = 0; i < aliases.length; i++) {
    out.push(spell(aliases[i] as string));
  }
  if (option.kind === "flag" && option.negatable) {
    out.push(`--no-${option.name}`);
  }
  return out;
}

function isShort(spelling: string): boolean {
  const len = spelling.length;
  if (len === 2) return spelling.charCodeAt(1) !== 45;
  if (len === 3) {
    const c1 = spelling.charCodeAt(1);
    const c2 = spelling.charCodeAt(2);
    return c1 >= 0xd800 && c1 <= 0xdbff && c2 >= 0xdc00 && c2 <= 0xdfff;
  }
  return false;
}

function spellingLabel(
  spellings: readonly string[],
  suffix: string,
  pad: boolean,
): string {
  const shorts: string[] = [];
  const longs: string[] = [];
  for (let i = 0; i < spellings.length; i++) {
    const s = spellings[i] as string;
    if (isShort(s)) shorts.push(s);
    else longs.push(s);
  }
  const ordered =
    shorts.length === 0
      ? longs
      : longs.length === 0
        ? shorts
        : [...shorts, ...longs];
  const label = `${ordered.join(", ")}${suffix}`;
  return pad && shorts.length === 0 ? `    ${label}` : label;
}

function optionLabel(
  option: OptionLikeInfo,
  rawSpellings: readonly string[],
  pad: boolean,
): string {
  let spellings = rawSpellings;
  if (
    option.kind === "flag" &&
    option.negatable &&
    !isSingleCodePoint(option.name)
  ) {
    const negation = `--no-${option.name}`;
    const positive = `--${option.name}`;
    const merged = `--[no-]${option.name}`;
    const next: string[] = [];
    for (let i = 0; i < rawSpellings.length; i++) {
      const s = rawSpellings[i] as string;
      if (s === negation) continue;
      next.push(s === positive ? merged : s);
    }
    spellings = next;
  }
  const suffix = option.kind === "option" ? ` <${option.metavar}>` : "";
  return spellingLabel(spellings, suffix, pad);
}

function deprecation(deprecated: Deprecated): string {
  const details: string[] = [];
  if (deprecated.since !== undefined) details.push(`since ${deprecated.since}`);
  if (deprecated.removal !== undefined)
    details.push(`removal ${deprecated.removal}`);
  if (deprecated.message !== undefined) details.push(deprecated.message);
  if (deprecated.replacement !== undefined)
    details.push(`use ${deprecated.replacement}`);
  return details.length === 0
    ? "deprecated"
    : `deprecated: ${details.join("; ")}`;
}

interface Note {
  readonly value: string;
  readonly tone: "muted" | "warning";
}

function describeRow(
  description: string | undefined,
  notes: readonly Note[],
  theme: Theme,
): Text {
  if (notes.length === 0) {
    return description !== undefined && description !== "" ? description : "";
  }
  const parts: Text[] = [];
  if (description !== undefined && description !== "") parts.push(description);
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i] as Note;
    const value = `[${note.value}]`;
    parts.push(
      note.tone === "warning" ? theme.warning(value) : theme.muted(value),
    );
  }
  return joined(parts, " ");
}

function commonNotes(deprecated: Deprecated | undefined): Note[] {
  return deprecated === undefined
    ? []
    : [{ value: deprecation(deprecated), tone: "warning" }];
}

function optionNotes(option: OptionLikeInfo): Note[] {
  const notes: Note[] = [];
  if (option.kind === "option") {
    if (option.required === true)
      notes.push({ value: "required", tone: "warning" });
    if (option.defaultDescription !== undefined)
      notes.push({
        value: `default: ${option.defaultDescription}`,
        tone: "muted",
      });
    if (option.multiple) notes.push({ value: "repeatable", tone: "muted" });
  } else if (option.kind === "count") {
    notes.push({ value: "repeatable", tone: "muted" });
  } else if (option.default !== undefined) {
    notes.push({ value: `default: ${option.default}`, tone: "muted" });
  }
  if (option.env !== undefined)
    notes.push({ value: `env: ${option.env}`, tone: "muted" });
  if (option.deprecated !== undefined)
    notes.push({ value: deprecation(option.deprecated), tone: "warning" });
  return notes;
}

function argumentNotes(argument: ArgumentInfo): Note[] {
  const notes: Note[] = [];
  if (argument.required === true)
    notes.push({ value: "required", tone: "warning" });
  if (argument.defaultDescription !== undefined)
    notes.push({
      value: `default: ${argument.defaultDescription}`,
      tone: "muted",
    });
  if (argument.multiple) notes.push({ value: "repeatable", tone: "muted" });
  if (argument.deprecated !== undefined)
    notes.push({ value: deprecation(argument.deprecated), tone: "warning" });
  return notes;
}

function usageArgument(argument: ArgumentInfo): string {
  const metavar = argument.metavar ?? argument.name.toUpperCase();
  const label =
    argument.required === true
      ? `<${metavar}>`
      : argument.required === false
        ? `[${metavar}]`
        : metavar;
  return argument.multiple ? `${label}...` : label;
}

function matches(child: CommandInfo | LazyInfo, segment: string): boolean {
  return child.name === segment || child.aliases.includes(segment);
}

function locateSyncOrAsync(
  cli: AnyCommand,
  path: readonly string[],
): CommandInfo[] | Promise<CommandInfo[]> {
  let current = inspect(cli);
  const chain: CommandInfo[] = [current];
  for (let index = 0; index < path.length; index++) {
    const segment = path[index] as string;
    const child = current.commands.find((c) => matches(c, segment));
    if (child === undefined) {
      const where = path.slice(0, index).join(" ");
      const known = current.commands
        .filter((c) => !c.hidden)
        .map((c) => c.name);
      throw new TypeError(
        `unknown command "${segment}"${where === "" ? "" : ` in "${where}"`}${
          known.length === 0 ? "" : `; available: ${known.join(", ")}`
        }`,
      );
    }
    if (child.kind === "lazy") {
      return finishLocateAsync(child, chain, path, index + 1);
    }
    current = child;
    chain.push(current);
  }
  return chain;
}

export async function commandForHelp(
  cli: AnyCommand,
  path: readonly string[],
): Promise<CommandInfo> {
  const chain = await locateSyncOrAsync(cli, path);
  return chain[chain.length - 1] as CommandInfo;
}

async function finishLocateAsync(
  firstLazy: LazyInfo,
  chain: CommandInfo[],
  path: readonly string[],
  startIndex: number,
): Promise<CommandInfo[]> {
  let current = await resolveCommand(firstLazy);
  chain.push(current);
  for (let index = startIndex; index < path.length; index++) {
    const segment = path[index] as string;
    const child = current.commands.find((c) => matches(c, segment));
    if (child === undefined) {
      const where = path.slice(0, index).join(" ");
      const known = current.commands
        .filter((c) => !c.hidden)
        .map((c) => c.name);
      throw new TypeError(
        `unknown command "${segment}"${where === "" ? "" : ` in "${where}"`}${
          known.length === 0 ? "" : `; available: ${known.join(", ")}`
        }`,
      );
    }
    current = child.kind === "lazy" ? await resolveCommand(child) : child;
    chain.push(current);
  }
  return chain;
}

function isDefault(parent: CommandInfo, child: CommandInfo | LazyInfo) {
  return (
    parent.defaultCommand !== undefined &&
    (parent.defaultCommand === child.name ||
      child.aliases.includes(parent.defaultCommand))
  );
}

function renderHelp(
  chain: CommandInfo[],
  path: readonly string[],
  theme: Theme,
  columns: number,
  depth = 1,
): Text {
  const root = chain[0] as CommandInfo;
  const info = chain[chain.length - 1] as CommandInfo;
  let title = root.name ?? "cli";
  for (let i = 1; i < chain.length; i++) {
    const c = chain[i] as CommandInfo;
    title += ` ${c.name ?? c.key ?? ""}`;
  }

  const spellingCache = new Map<OptionLikeInfo, string[]>();
  const getSpellings = (o: OptionLikeInfo): string[] => {
    let s = spellingCache.get(o);
    if (s === undefined) {
      s = spellingsOf(o);
      spellingCache.set(o, s);
    }
    return s;
  };

  const taken = new Set<string>();
  for (let i = 0; i < info.options.length; i++) {
    const s = getSpellings(info.options[i] as OptionLikeInfo);
    for (let j = 0; j < s.length; j++) taken.add(s[j] as string);
  }
  const inherited: OptionLikeInfo[] = [];
  for (let c = chain.length - 2; c >= 0; c--) {
    const ancestor = chain[c] as CommandInfo;
    for (let i = 0; i < ancestor.options.length; i++) {
      const o = ancestor.options[i] as OptionLikeInfo;
      const s = getSpellings(o);
      let conflict = false;
      for (let j = 0; j < s.length; j++) {
        if (taken.has(s[j] as string)) {
          conflict = true;
          break;
        }
      }
      if (!conflict) inherited.push(o);
    }
    for (let i = 0; i < ancestor.options.length; i++) {
      const s = getSpellings(ancestor.options[i] as OptionLikeInfo);
      for (let j = 0; j < s.length; j++) taken.add(s[j] as string);
    }
  }

  const availableBuiltins: { spellings: string[]; description: string }[] = [];
  const helpSpellings: string[] = [];
  if (!taken.has("-h")) helpSpellings.push("-h");
  if (!taken.has("--help")) helpSpellings.push("--help");
  if (helpSpellings.length > 0) {
    availableBuiltins.push({
      spellings: helpSpellings,
      description: "Show help",
    });
  }
  if (root.version !== undefined) {
    const verSpellings: string[] = [];
    if (!taken.has("-V")) verSpellings.push("-V");
    if (!taken.has("--version")) verSpellings.push("--version");
    if (verSpellings.length > 0) {
      availableBuiltins.push({
        spellings: verSpellings,
        description: "Show version",
      });
    }
  }

  let pad = false;
  for (let i = 0; i < info.options.length && !pad; i++) {
    const o = info.options[i] as OptionLikeInfo;
    if (o.hidden) continue;
    const s = getSpellings(o);
    for (let j = 0; j < s.length; j++) {
      if (isShort(s[j] as string)) {
        pad = true;
        break;
      }
    }
  }
  for (let i = 0; i < inherited.length && !pad; i++) {
    const o = inherited[i] as OptionLikeInfo;
    if (o.hidden) continue;
    const s = getSpellings(o);
    for (let j = 0; j < s.length; j++) {
      if (isShort(s[j] as string)) {
        pad = true;
        break;
      }
    }
  }
  for (let i = 0; i < availableBuiltins.length && !pad; i++) {
    const s = (availableBuiltins[i] as { spellings: string[] }).spellings;
    for (let j = 0; j < s.length; j++) {
      if (isShort(s[j] as string)) {
        pad = true;
        break;
      }
    }
  }

  const entries: Entry[] = [];
  if (!Number.isSafeInteger(depth) || depth < 1)
    throw new RangeError("Help depth must be a positive integer");
  const addCommands = (parent: CommandInfo, prefix: string, levels: number) => {
    for (const child of parent.commands) {
      if (child.hidden) continue;
      const notes: Note[] = [];
      if (isDefault(parent, child))
        notes.push({ value: "default", tone: "muted" });
      if (child.deprecated !== undefined)
        notes.push({ value: deprecation(child.deprecated), tone: "warning" });
      const name = prefix + child.name;
      const labels = [name, ...child.aliases.map((alias) => prefix + alias)];
      entries.push({
        section: "Commands",
        group: child.group,
        row: [
          theme.accent(labels.join(", ")),
          describeRow(child.description, notes, theme),
        ],
      });
      if (levels > 1 && child.kind === "command")
        addCommands(child, `${name} `, levels - 1);
    }
  };
  addCommands(info, "", depth);
  for (let i = 0; i < info.arguments.length; i++) {
    const argument = info.arguments[i] as ArgumentInfo;
    if (argument.hidden) continue;
    entries.push({
      section: "Arguments",
      group: argument.group,
      row: [
        theme.accent(argument.metavar ?? argument.name.toUpperCase()),
        describeRow(argument.description, argumentNotes(argument), theme),
      ],
    });
  }
  if (info.rest !== undefined && !info.rest.hidden) {
    entries.push({
      section: "Arguments",
      group: info.rest.group,
      row: [
        theme.accent(`${info.rest.metavar ?? info.rest.name}...`),
        describeRow(
          info.rest.description,
          commonNotes(info.rest.deprecated),
          theme,
        ),
      ],
    });
  }
  for (let i = 0; i < info.options.length; i++) {
    const o = info.options[i] as OptionLikeInfo;
    if (o.hidden) continue;
    entries.push({
      section: "Options",
      group: o.group,
      row: [
        theme.accent(optionLabel(o, getSpellings(o), pad)),
        describeRow(o.description, optionNotes(o), theme),
      ],
    });
  }
  for (let i = 0; i < availableBuiltins.length; i++) {
    const b = availableBuiltins[i] as {
      spellings: string[];
      description: string;
    };
    entries.push({
      section: "Options",
      group: undefined,
      row: [theme.accent(spellingLabel(b.spellings, "", pad)), b.description],
    });
  }
  for (let i = 0; i < inherited.length; i++) {
    const o = inherited[i] as OptionLikeInfo;
    if (o.hidden) continue;
    entries.push({
      section: "Global options",
      group: o.group,
      row: [
        theme.accent(optionLabel(o, getSpellings(o), pad)),
        describeRow(o.description, optionNotes(o), theme),
      ],
    });
  }

  let visibleCommands = false;
  for (let i = 0; i < info.commands.length; i++) {
    if (!(info.commands[i] as CommandInfo | LazyInfo).hidden) {
      visibleCommands = true;
      break;
    }
  }
  const usageParts = [title, "[options]"];
  for (let i = 0; i < info.arguments.length; i++) {
    const argument = info.arguments[i] as ArgumentInfo;
    if (!argument.hidden) usageParts.push(usageArgument(argument));
  }
  if (visibleCommands)
    usageParts.push(
      info.defaultCommand === undefined ? "<command>" : "[command]",
    );
  if (info.rest !== undefined && !info.rest.hidden)
    usageParts.push(`[-- ${info.rest.metavar ?? info.rest.name}...]`);

  const blocks: Text[] = [];
  const available = Math.max(1, columns - 2);
  const fit = (value: Text, limit = columns) =>
    width(value) > limit ? wrap(value, limit) : value;

  const head: Text[] = [
    path.length === 0 && info.version !== undefined
      ? joined([bold(title), theme.muted(info.version)], " ")
      : bold(title),
  ];
  if (info.description !== undefined && info.description !== "")
    head.push(fit(info.description));
  if (info.deprecated !== undefined)
    head.push(
      theme.warning(
        `Deprecated${deprecation(info.deprecated).slice("deprecated".length)}`,
      ),
    );
  blocks.push(lines(head));

  blocks.push(
    lines([bold("Usage"), indent(fit(usageParts.join(" "), available), 2)]),
  );

  const grouped = new Map<string, Entry[]>();
  for (let i = 0; i < sections.length; i++)
    grouped.set(sections[i] as string, []);
  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] as Entry;
    const key = entry.group ?? entry.section;
    let list = grouped.get(key);
    if (list === undefined) {
      list = [];
      grouped.set(key, list);
    }
    list.push(entry);
  }
  for (const [name, list] of grouped) {
    if (list.length === 0) continue;
    const rows: (readonly Text[])[] = new Array(list.length);
    for (let i = 0; i < list.length; i++) {
      const row = (list[i] as Entry).row;
      rows[i] = width(row[1]) > 0 ? row : [row[0]];
    }
    const aligned = table(rows);
    const body =
      width(aligned) <= available
        ? aligned
        : lines(
            rows.flatMap(([label, description]) => {
              const parts: Text[] = [fit(label as Text, available)];
              if (description)
                parts.push(indent(fit(description, available - 2)));
              return parts;
            }),
          );
    blocks.push(lines([bold(name), indent(body)]));
  }

  if (info.examples.length > 0)
    blocks.push(lines([bold("Examples"), indent(lines(info.examples), 2)]));

  return joined(blocks, "\n\n");
}

export function help(
  cli: AnyCommand,
  path: readonly string[] = [],
  theme: Theme = defaultTheme,
  columns = 80,
  depth = 1,
): Promise<Text> {
  try {
    const chain = locateSyncOrAsync(cli, path);
    if (chain instanceof Promise) {
      return chain.then((c) => renderHelp(c, path, theme, columns, depth));
    }
    return Promise.resolve(renderHelp(chain, path, theme, columns, depth));
  } catch (err) {
    return Promise.reject(err);
  }
}

export function version(cli: AnyCommand): Text {
  const info = inspect(cli);
  const name = info.name ?? "cli";
  return text(info.version === undefined ? name : `${name} ${info.version}`);
}

export function diagnostic(issue: Issue, theme: Theme = defaultTheme): Text {
  const where = (issue.path ?? []).map(String).join(".");
  const first =
    where === ""
      ? text(issue.message)
      : joined([theme.accent(text(where)), text(issue.message)], ": ");
  const suggestions = issue.suggestions ?? [];
  if (suggestions.length === 0) return first;
  const hint = theme.muted(
    text(`Did you mean ${suggestions.map((s) => `\`${s}\``).join(" or ")}?`),
  );
  return lines([first, indent(hint, 2)]);
}
