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
  isNegativeNumber,
  isValueToken,
  requestsOf,
  type ScannerTables,
  scanWithTables,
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
  readonly optionIndex: ReadonlyMap<OptionLikeInfo, number> | undefined;
  readonly commandMap: ReadonlyMap<string, CommandInfo | LazyInfo> | undefined;
  readonly fallback: CommandInfo | LazyInfo | undefined;
  readonly path: readonly string[];
  readonly pathStr: string;
  readonly hasDeprecated: boolean;
  readonly validators: readonly ValidatorEntry[];
  children: WeakMap<CommandInfo, CompiledScope> | undefined;
  tablesNone: ScannerTables | undefined;
  tablesRequests: ScannerTables | undefined;
  defaultOwnTables: ScannerTables | undefined;
}

const EMPTY_PATH: readonly string[] = Object.freeze([]);
const EMPTY_VALIDATORS: readonly ValidatorEntry[] = Object.freeze([]);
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
  const members: readonly Binding[] =
    scope.arguments.length === 0 && scope.rest === undefined
      ? options
      : [...options, ...scope.arguments, ...(scope.rest ? [scope.rest] : [])];
  let optionIndex: Map<OptionLikeInfo, number> | undefined;
  if (options.length > 16) {
    optionIndex = new Map();
    for (let i = 0; i < options.length; i++) {
      optionIndex.set(options[i] as OptionLikeInfo, i);
    }
  }
  let hasDeprecated = parent ? parent.hasDeprecated : false;
  if (scope.deprecated !== undefined) hasDeprecated = true;
  if (!hasDeprecated) {
    for (let i = 0; i < members.length; i++) {
      if ((members[i] as Binding).deprecated !== undefined) {
        hasDeprecated = true;
        break;
      }
    }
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
      ? EMPTY_PATH
      : scope.name
        ? [...parent.path, scope.name]
        : parent.path;
  const pathStr = path.length === 0 ? "" : path.join(" ");

  const check = scope.extensions[validate];
  let validators: readonly ValidatorEntry[];
  if (typeof check === "function") {
    const entry: ValidatorEntry = {
      depth: scopes.length - 1,
      fn: check as (data: unknown) => unknown,
    };
    validators =
      parent !== undefined && parent.validators.length > 0
        ? [...parent.validators, entry]
        : [entry];
  } else {
    validators = parent !== undefined ? parent.validators : EMPTY_VALIDATORS;
  }

  return {
    scope,
    scopes,
    options,
    members,
    optionIndex,
    commandMap,
    fallback,
    path,
    pathStr,
    hasDeprecated,
    validators,
    children: undefined,
    tablesNone: undefined,
    tablesRequests: undefined,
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
  if (parent.children === undefined) parent.children = new WeakMap();
  let compiled = parent.children.get(child);
  if (compiled === undefined) {
    compiled = compileScope(child, parent);
    parent.children.set(child, compiled);
  }
  return compiled;
}

function getTables(compiled: CompiledScope, requests: boolean): ScannerTables {
  if (!requests) {
    if (compiled.tablesNone === undefined) {
      compiled.tablesNone = buildTables(compiled.options, undefined);
    }
    return compiled.tablesNone;
  }
  if (compiled.tablesRequests === undefined) {
    compiled.tablesRequests = buildTables(
      compiled.options,
      requestsOf(compiled.scope),
    );
  }
  return compiled.tablesRequests;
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

interface Located {
  readonly span: number;
  readonly owner: string | undefined;
  readonly lazy: boolean;
}

const LOCAL: Located = { span: 1, owner: undefined, lazy: false };

function locate(
  compiled: CompiledScope,
  argv: readonly string[],
  index: number,
  end: number,
  requests: boolean,
): Located {
  const policy = compiled.scope.parser;
  const wide = policy.optionPlacement === "anywhere";
  if (!wide && policy.unknownOptions !== "reject") return LOCAL;
  let lazy = false;
  const visit = (from: CompiledScope): Located | undefined => {
    const commands = from.scope.commands;
    for (let i = 0; i < commands.length; i++) {
      const child = commands[i] as CommandInfo | LazyInfo;
      if (child.kind === "lazy") {
        lazy = true;
        continue;
      }
      const next = getChildCompiled(from, child);
      const token = scanWithTables(
        getTables(next, requests),
        child.parser,
        argv,
        index,
        end,
      );
      if (token.kind === "options") {
        return {
          span: wide ? token.consumed : 1,
          owner: next.pathStr,
          lazy: false,
        };
      }
      if (token.kind === "error" || token.kind === "request") {
        return { span: 1, owner: next.pathStr, lazy: false };
      }
      const deeper = visit(next);
      if (deeper !== undefined) return deeper;
    }
    return undefined;
  };
  const found = visit(compiled);
  if (found !== undefined) return found;
  return wide && lazy ? { span: 1, owner: undefined, lazy: true } : LOCAL;
}

function deferrable(compiled: CompiledScope, located: Located): boolean {
  return (
    compiled.scope.parser.optionPlacement === "anywhere" &&
    (located.owner !== undefined || located.lazy)
  );
}

function unknownOption(arg: string, located: Located): Issue {
  const spelling =
    arg.startsWith("--") && arg.length > 2
      ? `--${arg.slice(2).split("=", 1)[0]}`
      : arg;
  const where =
    located.owner !== undefined
      ? ` here; it belongs to '${located.owner}' and must follow it`
      : "";
  return error("unknown-option", `Unknown option '${spelling}'${where}`);
}

function select(
  compiled: CompiledScope,
  argv: readonly string[],
  offset: number,
  requests: boolean,
) {
  const { scope, fallback, commandMap } = compiled;
  const tables = getTables(compiled, requests);
  const policy = scope.parser;
  const defaultTables =
    policy.optionPlacement === "scoped"
      ? getDefaultOwnTables(compiled)
      : undefined;
  const defaultPolicy =
    fallback?.kind === "command" ? fallback.parser : undefined;

  for (let index = offset; index < argv.length; ) {
    const token = scanWithTables(tables, policy, argv, index);
    if (token.kind === "request") return { request: token.request };
    if (token.kind === "error") return { issue: token.issue };
    let step = 1;
    if (token.kind === "unknown") {
      if (
        defaultTables !== undefined &&
        defaultPolicy !== undefined &&
        scanWithTables(defaultTables, defaultPolicy, argv, index).kind !==
          "unknown"
      ) {
        break;
      }
      const located = locate(compiled, argv, index, argv.length, requests);
      if (!deferrable(compiled, located)) {
        if (policy.unknownOptions === "reject") {
          return {
            issue: unknownOption(argv[index] as string, located),
          };
        }
      } else step = located.span;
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
    index += token.kind === "options" ? token.consumed : step;
  }
  if (fallback !== undefined) return { child: fallback, index: undefined };
  return { issue: error("missing-command", "Expected a command") };
}

function applyOption(
  option: OptionLikeInfo,
  value: string | boolean,
  spelling: string,
  rejectDuplicates: boolean,
  options: readonly OptionLikeInfo[],
  optionIndex: ReadonlyMap<OptionLikeInfo, number> | undefined,
  cliValues: unknown[],
  issues: Issue[],
): void {
  const idx =
    optionIndex !== undefined
      ? (optionIndex.get(option) as number)
      : options.indexOf(option);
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
  requests: boolean,
  collectWords: boolean,
  pending: number[],
): { words: string[] | undefined; request?: "help" | "version" } {
  const tables = getTables(compiled, requests);
  const { longs, shorts, negations, help, version } = tables;
  const policy = compiled.scope.parser;
  const rejectDuplicates = policy.duplicates === "reject";
  const compiledOptions = compiled.options;
  const optionIndex = compiled.optionIndex;
  const rest = compiled.scope.rest;
  let words: string[] | undefined;

  for (let index = start; index < end; ) {
    const arg = argv[index] as string;
    if (arg === "--") {
      if (rest !== undefined) {
        const restIdx =
          compiledOptions.length + compiled.scope.arguments.length;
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
      (isNegativeNumber(arg) && shorts[arg[1] as string] === undefined)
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
      const direct = longs[name];
      const option = direct ?? negations[name];
      if (option === undefined) {
        const skipped = skipUnknown(
          compiled,
          argv,
          index,
          end,
          requests,
          pending,
          issues,
        );
        if (skipped < 0) break;
        index = skipped;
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
        if (option === help) return { words, request: "help" };
        if (option === version) return { words, request: "version" };
        applyOption(
          option,
          direct !== undefined,
          spelling,
          rejectDuplicates,
          compiledOptions,
          optionIndex,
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
          compiledOptions,
          optionIndex,
          cliValues,
          issues,
        );
        index++;
        continue;
      }
      if (
        next === undefined ||
        !isValueToken(next, shorts, policy.optionValues)
      ) {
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
        compiledOptions,
        optionIndex,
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
    if (token.kind === "unknown") {
      const skipped = skipUnknown(
        compiled,
        argv,
        index,
        end,
        requests,
        pending,
        issues,
      );
      if (skipped < 0) break;
      index = skipped;
      continue;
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
        compiledOptions,
        optionIndex,
        cliValues,
        issues,
      );
    }
  }
  return { words };
}

function skipUnknown(
  compiled: CompiledScope,
  argv: readonly string[],
  index: number,
  end: number,
  requests: boolean,
  pending: number[],
  issues: Issue[],
): number {
  const located = locate(compiled, argv, index, end, requests);
  if (deferrable(compiled, located)) {
    pending.push(index, index + located.span);
    return index + located.span;
  }
  if (compiled.scope.parser.unknownOptions === "reject") {
    issues.push(unknownOption(argv[index] as string, located));
    return -1;
  }
  return index + 1;
}

function adoptPending(
  compiled: CompiledScope,
  argv: readonly string[],
  pending: number[],
  cliValues: unknown[],
  issues: Issue[],
  requests: boolean,
): "help" | "version" | undefined {
  if (pending.length === 0) return undefined;
  const spans = pending.splice(0, pending.length);
  for (let i = 0; i < spans.length; i += 2) {
    const bound = bindRange(
      compiled,
      argv,
      spans[i] as number,
      spans[i + 1] as number,
      cliValues,
      issues,
      requests,
      false,
      pending,
    );
    if (bound.request !== undefined) return bound.request;
    if (issues.length > 0) return undefined;
  }
  return undefined;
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
  requests = false,
): BindResult | Promise<BindResult> {
  const issues: Issue[] = [];
  const compiled = getRootCompiled(root);
  const cliValues: unknown[] = new Array(compiled.members.length).fill(UNSET);

  if (compiled.scope.commands.length === 0) {
    return finishLeaf(compiled, argv, 0, cliValues, issues, requests, []);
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
    [],
  );
}

function enter(
  compiled: CompiledScope,
  argv: readonly string[],
  cliValues: unknown[],
  issues: Issue[],
  requests: boolean,
  pending: number[],
): BindResult | undefined {
  ensureCliValuesSize(cliValues, compiled.members.length);
  const request = adoptPending(
    compiled,
    argv,
    pending,
    cliValues,
    issues,
    requests,
  );
  if (request !== undefined) return { compiled, cliValues, issues, request };
  if (issues.length > 0) return { compiled, cliValues, issues };
  return undefined;
}

function bindTree(
  compiled: CompiledScope,
  argv: readonly string[],
  offset: number,
  cliValues: unknown[],
  issues: Issue[],
  requests: boolean,
  pendingDefaults: Set<CommandInfo> | undefined,
  deferred: boolean,
  pending: number[],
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
        pending,
      );
      if (bound.request !== undefined) {
        return { compiled, cliValues, issues, request: bound.request };
      }
      if (issues.length > 0) return { compiled, cliValues, issues };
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
        const early = enter(
          nextCompiled,
          argv,
          cliValues,
          issues,
          requests,
          pending,
        );
        if (early !== undefined) return early;
        return bindTree(
          nextCompiled,
          argv,
          offset,
          cliValues,
          issues,
          requests,
          defaults,
          true,
          pending,
        );
      });
    }
    compiled = getChildCompiled(compiled, child);
    if (deferred) checkScope(child, compiled.options);
    const early = enter(compiled, argv, cliValues, issues, requests, pending);
    if (early !== undefined) return early;
  }
  return finishLeaf(
    compiled,
    argv,
    offset,
    cliValues,
    issues,
    requests,
    pending,
  );
}

function finishLeaf(
  compiled: CompiledScope,
  argv: readonly string[],
  offset: number,
  cliValues: unknown[],
  issues: Issue[],
  requests: boolean,
  pending: number[],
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
    pending,
  );
  if (bound.request !== undefined) {
    return { compiled, cliValues, issues, request: bound.request };
  }
  if (
    pending.length > 0 &&
    issues.length === 0 &&
    compiled.scope.parser.unknownOptions === "reject"
  ) {
    for (let i = 0; i < pending.length; i += 2) {
      issues.push(unknownOption(argv[pending[i] as number] as string, LOCAL));
    }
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
