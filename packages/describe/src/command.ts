import type { CommandDescriptor, Entry, LazyDescriptor } from "./descriptor.js";
import { extensionsOf } from "./extensions.js";
import { DefinitionError, error, type Issue } from "./issue.js";
import { kebab, spell, toList, validName } from "./naming.js";
import {
  commandTag,
  helpTag,
  lazyTag,
  memberTag,
  metaTag,
  parserTag,
  versionTag,
} from "./symbols.js";
import type {
  AnyCommand,
  Check,
  Command,
  InferOutput,
  Lazy,
  LazyConfig,
  MemberDescriptor,
  Members,
} from "./types.js";

const EMPTY_META: Readonly<CommandDescriptor["meta"]> = Object.freeze({});
const EMPTY_PARSER: Readonly<CommandDescriptor["parser"]> = Object.freeze({});

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === "object" && value !== null;
}

function spellingsOf(name: string, member: MemberDescriptor): string[] {
  const { config } = member;
  const aliases = config.alias;
  const out: string[] = [spell(name)];
  if (typeof aliases === "string") {
    out.push(spell(aliases));
  } else if (aliases !== undefined) {
    for (let i = 0; i < aliases.length; i++) {
      out.push(spell(aliases[i] as string));
    }
  }
  if (member.kind === "flag" && config.negatable === true) {
    out.push(`--no-${name}`);
  }
  return out;
}

export function commandNames(
  key: string,
  descriptor: CommandDescriptor | LazyDescriptor,
): string[] {
  const cfg = "entries" in descriptor ? descriptor.meta : descriptor.config;
  const name = cfg.name ?? kebab(key);
  const aliases = cfg.alias;
  if (aliases === undefined) return [name];
  if (typeof aliases === "string") return [name, aliases];
  return [name, ...aliases];
}

export const validate: unique symbol = Symbol("argix.validate");

export function command<const M extends Members>(
  members: { [K in keyof M]: M[K] } & Check<M> & {
      readonly [validate]?: (
        data: InferOutput<Command<M>>,
      ) => void | Promise<void>;
    },
): Command<
  { [K in keyof M as K extends string ? K : never]: M[K] },
  M[typeof metaTag]
