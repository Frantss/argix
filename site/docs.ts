import { describe, snippet } from "./describe.ts";
import { examples } from "./examples.ts";
import { prompts, words } from "./execute.ts";
import { type Book, extraRoutes, guides } from "./guides.ts";
import { packages } from "./packages.ts";
import { type Recipe, recipeFor, recipes } from "./recipes.ts";

export const programs = new Map(
  examples.map(([, , source]) => [describe(source).name as string, source]),
);
export type Lesson = {
  book?: Book;
  declaration?: string;
  topic: string;
  title: string;
  hint: string;
  commands: string[];
  keywords?: string;
  prompt?: keyof typeof prompts;
};
export const lessons: Lesson[] = [
  {
    topic: "describe.flag",
    title: "Turn a flag on and off",
    hint: "A flag gives your command a boolean. Argix sets shout to true when the user passes --shout or -s. The greeting uses that value to choose uppercase or normal text.",
    commands: [
      "greet --shout",
      "greet",
      "greet -s",
      "greet --no-shout",
      "greet --help",
    ],
    keywords: "boolean switch alias",
  },
  {
    topic: "describe.option",
    title: "Give an option a value",
    hint: "An option reads the value that follows it. Both --port and -p set port. The string schema keeps the value as text.",
    commands: ["serve --port 8080", "serve -p 3000", "serve -p"],
    keywords: "validation",
  },
  {
    topic: "describe.argument",
    title: "Read positional arguments",
    hint: "Argix assigns paths in declaration order. Quotes keep a path with spaces together. This example prints the paths without copying files.",
    commands: ['copy "my file" backup', 'copy backup "my file"', "copy backup"],
  },
  {
    topic: "describe.count",
    title: "Count repeated switches",
    hint: "Each -v adds one to verbose. Argix expands -vvv to three occurrences.",
    commands: ["test -vvv", "test -v", "test"],
  },
  {
    topic: "describe.command",
    title: "Route to a subcommand",
    hint: "The first word after repo selects init or clone. Only clone needs a URL. The example prints the selected command and its arguments.",
    commands: ["repo clone ./demo", "repo init", "repo clone"],
  },
  {
    topic: "parse.parse",
    title: "Read parsed values",
    hint: "parse() accepts the words after the command name. It returns typed data and records where each value came from in sources.",
    commands: ["serve -p 8080 --open", "serve -p 8080", "serve"],
  },
  {
    topic: "parse.safeParse",
    title: "Handle invalid input",
    hint: "safeParse() returns a result you can check. Here -p is missing its value, so success is false. Add a port to see the successful result.",
    commands: ["serve -p", "serve -p 8080", "serve --typo"],
    keywords: "validation errors",
  },
  {
    topic: "precedence",
    title: "Override an environment variable",
    hint: "SHOUT=yes turns the flag on. An explicit --no-shout wins because Argix checks the command line before the environment, configuration and default.",
    commands: [
      "SHOUT=yes greet --no-shout",
      "SHOUT=yes greet",
      "SHOUT=invalid greet",
      "greet",
    ],
    keywords: "parse sources",
  },
  {
    topic: "terminal.select",
    prompt: "format",
    title: "Choose an output format",
    hint: "select() returns the value behind the label you pick. Here that value determines whether the terminal prints a server address as plain text or JSON.",
    commands: [],
    keywords: "prompt",
  },
  {
    topic: "runner.run",
    title: "Handle help and exit codes",
    hint: "run() calls execute for valid input. Help skips execute and exits with 0. Invalid input prints a diagnostic and exits with 2.",
    commands: ["serve --open", "serve --help", "serve --unknown"],
  },
];

