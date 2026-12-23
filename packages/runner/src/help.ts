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
  return text(...values.flatMap((v, i) => (i === 0 ? [v] : ["\n", v])));
}

function joined(values: readonly Text[], separator: string): Text {
  return text(...values.flatMap((v, i) => (i === 0 ? [v] : [separator, v])));
}

function spell(name: string): string {
  return [...name].length === 1 ? `-${name}` : `--${name}`;
}

function spellingsOf(option: OptionLikeInfo): string[] {
  const spellings = [option.name, ...option.aliases].map(spell);
  if (option.kind === "flag" && option.negatable)
    spellings.push(`--no-${option.name}`);
  return spellings;
}

function isShort(spelling: string): boolean {
  return [...spelling].length === 2 && spelling[1] !== "-";
}

function spellingLabel(
  spellings: readonly string[],
  suffix: string,
  pad: boolean,
): string {
  const ordered = [
    ...spellings.filter(isShort),
    ...spellings.filter((s) => !isShort(s)),
  ];
  const label = `${ordered.join(", ")}${suffix}`;
  return pad && !isShort(ordered[0] ?? "") ? `    ${label}` : label;
}

function optionLabel(option: OptionLikeInfo, pad: boolean): string {
  let spellings = spellingsOf(option);
  if (option.kind === "flag" && option.negatable) {
    const negation = `--no-${option.name}`;
    const positive = spell(option.name);
    const merged =
      [...option.name].length > 1 ? `--[no-]${option.name}` : undefined;
    spellings = spellings.flatMap((s) => {
      if (merged === undefined) return [s];
      if (s === negation) return [];
      return s === positive ? [merged] : [s];
    });
  }
  const suffix = option.kind === "option" ? ` <${option.metavar}>` : "";
  return spellingLabel(spellings, suffix, pad);
}

