import {
  argument,
  command,
  count,
  flag,
  inspect,
  meta,
  option,
  rest,
  validate,
  version,
} from "@argix/describe";
import { parse, parseRequest } from "@argix/parse";
import { help, run } from "@argix/runner";
import {
  bold,
  box,
  cyan,
  dim,
  green,
  indent,
  list,
  render,
  table,
  text,
  truncate,
  width,
  wrap,
  yellow,
} from "@argix/terminal";
import { terminal as memoryTerminal } from "@argix/terminal/memory";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import * as v from "valibot";

// Minimal Standard Schema V1 validators to isolate argix overhead
const strSchema: StandardSchemaV1<string, string> = {
  "~standard": {
    version: 1,
    vendor: "bench",
    validate(value) {
      if (typeof value === "string") return { value };
      return { issues: [{ message: "Expected string" }] };
    },
  },
};

const optStrSchema = (
  def: string,
): StandardSchemaV1<string | undefined, string> => ({
  "~standard": {
    version: 1,
    vendor: "bench",
    validate(value) {
      if (value === undefined) return { value: def };
      if (typeof value === "string") return { value };
      return { issues: [{ message: "Expected string" }] };
    },
  },
});

const optIntSchema = (
  def: number,
): StandardSchemaV1<string | undefined, number> => ({
  "~standard": {
    version: 1,
    vendor: "bench",
    validate(value) {
      if (value === undefined) return { value: def };
      const n = Number(value);
      if (Number.isInteger(n)) return { value: n };
      return { issues: [{ message: "Expected integer" }] };
    },
  },
});

const strListSchema: StandardSchemaV1<readonly string[], readonly string[]> = {
  "~standard": {
    version: 1,
    vendor: "bench",
    validate(value) {
      if (Array.isArray(value)) return { value: value as string[] };
      return { issues: [{ message: "Expected array" }] };
    },
  },
};

function buildRealisticCli() {
  const deploy = command({
    ...meta({
      name: "deploy",
      alias: "d",
      description: "Deploy a service to an environment",
    }),
    env: argument(strSchema, {
      description: "Target environment",
      required: true,
    }),
    tag: option(optStrSchema("latest"), {
      alias: "t",
      description: "Image tag to deploy",
      env: "DEPLOY_TAG",
    }),
    replicas: option(optIntSchema(2), {
      alias: "r",
      description: "Number of replicas",
      env: "DEPLOY_REPLICAS",
    }),
    dryRun: flag({
      alias: "n",
      description: "Show planned changes without applying",
      negatable: true,
    }),
    label: option(strListSchema, {
      alias: "l",
      multiple: true,
      description: "Labels to attach",
    }),
    [validate](data) {
      if (data.replicas < 1) throw new Error("replicas must be >= 1");
    },
  });

  const logs = command({
    ...meta({
      name: "logs",
      alias: ["l", "log"],
      description: "Stream service logs",
    }),
    service: argument(strSchema, { description: "Service name" }),
    follow: flag({ alias: "f", description: "Follow log output" }),
    tail: option(optIntSchema(100), {
      alias: "n",
      description: "Lines to show",
    }),
    extra: rest({ description: "Extra filter args" }),
  });

  const status = command({
    ...meta({
      name: "status",
      alias: "st",
      description: "Show cluster status",
    }),
    watch: flag({ alias: "w", description: "Watch for changes" }),
    format: option(optStrSchema("table"), {
      alias: "o",
      description: "Output format",
    }),
  });

  return command({
    ...version("2.4.0"),
    ...meta({
      name: "argix-cli",
      description: "Realistic multi-command CLI for benchmarking Argix.",
      defaultCommand: "status",
      examples: [
        "argix-cli deploy prod --tag v1.2.3 -r 4",
        "argix-cli logs api -f -n 50",
      ],
    }),
    verbose: count({ alias: "v", description: "Increase log verbosity" }),
    quiet: flag({ alias: "q", description: "Suppress non-error output" }),
    color: flag({
      default: true,
      negatable: true,
      description: "Enable colored output",
      env: "CLI_COLOR",
    }),
    configFile: option(optStrSchema("argix.json"), {
      alias: "c",
      description: "Path to configuration file",
      env: "CLI_CONFIG",
    }),
    port: option(optIntSchema(3000), {
      alias: "p",
      description: "Port number",
      env: "PORT",
    }),
    deploy,
    logs,
    status,
  });
}

