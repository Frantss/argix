import { describe, expect, test } from "vite-plus/test";
import {
  command,
  count,
  flag,
  inspect,
  option,
  type ParserPolicy,
} from "@argix/describe";
import * as v from "valibot";
import { scanner } from "../src/tokens.js";

const cli = command({
  verbose: count({ alias: "v" }),
  quiet: flag({ alias: "q" }),
  color: flag({ negatable: true }),
  port: option(v.string(), { alias: "p" }),
  output: option(v.string(), { alias: ["o", "out"] }),
});
function scan(
  argv: readonly string[],
  index: number,
  opts: typeof options,
  p: ParserPolicy,
) {
  return scanner(opts, p)(argv, index);
}
const options = inspect(cli).options;
const policy: ParserPolicy = {
  shortGroups: true,
  shortAttachedValues: true,
  duplicates: "last",
  unknownOptions: "ignore",
  optionPlacement: "scoped",
  optionValues: "safe",
};

function run(argv: string[], p: Partial<ParserPolicy> = {}, opts = options) {
  return scan(argv, 0, opts, { ...policy, ...p });
}

function summary(token: ReturnType<typeof scan>) {
  if (token.kind !== "options")
    return token.kind === "error" ? token.issue.code : token;
  return {
    consumed: token.consumed,
    items: token.items.map((i) => [i.option.key, i.value, i.spelling]),
  };
}

describe("scan", () => {
  test("words, end and lone dash", () => {
    expect(run(["file"])).toEqual({ kind: "word", value: "file" });
    expect(run(["-"])).toEqual({ kind: "word", value: "-" });
    expect(run(["--"])).toEqual({ kind: "end" });
    expect(scan([], 0, options, policy)).toEqual({ kind: "end" });
  });

  test("long options, aliases and inline values", () => {
    expect(summary(run(["--port", "80"]))).toEqual({
      consumed: 2,
      items: [["port", "80", "--port"]],
    });
    expect(summary(run(["--out=a=b"]))).toEqual({
      consumed: 1,
      items: [["output", "a=b", "--out"]],
    });
    expect(summary(run(["--port="]))).toEqual({
      consumed: 1,
      items: [["port", "", "--port"]],
    });
    expect(summary(run(["--port", "-"]))).toEqual({
      consumed: 2,
      items: [["port", "-", "--port"]],
    });
  });

  test("flags, counts and negation", () => {
    expect(summary(run(["--quiet"]))).toEqual({
      consumed: 1,
      items: [["quiet", true, "--quiet"]],
    });
    expect(summary(run(["--no-color"]))).toEqual({
      consumed: 1,
      items: [["color", false, "--no-color"]],
    });
    expect(run(["--no-quiet"])).toEqual({ kind: "unknown" });
    expect(summary(run(["--verbose=1"]))).toBe("unexpected-value");
    expect(summary(run(["--no-color=x"]))).toBe("unexpected-value");
    expect(summary(run(["-q=true"]))).toBe("unexpected-value");
  });

  test("short groups and attached values", () => {
    expect(summary(run(["-vvq"]))).toEqual({
      consumed: 1,
      items: [
        ["verbose", true, "-v"],
        ["verbose", true, "-v"],
        ["quiet", true, "-q"],
      ],
    });
    expect(summary(run(["-vvp8080"]))).toEqual({
      consumed: 1,
      items: [
        ["verbose", true, "-v"],
        ["verbose", true, "-v"],
        ["port", "8080", "-p"],
      ],
    });
    expect(summary(run(["-vp", "1"]))).toEqual({
      consumed: 2,
      items: [
        ["verbose", true, "-v"],
        ["port", "1", "-p"],
      ],
    });
    expect(summary(run(["-o=val"]))).toEqual({
      consumed: 1,
      items: [["output", "val", "-o"]],
    });
    expect(summary(run(["-odist"]))).toEqual({
      consumed: 1,
      items: [["output", "dist", "-o"]],
    });
    expect(summary(run(["-p", "x"]))).toEqual({
      consumed: 2,
      items: [["port", "x", "-p"]],
    });
  });

  test("disabled syntax errors", () => {
    expect(summary(run(["-vq"], { shortGroups: false }))).toBe(
      "short-groups-disabled",
    );
    expect(summary(run(["-vp1"], { shortGroups: false }))).toBe(
      "short-groups-disabled",
    );
    expect(summary(run(["-p1"], { shortAttachedValues: false }))).toBe(
      "short-attached-values-disabled",
    );
    expect(summary(run(["-p=1"], { shortAttachedValues: false }))).toEqual({
      consumed: 1,
      items: [["port", "1", "-p"]],
    });
    expect(run(["-xq"], { shortGroups: false })).toEqual({ kind: "unknown" });
  });

  test("unknown flags are not combined with known parts", () => {
    expect(run(["--nope"])).toEqual({ kind: "unknown" });
    expect(run(["--nope=1"])).toEqual({ kind: "unknown" });
    expect(run(["-vx"])).toEqual({ kind: "unknown" });
    expect(run(["-xv"])).toEqual({ kind: "unknown" });
  });

  test("missing values", () => {
    expect(summary(run(["--port"]))).toBe("missing-value");
    expect(summary(scan(["--port", "--"], 0, options, policy))).toBe(
      "missing-value",
    );
    expect(summary(scan(["--port", "--quiet"], 0, options, policy))).toBe(
      "missing-value",
    );
    expect(summary(scan(["-p", "-x"], 0, options, policy))).toBe(
      "missing-value",
    );
    expect(summary(run(["-vp"]))).toBe("missing-value");
  });

  test("negative numbers", () => {
    expect(run(["-5"])).toEqual({ kind: "word", value: "-5" });
    expect(run(["-1.5e-3"])).toEqual({ kind: "word", value: "-1.5e-3" });
    expect(summary(scan(["--port", "-8.5"], 0, options, policy))).toEqual({
      consumed: 2,
      items: [["port", "-8.5", "--port"]],
    });
    expect(summary(scan(["--port=-x"], 0, options, policy))).toEqual({
      consumed: 1,
      items: [["port", "-x", "--port"]],
    });
  });

  test("short numeric alias takes precedence over negative numbers", () => {
    const withDigit = inspect(
      command({ one: flag({ alias: "1" }), port: option(v.string()) }),
    ).options;
    expect(summary(run(["-1"], {}, withDigit))).toEqual({
      consumed: 1,
      items: [["one", true, "-1"]],
    });
    expect(summary(scan(["--port", "-1"], 0, withDigit, policy))).toBe(
      "missing-value",
    );
    expect(run(["-2"], {}, withDigit)).toEqual({ kind: "word", value: "-2" });
  });
});
