import { describe, expect, test } from "vite-plus/test";
import {
  argument,
  command,
  count,
  flag,
  help as helpBuiltin,
  lazy,
  meta,
  option,
  rest,
  version as versionBuiltin,
} from "@argix/describe";
import { render } from "@argix/terminal";
import * as v from "valibot";
import { diagnostic, help, version } from "../src/help.js";

const str = v.string();

function plain(value: Parameters<typeof render>[0]): string {
  return render(value)
    .split("\n")
    .map((l) => l.trim().replace(/ {2,}/g, " "))
    .join("\n");
}

const build = command({
  ...meta({
    alias: "b",
    description: "Build the project",
    examples: ["tool build src"],
  }),
  target: argument(str, { description: "Entry", required: true }),
  out: option(str, {
    alias: "o",
    description: "Output dir",
    defaultDescription: "dist",
    env: "TOOL_OUT",
    required: false,
  }),
  extra: rest({ description: "Passthrough" }),
});

const remote = command({
  ...meta({ description: "Remote things" }),
  add: command({ ...meta({ description: "Add remote" }) }),
});

const cli = command({
  ...meta({
    name: "tool",
    description: "A tool",
    defaultCommand: "build",
    examples: ["tool build src", "tool -vv"],
  }),
  ...helpBuiltin(),
  ...versionBuiltin("1.2.3"),
  verbose: count({ alias: "v", description: "More output" }),
  color: flag({ negatable: true, default: true, description: "Colorize" }),
  tag: option(v.array(str), {
    multiple: true,
    description: "Tags",
    group: "Filtering",
  }),
  build,
  secret: command({ ...meta({ hidden: true, description: "Hidden" }) }),
  old: command({
    ...meta({ deprecated: { replacement: "build" }, description: "Old" }),
  }),
  remote,
  slow: lazy(async () => build, { description: "Lazy one", alias: "s" }),
});

describe("help", () => {
  test("root golden", async () => {
    expect(plain(await help(cli))).toBe(
      [
        "tool 1.2.3",
        "A tool",
        "",
        "Usage",
        "tool [options] [command]",
        "",
        "Commands",
        "build, b Build the project [default]",
        "old Old [deprecated: use build]",
        "remote Remote things",
        "slow, s Lazy one",
        "",
        "Options",
        "-v, --verbose More output [repeatable]",
        "--[no-]color Colorize [default: true]",
        "-h, --help Show help",
        "-V, --version Show version",
        "",
        "Filtering",
        "--tag <TAG> Tags [repeatable]",
        "",
        "Examples",
        "tool build src",
        "tool -vv",
      ].join("\n"),
    );
  });

  test("hides hidden commands from listing", async () => {
    expect(plain(await help(cli))).not.toContain("secret");
  });

  test("allows explicit hidden path", async () => {
    expect(plain(await help(cli, ["secret"]))).toContain("tool secret");
  });

  test("subcommand shows arguments, env, defaults and inherited options", async () => {
    const out = plain(await help(cli, ["b"]));
    expect(out).toContain("tool build");
    expect(out).toContain("Build the project");
    expect(out).toContain("tool build [options] <TARGET> [-- extra...]");
    expect(out).toContain("TARGET Entry [required]");
    expect(out).toContain(
      "-o, --out <OUT> Output dir [default: dist] [env: TOOL_OUT]",
    );
    expect(out).toContain("Global options");
    expect(out).toContain("--[no-]color");
    expect(out).not.toContain("1.2.3");
  });

  test("resolves lazy commands on explicit path only", async () => {
    const out = plain(await help(cli, ["slow"]));
    expect(out).toContain("tool slow [options] <TARGET>");
    expect(out).toContain("Lazy one");
  });

  test("depth two lists nested static commands without resolving lazy commands", async () => {
    let loaded = false;
    const tree = command({
      ...meta({ name: "tool" }),
      group: command({
        child: command({}),
      }),
      deferred: lazy(async () => {
        loaded = true;
        return remote;
      }),
    });
    const out = plain(await help(tree, [], undefined, 80, 2));
    expect(out).toContain("group child");
    expect(loaded).toBe(false);
  });

  test("uses builtin descriptions, aliases and hidden state", async () => {
    const configured = command({
      ...meta({ name: "x" }),
      ...helpBuiltin({
        alias: ["h", "?"],
        description: "Read this",
        hidden: true,
      }),
      ...versionBuiltin("1", { alias: "V", description: "Print release" }),
    });
    const out = plain(await help(configured));
    expect(out).not.toContain("--help");
    expect(out).toContain("-V, --version Print release");
  });

  test("omits shadowed built-in spellings", async () => {
    const shadow = command({
      ...meta({ name: "x" }),
      ...helpBuiltin(),
      ...versionBuiltin("1"),
      host: option(str, { alias: "h", required: true }),
    });
    const out = plain(await help(shadow));
    expect(out).toContain("-h, --host <HOST> [required]");
    expect(out).toContain("--help Show help");
    expect(out).not.toContain("-h, --help");
  });

  test("omits version builtin without version", async () => {
    const bare = command({ ...meta({ name: "x" }), ...helpBuiltin() });
    expect(plain(await help(bare))).not.toContain("--version");
  });

  test("unknown path throws", async () => {
    await expect(help(cli, ["nope"])).rejects.toThrow('unknown command "nope"');
  });
});

describe("version", () => {
  test("name and version", () => {
    expect(render(version(cli))).toBe("tool 1.2.3");
  });
});

describe("diagnostic", () => {
  test("path, message and suggestions", () => {
    const out = plain(
      diagnostic({
        code: "unknown",
        severity: "error",
        message: "unknown option",
        path: ["--verbos"],
        suggestions: ["--verbose"],
      }),
    );
    expect(out).toBe("--verbos: unknown option\nDid you mean `--verbose`?");
  });

  test("message only", () => {
    expect(
      render(diagnostic({ code: "x", severity: "error", message: "bad" })),
    ).toBe("bad");
  });
});

test("narrow terminals wrap descriptions under switches without losing metadata", async () => {
  const compact = command({
    ...meta({
      name: "demo",
      description: "Work with files in the current project.",
    }),
    output: option(str, {
      description: "Directory for the generated files",
      env: "OUT_DIR",
    }),
    debug: flag(),
  });
  const value = await help(compact, [], undefined, 32);
  const lines = render(value).split("\n");
  expect(
    lines.every((line) => line.length <= 32 && line === line.trimEnd()),
  ).toBe(true);
  expect(lines.join(" ")).toContain("[env: OUT_DIR]");
  expect(lines).toContain("      --output <OUTPUT>");
  expect(lines).toContain("  -h, --help");
});
