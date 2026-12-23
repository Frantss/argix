export const examples = [
  [
    "Named options",
    "Compare --port with -p and see how --open changes the parsed settings. The example prints the settings without starting a server.",
    `command({
  ...meta({
    name: "serve",
    description: "Start a local server",
  }),

  ...parser({ unknownOptions: "reject" }),
  port: option(optional(string()), {
    alias: "p",
    description: "Port to listen on",
  }),
  open: flag({
    alias: "o",
    description: "Open in browser",
  }),
})`,
    "serve -p 8080 --open",
    "serve -p 3000",
    "serve -p",
  ],
  [
    "Arguments",
    "Quotes keep a path with spaces together. Swap the paths to see how their order sets source and target. No files are copied.",
    `command({
  ...meta({ name: "copy" }),
  source: argument(string(), {
    description: "File to copy",
  }),
  target: argument(string(), {
    description: "Destination path",
  }),
})`,
    'copy "my file" backup',
    'copy backup "my file"',
    "copy backup",
  ],
  [
    "Flags",
    "Color starts on. Compare --no-color with -q to see how the two flags work independently.",
    `command({
  ...meta({ name: "print" }),
  color: flag({
    default: true,
    negatable: true,
    description: "Use color",
  }),
  quiet: flag({ alias: "q" }),
})`,
    "print --no-color -q",
    "print",
    "print -q",
  ],
  [
    "Build options",
    "Each -i adds a path to the include array. Compare a single path with two paths.",
    `command({
  ...meta({ name: "build" }),
  include: option(array(string()), {
    alias: "i",
    multiple: true,
    metavar: "path",
    description: "Include a path",
  }),
})`,
    "build -i src -i lib",
    "build --include src",
  ],
  [
    "Counters",
    "Each -v increases the verbosity count by one. Compare -vvv with -v and no flag.",
    `command({
  ...meta({ name: "test" }),
  verbose: count({
    alias: "v",
    description: "Increase verbosity",
  }),
})`,
    "test -vvv",
    "test -v",
    "test",
  ],
  [
    "Subcommands",
    "The first word selects init or clone. Only clone requires a URL. The example prints the parsed command without changing a repository.",
    `command({
  ...meta({ name: "repo" }),
  init: command({
    ...meta({
      description: "Create a repository",
    }),
  }),
  clone: command({
    ...meta({
      description: "Clone a repository",
    }),
    url: argument(string()),
  }),
})`,
    "repo clone ./demo",
    "repo init",
    "repo clone",
  ],
  [
    "Environment",
    "The command reads DEPLOY_REGION unless you supply --region. Compare both inputs to see which wins.",
    `command({
  ...meta({ name: "deploy" }),
  region: option(string(), {
    env: "DEPLOY_REGION",
    description: "Target region",
  }),
})`,
    "DEPLOY_REGION=eu deploy",
    "DEPLOY_REGION=eu deploy --region us",
    "deploy --region us",
  ],
  [
    "Trailing arguments",
    "Tokens after -- go into args. Compare the arguments passed to node without running it.",
    `command({
  ...meta({ name: "exec" }),
  program: argument(string()),
  args: rest({
    description: "Forward to program",
  }),
})`,
    "exec node -- -v",
    "exec node -- --version",
    "exec node -- script.js --debug",
  ],
  [
    "Text formatting",
    "Compare --shout and its alias -s. Use --no-shout to override SHOUT=yes.",
    `command({
  ...meta({ name: "greet" }),
  ...parser({ unknownOptions: "reject" }),
  shout: flag({
    alias: "s",
    negatable: true,
    env: "SHOUT",
    description: "Print in uppercase",
  }),
})`,
    "greet --shout",
    "greet",
    "greet -s",
    "SHOUT=yes greet --no-shout",
  ],
] as const;
