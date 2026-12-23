import {
  type CommandInfo,
  DefinitionError,
  type Issue,
  type LazyInfo,
  type OptionLikeInfo,
  resolveCommand,
  validate,
} from "@argix/describe";
import {
  buildTables,
  helpFlag,
  isNegativeNumber,
  isValueToken,
  type ScannerTables,
  scanWithTables,
  versionFlag,
} from "./tokens.js";
import type { Binding } from "./values.js";

export const UNSET = Symbol("argix.unset");

export interface ValidatorEntry {
  readonly depth: number;
  readonly fn: (data: unknown) => unknown;
}

export interface CompiledScope {
  readonly scope: CommandInfo;
  readonly scopes: readonly CommandInfo[];
  readonly options: readonly OptionLikeInfo[];
  readonly members: readonly Binding[];
  readonly memberIndex: ReadonlyMap<string, number>;
  readonly commandMap: ReadonlyMap<string, CommandInfo | LazyInfo> | undefined;
  readonly fallback: CommandInfo | LazyInfo | undefined;
  readonly path: readonly string[];
  readonly pathStr: string;
  readonly hasDeprecated: boolean;
  readonly validators: readonly ValidatorEntry[];
  readonly children: WeakMap<CommandInfo, CompiledScope>;
  tablesNone: ScannerTables | undefined;
  tablesHelp: ScannerTables | undefined;
  tablesHelpVer: ScannerTables | undefined;
  defaultOwnTables: ScannerTables | undefined;
}

const rootCache = new WeakMap<CommandInfo, CompiledScope>();

function compileScope(
  scope: CommandInfo,
  parent: CompiledScope | undefined,
): CompiledScope {
  const scopes = parent ? [...parent.scopes, scope] : [scope];
  const options = parent
    ? scope.options.length > 0
      ? [...parent.options, ...scope.options]
      : parent.options
    : scope.options;
  const members: Binding[] = [
    ...options,
    ...scope.arguments,
    ...(scope.rest ? [scope.rest] : []),
  ];
  const memberIndex = new Map<string, number>();
  let hasDeprecated = parent ? parent.hasDeprecated : false;
  if (scope.deprecated !== undefined) hasDeprecated = true;
  for (let i = 0; i < members.length; i++) {
    const m = members[i] as Binding;
    memberIndex.set(m.key, i);
    if (m.deprecated !== undefined) hasDeprecated = true;
  }

  let commandMap: Map<string, CommandInfo | LazyInfo> | undefined;
  let fallback: CommandInfo | LazyInfo | undefined;
  if (scope.commands.length > 0) {
    commandMap = new Map();
    for (let i = 0; i < scope.commands.length; i++) {
      const c = scope.commands[i] as CommandInfo | LazyInfo;
      if (c.name !== undefined) commandMap.set(c.name, c);
      for (let j = 0; j < c.aliases.length; j++) {
        commandMap.set(c.aliases[j] as string, c);
      }
    }
    if (scope.defaultCommand !== undefined) {
      fallback = commandMap.get(scope.defaultCommand);
    }
  }

  const path =
    parent === undefined
      ? []
      : scope.name
        ? [...parent.path, scope.name]
        : parent.path;
  const pathStr = path.length === 0 ? "" : path.join(" ");

  const validators: ValidatorEntry[] = parent ? [...parent.validators] : [];
  const check = scope.extensions[validate];
  if (typeof check === "function") {
    validators.push({
      depth: scopes.length - 1,
      fn: check as (data: unknown) => unknown,
    });
  }

  return {
    scope,
    scopes,
    options,
    members,
    memberIndex,
    commandMap,
    fallback,
    path,
    pathStr,
    hasDeprecated,
    validators,
    children: new WeakMap(),
    tablesNone: undefined,
    tablesHelp: undefined,
    tablesHelpVer: undefined,
    defaultOwnTables: undefined,
  };
}

export function getRootCompiled(root: CommandInfo): CompiledScope {
  let compiled = rootCache.get(root);
  if (compiled === undefined) {
    compiled = compileScope(root, undefined);
    rootCache.set(root, compiled);
  }
  return compiled;
}

function getChildCompiled(
  parent: CompiledScope,
  child: CommandInfo,
): CompiledScope {
  let compiled = parent.children.get(child);
  if (compiled === undefined) {
    compiled = compileScope(child, parent);
    parent.children.set(child, compiled);
  }
  return compiled;
}