function buildSimpleCli() {
  return command({
    ...meta({ name: "simple" }),
    ...version("1.0.0"),
    port: option(optIntSchema(3000), { alias: "p", env: "PORT" }),
    host: option(optStrSchema("127.0.0.1"), { alias: "H", env: "HOST" }),
    verbose: count({ alias: "v" }),
    color: flag({ default: true, negatable: true }),
    output: option(optStrSchema("out.txt"), { alias: "o" }),
    file: argument(optStrSchema("index.ts")),
  });
}

function buildValibotCli() {
  const port = v.pipe(
    v.string(),
    v.toNumber(),
    v.integer(),
    v.minValue(1),
    v.maxValue(65535),
  );
  return command({
    ...meta({ name: "valibot-cli" }),
    ...version("1.0.0"),
    port: option(v.optional(port, "3000"), { alias: "p", env: "PORT" }),
    host: option(v.optional(v.string(), "127.0.0.1"), { alias: "H" }),
    verbose: count({ alias: "v" }),
    color: flag({ default: true, negatable: true }),
    file: argument(v.optional(v.string(), "index.ts")),
  });
}

function buildLargeCli() {
  const members: Record<
    string,
    ReturnType<typeof option | typeof flag | typeof count>
  > = {};
  for (let i = 0; i < 40; i++) {
    members[`optItem${i}`] = option(optStrSchema(`default-${i}`), {
      description: `Option number ${i} for testing large CLI scaling`,
      env: `ARGIX_OPT_${i}`,
    });
  }
  for (let i = 0; i < 10; i++) {
    members[`flagItem${i}`] = flag({
      negatable: true,
      description: `Flag number ${i}`,
    });
  }
  return command({
    ...meta({ name: "large-cli" }),
    ...version("1.0.0"),
    ...members,
  });
}

interface BenchResult {
  name: string;
  opsPerSec: number;
  avgUs: number;
  iterations: number;
}

async function bench(
  name: string,
  fn: () => unknown | Promise<unknown>,
  minMs = 400,
): Promise<BenchResult> {
  // Warmup
  for (let i = 0; i < 50; i++) {
    const r = fn();
    if (r instanceof Promise) await r;
  }

  // Calibration
  let batch = 1;
  const calStart = performance.now();
  while (performance.now() - calStart < 25) {
    for (let i = 0; i < batch; i++) {
      const r = fn();
      if (r instanceof Promise) await r;
    }
    if (performance.now() - calStart < 5) batch *= 2;
  }

  // Timed run
  let iterations = 0;
  const start = performance.now();
  let elapsed = 0;
  while (elapsed < minMs) {
    for (let i = 0; i < batch; i++) {
      const r = fn();
      if (r instanceof Promise) await r;
    }
    iterations += batch;
    elapsed = performance.now() - start;
  }

  const avgUs = (elapsed * 1000) / iterations;
  const opsPerSec = (iterations / elapsed) * 1000;
  return { name, opsPerSec, avgUs, iterations };
}

const simpleCli = buildSimpleCli();
const valibotCli = buildValibotCli();
const realisticCli = buildRealisticCli();
const largeCli = buildLargeCli();

// Pre-inspect for parse benchmarks
inspect(simpleCli);
inspect(valibotCli);
inspect(realisticCli);
inspect(largeCli);

const largeArgv = [
  "--opt-item0",
  "a",
  "--opt-item5=b",
  "--opt-item10",
  "c",
  "--opt-item15=d",
  "--opt-item20",
  "e",
  "--opt-item25=f",
  "--opt-item30",
  "g",
  "--opt-item35=h",
  "--flag-item0",
  "--no-flag-item1",
  "--flag-item2",
  "--no-flag-item3",
];

