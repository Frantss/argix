import { describe, expect, test } from "vite-plus/test";
import {
  argument,
  command,
  count,
  DefinitionError,
  flag,
  lazy,
  meta,
  option,
  parser,
  rest,
} from "@argix/describe";
import * as v from "valibot";
import { parse, safeParse, UsageError } from "../src/index.js";

const port = v.pipe(
  v.string(),
  v.toNumber(),
  v.integer(),
  v.minValue(1),
  v.maxValue(65535),
);
const cli = command({
  ...meta({ name: "aegeus", defaultCommand: "analyze" }),
  verbose: count({ alias: "v", env: "VERBOSE" }),
  quiet: flag({ alias: "q" }),
  analyze: command({
    path: argument(v.optional(v.string(), ".")),
    include: option(v.array(v.string()), { multiple: true }),
    ref: option(v.optional(v.string(), "HEAD")),
  }),
  inspect: command({
    ...meta({ alias: "i" }),
    json: flag(),
    coupling: command({
      ...meta({ alias: "c" }),
      file: argument(v.string()),
      repo: argument(v.optional(v.string(), ".")),
    }),
    couplings: command({ ...meta({ hidden: true }) }),
  }),
  serve: command({
    port: option(v.optional(port, "7272"), { alias: "p", env: "PORT" }),
    watch: flag({ default: true, negatable: true, env: "WATCH" }),
  }),
});

