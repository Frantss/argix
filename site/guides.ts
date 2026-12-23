export const books = {
  rel: {
    title: "Release manager",
    hint: "This example uses Argix to parse commands. The rel program turns commits into release notes. Filter by type, preview a version bump or find the commit that fails validation.",
    commands: [
      "rel notes --since v1.2.0 --type fix",
      "rel notes",
      "rel notes -f json --since v1.2.0",
      "REL_FORMAT=json rel notes --since v1.1.0 -vv",
      "rel notes --type feat --type fix --since v1.2.0",
      "rel bump --pre alpha",
      "rel check",
      "rel notes --fromat json",
      "rel notes --help",
      "rel --help",
    ],
  },
  scaffold: {
    title: "Project scaffolder",
    hint: "Choose a runtime and generate a package.json for a new project. Pass --runtime to skip the prompt.",
    commands: [
      "scaffold hello",
      "scaffold demo --runtime node",
      "scaffold demo --runtime bun",
      "scaffold --help",
    ],
  },
  csv: {
    title: "CSV to JSON",
    hint: "Map a header and a single row to an object. This small converter accepts unquoted fields. Try a missing field and inspect the exit code.",
    commands: [
      "csv name,role Ana,admin -p",
      "csv city,country Paris,France",
      "csv name,role Ana",
      "csv --help",
    ],
  },
  embed: {
    title: "Embedded issue filter",
    hint: "Use safeParse inside an application to filter issues by state and owner. The application handles errors directly, without the runner.",
    commands: [
      "filter --state open",
      "filter --owner Ada",
      "filter --state closed --owner Ada",
      "filter --state invalid",
    ],
  },
  harness: {
    title: "CLI test suite",
    hint: "Test a strict validation failure with an in-memory terminal. Remove --strict to break the assertion or pass a typo to trigger a usage error.",
    commands: ["verify --strict", "verify", "verify --typo"],
  },
};
export type Book = keyof typeof books;
export const sections = {
  intro: "Parse and validate arguments",
  types: "Infer types from your schema",
  demo: "Run your handler",
  install: "Install Argix",
  output: "Format terminal output",
  testing: "Test a CLI in memory",
};
export const guides: Record<
  string,
  { title: string; hint: string; links: string[] }
> = {
  docs: {
    title: "Documentation",
    hint: "Choose a task or press / to search.",
    links: ["start", "declare", "parse", "present", "run", "test", "reference"],
  },
  start: {
    title: "Get started",
    hint: "Install Argix from npm, declare your first command and run it with typed arguments. Use a memory terminal for browser tests and a process adapter for your own CLI.",
    links: ["install", "getting-started", "intro", "book.rel"],
  },
  declare: {
    title: "Declare commands",
    hint: "Give each input a name and a shape. Argix reads these declarations to produce help and infer the values your handler receives.",
    links: [
      "describe.flag",
      "describe.option",
      "describe.argument",
      "describe.count",
      "describe.command",
      "example.exec",
      "types",
    ],
  },
  parse: {
    title: "Parse and validate input",
    hint: "Pass arguments without the executable name. Inspect data and sources to distinguish explicit values from defaults.",
    links: ["parse.parse", "parse.safeParse", "precedence", "book.embed"],
  },
  present: {
    title: "Write output and prompt users",
    hint: "Keep machine-readable output on stdout. Prompts and diagnostics use stderr so pipelines can consume the result.",
    links: ["output", "terminal.select", "book.scaffold"],
  },
  run: {
    title: "Run a command",
    hint: "The runner resolves help, validates input and passes typed data to your handler. Return a status to control the exit code.",
    links: ["runner.run", "demo", "book.rel"],
  },
  test: {
    title: "Test a CLI",
    hint: "Inject argv, environment variables and keystrokes. Assert the two output streams and exit status independently.",
    links: ["testing", "book.harness"],
  },
  reference: {
    title: "API reference",
    hint: "Find the package that owns a declaration, parser, terminal adapter or runner.",
    links: ["describe", "parse-api", "terminal", "runner"],
  },
  cookbook: {
    title: "Cookbook",
    hint: "Five complete programs. Read the source, change a declaration or run a command in your browser.",
    links: Object.keys(books).map((key) => `book.${key}`),
  },
  describe: {
    title: "@argix/describe",
    hint: "command() groups members. meta() sets the public name. parser() controls option placement and unknown flags. inspect() reads a declaration without validating input.",
    links: [
      "describe.flag",
      "describe.option",
      "describe.argument",
      "describe.count",
      "describe.command",
      "example.exec",
    ],
  },
  "parse-api": {
    title: "@argix/parse",
    hint: "parse() throws UsageError. safeParse() returns a discriminated result. parseRequest() also recognizes help and version. schema() exposes a Standard Schema adapter.",
    links: ["parse.parse", "parse.safeParse", "precedence"],
  },
  terminal: {
    title: "@argix/terminal",
    hint: "Use terminal() from /node, /bun, /deno or /memory. line() writes stdout. error(), warn() and select() use stderr. table() and box() compose formatted text.",
    links: ["output", "terminal.select", "testing"],
  },
  runner: {
    title: "@argix/runner",
    hint: "run() returns the exit code after cleanup. help(), diagnostic() and version() render messages independently. Invalid usage returns 2 and interruption returns 130.",
    links: ["runner.run", "book.rel", "book.harness"],
  },
};
export const extraRoutes = new Map<string, string>();
for (const key of Object.keys(sections)) extraRoutes.set(`/${key}`, key);
for (const key of ["start", "declare", "present", "run", "test", "reference"])
  extraRoutes.set(`/docs/${key}`, key);
extraRoutes.set("/docs/reference/parse", "parse-api");
extraRoutes.set("/cookbook", "cookbook");
extraRoutes.set("/play", "play");
for (const key of Object.keys(books))
  extraRoutes.set(`/cookbook/${key}`, `book.${key}`);