// Terminal fixtures
const styledParagraph = text`The ${bold(cyan("Argix"))} toolkit provides ${green("fast")}, composable ${yellow("CLI")} primitives with ${dim("strict typing")} and predictable formatting across ${bold("Node")}, ${bold("Bun")}, and ${bold("Deno")} runtimes without external dependencies.`;
const unicodeLine = text`Status: ${green("✓ Ready")} — 日本語テスト 🚀 ${bold("deploy/prod")}`;
const tableRows = Array.from({ length: 20 }, (_, i) => [
  cyan(`--option-name-${i}`),
  text`Configure service parameter ${bold(String(i))} ${dim(`[default: value-${i}]`)}`,
  i % 3 === 0 ? yellow("[deprecated]") : green("active"),
]);
const boxContent = text`${bold("Deployment Summary")}\nService: ${cyan("api-gateway")}\nRegion:  ${green("us-east-1")}\nStatus:  ${yellow("rolling update (3/5)")}`;

const results: BenchResult[] = [];

results.push(
  await bench("describe: command() + inspect()", () => {
    const cli = buildRealisticCli();
    return inspect(cli);
  }),
);

results.push(
  await bench("parse: simple flags & options", () =>
    parse(simpleCli, [
      "-vvp8080",
      "--host",
      "0.0.0.0",
      "--no-color",
      "-o=dist.js",
      "main.ts",
    ]),
  ),
);

results.push(
  await bench("parse: simple (Valibot)", () =>
    parse(
      valibotCli,
      ["-vvp8080", "--host", "0.0.0.0", "--no-color", "main.ts"],
      { env: { PORT: "9000" } },
    ),
  ),
);

results.push(
  await bench("parse: subcommand + env/config", () =>
    parse(
      realisticCli,
      [
        "-vv",
        "--no-color",
        "deploy",
        "prod",
        "--tag=v2.0.0",
        "-r",
        "4",
        "-l",
        "a=1",
        "-l",
        "b=2",
        "--dry-run",
      ],
      {
        env: { CLI_CONFIG: "/etc/argix.json", PORT: "4000" },
        config: { quiet: false },
      },
    ),
  ),
);

results.push(
  await bench("parse: large CLI (50 options)", () =>
    parse(largeCli, largeArgv),
  ),
);

results.push(
  await bench("parse: parseRequest (--help)", () =>
    parseRequest(realisticCli, ["deploy", "--help"]),
  ),
);

results.push(
  await bench("terminal: render (colors + plain)", () => {
    const a = render(styledParagraph, { colors: true });
    const b = render(styledParagraph, { colors: false });
    return a.length + b.length;
  }),
);

results.push(
  await bench("terminal: width (ASCII + Unicode)", () => {
    return width(styledParagraph) + width(unicodeLine);
  }),
);

results.push(
  await bench("terminal: wrap + truncate + indent", () => {
    const w = wrap(styledParagraph, 48);
    const t = truncate(styledParagraph, 40);
    const ind = indent(w, 2);
    return render(ind, { colors: true }).length + render(t).length;
  }),
);

results.push(
  await bench("terminal: table (20 rows) + box + list", () => {
    const t = table(tableRows);
    const b = box(boxContent);
    const l = list([styledParagraph, unicodeLine]);
    return (
      render(t, { colors: true }).length +
      render(b, { colors: true }).length +
      render(l).length
    );
  }),
);

results.push(
  await bench("runner: help() + render", async () => {
    const doc = await help(realisticCli, ["deploy"]);
    return render(doc, { colors: true });
  }),
);

results.push(
  await bench("runner: run() end-to-end", () => {
    const term = memoryTerminal();
    return run({
      cli: simpleCli,
      terminal: term,
      argv: ["-vvp8080", "--host", "0.0.0.0", "main.ts"],
      execute(data, { terminal }) {
        terminal.line(text`port=${data.port}`);
      },
    });
  }),
);

console.log(
  `\n${"Benchmark".padEnd(40)} ${"ops/sec".padStart(12)} ${"avg (µs)".padStart(12)}`,
);
console.log("-".repeat(66));
for (const r of results) {
  console.log(
    `${r.name.padEnd(40)} ${Math.round(r.opsPerSec).toLocaleString().padStart(12)} ${r.avgUs.toFixed(2).padStart(12)}`,
  );
}
if (process.env.BENCH_JSON === "1") {
  console.log(`\nJSON:${JSON.stringify(results)}`);
}