> {
  const source = members as Record<PropertyKey, unknown>;
  const issues: Issue[] = [];
  const meta = (
    isRecord(source[metaTag]) ? source[metaTag] : EMPTY_META
  ) as CommandDescriptor["meta"];
  const parser = (
    isRecord(source[parserTag]) ? source[parserTag] : EMPTY_PARSER
  ) as CommandDescriptor["parser"];
  const help = source[helpTag] as CommandDescriptor["help"];
  const version = source[versionTag] as CommandDescriptor["version"];

  const keys = Object.keys(source);
  const entries: Entry[] = [];
  let argCount = 0;
  let lastVariadicArgKey: string | undefined;
  let lastVariadicArgIndex = -1;
  let restCount = 0;
  let firstRestKey: string | undefined;
  let secondRestKey: string | undefined;
  let restKeys: string[] | undefined;
  let hasChildren = false;

  const seen: Record<string, string> = Object.create(null);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i] as string;
    const value = source[key];
    if (!isRecord(value)) {
      issues.push(
        error("invalid-member", `"${key}" is not a command member`, [key]),
      );
      continue;
    }
    if (memberTag in value) {
      const m = value[memberTag] as MemberDescriptor;
      const { kind, config } = m;
      const name: string = config.name ?? kebab(key);
      entries.push({ key, name, type: "member", member: m });
      if (kind === "argument") {
        if (config.multiple === true) {
          if (lastVariadicArgKey !== undefined) {
            issues.push(
              error(
                "variadic-not-last",
                `variadic argument "${lastVariadicArgKey}" must be the last argument`,
                [lastVariadicArgKey],
              ),
            );
          }
          lastVariadicArgKey = key;
          lastVariadicArgIndex = argCount;
        }
        argCount++;
        if (config.name !== undefined && !validName(config.name)) {
          pushInvalidName(key, config.name, issues);
        }
      } else if (kind === "rest") {
        restCount++;
        if (restCount === 1) firstRestKey = key;
        else if (restCount === 2) {
          secondRestKey = key;
          restKeys = [firstRestKey as string, key];
        } else {
          restKeys?.push(key);
        }
        if (config.name !== undefined && !validName(config.name)) {
          pushInvalidName(key, config.name, issues);
        }
      } else {
        if (!validName(name)) pushInvalidName(key, name, issues);
        addRawSpelling(seen, name, key, issues);
        const alias = config.alias;
        if (typeof alias === "string") {
          if (!validName(alias)) pushInvalidName(key, alias, issues);
          addRawSpelling(seen, alias, key, issues);
        } else if (alias !== undefined) {
          for (let j = 0; j < alias.length; j++) {
            const a = alias[j] as string;
            if (!validName(a)) pushInvalidName(key, a, issues);
            addRawSpelling(seen, a, key, issues);
          }
        }
        if (kind === "flag" && config.negatable === true) {
          addRawSpelling(seen, `no-${name}`, key, issues);
        }
        if (config.env !== undefined) {
          if (typeof config.env !== "string" || config.env.length === 0) {
            issues.push(
              error("invalid-env", `"${key}" env must be a non-empty string`, [
                key,
              ]),
            );
          } else if (config.multiple === true) {
            issues.push(
              error(
                "env-with-multiple",
                `"${key}" is multiple and cannot be bound to an environment variable`,
                [key],
              ),
            );
          }
        }
      }
    } else if (commandTag in value) {
      hasChildren = true;
      entries.push({
        key,
        type: "command",
        command: value[commandTag] as CommandDescriptor,
      });
    } else if (lazyTag in value) {
      hasChildren = true;
      entries.push({
        key,
        type: "lazy",
        lazy: value[lazyTag] as LazyDescriptor,
      });
    } else {
      issues.push(
        error("invalid-member", `"${key}" is not a command member`, [key]),
      );
    }
  }

  if (lastVariadicArgKey !== undefined && lastVariadicArgIndex < argCount - 1) {
    issues.push(
      error(
        "variadic-not-last",
        `variadic argument "${lastVariadicArgKey}" must be the last argument`,
        [lastVariadicArgKey],
      ),
    );
  }
  if (restCount > 1 && restKeys !== undefined) {
    issues.push(
      error(
        "multiple-rest",
        `only one rest() member is allowed, found ${restKeys.map((r) => `"${r}"`).join(", ")}`,
        [secondRestKey as string],
      ),
    );
  }

  if (meta !== EMPTY_META || parser !== EMPTY_PARSER) {
    checkMeta(meta, parser, issues);
  }

  let index: Subtree | undefined;
  if (hasChildren) {
    const subtreeKeys = new Map<string, string | readonly string[]>();
    const ownOptionKeys = new Set<string>();
    const ownSpellings = new Map<string, string>();
    for (const name in seen)
      ownSpellings.set(spell(name), seen[name] as string);
    for (let i = 0; i < entries.length; i++) {
      const e = entries[i] as Entry;
      if (e.type === "member") {
        subtreeKeys.set(e.key, e.key);
        if (
          e.member.kind === "option" ||
          e.member.kind === "flag" ||
          e.member.kind === "count"
        ) {
          ownOptionKeys.add(e.key);
        }
      }
    }
    if (argCount > 0) {
      issues.push(
        error(
          "arguments-with-commands",
          "a command cannot declare both positional arguments and subcommands: the first token would be ambiguous",
        ),
      );
    }
    if (ownOptionKeys.has("command")) {
      issues.push(
        error(
          "ancestor-collision",
          `output key "command" in "command" collides with an inherited option of the same key`,
          ["command"],
        ),
      );
    }
    const seenCmd = new Map<string, string>();
    const subtree = new Map(ownSpellings);
    index = { spellings: subtree, keys: subtreeKeys };
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i] as Entry;
      if (entry.type === "member") continue;
      const cfg =
        entry.type === "command" ? entry.command.meta : entry.lazy.config;
      const cname = cfg.name ?? kebab(entry.key);
      checkCmdName(seenCmd, entry.key, cname, issues);
      const alias = cfg.alias;
      if (typeof alias === "string") {
        checkCmdName(seenCmd, entry.key, alias, issues);
      } else if (alias !== undefined) {
        for (let j = 0; j < alias.length; j++) {
          checkCmdName(seenCmd, entry.key, alias[j] as string, issues);
        }
      }
      if (entry.type === "command") {
        let hadSpellingCollision = false;
        const child = subtreeOf(entry.command);
        for (const [spelling, where] of child.spellings) {
          const ancestorKey = ownSpellings.get(spelling);
          if (ancestorKey !== undefined) {
            hadSpellingCollision = true;
            issues.push(
              error(
                "ancestor-collision",
                `${spelling} in "${entry.key}" (${where}) collides with option "${ancestorKey}" inherited from its parent`,
                [entry.key],
              ),
            );
          } else if (!subtree.has(spelling)) {
            subtree.set(spelling, `${entry.key} ${where}`.trim());
          }
        }
        for (const [k, relPath] of child.keys) {
          if (ownOptionKeys.has(k) || k === "command") {
            if (!hadSpellingCollision) {
              const fullPath =
                typeof relPath === "string"
                  ? [entry.key, relPath]
                  : [entry.key, ...relPath];
              issues.push(
                error(
                  "ancestor-collision",
                  `output key "${k}" in "${fullPath.join(" ")}" collides with an inherited option of the same key`,
                  fullPath,
                ),
              );
            }
          } else if (!subtreeKeys.has(k)) {
            subtreeKeys.set(
              k,
              typeof relPath === "string"
                ? [entry.key, relPath]
                : [entry.key, ...relPath],
            );
          }
        }
      }
    }
    if (
      meta.defaultCommand !== undefined &&
      !seenCmd.has(meta.defaultCommand)
    ) {
      issues.push(
        error(
          "unknown-default-command",
          `defaultCommand "${meta.defaultCommand}" does not match any subcommand`,
          ["defaultCommand"],
        ),
      );
    }
  } else if (meta.defaultCommand !== undefined) {
    issues.push(
      error(
        "unknown-default-command",
        `defaultCommand "${meta.defaultCommand}" is set but the command has no subcommands`,
        ["defaultCommand"],
      ),
    );
  }

  if (issues.length > 0) throw new DefinitionError(issues);

  if (parser.optionPlacement === "anywhere") {
    const arities = new Map<string, boolean>();
    const collect = (items: readonly Entry[]): void => {
      for (const entry of items) {
        if (entry.type === "lazy") continue;
        if (entry.type === "command") {
          collect(entry.command.entries);
          continue;
        }
        const kind = entry.member.kind;
        if (kind !== "option" && kind !== "flag" && kind !== "count") continue;
        for (const spelling of spellingsOf(entry.name, entry.member)) {
          const takesValue = kind === "option";
          const previous = arities.get(spelling);
          if (previous !== undefined && previous !== takesValue) {
            issues.push(
              error(
                "inconsistent-option-arity",
                `${spelling} has inconsistent token arity among eager descendants`,
                [entry.key],
              ),
            );
          } else {
            arities.set(spelling, takesValue);
          }
        }
      }
    };
    collect(entries);
    if (issues.length > 0) throw new DefinitionError(issues);
  }

  const descriptor = Object.freeze({
    entries: Object.freeze(entries),
    meta,
    parser,
    help,
    version,
    extensions: extensionsOf(source),
  });
  if (index) subtrees.set(descriptor, index);
  return Object.freeze({ [commandTag]: descriptor }) as unknown as Command<
    never,
    never
  >;
}
function pushInvalidName(key: string, name: unknown, issues: Issue[]): void {
  issues.push(
    error(
      "invalid-name",
      `"${key}" has an unusable name ${JSON.stringify(name)}: names must be non-empty, not start with "-" and contain no whitespace or "="`,
      [key],
    ),
  );
}