function getTables(
  compiled: CompiledScope,
  requests: boolean | undefined,
): ScannerTables {
  if (requests === undefined) {
    if (compiled.tablesNone === undefined) {
      compiled.tablesNone = buildTables(compiled.options, undefined);
    }
    return compiled.tablesNone;
  }
  if (requests) {
    if (compiled.tablesHelpVer === undefined) {
      compiled.tablesHelpVer = buildTables(compiled.options, true);
    }
    return compiled.tablesHelpVer;
  }
  if (compiled.tablesHelp === undefined) {
    compiled.tablesHelp = buildTables(compiled.options, false);
  }
  return compiled.tablesHelp;
}

function getDefaultOwnTables(
  compiled: CompiledScope,
): ScannerTables | undefined {
  const fb = compiled.fallback;
  if (fb === undefined || fb.kind !== "command") return undefined;
  if (compiled.defaultOwnTables === undefined) {
    compiled.defaultOwnTables = buildTables(fb.options, undefined);
  }
  return compiled.defaultOwnTables;
}

function close(word: string, candidate: string) {
  if (Math.abs(word.length - candidate.length) > 2) return false;
  let previous = Array.from({ length: candidate.length + 1 }, (_, i) => i);
  for (let i = 0; i < word.length; i++) {
    const row = [i + 1];
    for (let j = 0; j < candidate.length; j++) {
      row.push(
        Math.min(
          (row[j] as number) + 1,
          (previous[j + 1] as number) + 1,
          (previous[j] as number) + Number(word[i] !== candidate[j]),
        ),
      );
    }
    previous = row;
  }
  return (
    (previous[candidate.length] as number) <=
    Math.min(2, Math.ceil(candidate.length / 3))
  );
}

function checkScope(scope: CommandInfo, options: readonly OptionLikeInfo[]) {
  const names = new Set<string>();
  const keys = new Set(["command"]);
  const bindings = [
    ...options,
    ...scope.arguments,
    ...(scope.rest ? [scope.rest] : []),
  ];
  for (const member of bindings) {
    if (keys.has(member.key))
      throw new DefinitionError([
        error("ancestor-collision", `Conflicting output key '${member.key}'`, [
          member.key,
        ]),
      ]);
    keys.add(member.key);
    if (member.kind === "argument" || member.kind === "rest") continue;
    const spellings = new Set([member.name, ...member.aliases]);
    if (member.kind === "flag" && member.negatable)
      spellings.add(`no-${member.name}`);
    for (const name of spellings) {
      if (names.has(name))
        throw new DefinitionError([
          error("ancestor-collision", `Conflicting option '${name}'`, [
            member.key,
          ]),
        ]);
      names.add(name);
    }
  }
}

function error(code: string, message: string, path: string[] = []): Issue {
  return { code, severity: "error", message, path };
}

function select(
  compiled: CompiledScope,
  argv: readonly string[],
  offset: number,
  version: boolean | undefined,
) {
  const { scope, fallback, commandMap } = compiled;
  const tables = getTables(compiled, version);
  const policy = scope.parser;
  const defaultTables = getDefaultOwnTables(compiled);
  const defaultPolicy =
    fallback?.kind === "command" ? fallback.parser : undefined;

  for (let index = offset; index < argv.length; ) {
    const token = scanWithTables(tables, policy, argv, index);
    if (token.kind === "request") return { request: token.request };
    if (token.kind === "error") return { issue: token.issue };
    if (
      token.kind === "unknown" &&
      defaultTables !== undefined &&
      defaultPolicy !== undefined &&
      scanWithTables(defaultTables, defaultPolicy, argv, index).kind !==
        "unknown"
    ) {
      break;
    }
    if (token.kind === "end") break;
    if (token.kind === "word") {
      const child = commandMap?.get(token.value);
      if (child !== undefined) return { child, index };
      if (scope.defaultCommand !== undefined) break;
      const candidates = scope.commands
        .filter((c) => !c.hidden)
        .flatMap((c) => (c.name ? [c.name, ...c.aliases] : []));
      return {
        issue: {
          ...error("unknown-command", `Unknown command '${token.value}'`),
          suggestions: candidates.filter((c) => close(token.value, c)),
        },
      };
    }
    index += token.kind === "options" ? token.consumed : 1;
  }
  if (fallback !== undefined) return { child: fallback, index: undefined };
  return { issue: error("missing-command", "Expected a command") };
}

