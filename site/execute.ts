import { type AnyCommand, inspect } from "@argix/describe";
import { run } from "@argix/runner";
import { terminal } from "@argix/terminal/memory";
import { recipeFor } from "./recipes.ts";

export const prompts = {
  format: {
    label: "Format",
    title: "Choose an output format",
    hint: "Print the same server address as plain text or JSON. Choose again to compare.",
    options: [
      { label: "Plain text", value: "text" },
      { label: "JSON", value: "json" },
    ],
    expression:
      'result.data === "json" ? JSON.stringify({ host: "localhost", port: 8080 }) : "localhost:8080"',
    output: (value: string) =>
      value === "json"
        ? JSON.stringify({ host: "localhost", port: 8080 })
        : "localhost:8080",
  },
  region: {
    label: "Region",
    title: "Choose a download mirror",
    hint: "Use a friendly region label in the prompt and its short code in the download URL.",
    options: [
      { label: "Europe", value: "eu" },
      { label: "North America", value: "us" },
      { label: "Asia Pacific", value: "ap" },
    ],
    expression: `\`https://\${result.data}.example.org/releases/latest\``,
    output: (value: string) => `https://${value}.example.org/releases/latest`,
  },
  license: {
    label: "License",
    title: "Choose a project license",
    hint: "Turn a license name into the identifier for the license field in package.json.",
    options: [
      { label: "MIT", value: "MIT" },
      { label: "Apache 2.0", value: "Apache-2.0" },
      { label: "GNU GPL v3", value: "GPL-3.0-only" },
    ],
    expression: "JSON.stringify({ license: result.data }, null, 2)",
    output: (value: string) => JSON.stringify({ license: value }, null, 2),
  },
};
export async function runPrompt(key: keyof typeof prompts, index: number) {
  const prompt = prompts[key];
  const term = terminal({ keys: [...Array(index).fill("\x1b[B"), "\r"] });
  const result = await term.select(prompt.title, { options: prompt.options });
  if (!result.success) throw Error("Select a value to continue.");
  term.line(prompt.output(result.data));
  return term.stdout.text.trimEnd();
}
export function words(input: string) {
  const tokens: string[] = [];
  let word = "",
    quote = "",
    escaped = false,
    started = false;
  for (const char of input) {
    if (escaped) {
      word += char;
      escaped = false;
    } else if (char === "\\" && quote !== "'") escaped = true;
    else if (quote) {
      if (char === quote) quote = "";
      else word += char;
    } else if (char === "'" || char === '"') quote = char;
    else if (/\s/.test(char)) {
      if (started) tokens.push(word);
      started = false;
      word = "";
      continue;
    } else word += char;
    started = true;
  }
  if (quote || escaped)
    throw new Error("Finish the quoted value or escape sequence.");
  if (started) tokens.push(word);
  return tokens;
}

export async function execute(cli: AnyCommand, input: string) {
  const argv = words(input);
  const env: Record<string, string> = Object.create(null);
  while (/^[A-Za-z_]\w*=/.test(argv[0] ?? "")) {
    const pair = argv.shift() ?? "";
    const split = pair.indexOf("=");
    env[pair.slice(0, split)] = pair.slice(split + 1);
  }
  const name = argv.shift();
  const info = inspect(cli);
  if (name !== (info.name || "cli") && !info.aliases.includes(name ?? ""))
    throw new Error(`Start with ${info.name || "cli"}.`);
  const term = terminal();
  let executed = false;
  let values: unknown;
  let sources: unknown;
  const code = await run({
    cli,
    argv,
    env,
    terminal: term,
    execute(data, context) {
      executed = true;
      values = data;
      sources = context.sources;
      const recipe = recipeFor(name ?? "");
      if (recipe) term.line(recipe.output(data as Record<string, unknown>));
      else if (
        name === "greet" &&
        data &&
        typeof data === "object" &&
        "shout" in data
      ) {
        const greeting = "Hello, Ada!";
        term.line(data.shout ? greeting.toUpperCase() : greeting);
      } else term.line(JSON.stringify(data, null, 2));
    },
  });
  return {
    code,
    executed,
    values,
    sources,
    stdout: term.stdout.text.trimEnd(),
    stderr: term.stderr.text.trimEnd(),
  };
}
