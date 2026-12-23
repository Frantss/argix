import type { StandardSchemaV1 } from "@standard-schema/spec";
import { loadDescriptor } from "./command.js";
import type { CommandDescriptor, Entry, LazyDescriptor } from "./descriptor.js";
import { extensionsOf } from "./extensions.js";
import { kebab, toList } from "./naming.js";
import { commandTag } from "./symbols.js";
import type {
  AnyCommand,
  Deprecated,
  Extensions,
  MemberDescriptor,
  ParserPolicy,
} from "./types.js";

interface Presentation {
  readonly description: string | undefined;
  readonly hidden: boolean;
  readonly group: string | undefined;
  readonly deprecated: Deprecated | undefined;
  readonly extensions: Extensions;
}

export interface ArgumentInfo extends Presentation {
  readonly kind: "argument";
  readonly key: string;
  readonly name: string;
  readonly metavar: string | undefined;
  readonly multiple: boolean;
  readonly schema: StandardSchemaV1;
  readonly required: boolean | undefined;
  readonly defaultDescription: string | undefined;
}

export interface RestInfo extends Presentation {
  readonly kind: "rest";
  readonly key: string;
  readonly name: string;
  readonly metavar: string | undefined;
}

export interface OptionInfo extends Presentation {
  readonly kind: "option";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly metavar: string | undefined;
  readonly multiple: boolean;
  readonly env: string | undefined;
  readonly schema: StandardSchemaV1;
  readonly required: boolean | undefined;
  readonly defaultDescription: string | undefined;
}

export interface FlagInfo extends Presentation {
  readonly kind: "flag";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly default: boolean | undefined;
  readonly negatable: boolean;
  readonly env: string | undefined;
}

export interface CountInfo extends Presentation {
  readonly kind: "count";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
  readonly env: string | undefined;
}

export type OptionLikeInfo = OptionInfo | FlagInfo | CountInfo;

export interface LazyInfo extends Presentation {
  readonly kind: "lazy";
  readonly key: string;
  readonly name: string;
  readonly aliases: readonly string[];
}

export interface CommandInfo extends Presentation {
  readonly kind: "command";
  readonly key: string | undefined;
  readonly name: string | undefined;
  readonly version: string | undefined;
  readonly aliases: readonly string[];
  readonly defaultCommand: string | undefined;
  readonly examples: readonly string[];
  readonly parser: ParserPolicy;
  readonly arguments: readonly ArgumentInfo[];
  readonly options: readonly OptionLikeInfo[];
  readonly rest: RestInfo | undefined;
  readonly commands: readonly (CommandInfo | LazyInfo)[];
}

const defaultPolicy: ParserPolicy = {
  shortGroups: true,
  shortAttachedValues: true,
  duplicates: "last",
};

const cache = new WeakMap<object, CommandInfo>();
const lazySources = new WeakMap<
  LazyInfo,
  { descriptor: LazyDescriptor; parser: ParserPolicy }
>();
const resolved = new WeakMap<
  LazyDescriptor,
  Map<string, Promise<CommandInfo>>
>();

export function inspect(cli: AnyCommand): CommandInfo {
  const descriptor = (cli as unknown as Record<symbol, unknown>)[commandTag] as
    | CommandDescriptor
    | undefined;
  if (descriptor === undefined)
    throw new TypeError("inspect() expects a command");
  const cached = cache.get(descriptor);
  if (cached !== undefined) return cached;
  const info = describe(descriptor, undefined, defaultPolicy);
  cache.set(descriptor, info);
  return info;
}

function present(config: object): Presentation {
  const values = config as Record<string, unknown>;
  return {
    description: values.description as string | undefined,
    hidden: values.hidden === true,
    group: values.group as string | undefined,
    deprecated:
      values.deprecated === undefined
        ? undefined
        : Object.freeze({ ...(values.deprecated as object) }),
    extensions: extensionsOf(config),
  };
}

function schemaOf(member: MemberDescriptor): StandardSchemaV1 {
  if (member.schema === undefined)
    throw new TypeError(`inspect() expected a schema for ${member.kind}`);
  return member.schema;
}