function applyOption(
  option: OptionLikeInfo,
  value: string | boolean,
  spelling: string,
  rejectDuplicates: boolean,
  memberIndex: ReadonlyMap<string, number>,
  cliValues: unknown[],
  issues: Issue[],
): void {
  const idx = memberIndex.get(option.key) as number;
  if (option.kind === "count") {
    const prev = cliValues[idx];
    cliValues[idx] = prev === UNSET ? 1 : (prev as number) + 1;
  } else if (option.kind === "option" && option.multiple) {
    const prev = cliValues[idx];
    if (prev !== UNSET) (prev as string[]).push(String(value));
    else cliValues[idx] = [value];
  } else if (rejectDuplicates && cliValues[idx] !== UNSET) {
    issues.push(
      error(
        "duplicate-option",
        `Option '${spelling}' was supplied more than once`,
        [option.key],
      ),
    );
  } else {
    cliValues[idx] = value;
  }
}

function bindRange(
  compiled: CompiledScope,
  argv: readonly string[],
  start: number,
  end: number,
  cliValues: unknown[],
  issues: Issue[],
  version: boolean | undefined,
  collectWords: boolean,
): { words: string[] | undefined; request?: "help" | "version" } {
  const tables = getTables(compiled, version);
  const { longs, shorts, negations, hasRequests } = tables;
  const policy = compiled.scope.parser;
  const rejectDuplicates = policy.duplicates === "reject";
  const memberIndex = compiled.memberIndex;
  const rest = compiled.scope.rest;
  let words: string[] | undefined;

  for (let index = start; index < end; ) {
    const arg = argv[index] as string;
    if (arg === "--") {
      if (rest !== undefined) {
        const restIdx = memberIndex.get(rest.key) as number;
        cliValues[restIdx] = argv.slice(index + 1, end);
      } else if (collectWords) {
        words ??= [];
        for (let k = index + 1; k < end; k++) words.push(argv[k] as string);
      }
      break;
    }
    if (
      arg.length === 0 ||
      arg.charCodeAt(0) !== 45 ||
      arg === "-" ||
      (isNegativeNumber(arg) && !shorts.has(arg[1] as string))
    ) {
      if (collectWords) {
        words ??= [];
        words.push(arg);
      }
      index++;
      continue;
    }

    const next = index + 1 < end ? argv[index + 1] : undefined;

    if (arg.charCodeAt(1) === 45) {
      const eq = arg.indexOf("=", 2);
      const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
      const inline = eq === -1 ? undefined : arg.slice(eq + 1);
      const direct = longs.get(name);
      const option = direct ?? negations.get(name);
      if (option === undefined) {
        index++;
        continue;
      }
      const spelling = eq === -1 ? arg : `--${name}`;
      if (option.kind !== "option") {
        if (inline !== undefined) {
          issues.push(
            error(
              "unexpected-value",
              `${option.kind === "count" ? "Counter" : "Flag"} ${spelling} does not take a value`,
              [option.key],
            ),
          );
          break;
        }
        if (hasRequests) {
          if (option === helpFlag) return { words, request: "help" };
          if (option === versionFlag) return { words, request: "version" };
        }
        applyOption(
          option,
          direct !== undefined,
          spelling,
          rejectDuplicates,
          memberIndex,
          cliValues,
          issues,
        );
        index++;
        continue;
      }
      if (inline !== undefined) {
        applyOption(
          option,
          inline,
          spelling,
          rejectDuplicates,
          memberIndex,
          cliValues,
          issues,
        );
        index++;
        continue;
      }
      if (next === undefined || !isValueToken(next, shorts)) {
        issues.push(
          error("missing-value", `Option ${spelling} requires a value`, [
            option.key,
          ]),
        );
        break;
      }
      applyOption(
        option,
        next,
        spelling,
        rejectDuplicates,
        memberIndex,
        cliValues,
        issues,
      );
      index += 2;
      continue;
    }

    // Short option(s)
    const token = scanWithTables(tables, policy, argv, index, end);
    if (token.kind === "request") return { words, request: token.request };
    if (token.kind === "error") {
      issues.push(token.issue);
      break;
    }
    if (token.kind !== "options") {
      index++;
      continue;
    }
    index += token.consumed;
    const items = token.items;
    for (let k = 0; k < items.length; k++) {
      const item = items[k];
      if (item === undefined) continue;
      applyOption(
        item.option,
        item.value,
        item.spelling,
        rejectDuplicates,
        memberIndex,
        cliValues,
        issues,
      );
    }
  }
  return { words };
}

