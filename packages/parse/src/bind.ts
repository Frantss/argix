import {
  type CommandInfo,
  DefinitionError,
  type Issue,
  type OptionLikeInfo,
  resolveCommand,
} from "@argix/describe";
import { scanner } from "./tokens.js";

function close(word: string, candidate: string) {
  if (Math.abs(word.length - candidate.length) > 2) return false;
  let previous = Array.from({ length: candidate.length + 1 }, (_, i) => i);
  for (let i = 0; i < word.length; i++) {
    const row = [i + 1];
    for (let j = 0; j < candidate.length; j++) {
      row.push(
        Math.min(
          row[j] + 1,
          previous[j + 1] + 1,
          previous[j] + Number(word[i] !== candidate[j]),
        ),
      );
    }
    previous = row;
  }
  return (
    previous[candidate.length] <= Math.min(2, Math.ceil(candidate.length / 3))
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

function select(
  scope: CommandInfo,
  options: readonly OptionLikeInfo[],
  argv: readonly string[],
  offset: number,
  version: boolean | undefined,
) {
  const fallback =
    scope.defaultCommand === undefined
      ? undefined
      : scope.commands.find(
          (c) =>
            c.name === scope.defaultCommand ||
            c.aliases.includes(scope.defaultCommand ?? ""),
        );
  const scan = scanner(options, scope.parser, version);
  const scanDefault =
    fallback?.kind === "command"
      ? scanner(fallback.options, fallback.parser)
      : undefined;
  for (let index = offset; index < argv.length; ) {
    const token = scan(argv, index);
    if (token.kind === "request") return { request: token.request };
    if (token.kind === "error") return { issue: token.issue };
    if (
      token.kind === "unknown" &&
      scanDefault &&
      scanDefault(argv, index).kind !== "unknown"
    )
      break;
    if (token.kind === "end") break;
    if (token.kind === "word") {
      const child = scope.commands.find(
        (c) => c.name === token.value || c.aliases.includes(token.value),
      );
      if (child) return { child, index };
      if (scope.defaultCommand) break;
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
  if (fallback) return { child: fallback, index: undefined };
  return { issue: error("missing-command", "Expected a command") };
}
function error(code: string, message: string, path: string[] = []): Issue {
  return { code, severity: "error", message, path };
}

function bindOptions(
  scope: CommandInfo,
  options: readonly OptionLikeInfo[],
  argv: readonly string[],
  inputs: Map<string, unknown>,
  issues: Issue[],
  version: boolean | undefined,
) {
  const scan = scanner(options, scope.parser, version);
  const words: string[] = [];
  for (let index = 0; index < argv.length; ) {
    const token = scan(argv, index);
    if (token.kind === "request") return { words, request: token.request };
    if (token.kind === "end") {
      const tail = argv.slice(index + 1);
      if (scope.rest) inputs.set(scope.rest.key, tail);
      else words.push(...tail);
      break;
    }
    if (token.kind === "error") {
      issues.push(token.issue);
      break;
    }
    if (token.kind === "word") words.push(token.value);
    if (token.kind !== "options") {
      index++;
      continue;
    }
    index += token.consumed;
    for (const { option, value, spelling } of token.items) {
      const key = option.key;
      if (option.kind === "count") {
        inputs.set(key, Number(inputs.get(key) ?? 0) + 1);
      } else if (option.kind === "option" && option.multiple) {
        const values = inputs.get(key) as string[] | undefined;
        if (values) values.push(String(value));
        else inputs.set(key, [value]);
      } else if (scope.parser.duplicates === "reject" && inputs.has(key)) {
        issues.push(
          error(
            "duplicate-option",
            `Option '${spelling}' was supplied more than once`,
            [key],
          ),
        );
      } else inputs.set(key, value);
    }
  }
  return { words };
}

export async function bind(
  root: CommandInfo,
  argv: readonly string[],
  requests?: boolean,
) {
  const issues: Issue[] = [];
  const inputs = new Map<string, unknown>();
  const scopes = [root];
  let current = root;
  const options = [...root.options];
  let offset = 0;
  const pendingDefaults = new Set<CommandInfo>();
  let deferred = false;
  while (current.commands.length) {
    const selected = select(current, options, argv, offset, requests);
    if (selected.request)
      return { scopes, inputs, issues, request: selected.request };
    if (selected.issue) {
      issues.push(selected.issue);
      return { scopes, inputs, issues };
    }
    if (selected.index !== undefined) {
      const bound = bindOptions(
        current,
        options,
        argv.slice(offset, selected.index),
        inputs,
        issues,
        requests,
      );
      if (bound.request)
        return { scopes, inputs, issues, request: bound.request };
      offset = selected.index + 1;
    }
    const child = selected.child;
    if (selected.index !== undefined) pendingDefaults.clear();
    if (child.kind === "lazy") deferred = true;
    current = child.kind === "lazy" ? await resolveCommand(child) : child;
    if (selected.index === undefined && child.kind === "lazy") {
      if (pendingDefaults.has(current))
        throw new DefinitionError([
          error("recursive-default", "Recursive default command"),
        ]);
      pendingDefaults.add(current);
    }
    scopes.push(current);
    options.push(...current.options);
    if (deferred) checkScope(current, options);
  }
  const bound = bindOptions(
    current,
    options,
    argv.slice(offset),
    inputs,
    issues,
    requests,
  );
  if (bound.request) return { scopes, inputs, issues, request: bound.request };
  const words = bound.words;
  let i = 0;
  for (const arg of current.arguments) {
    if (i >= words.length) break;
    if (arg.multiple) {
      inputs.set(arg.key, words.slice(i));
      i = words.length;
    } else inputs.set(arg.key, words[i++]);
  }
  if (i < words.length)
    issues.push(
      error("unexpected-argument", `Unexpected argument '${words[i]}'`),
    );
  return { scopes, inputs, issues };
}