function deprecation(deprecated: Deprecated): string {
  const details = [
    deprecated.since === undefined ? undefined : `since ${deprecated.since}`,
    deprecated.removal === undefined
      ? undefined
      : `removal ${deprecated.removal}`,
    deprecated.message,
    deprecated.replacement === undefined
      ? undefined
      : `use ${deprecated.replacement}`,
  ].filter((d): d is string => d !== undefined);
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
  const parts: Text[] = [];
  if (description !== undefined && description !== "")
    parts.push(text(description));
  for (const note of notes) {
    const value = text(`[${note.value}]`);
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
  return [...notes, ...commonNotes(option.deprecated)];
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
  return [...notes, ...commonNotes(argument.deprecated)];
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

async function locate(
  cli: AnyCommand,
  path: readonly string[],
): Promise<CommandInfo[]> {
  let current = inspect(cli);
  const chain = [current];
  for (const [index, segment] of path.entries()) {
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

export async function help(
  cli: AnyCommand,
  path: readonly string[] = [],
  theme: Theme = defaultTheme,
  columns = 80,
): Promise<Text> {
  const chain = await locate(cli, path);
  const root = chain[0] as CommandInfo;
  const info = chain[chain.length - 1] as CommandInfo;
  const names = [
    root.name ?? "cli",
    ...chain.slice(1).map((c) => c.name ?? c.key ?? ""),
  ];
  const title = names.join(" ");

  const inherited: OptionLikeInfo[] = [];
  const taken = new Set(info.options.flatMap(spellingsOf));
  for (const ancestor of chain.slice(0, -1).reverse()) {
    const own = ancestor.options.filter(
      (o) => !spellingsOf(o).some((s) => taken.has(s)),
    );
    inherited.push(...own);
    for (const o of ancestor.options)
      for (const s of spellingsOf(o)) taken.add(s);
  }

  const visibleOptions = [...info.options, ...inherited].filter(
    (o) => !o.hidden,
  );
  const builtins: { spellings: string[]; description: string }[] = [
    { spellings: ["-h", "--help"], description: "Show help" },
  ];
  if (root.version !== undefined)
    builtins.push({
      spellings: ["-V", "--version"],
      description: "Show version",
    });
  const availableBuiltins = builtins
    .map((b) => ({
      ...b,
      spellings: b.spellings.filter((s) => !taken.has(s)),
    }))
    .filter((b) => b.spellings.length > 0);

  const pad =
    visibleOptions.some((o) => spellingsOf(o).some(isShort)) ||
    availableBuiltins.some((b) => b.spellings.some(isShort));

  const entries: Entry[] = [];
  for (const child of info.commands) {
    if (child.hidden) continue;
    const notes = [
      ...(isDefault(info, child)
        ? [{ value: "default", tone: "muted" } as const]
        : []),
      ...commonNotes(child.deprecated),
    ];
    entries.push({
      section: "Commands",
      group: child.group,
      row: [
        theme.accent(text([child.name, ...child.aliases].join(", "))),
        describeRow(child.description, notes, theme),
      ],
    });
  }
  for (const argument of info.arguments) {
    if (argument.hidden) continue;
    entries.push({
      section: "Arguments",
      group: argument.group,
      row: [
        theme.accent(text(argument.metavar ?? argument.name.toUpperCase())),
        describeRow(argument.description, argumentNotes(argument), theme),
      ],
    });
  }
  if (info.rest !== undefined && !info.rest.hidden) {
    entries.push({
      section: "Arguments",
      group: info.rest.group,
      row: [
        theme.accent(text(`${info.rest.metavar ?? info.rest.name}...`)),
        describeRow(
          info.rest.description,
          commonNotes(info.rest.deprecated),
          theme,
        ),
      ],
    });
  }
  const optionEntry = (o: OptionLikeInfo, section: string): Entry => ({
    section,
    group: o.group,
    row: [
      theme.accent(text(optionLabel(o, pad))),
      describeRow(o.description, optionNotes(o), theme),
    ],
  });
  for (const o of info.options)
    if (!o.hidden) entries.push(optionEntry(o, "Options"));
  for (const b of availableBuiltins)
    entries.push({
      section: "Options",
      group: undefined,
      row: [
        theme.accent(text(spellingLabel(b.spellings, "", pad))),
        describeRow(b.description, [], theme),
      ],
    });
  for (const o of inherited)
    if (!o.hidden) entries.push(optionEntry(o, "Global options"));

  const visibleCommands = info.commands.some((c) => !c.hidden);
  const usageParts = [title, "[options]"];
  for (const argument of info.arguments)
    if (!argument.hidden) usageParts.push(usageArgument(argument));
  if (visibleCommands)
    usageParts.push(
      info.defaultCommand === undefined ? "<command>" : "[command]",
    );
  if (info.rest !== undefined && !info.rest.hidden)
    usageParts.push(`[-- ${info.rest.metavar ?? info.rest.name}...]`);

  const heading = (value: string) => bold(text(value));
  const blocks: Text[] = [];
  const available = Math.max(1, columns - 2);
  const fit = (value: Text, limit = columns) =>
    width(value) > limit ? wrap(value, limit) : value;

  const titleParts: Text[] = [bold(text(title))];
  if (path.length === 0 && info.version !== undefined)
    titleParts.push(theme.muted(text(info.version)));
  const head: Text[] = [joined(titleParts, " ")];
  if (info.description !== undefined && info.description !== "")
    head.push(fit(info.description));
  if (info.deprecated !== undefined)
    head.push(
      theme.warning(
        text(
          `Deprecated${deprecation(info.deprecated).slice("deprecated".length)}`,
        ),
      ),
    );
  blocks.push(lines(head));

  blocks.push(
    lines([heading("Usage"), indent(fit(usageParts.join(" "), available), 2)]),
  );

  const grouped = new Map<string, Entry[]>();
  for (const name of sections) grouped.set(name, []);
  for (const entry of entries) {
    const key = entry.group ?? entry.section;
    const list = grouped.get(key) ?? [];
    list.push(entry);
    grouped.set(key, list);
  }
  for (const [name, list] of grouped) {
    if (list.length === 0) continue;
    const rows = list.map(({ row }) => (width(row[1]) ? row : [row[0]]));
    const aligned = table(rows);
    const body =
      width(aligned) <= available
        ? aligned
        : lines(
            rows.flatMap(([label, description]) => {
              const parts = [fit(label, available)];
              if (description)
                parts.push(indent(fit(description, available - 2)));
              return parts;
            }),
          );
    blocks.push(lines([heading(name), indent(body)]));
  }

  if (info.examples.length > 0)
    blocks.push(
      lines([
        heading("Examples"),
        indent(lines(info.examples.map((e) => text(e))), 2),
      ]),
    );

  return joined(blocks, "\n\n");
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