export interface BindResult {
  readonly compiled: CompiledScope;
  readonly cliValues: unknown[];
  readonly issues: Issue[];
  readonly request?: "help" | "version";
}

function ensureCliValuesSize(cliValues: unknown[], size: number): void {
  const prevLen = cliValues.length;
  if (size > prevLen) {
    cliValues.length = size;
    for (let i = prevLen; i < size; i++) cliValues[i] = UNSET;
  }
}

export function bind(
  root: CommandInfo,
  argv: readonly string[],
  requests?: boolean,
): BindResult | Promise<BindResult> {
  const issues: Issue[] = [];
  const compiled = getRootCompiled(root);
  const cliValues: unknown[] = new Array(compiled.members.length).fill(UNSET);

  if (compiled.scope.commands.length === 0) {
    return finishLeaf(compiled, argv, 0, cliValues, issues, requests);
  }

  return bindTree(
    compiled,
    argv,
    0,
    cliValues,
    issues,
    requests,
    undefined,
    false,
  );
}

function bindTree(
  compiled: CompiledScope,
  argv: readonly string[],
  offset: number,
  cliValues: unknown[],
  issues: Issue[],
  requests: boolean | undefined,
  pendingDefaults: Set<CommandInfo> | undefined,
  deferred: boolean,
): BindResult | Promise<BindResult> {
  while (compiled.scope.commands.length > 0) {
    const selected = select(compiled, argv, offset, requests);
    if (selected.request !== undefined) {
      return { compiled, cliValues, issues, request: selected.request };
    }
    if (selected.issue !== undefined) {
      issues.push(selected.issue);
      return { compiled, cliValues, issues };
    }
    if (selected.index !== undefined) {
      const bound = bindRange(
        compiled,
        argv,
        offset,
        selected.index,
        cliValues,
        issues,
        requests,
        false,
      );
      if (bound.request !== undefined) {
        return { compiled, cliValues, issues, request: bound.request };
      }
      offset = selected.index + 1;
      pendingDefaults?.clear();
    }
    const child = selected.child;
    if (child.kind === "lazy") {
      const isDefault = selected.index === undefined;
      const defaults = pendingDefaults ?? new Set<CommandInfo>();
      return resolveCommand(child).then((resolvedChild) => {
        if (isDefault) {
          if (defaults.has(resolvedChild)) {
            throw new DefinitionError([
              error("recursive-default", "Recursive default command"),
            ]);
          }
          defaults.add(resolvedChild);
        }
        const nextCompiled = getChildCompiled(compiled, resolvedChild);
        checkScope(resolvedChild, nextCompiled.options);
        ensureCliValuesSize(cliValues, nextCompiled.members.length);
        return bindTree(
          nextCompiled,
          argv,
          offset,
          cliValues,
          issues,
          requests,
          defaults,
          true,
        );
      });
    }
    compiled = getChildCompiled(compiled, child);
    if (deferred) checkScope(child, compiled.options);
    ensureCliValuesSize(cliValues, compiled.members.length);
  }
  return finishLeaf(compiled, argv, offset, cliValues, issues, requests);
}

function finishLeaf(
  compiled: CompiledScope,
  argv: readonly string[],
  offset: number,
  cliValues: unknown[],
  issues: Issue[],
  requests: boolean | undefined,
): BindResult {
  const bound = bindRange(
    compiled,
    argv,
    offset,
    argv.length,
    cliValues,
    issues,
    requests,
    true,
  );
  if (bound.request !== undefined) {
    return { compiled, cliValues, issues, request: bound.request };
  }
  const words = bound.words;
  if (words !== undefined && words.length > 0) {
    const args = compiled.scope.arguments;
    const argStartIdx = compiled.options.length;
    let i = 0;
    for (let a = 0; a < args.length; a++) {
      if (i >= words.length) break;
      const arg = args[a];
      if (arg === undefined) break;
      if (arg.multiple) {
        cliValues[argStartIdx + a] = words.slice(i);
        i = words.length;
      } else {
        cliValues[argStartIdx + a] = words[i++];
      }
    }
    if (i < words.length) {
      issues.push(
        error("unexpected-argument", `Unexpected argument '${words[i]}'`),
      );
    }
  }
  return { compiled, cliValues, issues };
}