function member(
  entry: Extract<Entry, { type: "member" }>,
): ArgumentInfo | RestInfo | OptionLikeInfo {
  const m: MemberDescriptor = entry.member;
  const c = m.config;
  const name: string = c.name ?? kebab(entry.key);
  const base = { key: entry.key, name, ...present(c) };
  switch (m.kind) {
    case "argument":
      return Object.freeze({
        kind: "argument",
        ...base,
        metavar: c.metavar ?? name.toUpperCase(),
        multiple: c.multiple === true,
        schema: schemaOf(m),
        required: c.required,
        defaultDescription: c.defaultDescription,
      });
    case "rest":
      return Object.freeze({ kind: "rest", ...base, metavar: c.metavar });
    case "option":
      return Object.freeze({
        kind: "option",
        ...base,
        aliases: Object.freeze([...toList(c.alias)]),
        metavar: c.metavar ?? name.toUpperCase(),
        multiple: c.multiple === true,
        env: c.env,
        schema: schemaOf(m),
        required: c.required,
        defaultDescription: c.defaultDescription,
      });
    case "flag":
      return Object.freeze({
        kind: "flag",
        ...base,
        aliases: Object.freeze([...toList(c.alias)]),
        default: c.default,
        negatable: c.negatable === true,
        env: c.env,
      });
    case "count":
      return Object.freeze({
        kind: "count",
        ...base,
        aliases: Object.freeze([...toList(c.alias)]),
        env: c.env,
      });
  }
}

function describe(
  descriptor: CommandDescriptor,
  key: string | undefined,
  inherited: ParserPolicy,
): CommandInfo {
  const meta = descriptor.meta;
  const parser: ParserPolicy = Object.freeze({
    shortGroups: descriptor.parser.shortGroups ?? inherited.shortGroups,
    shortAttachedValues:
      descriptor.parser.shortAttachedValues ?? inherited.shortAttachedValues,
    duplicates: descriptor.parser.duplicates ?? inherited.duplicates,
  });
  const args: ArgumentInfo[] = [];
  const options: OptionLikeInfo[] = [];
  const commands: (CommandInfo | LazyInfo)[] = [];
  let rest: RestInfo | undefined;
  for (const entry of descriptor.entries) {
    if (entry.type === "member") {
      const info = member(entry);
      if (info.kind === "argument") args.push(info);
      else if (info.kind === "rest") rest = info;
      else options.push(info);
    } else if (entry.type === "command") {
      commands.push(describe(entry.command, entry.key, parser));
    } else {
      const info = lazyInfo(entry.key, entry.lazy);
      lazySources.set(info, { descriptor: entry.lazy, parser });
      commands.push(info);
    }
  }
  return Object.freeze({
    kind: "command",
    key,
    name: meta.name ?? (key === undefined ? undefined : kebab(key)),
    version: meta.version,
    aliases: Object.freeze([...toList(meta.alias)]),
    defaultCommand: meta.defaultCommand,
    examples: Object.freeze([...(meta.examples ?? [])]),
    parser,
    arguments: Object.freeze(args),
    options: Object.freeze(options),
    rest,
    commands: Object.freeze(commands),
    ...present({ ...meta, ...descriptor.extensions }),
    extensions: Object.freeze({
      ...extensionsOf(meta),
      ...descriptor.extensions,
    }),
  });
}

function lazyInfo(key: string, lazy: LazyDescriptor): LazyInfo {
  return Object.freeze({
    kind: "lazy",
    key,
    name: lazy.config.name ?? kebab(key),
    aliases: Object.freeze([...toList(lazy.config.alias)]),
    ...present(lazy.config),
  });
}

export function resolveCommand(entry: LazyInfo): Promise<CommandInfo> {
  const source = lazySources.get(entry);
  if (source === undefined)
    return Promise.reject(
      new TypeError("resolveCommand() expects lazy info from inspect()"),
    );
  const instances =
    resolved.get(source.descriptor) ?? new Map<string, Promise<CommandInfo>>();
  const key = JSON.stringify([entry.key, source.parser]);
  const cached = instances.get(key);
  if (cached !== undefined) return cached;
  const pending = loadDescriptor(source.descriptor).then((command) => {
    const descriptor = (command as unknown as Record<symbol, unknown>)[
      commandTag
    ] as CommandDescriptor;
    const loaded = describe(descriptor, entry.key, source.parser);
    const config = source.descriptor.config;
    return Object.freeze({
      ...loaded,
      name: entry.name,
      aliases: entry.aliases,
      description: entry.description ?? loaded.description,
      hidden: config.hidden ?? loaded.hidden,
      deprecated: entry.deprecated ?? loaded.deprecated,
      group: entry.group ?? loaded.group,
      extensions: Object.freeze({ ...loaded.extensions, ...entry.extensions }),
    });
  });
  instances.set(key, pending);
  resolved.set(source.descriptor, instances);
  pending.catch(() => instances.delete(key));
  return pending;
}
