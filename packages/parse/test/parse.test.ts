import { describe, expect, test } from "bun:test";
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
});