function addRawSpelling(
  table: Record<string, string>,
  name: string,
  key: string,
  issues: Issue[],
): void {
  const other = table[name];
  if (other !== undefined && other !== key) {
    issues.push(
      error(
        "duplicate-spelling",
        `${spell(name)} is ambiguous: used by both "${other}" and "${key}"`,
        [key],
      ),
    );
  } else {
    table[name] = key;
  }
}

interface Subtree {
  spellings: Map<string, string>;
  keys: Map<string, string | readonly string[]>;
}

const subtrees = new WeakMap<CommandDescriptor, Subtree>();

function subtreeOf(descriptor: CommandDescriptor): Subtree {
  const cached = subtrees.get(descriptor);
  if (cached) return cached;
  const spellings = new Map<string, string>();
  const keys = new Map<string, string | readonly string[]>();
  for (const entry of descriptor.entries) {
    if (entry.type !== "member") continue;
    keys.set(entry.key, entry.key);
    if (entry.member.kind === "argument" || entry.member.kind === "rest")
      continue;
    for (const spelling of spellingsOf(entry.name, entry.member))
      spellings.set(spelling, entry.key);
  }
  const subtree = { spellings, keys };
  subtrees.set(descriptor, subtree);
  return subtree;
}
function checkCmdName(
  seen: Map<string, string>,
  key: string,
  name: string,
  issues: Issue[],
): void {
  if (!validName(name)) pushInvalidName(key, name, issues);
  const other = seen.get(name);
  if (other !== undefined && other !== key) {
    issues.push(
      error(
        "duplicate-command",
        `command name "${name}" is used by both "${other}" and "${key}"`,
        [key],
      ),
    );
  } else {
    seen.set(name, key);
  }
}

