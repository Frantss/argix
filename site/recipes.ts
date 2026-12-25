export const recipes = {
  slug: {
    hint: "Turn a title into a URL slug. Use --keep-case to preserve capitals.",
    fields: `title: argument(string()),
  keepCase: flag({ alias: "k" }),`,
    commands: ['slug "Release Notes"', 'slug "Release Notes" -k', "slug"],
    expression:
      '(data.keepCase ? data.title : data.title.toLowerCase()).trim().replace(/\\s+/g, "-")',
    output: (d) =>
      (d.keepCase ? String(d.title) : String(d.title).toLowerCase())
        .trim()
        .replace(/\s+/g, "-"),
  },
  link: {
    hint: "Build a URL from a host and path. Set LINK_HOST for a default host or override it with --host.",
    fields: `host: option(string(), { alias: "H", env: "LINK_HOST" }),
  path: argument(string()),`,
    commands: [
      "LINK_HOST=docs.test link api",
      "LINK_HOST=docs.test link api --host dev.test",
      "link guide -H local.test",
      "link api",
    ],
    expression: `\`https://\${data.host}/\${data.path}\``,
    output: (d) => `https://${String(d.host)}/${String(d.path)}`,
  },
  checksum: {
    hint: "Choose a digest algorithm and file path. The preview prints a checksum command without reading the file.",
    fields: `file: argument(string()),
  algorithm: option(string(), { alias: "a" }),`,
    commands: [
      "checksum app.zip -a sha256",
      "checksum app.zip --algorithm sha512",
      "checksum app.zip -a",
    ],
    expression: `\`openssl dgst -\${data.algorithm} \${data.file}\``,
    output: (d) => `openssl dgst -${String(d.algorithm)} ${String(d.file)}`,
  },
  tags: {
    hint: "Combine repeated --tag values into a release label. The order of the flags sets the order of the labels.",
    fields: `tag: option(array(string()), { multiple: true, alias: "t" }),`,
    commands: [
      "tags -t linux -t arm64",
      "tags --tag macos -t x64",
      "tags -t stable",
    ],
    expression: 'data.tag.join("-")',
    output: (d) => (Array.isArray(d.tag) ? d.tag.join("-") : ""),
  },
  logs: {
    hint: "Increase the log level with -v. A third level enables trace output, and additional flags keep it there.",
    fields: `verbose: count({ alias: "v" }),`,
    commands: ["logs -vv", "logs", "logs -v", "logs -vvv"],
    expression: '["warn", "info", "debug", "trace"][Math.min(data.verbose, 3)]',
    output: (d) =>
      ["warn", "info", "debug", "trace"][Math.min(Number(d.verbose), 3)],
  },
  zoom: {
    hint: "Count zoom-in and zoom-out steps separately. Each step changes the preview scale by 25 percentage points.",
    fields: `inward: count({ alias: "i" }),
  outward: count({ alias: "o" }),`,
    commands: ["zoom -iii -o", "zoom -oo", "zoom -i -o"],
    expression: `\`\${Math.max(25, 100 + 25 * (data.inward - data.outward))}%\``,
    output: (d) =>
      `${Math.max(25, 100 + 25 * (Number(d.inward) - Number(d.outward)))}%`,
  },
  tasks: {
    hint: "Choose a task action with add or done. Only add takes a title, and only done takes an ID.",
    fields: `add: command({ title: argument(string()) }),
  done: command({ id: argument(string()) }),`,
    commands: [
      'tasks add "Write docs"',
      "tasks done 42",
      "tasks done",
      "tasks add --help",
    ],
    expression: `data.command === "add" ? \`- [ ] \${data.title}\` : \`- [x] #\${data.id}\``,
    output: (d) =>
      d.command === "add"
        ? `- [ ] ${String(d.title)}`
        : `- [x] #${String(d.id)}`,
  },
  cache: {
    hint: "Inspect a cache key or preview a cleanup. The --all flag belongs to clear, so it only affects that subcommand.",
    fields: `get: command({ key: argument(string()) }),
  clear: command({ all: flag() }),`,
    commands: [
      "cache get assets",
      "cache clear --all",
      "cache clear",
      "cache get",
    ],
    expression: `data.command === "get" ? \`GET \${data.key}\` : data.all ? "CLEAR *" : "CLEAR expired"`,
    output: (d) =>
      d.command === "get"
        ? `GET ${String(d.key)}`
        : d.all
          ? "CLEAR *"
          : "CLEAR expired",
  },
  branch: {
    hint: "Combine a ticket number and a short description into a branch name. Quotes keep a multiword description together.",
    fields: `ticket: argument(string()),
  summary: argument(string()),`,
    commands: ['branch 42 "Fix login"', 'branch 10 "Add search"', "branch 42"],
    expression: `\`\${data.ticket}-\${data.summary.toLowerCase().replace(/\\s+/g, "-")}\``,
    output: (d) =>
      `${String(d.ticket)}-${String(d.summary).toLowerCase().replace(/\s+/g, "-")}`,
  },
  banner: {
    hint: "Format a notice for a release log. Set UPPER=yes or use --no-upper to keep the original text.",
    fields: `message: argument(string()),
  upper: flag({ env: "UPPER", negatable: true }),`,
    commands: [
      'UPPER=yes banner "Build passed"',
      'UPPER=yes banner "Build passed" --no-upper',
      "banner ready --upper",
    ],
    expression: "data.upper ? data.message.toUpperCase() : data.message",
    output: (d) =>
      d.upper ? String(d.message).toUpperCase() : String(d.message),
  },
  quote: {
    hint: "Preview a shell argument list. Quoting each token makes it clear which values contain spaces.",
    fields: `args: rest(),`,
    commands: ['quote -- git commit -m "Fix login"', "quote -- node --version"],
    expression: 'data.args.map(arg => JSON.stringify(arg)).join(" ")',
    output: (d) =>
      Array.isArray(d.args)
        ? d.args.map((arg) => JSON.stringify(arg)).join(" ")
        : "",
  },
  pipeline: {
    hint: "Use -- to separate the input file from a list of processing steps. The preview shows their execution order.",
    fields: `file: argument(string()),
  steps: rest(),`,
    commands: [
      "pipeline data.csv -- sort uniq",
      "pipeline app.log -- filter count",
    ],
    expression: '[data.file, ...data.steps].join(" → ")',
    output: (d) =>
      [d.file, ...(Array.isArray(d.steps) ? d.steps : [])].join(" → "),
  },
  theme: {
    hint: "Read the color preference from COLOR. Use --no-color to produce plain text even when the environment enables color.",
    fields: `color: flag({ env: "COLOR", negatable: true }),`,
    commands: ["COLOR=yes theme", "COLOR=yes theme --no-color", "theme"],
    expression: 'data.color ? "🟢 passed" : "passed"',
    output: (d) => (d.color ? "🟢 passed" : "passed"),
  },
} satisfies Record<
  string,
  {
    hint: string;
    fields: string;
    commands: string[];
    expression: string;
    output: (data: Record<string, unknown>) => string;
  }
>;

export type Recipe = keyof typeof recipes;
export function recipeFor(name: string) {
  return Object.hasOwn(recipes, name) ? recipes[name as Recipe] : undefined;
}