export const start: Lesson = {
  topic: "getting-started",
  title: "Your first command",
  hint: "Argix turns command-line arguments into TypeScript values. Here, --shout sets data.shout to true. Run the example, then try greet without the flag.",
  commands: ["greet --shout", "greet", "greet --help"],
};
export const samples = examples.map(
  ([title, hint, , command, ...alternatives]): Lesson => {
    const name = programName(command);

    return {
      topic: `example.${name}`,
      title,
      hint,
      commands: [...new Set([command, ...alternatives, `${name} --help`])],
    };
  },
);
export function programName(command = "") {
  return words(command).find((part) => !/^[A-Za-z_]\w*=/.test(part)) ?? "";
}
export function findLessons(query: string) {
  return lessons.filter((item) =>
    query
      .toLowerCase()
      .split(/\s+/)
      .every((word) =>
        `${item.topic} ${item.title} ${item.hint} ${item.keywords ?? ""}`
          .toLowerCase()
          .includes(word),
      ),
  );
}
export const routes = new Map<string, string>([
  ...extraRoutes,
  ["/docs", "docs"],
  ["/examples", "examples"],
  ["/docs/getting-started", start.topic],
  ...packages.map(({ name }): [string, string] => [`/docs/${name}`, name]),
  ...lessons.map(({ topic }): [string, string] => [
    topic === "precedence"
      ? "/docs/guides/precedence"
      : `/docs/${topic.replace(".", "/")}`,
    topic,
  ]),
  ...samples.map(({ topic }): [string, string] => [
    `/examples/${topic.split(".")[1]}`,
    topic,
  ]),
]);
export function pageFromUrl(url: URL) {
  const path = url.pathname.replace(/\/(index\.html)?$/, "");
  const anchor = `${path.split("/").pop()}.${url.hash.slice(1)}`;
  return lessons.some((item) => item.topic === anchor)
    ? anchor
    : (routes.get(path) ?? "home");
}
const related: Record<string, [Recipe, Recipe]> = {
  "getting-started": ["slug", "branch"],
  "describe.flag": ["slug", "theme"],
  "describe.option": ["checksum", "tags"],
  "describe.argument": ["branch", "slug"],
  "describe.count": ["logs", "zoom"],
  "describe.command": ["tasks", "cache"],
  "parse.parse": ["link", "tags"],
  "parse.safeParse": ["checksum", "branch"],
  precedence: ["link", "banner"],
  "runner.run": ["tasks", "checksum"],
  "example.serve": ["link", "checksum"],
  "example.copy": ["branch", "slug"],
  "example.print": ["theme", "slug"],
  "example.build": ["tags", "checksum"],
  "example.test": ["logs", "zoom"],
  "example.repo": ["tasks", "cache"],
  "example.deploy": ["link", "banner"],
  "example.exec": ["quote", "pipeline"],
  "example.greet": ["banner", "slug"],
};
export const topics = new Map<string, Lesson>();
export const groups = new Map<string, { id: string; label: string }[]>();
for (const base of [start, ...lessons, ...samples]) {
  const { topic } = base;
  const path = [...routes].find(([, id]) => id === topic)?.[0];
  if (!path) throw Error(`Missing route for ${topic}`);
  const group = [
    { id: topic, label: programName(base.commands[0]) || "Format" },
  ];
  topics.set(topic, base);
  groups.set(topic, group);
  function add(key: string, label: string, item: Lesson) {
    const id = `${topic}/${key}`;
    topics.set(id, item);
    routes.set(`${path}/${key}`, id);
    group.push({ id, label });
  }
  if (topic === "terminal.select") {
    for (const key of ["region", "license"] as const) {
      const prompt = prompts[key];
      add(key, prompt.label, {
        ...base,
        prompt: key,
        title: prompt.title,
        hint: prompt.hint,
      });
    }
    continue;
  }
  for (const name of related[topic]) {
    const recipe = recipes[name];
    const commands = [...recipe.commands];
    let hint = recipe.hint;
    if (topic === "parse.safeParse") {
      commands.unshift(...commands.splice(-1));
      hint =
        "Start with incomplete input, then supply the missing value to see safeParse() succeed. " +
        hint;
    } else {
      commands.push(`${name} --help`);
      if (topic === "runner.run")
        hint +=
          " Compare a valid command, missing input and --help to see when execute() runs.";
    }
    add(name, name, {
      topic,
      title: base.title,
      hint,
      commands,
    });
  }
}
export function parentOf(id: string) {
  if (id.startsWith("book.")) return "cookbook";
  if (["describe", "parse-api", "terminal", "runner"].includes(id))
    return "reference";
  if (guides.docs.links.includes(id)) return "docs";
  if (id.startsWith("describe.")) return "declare";
  if (id.startsWith("terminal.")) return "present";
  if (id.startsWith("runner.")) return "run";
  if (id.startsWith("example.")) return "examples";
  if (id === "precedence") return "parse";
  if (id.includes(".")) return id.split(".")[0];
  return packages.some((pkg) => pkg.name === id) ? "docs" : "home";
}

export function sectionName(item: Lesson) {
  if (item.book) return "Cookbook";
  if (item === start || item.topic === start.topic) return "Getting started";
  if (item.topic.startsWith("example.")) return "Examples";
  return `@argix/${item.topic === "precedence" ? "parse" : item.topic.split(".")[0]}`;
}
export function original(item: Lesson) {
  if (item.declaration) return item.declaration;
  if (item === start)
    return `command({
  ...meta({ name: "greet" }),
  shout: flag(),
})`;
  const name = programName(item.commands[0]);
  const recipe = recipeFor(name);
  if (recipe)
    return `command({\n  ...meta({ name: "${name}" }),\n  ${recipe.fields}\n})`;
  return programs.get(name) ?? "";
}
export function sourceFor(item: Lesson, source = original(item)) {
  if (item.book) return snippet(source);
  if (item.prompt) {
    const prompt = prompts[item.prompt];
    return `import { terminal } from "@argix/terminal/node";

const term = terminal();
const result = await term.select("${prompt.title}", {
  options: [
    ${prompt.options.map((option) => `{ label: "${option.label}", value: "${option.value}" }`).join(",\n    ")},
  ],
});
if (result.success) {
  term.line(${prompt.expression});
}`;
  }
  const base = snippet(source);
  const argv = words(item.commands[0]);
  const assignment = argv[0].includes("=") ? argv.shift() : undefined;
  const env = assignment
    ? `, { env: ${JSON.stringify(Object.fromEntries([assignment.split("=")]))} }`
    : "";
  const name = argv.shift();
  const args = JSON.stringify(argv);
  const expression = recipeFor(name ?? "")?.expression ?? "data";
  if (item.topic === "runner.run")
    return `import { run } from "@argix/runner";
import { terminal } from "@argix/terminal/node";
${base}

const status = await run({
  cli, terminal: terminal(), argv: ${args},
  execute(data) { console.log("execute()", ${expression}); },
});
console.log("exit code:", status);`;
  if (item.topic === "parse.safeParse")
    return `import { safeParse } from "@argix/parse";
${base}

const result = await safeParse(cli, ${args});
if(result.success) {\n  const data = result.data;\n  console.log(${expression});\n} else console.error(result.error.message);`;
  const print =
    name === "greet"
      ? 'const message = "Hello, Ada!";\nconsole.log(data.shout ? message.toUpperCase() : message);'
      : `console.log(${expression});`;
  const sources = ["parse.parse", "precedence"].includes(item.topic);
  return `import { parse } from "@argix/parse";
${base}

const { data${sources ? ", sources" : ""} } = await parse(cli, ${args}${env});
${print}${sources ? "\nconsole.log(sources);" : ""}`;
}
