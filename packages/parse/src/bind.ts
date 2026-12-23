import {
  type CommandInfo,
  DefinitionError,
  type Issue,
  type OptionLikeInfo,
  resolveCommand,
} from "@argix/describe";
import { scanner } from "./tokens.js";

function error(code: string, message: string, path: string[] = []): Issue {
  return { code, severity: "error", message, path };
}

function bindOptions(
  scope: CommandInfo,
  options: readonly OptionLikeInfo[],
  argv: readonly string[],
  inputs: Map<string, unknown>,
  issues: Issue[],
) {
  const scan = scanner(options, scope.parser);
  const words: string[] = [];
  for (let index = 0; index < argv.length; ) {
    const token = scan(argv, index);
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
  return words;
}

export async function bind(root: CommandInfo, argv: readonly string[]) {
  const issues: Issue[] = [];
  const inputs = new Map<string, unknown>();
  const scopes = [root];
  if (root.commands.length)
    throw new DefinitionError([
      error("unsupported-command", "Expected a standalone command"),
    ]);
  const current = root;
  const words = bindOptions(root, root.options, argv, inputs, issues);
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