describe("parse", () => {
  test("binds CLI, environment, config and schema defaults", async () => {
    const app = command({
      file: argument(v.string()),
      port: option(v.optional(port, "8080"), { alias: "p", env: "PORT" }),
      quiet: flag({ alias: "q" }),
      verbose: count({ alias: "v", env: "VERBOSE" }),
    });
    const result = await parse(app, ["file", "-vvp99", "--unused"], {
      env: { VERBOSE: "3", PORT: "2" },
      config: { port: 1, quiet: true },
    });
    expect(result.data).toEqual({
      file: "file",
      port: 99,
      quiet: true,
      verbose: 2,
    });
    expect(result.sources).toEqual({
      file: "cli",
      port: "cli",
      quiet: "config",
      verbose: "cli",
    });
    const invalid = await safeParse(app, ["file", "--port", "--quiet"]);
    expect(invalid.success).toBe(false);
    if (!invalid.success)
      expect(invalid.error.issues[0]?.code).toBe("missing-value");
    expect((await parse(app, ["file"])).data.port).toBe(8080);
  });
  test("collects invalid env bindings without using valid lower priority values", async () => {
    const app = command({
      jobs: count({ env: "JOBS" }),
      quiet: flag({ env: "QUIET" }),
    });
    for (const jobs of ["-1", "1.5", "", "9007199254740992"]) {
      const result = await safeParse(app, [], {
        env: { JOBS: jobs, QUIET: "invalid" },
        config: { jobs: 2, quiet: true },
      });
      if (result.success) throw new Error("expected invalid environment");
      expect(result.error.issues.map((issue) => issue.path)).toEqual([
        ["jobs"],
        ["quiet"],
      ]);
    }
  });

  test("defaults apply before positionals and to scoped options", async () => {
    const { data, sources } = await parse(cli, [
      "--include",
      "src",
      "repo",
      "--include=lib",
      "-q",
    ]);
    expect(data).toEqual({
      command: "analyze",
      include: ["src", "lib"],
      path: "repo",
      quiet: true,
      verbose: 0,
      ref: "HEAD",
    });
    expect(sources).toEqual({
      include: "cli",
      path: "cli",
      quiet: "cli",
      verbose: "absent",
      ref: "absent",
    });
    expect((await parse(cli, [])).data).toMatchObject({
      command: "analyze",
      path: ".",
      include: [],
    });
    expect((await parse(cli, ["--ref", "serve"])).data).toMatchObject({
      command: "analyze",
      ref: "serve",
    });
    expect((await parse(cli, ["--", "serve"])).data).toMatchObject({
      command: "analyze",
      path: "serve",
    });
  });
  test("canonical path, scoped flags and inherited counters across levels", async () => {
    const { data } = await parse(cli, [
      "-v",
      "i",
      "--json",
      "c",
      "file.ts",
      "-vq",
      "repo",
    ]);
    if (data.command !== "inspect coupling") throw new Error("wrong command");
    const file: string = data.file;
    expect(file).toBe("file.ts");
    expect(data).toEqual({
      command: "inspect coupling",
      file,
      repo: "repo",
      json: true,
      quiet: true,
      verbose: 2,
    });
  });
  test("aggregates before validation, uses precedence, and ignores unknown options", async () => {
    const result = await parse(
      cli,
      ["serve", "--port", "bad", "--no-watch", "-vvp8080", "--unused"],
      {
        env: { PORT: "90", WATCH: "bogus", VERBOSE: "9" },
        config: { port: 70 },
      },
    );
    expect(result.data).toEqual({
      command: "serve",
      verbose: 2,
      port: 8080,
      quiet: false,
      watch: false,
    });
    expect(
      (
        await parse(cli, ["serve"], {
          env: { PORT: "90" },
          config: { port: 70 },
        })
      ).data,
    ).toMatchObject({ port: 90 });
    expect(
      (await parse(cli, ["serve"], { config: { port: 70 } })).data,
    ).toMatchObject({ port: 70 });
    expect((await parse(cli, ["--unknown", "repo"])).data).toMatchObject({
      path: "repo",
    });
  });
  test("rejects duplicate scalar spellings including negations while allowing counts and arrays", async () => {
    const strict = command({
      ...parser({ duplicates: "reject" }),
      watch: flag({ negatable: true }),
      port: option(v.optional(port), { alias: "p" }),
      tag: option(v.array(v.string()), { multiple: true }),
      verbose: count({ alias: "v" }),
    });
    const result = await safeParse(strict, [
      "--port=2",
      "-p3",
      "--watch",
      "--no-watch",
    ]);
    if (result.success) throw new Error("expected errors");
    expect(result.error).toBeInstanceOf(UsageError);
    expect(result.error.issues.map((i) => i.code)).toEqual([
      "duplicate-option",
      "duplicate-option",
    ]);
    expect(
      (await parse(strict, ["-vv", "--tag=a", "--tag=b"])).data,
    ).toMatchObject({ verbose: 2, tag: ["a", "b"] });
  });
  test("forwards rest separately and respects the terminator without rest", async () => {
    const withRest = command({
      files: argument(v.array(v.string()), { multiple: true }),
      args: rest(),
    });
    expect((await parse(withRest, ["a", "b", "--", "-vv", "--"])).data).toEqual(
      { files: ["a", "b"], args: ["-vv", "--"] },
    );
    const without = command({ file: argument(v.string()) });
    expect((await parse(without, ["--", "-x"])).data).toEqual({ file: "-x" });
    await expect(parse(without, ["a", "b"])).rejects.toThrow(
      "Unexpected argument",
    );
  });
  test("surfaces missing values and invalid input without fallback", async () => {
    await expect(parse(cli, ["serve", "--port", "--quiet"])).rejects.toThrow(
      UsageError,
    );
    const result = await safeParse(cli, ["serve", "--port=0"], {
      env: { PORT: "80" },
    });
    if (result.success) throw new Error("expected validation failure");
    expect(result.error.issues[0]?.path).toEqual(["port"]);
  });
  test("suggests visible names in the selected scope", async () => {
    const result = await safeParse(cli, ["inspect", "couplign"]);
    if (result.success) throw new Error("expected unknown command");
    expect(result.error.issues[0]?.suggestions).toEqual(["coupling"]);
    await expect(parse(cli, ["inspect"])).rejects.toThrow("Expected a command");
  });
  test("deprecations are data on success and failure", async () => {
    const old = command({
      legacy: command({
        ...meta({ deprecated: { replacement: "new" } }),
        port: option(port, { deprecated: { message: "Retired port" } }),
      }),
    });
    const result = await parse(old, ["legacy", "--port=80"]);
    expect(result.warnings.map((w) => w.path)).toEqual([
      ["legacy"],
      ["legacy", "port"],
    ]);
    const failure = await safeParse(old, ["legacy", "--port=0"]);
    expect(failure.success).toBe(false);
    expect(failure.warnings).toEqual(result.warnings);
  });
  test("loads only the selected lazy child and respects its registered name", async () => {
    let calls = 0;
    const app = command({
      ...parser({ shortGroups: false }),
      serve: lazy(
        async () => {
          calls++;
          return command({ verbose: count({ alias: "v" }) });
        },
        { name: "web", alias: "w" },
      ),
      other: command({}),
    });
    await parse(app, ["other"]);
    expect(calls).toBe(0);
    expect((await parse(app, ["w", "-v"])).data).toEqual({
      command: "web",
      verbose: 1,
    });
    await expect(parse(app, ["web", "-vv"])).rejects.toThrow(UsageError);
    expect(calls).toBe(1);
  });
  test("detects cycles in implicit lazy defaults", async () => {
    const load = async (): Promise<import("@argix/describe").AnyCommand> =>
      loop;
    const loop = command({
      ...meta({ defaultCommand: "next" }),
      next: lazy(load),
    });
    await expect(parse(loop, [])).rejects.toThrow("Recursive default");
  });
  test("reports invalid lazy definitions separately from usage errors", async () => {
    const app = command({
      quiet: flag({ alias: "q" }),
      child: lazy(async () => command({ query: flag({ alias: "q" }) })),
    });
    await expect(safeParse(app, ["child"])).rejects.toThrow(DefinitionError);
  });
});
