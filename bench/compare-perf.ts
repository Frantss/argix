import assert from "node:assert/strict";
import { parseArgs as nodeParseArgs } from "node:util";
import {
  argument,
  command,
  type Flag,
  flag,
  inspect,
  meta,
  type Option,
  option,
  version,
} from "@argix/describe";
import { parse } from "@argix/parse";
import { help } from "@argix/runner";
import { render } from "@argix/terminal";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import arg from "arg";
import { cac } from "cac";
import { parseArgs as cittyParseArgs } from "citty";
import { cli as cleyeCli, command as cleyeCommand } from "cleye";
import { Command as CommanderCommand } from "commander";
import * as v from "valibot";
import yargs from "yargs";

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

const optStr = (def: string): StandardSchemaV1<string | undefined, string> => ({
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

const optInt = (def: number): StandardSchemaV1<string | undefined, number> => ({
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

interface BenchRow {
  readonly suite: string;
  readonly lib: string;
  readonly opsPerSec: number;
  readonly avgUs: number;
  readonly note?: string;
}

async function bench(
  suite: string,
  lib: string,
  fn: () => unknown | Promise<unknown>,
  verify: (result: unknown) => void,
  note?: string,
  minMs = 350,
): Promise<BenchRow> {
  const first = fn();
  verify(first instanceof Promise ? await first : first);

  for (let i = 0; i < 60; i++) {
    const r = fn();
    if (r instanceof Promise) await r;
  }

  let batch = 1;
  const calStart = performance.now();
  while (performance.now() - calStart < 25) {
    for (let i = 0; i < batch; i++) {
      const r = fn();
      if (r instanceof Promise) await r;
    }
    if (performance.now() - calStart < 5) batch *= 2;
  }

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

  return {
    suite,
    lib,
    opsPerSec: (iterations / elapsed) * 1000,
    avgUs: (elapsed * 1000) / iterations,
    note,
  };
}

function printSuite(title: string, rows: readonly BenchRow[]): void {
  const baseline = rows[0];
  if (baseline === undefined) return;
  console.log(`\n### ${title}`);
  console.log(
    "Library".padEnd(32),
    "ops/sec".padStart(12),
    "avg (µs)".padStart(10),
    "vs argix".padStart(13),
    "Notes",
  );
  console.log("-".repeat(86));
  for (const r of rows) {
    const ratio = baseline.opsPerSec / r.opsPerSec;
    const rel =
      r === baseline
        ? "1.0x"
        : ratio >= 1
          ? `${ratio.toFixed(1)}x slower`
          : `${(1 / ratio).toFixed(1)}x faster`;
    console.log(
      r.lib.padEnd(32),
      Math.round(r.opsPerSec).toLocaleString().padStart(12),
      r.avgUs.toFixed(2).padStart(10),
      rel.padStart(13),
      r.note ?? "",
    );
  }
}

const allResults: BenchRow[] = [];

const simpleArgv = [
  "-p",
  "8080",
  "--host",
  "0.0.0.0",
  "--quiet",
  "-o",
  "dist.js",
  "main.ts",
];
const simpleArgvWithNode = ["node", "cli", ...simpleArgv];

function buildArgixSimple() {
  return command({
    ...meta({ name: "cli" }),
    ...version("1.0.0"),
    port: option(optInt(3000), { alias: "p" }),
    host: option(optStr("127.0.0.1"), { alias: "H" }),
    quiet: flag({ alias: "q" }),
    output: option(optStr("out.txt"), { alias: "o" }),
    file: argument(optStr("index.ts")),
  });
}

function buildArgixValibot() {
  return command({
    ...meta({ name: "cli" }),
    ...version("1.0.0"),
    port: option(
      v.optional(v.pipe(v.string(), v.toNumber(), v.integer()), "3000"),
      { alias: "p" },
    ),
    host: option(v.optional(v.string(), "127.0.0.1"), { alias: "H" }),
    quiet: flag({ alias: "q" }),
    output: option(v.optional(v.string(), "out.txt"), { alias: "o" }),
    file: argument(v.optional(v.string(), "index.ts")),
  });
}

const argixSimple = buildArgixSimple();
inspect(argixSimple);

const argixValibot = buildArgixValibot();
inspect(argixValibot);

const cacSimple = cac("cli");
cacSimple
  .option("-p, --port <port>", "Port", { default: 3000 })
  .option("-H, --host <host>", "Host", { default: "127.0.0.1" })
  .option("-q, --quiet", "Quiet", { default: false })
  .option("-o, --output <file>", "Output", { default: "out.txt" });

const yargsSimple = yargs()
  .exitProcess(false)
  .option("port", { alias: "p", type: "number", default: 3000 })
  .option("host", { alias: "H", type: "string", default: "127.0.0.1" })
  .option("quiet", { alias: "q", type: "boolean", default: false })
  .option("output", { alias: "o", type: "string", default: "out.txt" });

const cittySimpleArgs = {
  port: { type: "string" as const, alias: "p", default: "3000" },
  host: { type: "string" as const, alias: "H", default: "127.0.0.1" },
  quiet: { type: "boolean" as const, alias: "q", default: false },
  output: { type: "string" as const, alias: "o", default: "out.txt" },
  file: { type: "positional" as const, default: "index.ts" },
};

const nodeSimpleOptions = {
  port: { type: "string" as const, short: "p", default: "3000" },
  host: { type: "string" as const, short: "H", default: "127.0.0.1" },
  quiet: { type: "boolean" as const, short: "q", default: false },
  output: { type: "string" as const, short: "o", default: "out.txt" },
};

const argSimpleSpec = {
  "--port": Number,
  "-p": "--port",
  "--host": String,
  "-H": "--host",
  "--quiet": Boolean,
  "-q": "--quiet",
  "--output": String,
  "-o": "--output",
} as const;

const cleyeSimpleConfig = {
  name: "cli",
  parameters: ["[file]"],
  flags: {
    port: { type: Number, alias: "p", default: 3000 },
    host: { type: String, alias: "H", default: "127.0.0.1" },
    quiet: { type: Boolean, alias: "q", default: false },
    output: { type: String, alias: "o", default: "out.txt" },
  },
  help: false as const,
};

function runCommanderSimple(argv: readonly string[]) {
  const cmd = new CommanderCommand();
  cmd
    .exitOverride()
    .option("-p, --port <port>", "Port", Number, 3000)
    .option("-H, --host <host>", "Host", "127.0.0.1")
    .option("-q, --quiet", "Quiet", false)
    .option("-o, --output <file>", "Output", "out.txt")
    .argument("[file]")
    .parse(argv, { from: "user" });
  return { opts: cmd.opts(), file: cmd.processedArgs[0] };
}

const hotSimpleSuite = "1. Simple CLI — Hot Parse (reused definition)";
const hotSimpleRows: BenchRow[] = [
  await bench(
    hotSimpleSuite,
    "argix (parse)",
    () => parse(argixSimple, simpleArgv),
    (res) => {
      const { data } = res as Awaited<
        ReturnType<typeof parse<typeof argixSimple>>
      >;
      assert.equal(data.port, 8080);
      assert.equal(data.host, "0.0.0.0");
      assert.equal(data.quiet, true);
      assert.equal(data.output, "dist.js");
      assert.equal(data.file, "main.ts");
    },
    "typed + int coercion",
  ),
  await bench(
    hotSimpleSuite,
    "argix (parse + Valibot)",
    () => parse(argixValibot, simpleArgv),
    (res) => {
      const { data } = res as Awaited<
        ReturnType<typeof parse<typeof argixValibot>>
      >;
      assert.equal(data.port, 8080);
      assert.equal(data.host, "0.0.0.0");
      assert.equal(data.quiet, true);
      assert.equal(data.output, "dist.js");
      assert.equal(data.file, "main.ts");
    },
    "full Valibot schema",
  ),
  await bench(
    hotSimpleSuite,
    "arg (vercel)",
    () => arg(argSimpleSpec, { argv: simpleArgv as string[] }),
    (res) => {
      const r = res as Record<string, unknown> & { _: string[] };
      assert.equal(r["--port"], 8080);
      assert.equal(r["--host"], "0.0.0.0");
      assert.equal(r["--quiet"], true);
      assert.equal(r["--output"], "dist.js");
      assert.equal(r._[0], "main.ts");
    },
    "no defaults",
  ),
  await bench(
    hotSimpleSuite,
    "node:util parseArgs",
    () =>
      nodeParseArgs({
        args: simpleArgv,
        allowPositionals: true,
        options: nodeSimpleOptions,
      }),
    (res) => {
      const r = res as {
        values: Record<string, unknown>;
        positionals: string[];
      };
      assert.equal(r.values.port, "8080");
      assert.equal(r.values.host, "0.0.0.0");
      assert.equal(r.values.quiet, true);
      assert.equal(r.values.output, "dist.js");
      assert.equal(r.positionals[0], "main.ts");
    },
    "no number coercion",
  ),
  await bench(
    hotSimpleSuite,
    "cac (reused)",
    () => cacSimple.parse(simpleArgvWithNode, { run: false }),
    (res) => {
      const r = res as { options: Record<string, unknown>; args: string[] };
      assert.equal(r.options.port, 8080);
      assert.equal(r.options.host, "0.0.0.0");
      assert.equal(r.options.quiet, true);
      assert.equal(r.options.output, "dist.js");
      assert.equal(r.args[0], "main.ts");
    },
  ),
  await bench(
    hotSimpleSuite,
    "cleye",
    () => cleyeCli(cleyeSimpleConfig, undefined, simpleArgv.slice()),
    (res) => {
      const r = res as {
        flags: Record<string, unknown>;
        _: Record<string, unknown>;
      };
      assert.equal(r.flags.port, 8080);
      assert.equal(r.flags.host, "0.0.0.0");
      assert.equal(r.flags.quiet, true);
      assert.equal(r.flags.output, "dist.js");
      assert.equal(r._.file, "main.ts");
    },
    "splices argv; copied",
  ),
  await bench(
    hotSimpleSuite,
    "citty (parseArgs)",
    () => cittyParseArgs(simpleArgv, cittySimpleArgs),
    (res) => {
      const r = res as Record<string, unknown>;
      assert.equal(r.port, "8080");
      assert.equal(r.host, "0.0.0.0");
      assert.equal(r.quiet, true);
      assert.equal(r.output, "dist.js");
      assert.equal(r.file, "main.ts");
    },
    "no number coercion",
  ),
  await bench(
    hotSimpleSuite,
    "commander",
    () => runCommanderSimple(simpleArgv),
    (res) => {
      const r = res as { opts: Record<string, unknown>; file: string };
      assert.equal(r.opts.port, 8080);
      assert.equal(r.opts.host, "0.0.0.0");
      assert.equal(r.opts.quiet, true);
      assert.equal(r.opts.output, "dist.js");
      assert.equal(r.file, "main.ts");
    },
    "mutable; fresh per parse",
  ),
  await bench(
    hotSimpleSuite,
    "yargs (reused)",
    () => yargsSimple.parseSync(simpleArgv),
    (res) => {
      const r = res as Record<string, unknown> & { _: string[] };
      assert.equal(r.port, 8080);
      assert.equal(r.host, "0.0.0.0");
      assert.equal(r.quiet, true);
      assert.equal(r.output, "dist.js");
      assert.equal(r._[0], "main.ts");
    },
  ),
];
allResults.push(...hotSimpleRows);
if (!process.argv.includes("--json")) printSuite(hotSimpleSuite, hotSimpleRows);

const coldSimpleSuite = "2. Simple CLI — Cold Start (define + parse once)";
const coldSimpleRows: BenchRow[] = [
  await bench(
    coldSimpleSuite,
    "argix (command + parse)",
    () => parse(buildArgixSimple(), simpleArgv),
    (res) => {
      const { data } = res as Awaited<
        ReturnType<typeof parse<typeof argixSimple>>
      >;
      assert.equal(data.port, 8080);
      assert.equal(data.file, "main.ts");
    },
  ),
  await bench(
    coldSimpleSuite,
    "arg (define + parse)",
    () =>
      arg(
        {
          "--port": Number,
          "-p": "--port",
          "--host": String,
          "-H": "--host",
          "--quiet": Boolean,
          "-q": "--quiet",
          "--output": String,
          "-o": "--output",
        },
        { argv: simpleArgv as string[] },
      ),
    (res) => {
      const r = res as Record<string, unknown> & { _: string[] };
      assert.equal(r["--port"], 8080);
      assert.equal(r._[0], "main.ts");
    },
    "no defaults",
  ),
  await bench(
    coldSimpleSuite,
    "cleye (define + parse)",
    () =>
      cleyeCli(
        {
          name: "cli",
          parameters: ["[file]"],
          flags: {
            port: { type: Number, alias: "p", default: 3000 },
            host: { type: String, alias: "H", default: "127.0.0.1" },
            quiet: { type: Boolean, alias: "q", default: false },
            output: { type: String, alias: "o", default: "out.txt" },
          },
          help: false,
        },
        undefined,
        simpleArgv.slice(),
      ),
    (res) => {
      const r = res as {
        flags: Record<string, unknown>;
        _: Record<string, unknown>;
      };
      assert.equal(r.flags.port, 8080);
      assert.equal(r._.file, "main.ts");
    },
  ),
  await bench(
    coldSimpleSuite,
    "cac (define + parse)",
    () => {
      const cli = cac("cli");
      cli
        .option("-p, --port <port>", "Port", { default: 3000 })
        .option("-H, --host <host>", "Host", { default: "127.0.0.1" })
        .option("-q, --quiet", "Quiet", { default: false })
        .option("-o, --output <file>", "Output", { default: "out.txt" });
      return cli.parse(simpleArgvWithNode, { run: false });
    },
    (res) => {
      const r = res as { options: Record<string, unknown>; args: string[] };
      assert.equal(r.options.port, 8080);
      assert.equal(r.args[0], "main.ts");
    },
  ),
  await bench(
    coldSimpleSuite,
    "commander (define + parse)",
    () => runCommanderSimple(simpleArgv),
    (res) => {
      const r = res as { opts: Record<string, unknown>; file: string };
      assert.equal(r.opts.port, 8080);
      assert.equal(r.file, "main.ts");
    },
  ),
  await bench(
    coldSimpleSuite,
    "yargs (define + parse)",
    () =>
      yargs(simpleArgv)
        .exitProcess(false)
        .option("port", { alias: "p", type: "number", default: 3000 })
        .option("host", { alias: "H", type: "string", default: "127.0.0.1" })
        .option("quiet", { alias: "q", type: "boolean", default: false })
        .option("output", { alias: "o", type: "string", default: "out.txt" })
        .parseSync(),
    (res) => {
      const r = res as Record<string, unknown> & { _: string[] };
      assert.equal(r.port, 8080);
      assert.equal(r._[0], "main.ts");
    },
  ),
];
allResults.push(...coldSimpleRows);
if (!process.argv.includes("--json"))
  printSuite(coldSimpleSuite, coldSimpleRows);

const subArgv = [
  "deploy",
  "prod",
  "--tag",
  "v2.0.0",
  "-r",
  "4",
  "--dry-run",
  "-q",
];
const subArgvWithNode = ["node", "cli", ...subArgv];

const argixSub = command({
  ...meta({ name: "cli", description: "Realistic CLI" }),
  ...version("2.0.0"),
  quiet: flag({ alias: "q", description: "Quiet mode" }),
  deploy: command({
    ...meta({ name: "deploy", alias: "d", description: "Deploy a service" }),
    env: argument(strSchema, {
      description: "Target environment",
      required: true,
    }),
    tag: option(optStr("latest"), { alias: "t", description: "Image tag" }),
    replicas: option(optInt(2), { alias: "r", description: "Replica count" }),
    dryRun: flag({ alias: "n", description: "Dry run" }),
  }),
  status: command({
    ...meta({ name: "status", description: "Show status" }),
    watch: flag({ alias: "w", description: "Watch mode" }),
  }),
});
inspect(argixSub);

const cacSub = cac("cli");
cacSub.option("-q, --quiet", "Quiet", { default: false });
cacSub
  .command("deploy <env>", "Deploy a service")
  .option("-t, --tag <tag>", "Image tag", { default: "latest" })
  .option("-r, --replicas <n>", "Replica count", { default: 2 })
  .option("-n, --dry-run", "Dry run", { default: false });
cacSub.command("status", "Show status").option("-w, --watch", "Watch");

const yargsSub = yargs()
  .exitProcess(false)
  .option("quiet", { alias: "q", type: "boolean", default: false })
  .command("deploy <env>", "Deploy a service", (y) =>
    y
      .option("tag", { alias: "t", type: "string", default: "latest" })
      .option("replicas", { alias: "r", type: "number", default: 2 })
      .option("dry-run", { alias: "n", type: "boolean", default: false }),
  )
  .command("status", "Show status", (y) =>
    y.option("watch", { alias: "w", type: "boolean", default: false }),
  );

const cleyeSubConfig = {
  name: "cli",
  flags: { quiet: { type: Boolean, alias: "q", default: false } },
  commands: [
    cleyeCommand({
      name: "deploy",
      parameters: ["<env>"],
      flags: {
        quiet: { type: Boolean, alias: "q", default: false },
        tag: { type: String, alias: "t", default: "latest" },
        replicas: { type: Number, alias: "r", default: 2 },
        dryRun: { type: Boolean, alias: "n", default: false },
      },
    }),
    cleyeCommand({
      name: "status",
      flags: { watch: { type: Boolean, alias: "w", default: false } },
    }),
  ],
  help: false as const,
};

const subSuite = "3. Subcommand + Global & Leaf Options";
const subRows: BenchRow[] = [
  await bench(
    subSuite,
    "argix (subcommand)",
    () => parse(argixSub, subArgv),
    (res) => {
      const { data } = res as { data: Record<string, unknown> };
      assert.equal(data.command, "deploy");
      assert.equal(data.env, "prod");
      assert.equal(data.tag, "v2.0.0");
      assert.equal(data.replicas, 4);
      assert.equal(data.dryRun, true);
      assert.equal(data.quiet, true);
    },
  ),
  await bench(
    subSuite,
    "cleye (subcommand)",
    () => cleyeCli(cleyeSubConfig, undefined, subArgv.slice()),
    (res) => {
      const r = res as {
        command: string;
        flags: Record<string, unknown>;
        _: Record<string, unknown>;
      };
      assert.equal(r.command, "deploy");
      assert.equal(r._.env, "prod");
      assert.equal(r.flags.tag, "v2.0.0");
      assert.equal(r.flags.replicas, 4);
      assert.equal(r.flags.dryRun, true);
      assert.equal(r.flags.quiet, true);
    },
  ),
  await bench(
    subSuite,
    "cac (reused subcommand)",
    () => cacSub.parse(subArgvWithNode, { run: false }),
    (res) => {
      const r = res as { options: Record<string, unknown>; args: string[] };
      assert.equal(r.args[0], "prod");
      assert.equal(r.options.tag, "v2.0.0");
      assert.equal(r.options.replicas, 4);
      assert.equal(r.options.dryRun, true);
      assert.equal(r.options.quiet, true);
    },
  ),
  await bench(
    subSuite,
    "commander (subcommand)",
    () => {
      let captured:
        | {
            env: string;
            opts: Record<string, unknown>;
            global: Record<string, unknown>;
          }
        | undefined;
      const program = new CommanderCommand();
      program.exitOverride().option("-q, --quiet", "Quiet", false);
      program
        .command("deploy <env>")
        .option("-t, --tag <tag>", "Image tag", "latest")
        .option("-r, --replicas <n>", "Replica count", Number, 2)
        .option("-n, --dry-run", "Dry run", false)
        .action(
          (
            env: string,
            opts: Record<string, unknown>,
            cmd: CommanderCommand,
          ) => {
            captured = { env, opts, global: cmd.optsWithGlobals() };
          },
        );
      program.command("status").option("-w, --watch", "Watch");
      program.parse(subArgv, { from: "user" });
      return captured;
    },
    (res) => {
      const r = res as { env: string; global: Record<string, unknown> };
      assert.equal(r.env, "prod");
      assert.equal(r.global.tag, "v2.0.0");
      assert.equal(r.global.replicas, 4);
      assert.equal(r.global.dryRun, true);
      assert.equal(r.global.quiet, true);
    },
    "mutable; fresh per parse",
  ),
  await bench(
    subSuite,
    "yargs (reused subcommand)",
    () => yargsSub.parseSync(subArgv),
    (res) => {
      const r = res as Record<string, unknown>;
      assert.equal(r.env, "prod");
      assert.equal(r.tag, "v2.0.0");
      assert.equal(r.replicas, 4);
      assert.equal(r.dryRun, true);
      assert.equal(r.quiet, true);
    },
  ),
];
allResults.push(...subRows);
if (!process.argv.includes("--json")) printSuite(subSuite, subRows);

const largeArgv = [
  "--opt-item0",
  "a",
  "--opt-item5",
  "b",
  "--opt-item10",
  "c",
  "--opt-item15",
  "d",
  "--opt-item20",
  "e",
  "--opt-item25",
  "f",
  "--opt-item30",
  "g",
  "--opt-item35",
  "h",
  "--flag-item0",
  "--flag-item1",
  "--flag-item2",
  "--flag-item3",
];
const largeArgvWithNode = ["node", "large", ...largeArgv];

const argixLargeMembers: Record<string, Option<string> | Flag> = {};
const argLargeSpec: Record<string, StringConstructor | BooleanConstructor> = {};
const nodeLargeOpts: Record<
  string,
  { type: "string" | "boolean"; default?: string | boolean }
> = {};
const cleyeLargeFlags: Record<
  string,
  { type: StringConstructor | BooleanConstructor; default?: string | boolean }
> = {};
const cacLarge = cac("large");
let yargsLarge = yargs().exitProcess(false);

for (let i = 0; i < 40; i++) {
  argixLargeMembers[`optItem${i}`] = option(optStr(`def-${i}`));
  argLargeSpec[`--opt-item${i}`] = String;
  nodeLargeOpts[`opt-item${i}`] = { type: "string", default: `def-${i}` };
  cleyeLargeFlags[`optItem${i}`] = { type: String, default: `def-${i}` };
  cacLarge.option(`--opt-item${i} <val>`, `Opt ${i}`, { default: `def-${i}` });
  yargsLarge = yargsLarge.option(`opt-item${i}`, {
    type: "string",
    default: `def-${i}`,
  });
}
for (let i = 0; i < 10; i++) {
  argixLargeMembers[`flagItem${i}`] = flag();
  argLargeSpec[`--flag-item${i}`] = Boolean;
  nodeLargeOpts[`flag-item${i}`] = { type: "boolean", default: false };
  cleyeLargeFlags[`flagItem${i}`] = { type: Boolean, default: false };
  cacLarge.option(`--flag-item${i}`, `Flag ${i}`, { default: false });
  yargsLarge = yargsLarge.option(`flag-item${i}`, {
    type: "boolean",
    default: false,
  });
}
const argixLarge = command({
  ...meta({ name: "large" }),
  ...argixLargeMembers,
});
inspect(argixLarge);

const largeSuite = "4. Large CLI (50 options declared, 12 supplied)";
const largeRows: BenchRow[] = [
  await bench(
    largeSuite,
    "argix (50 options)",
    () => parse(argixLarge, largeArgv),
    (res) => {
      const { data } = res as { data: Record<string, unknown> };
      assert.equal(data.optItem0, "a");
      assert.equal(data.optItem35, "h");
      assert.equal(data.optItem39, "def-39");
      assert.equal(data.flagItem0, true);
      assert.equal(data.flagItem9, false);
    },
  ),
  await bench(
    largeSuite,
    "arg (vercel, 50 options)",
    () => arg(argLargeSpec, { argv: largeArgv as string[] }),
    (res) => {
      const r = res as Record<string, unknown>;
      assert.equal(r["--opt-item0"], "a");
      assert.equal(r["--opt-item35"], "h");
      assert.equal(r["--opt-item39"], undefined);
      assert.equal(r["--flag-item0"], true);
      assert.equal(r["--flag-item9"], undefined);
    },
    "no defaults",
  ),
  await bench(
    largeSuite,
    "node:util parseArgs (50)",
    () => nodeParseArgs({ args: largeArgv, options: nodeLargeOpts }),
    (res) => {
      const { values } = res as { values: Record<string, unknown> };
      assert.equal(values["opt-item0"], "a");
      assert.equal(values["opt-item35"], "h");
      assert.equal(values["opt-item39"], "def-39");
      assert.equal(values["flag-item0"], true);
      assert.equal(values["flag-item9"], false);
    },
  ),
  await bench(
    largeSuite,
    "cac (reused, 50 options)",
    () => cacLarge.parse(largeArgvWithNode, { run: false }),
    (res) => {
      const { options } = res as { options: Record<string, unknown> };
      assert.equal(options.optItem0, "a");
      assert.equal(options.optItem35, "h");
      assert.equal(options.optItem39, "def-39");
      assert.equal(options.flagItem0, true);
      assert.equal(options.flagItem9, false);
    },
  ),
  await bench(
    largeSuite,
    "cleye (50 options)",
    () =>
      cleyeCli(
        { name: "large", flags: cleyeLargeFlags, help: false },
        undefined,
        largeArgv.slice(),
      ),
    (res) => {
      const { flags } = res as { flags: Record<string, unknown> };
      assert.equal(flags.optItem0, "a");
      assert.equal(flags.optItem35, "h");
      assert.equal(flags.optItem39, "def-39");
      assert.equal(flags.flagItem0, true);
      assert.equal(flags.flagItem9, false);
    },
  ),
  await bench(
    largeSuite,
    "commander (50 options)",
    () => {
      const cmd = new CommanderCommand();
      cmd.exitOverride();
      for (let i = 0; i < 40; i++)
        cmd.option(`--opt-item${i} <val>`, `Opt ${i}`, `def-${i}`);
      for (let i = 0; i < 10; i++)
        cmd.option(`--flag-item${i}`, `Flag ${i}`, false);
      cmd.parse(largeArgv, { from: "user" });
      return cmd.opts();
    },
    (res) => {
      const opts = res as Record<string, unknown>;
      assert.equal(opts.optItem0, "a");
      assert.equal(opts.optItem35, "h");
      assert.equal(opts.optItem39, "def-39");
      assert.equal(opts.flagItem0, true);
      assert.equal(opts.flagItem9, false);
    },
    "mutable; fresh per parse",
  ),
  await bench(
    largeSuite,
    "yargs (reused, 50 options)",
    () => yargsLarge.parseSync(largeArgv),
    (res) => {
      const opts = res as Record<string, unknown>;
      assert.equal(opts.optItem0, "a");
      assert.equal(opts.optItem35, "h");
      assert.equal(opts.optItem39, "def-39");
      assert.equal(opts.flagItem0, true);
      assert.equal(opts.flagItem9, false);
    },
  ),
];
allResults.push(...largeRows);
if (!process.argv.includes("--json")) printSuite(largeSuite, largeRows);

const commanderHelpRoot = new CommanderCommand("cli");
commanderHelpRoot
  .version("2.0.0")
  .description("Realistic CLI")
  .option("-q, --quiet", "Quiet mode");
commanderHelpRoot
  .command("deploy <env>")
  .description("Deploy a service")
  .option("-t, --tag <tag>", "Image tag", "latest")
  .option("-r, --replicas <n>", "Replica count", "2")
  .option("-n, --dry-run", "Dry run");
const commanderDeployCmd = commanderHelpRoot.commands[0];
if (commanderDeployCmd === undefined) {
  throw new Error("Expected deploy subcommand on commanderHelpRoot");
}

const yargsHelp = yargs()
  .scriptName("cli deploy")
  .option("quiet", { alias: "q", description: "Quiet mode" })
  .option("tag", { alias: "t", description: "Image tag", default: "latest" })
  .option("replicas", { alias: "r", description: "Replica count", default: 2 })
  .option("dry-run", { alias: "n", description: "Dry run" });

const verifyHelp = (out: unknown) => {
  const s = String(out);
  assert.ok(s.includes("--tag"), "help missing --tag");
  assert.ok(s.includes("--replicas"), "help missing --replicas");
  assert.ok(s.includes("--dry-run"), "help missing --dry-run");
  assert.ok(s.includes("Image tag"), "help missing description");
};

const helpSuite = "5. Help Generation (subcommand help)";
const helpRows: BenchRow[] = [
  await bench(
    helpSuite,
    "argix (help + render plain)",
    async () => render(await help(argixSub, ["deploy"])),
    verifyHelp,
    "plain text, width-aware",
  ),
  await bench(
    helpSuite,
    "argix (help + render ANSI)",
    async () => render(await help(argixSub, ["deploy"]), { colors: true }),
    verifyHelp,
    "ANSI styled, width-aware",
  ),
  await bench(
    helpSuite,
    "commander (helpInformation)",
    () => commanderDeployCmd.helpInformation(),
    verifyHelp,
    "plain text",
  ),
  await bench(
    helpSuite,
    "yargs (getHelp)",
    () => yargsHelp.getHelp(),
    verifyHelp,
    "plain text",
  ),
];
allResults.push(...helpRows);
if (!process.argv.includes("--json")) printSuite(helpSuite, helpRows);

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(allResults, null, 2));
}
