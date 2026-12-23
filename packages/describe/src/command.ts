import type { CommandDescriptor, Entry, LazyDescriptor } from "./descriptor.js";
import { extensionsOf } from "./extensions.js";
import { DefinitionError, error, type Issue } from "./issue.js";
import { kebab, spell, toList, validName } from "./naming.js";
import {
  commandTag,
  lazyTag,
  memberTag,
  metaTag,
  parserTag,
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

const optionKinds = new Set(["option", "flag", "count"]);

function isRecord(value: unknown): value is Record<PropertyKey, unknown> {
  return typeof value === "object" && value !== null;
}

export function spellingsOf(key: string, member: MemberDescriptor): string[] {
  const { config } = member;
  const name: string = config.name ?? kebab(key);
  const names = [name, ...toList(config.alias)];
  if (member.kind === "flag" && config.negatable === true)
    names.push(`no-${name}`);
  return names.map(spell);
}

export function commandNames(
  key: string,
  descriptor: CommandDescriptor | LazyDescriptor,
): string[] {
  const cfg = "entries" in descriptor ? descriptor.meta : descriptor.config;
  return [cfg.name ?? kebab(key), ...toList(cfg.alias)];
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
    isRecord(source[metaTag]) ? source[metaTag] : {}
  ) as CommandDescriptor["meta"];
  const parser = (
    isRecord(source[parserTag]) ? source[parserTag] : {}
  ) as CommandDescriptor["parser"];
  const entries: Entry[] = [];

  for (const key of Object.keys(source)) {
    const value = source[key];
    if (!isRecord(value)) {
      issues.push(
        error("invalid-member", `"${key}" is not a command member`, [key]),
      );
    } else if (memberTag in value) {
      entries.push({
        key,
        type: "member",
        member: value[memberTag] as MemberDescriptor,
      });
    } else if (commandTag in value) {
      entries.push({
        key,
        type: "command",
        command: value[commandTag] as CommandDescriptor,
      });
    } else if (lazyTag in value) {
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

  checkMeta(meta, parser, issues);
  checkMembers(entries, issues);
  checkScope(entries, meta, issues);
  const subtree = checkInheritance(entries, issues);

  if (issues.length > 0) throw new DefinitionError(issues);

  return Object.freeze({
    [commandTag]: Object.freeze({
      entries: Object.freeze(entries),
      meta,
      parser,
      extensions: extensionsOf(source),
      subtree,
    } satisfies CommandDescriptor),
  }) as unknown as Command<never, never>;
}

function checkMeta(
  meta: CommandDescriptor["meta"],
  parser: CommandDescriptor["parser"],
  issues: Issue[],
): void {
  const text = ["name", "version", "description", "defaultCommand"] as const;
  for (const field of text) {
    const value = meta[field];
    if (
      value !== undefined &&
      (typeof value !== "string" || value.length === 0)
    ) {
      issues.push(
        error("invalid-meta", `meta ${field} must be a non-empty string`, [
          field,
        ]),
      );
    }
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
  for (const field of ["shortGroups", "shortAttachedValues"] as const) {
    if (parser[field] !== undefined && typeof parser[field] !== "boolean") {
      issues.push(
        error("invalid-parser", `parser ${field} must be a boolean`, [field]),
      );
    }
  }
}

function checkNames(
  key: string,
  names: readonly string[],
  issues: Issue[],
): void {
  for (const name of names) {
    if (!validName(name)) {
      issues.push(
        error(
          "invalid-name",
          `"${key}" has an unusable name ${JSON.stringify(name)}: names must be non-empty, not start with "-" and contain no whitespace or "="`,
          [key],
        ),
      );
    }
  }
}

function checkMembers(entries: readonly Entry[], issues: Issue[]): void {
  const args = entries.filter(
    (e) => e.type === "member" && e.member.kind === "argument",
  );
  args.forEach((entry, index) => {
    if (
      entry.type === "member" &&
      entry.member.config.multiple === true &&
      index < args.length - 1
    ) {
      issues.push(
        error(
          "variadic-not-last",
          `variadic argument "${entry.key}" must be the last argument`,
          [entry.key],
        ),
      );
    }
  });
  const rests = entries.filter(
    (e) => e.type === "member" && e.member.kind === "rest",
  );
  if (rests.length > 1) {
    issues.push(
      error(
        "multiple-rest",
        `only one rest() member is allowed, found ${rests.map((r) => `"${r.key}"`).join(", ")}`,
        [rests[1]?.key],
      ),
    );
  }

  for (const entry of entries) {
    if (entry.type !== "member") continue;
    const { kind, config } = entry.member;
    if (kind === "argument" || kind === "rest") {
      if (config.name !== undefined)
        checkNames(entry.key, [config.name], issues);
      continue;
    }
    checkNames(
      entry.key,
      [config.name ?? kebab(entry.key), ...toList(config.alias)],
      issues,
    );
    if (config.env !== undefined) {
      if (typeof config.env !== "string" || config.env.length === 0) {
        issues.push(
          error(
            "invalid-env",
            `"${entry.key}" env must be a non-empty string`,
            [entry.key],
          ),
        );
      } else if (config.multiple === true) {
        issues.push(
          error(
            "env-with-multiple",
            `"${entry.key}" is multiple and cannot be bound to an environment variable`,
            [entry.key],
          ),
        );
      }
    }
  }

  const seen = new Map<string, string>();
  for (const entry of entries) {
    if (entry.type !== "member" || !optionKinds.has(entry.member.kind))
      continue;
    for (const spelling of spellingsOf(entry.key, entry.member)) {
      const other = seen.get(spelling);
      if (other !== undefined && other !== entry.key) {
        issues.push(
          error(
            "duplicate-spelling",
            `${spelling} is ambiguous: used by both "${other}" and "${entry.key}"`,
            [entry.key],
          ),
        );
      } else seen.set(spelling, entry.key);
    }
  }
}

function checkScope(
  entries: readonly Entry[],
  meta: CommandDescriptor["meta"],
  issues: Issue[],
): void {
  const children = entries.filter((e) => e.type !== "member");
  if (children.length === 0) {
    if (meta.defaultCommand !== undefined) {
      issues.push(
        error(
          "unknown-default-command",
          `defaultCommand "${meta.defaultCommand}" is set but the command has no subcommands`,
          ["defaultCommand"],
        ),
      );
    }
    return;
  }
  if (
    entries.some((e) => e.type === "member" && e.member.kind === "argument")
  ) {
    issues.push(
      error(
        "arguments-with-commands",
        "a command cannot declare both positional arguments and subcommands: the first token would be ambiguous",
      ),
    );
  }
  const seen = new Map<string, string>();
  for (const entry of children) {
    const descriptor =
      entry.type === "command"
        ? entry.command
        : (entry as { lazy: LazyDescriptor }).lazy;
    const names = commandNames(entry.key, descriptor);
    checkNames(entry.key, names, issues);
    for (const name of names) {
      const other = seen.get(name);
      if (other !== undefined && other !== entry.key) {
        issues.push(
          error(
            "duplicate-command",
            `command name "${name}" is used by both "${other}" and "${entry.key}"`,
            [entry.key],
          ),
        );
      } else seen.set(name, entry.key);
    }
  }
  if (meta.defaultCommand !== undefined && !seen.has(meta.defaultCommand)) {
    issues.push(
      error(
        "unknown-default-command",
        `defaultCommand "${meta.defaultCommand}" does not match any subcommand`,
        ["defaultCommand"],
      ),
    );
  }
}

function checkInheritance(
  entries: readonly Entry[],
  issues: Issue[],
): ReadonlyMap<string, string> {
  const own = new Map<string, string>();
  for (const entry of entries) {
    if (entry.type !== "member" || !optionKinds.has(entry.member.kind))
      continue;
    for (const spelling of spellingsOf(entry.key, entry.member))
      own.set(spelling, entry.key);
  }
  const subtree = new Map(own);
  for (const entry of entries) {
    if (entry.type !== "command") continue;
    for (const [spelling, where] of entry.command.subtree) {
      const ancestorKey = own.get(spelling);
      if (ancestorKey !== undefined) {
        issues.push(
          error(
            "ancestor-collision",
            `${spelling} in "${entry.key}" (${where}) collides with option "${ancestorKey}" inherited from its parent`,
            [entry.key],
          ),
        );
      } else if (!subtree.has(spelling))
        subtree.set(spelling, `${entry.key} ${where}`.trim());
    }
  }
  checkOutputKeys(entries, new Set(), issues);
  return subtree;
}

function checkOutputKeys(
  entries: readonly Entry[],
  inherited: ReadonlySet<string>,
  issues: Issue[],
  path: readonly string[] = [],
): void {
  const own = new Set(
    entries.flatMap((entry) =>
      entry.type === "member" && optionKinds.has(entry.member.kind)
        ? [entry.key]
        : [],
    ),
  );
  const children = entries.filter((entry) => entry.type !== "member");
  const collisions = new Set<string>();
  for (const entry of entries) {
    if (entry.type !== "member" || !inherited.has(entry.key)) continue;
    if (collisions.has(entry.key)) continue;
    collisions.add(entry.key);
    const memberPath = [...path, entry.key];
    if (
      !issues.some(
        (issue) =>
          issue.code === "ancestor-collision" &&
          issue.path?.[0] === memberPath[0],
      )
    )
      issues.push(
        error(
          "ancestor-collision",
          `output key "${entry.key}" in "${memberPath.join(" ")}" collides with an inherited option of the same key`,
          memberPath,
        ),
      );
  }
  if (children.length > 0 && own.has("command")) {
    const commandPath = [...path, "command"];
    if (
      !issues.some(
        (issue) =>
          issue.code === "ancestor-collision" &&
          issue.path?.[0] === commandPath[0],
      )
    )
      issues.push(
        error(
          "ancestor-collision",
          `output key "command" in "${commandPath.join(" ")}" collides with an inherited option of the same key`,
          commandPath,
        ),
      );
  }
  const active = new Set([...inherited, ...own]);
  if (children.length > 0) active.add("command");
  for (const entry of children) {
    if (entry.type === "command")
      checkOutputKeys(entry.command.entries, active, issues, [
        ...path,
        entry.key,
      ]);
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