function checkMeta(
  meta: CommandDescriptor["meta"],
  parser: CommandDescriptor["parser"],
  issues: Issue[],
): void {
  if (
    meta.name !== undefined &&
    (typeof meta.name !== "string" || meta.name.length === 0)
  ) {
    issues.push(
      error("invalid-meta", "meta name must be a non-empty string", ["name"]),
    );
  }
  if (
    meta.description !== undefined &&
    (typeof meta.description !== "string" || meta.description.length === 0)
  ) {
    issues.push(
      error("invalid-meta", "meta description must be a non-empty string", [
        "description",
      ]),
    );
  }
  if (
    meta.defaultCommand !== undefined &&
    (typeof meta.defaultCommand !== "string" ||
      meta.defaultCommand.length === 0)
  ) {
    issues.push(
      error("invalid-meta", "meta defaultCommand must be a non-empty string", [
        "defaultCommand",
      ]),
    );
  }
  if (
    meta.examples !== undefined &&
    !(
      Array.isArray(meta.examples) &&
      meta.examples.every((e) => typeof e === "string")
    )
  ) {
    issues.push(
      error("invalid-meta", "meta examples must be an array of strings", [
        "examples",
      ]),
    );
  }
  for (const [key, a, b] of [
    ["unknownOptions", "ignore", "reject"],
    ["optionPlacement", "scoped", "anywhere"],
    ["optionValues", "safe", "next"],
  ] as const) {
    const value = parser[key];
    if (value !== undefined && value !== a && value !== b)
      issues.push(
        error("invalid-parser", `parser ${key} must be "${a}" or "${b}"`, [
          key,
        ]),
      );
  }
  if (
    parser.duplicates !== undefined &&
    parser.duplicates !== "last" &&
    parser.duplicates !== "reject"
  ) {
    issues.push(
      error("invalid-parser", `parser duplicates must be "last" or "reject"`, [
        "duplicates",
      ]),
    );
  }
  if (
    parser.shortGroups !== undefined &&
    typeof parser.shortGroups !== "boolean"
  ) {
    issues.push(
      error("invalid-parser", "parser shortGroups must be a boolean", [
        "shortGroups",
      ]),
    );
  }
  if (
    parser.shortAttachedValues !== undefined &&
    typeof parser.shortAttachedValues !== "boolean"
  ) {
    issues.push(
      error("invalid-parser", "parser shortAttachedValues must be a boolean", [
        "shortAttachedValues",
      ]),
    );
  }
}

export function lazy<
  L extends () => PromiseLike<AnyCommand | { readonly default: AnyCommand }>,
  const C extends LazyConfig = LazyConfig,
>(loader: L, config?: C): Lazy<ResolvedCommand<L>, NoInfer<C>> {
  if (typeof loader !== "function") {
    throw new DefinitionError([
      error("invalid-lazy", "lazy() requires a loader function"),
    ]);
  }
  const cfg = Object.freeze({
    ...(config ?? {}),
    ...(config?.alias === undefined
      ? {}
      : { alias: Object.freeze([...toList(config.alias)]) }),
  });
  const issues: Issue[] = [];
  if (cfg.description !== undefined && typeof cfg.description !== "string") {
    issues.push(
      error("invalid-lazy", "lazy description must be a string", [
        "description",
      ]),
    );
  }
  if (issues.length > 0) throw new DefinitionError(issues);
  const descriptor: LazyDescriptor = {
    loader,
    config: cfg,
    pending: undefined,
  };
  return Object.freeze({ [lazyTag]: descriptor }) as unknown as Lazy<
    ResolvedCommand<L>,
    NoInfer<C>
  >;
}

type ResolvedCommand<L extends () => PromiseLike<unknown>> =
  Awaited<ReturnType<L>> extends infer R
    ? R extends { readonly default: infer D extends AnyCommand }
      ? D
      : R extends AnyCommand
        ? R
        : never
    : never;

/** Resolves a lazy command's definition, once. Rejects with `DefinitionError` if the module exports no command. */
export function load<C extends AnyCommand>(
  entry: Lazy<C, LazyConfig>,
): Promise<C> {
  return loadDescriptor(entry[lazyTag] as LazyDescriptor) as Promise<C>;
}

export function loadDescriptor(
  descriptor: LazyDescriptor,
): Promise<AnyCommand> {
  descriptor.pending ??= Promise.resolve(descriptor.loader()).then((module) => {
    const candidate =
      isRecord(module) && commandTag in module
        ? module
        : isRecord(module)
          ? module.default
          : undefined;
    if (!isRecord(candidate) || !(commandTag in candidate)) {
      throw new DefinitionError([
        error(
          "invalid-lazy-result",
          "lazy loader did not resolve to a command or a module with a command default export",
        ),
      ]);
    }
    return candidate as unknown as AnyCommand;
  });
  descriptor.pending.catch(() => {
    descriptor.pending = undefined;
  });
  return descriptor.pending;
}
