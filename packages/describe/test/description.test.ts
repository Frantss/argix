import { describe, expect, test } from "vite-plus/test";
import * as v from "valibot";
import {
  argument,
  command,
  count,
  DefinitionError,
  flag,
  help,
  inspect,
  lazy,
  load,
  meta,
  option,
  parser,
  resolveCommand,
  rest,
  version,
} from "../src/index.js";

const str = v.string();
const loose = command as unknown as (members: object) => unknown;

function definitionIssues(fn: () => unknown) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(DefinitionError);
    return (e as DefinitionError).issues.map((i) => i.code);
  }
  throw new Error("expected DefinitionError");
}

describe("inspect", () => {
  test("describes members with normalized names", () => {
    const cli = command({
      ...meta({
        name: "tool",
        description: "d",
        examples: ["tool a"],
      }),
      inputFile: argument(str, { description: "in", metavar: "FILE" }),
      port: option(str, { alias: ["p", "P"], env: "PORT", group: "net" }),
      dryRun: flag({ negatable: true, default: false }),
      verbose: count({ alias: "v", hidden: true }),
      forward: rest(),
    });
    const info = inspect(cli);
    expect(info.name).toBe("tool");
    expect(info.version).toBeUndefined();
    expect(info.help).toEqual({
      aliases: ["h"],
      description: "Show help",
      hidden: false,
    });
    expect(info.versionFlag).toBeUndefined();
    expect(info.examples).toEqual(["tool a"]);
    expect(info.arguments[0]).toMatchObject({
      key: "inputFile",
      name: "input-file",
      metavar: "FILE",
      multiple: false,
    });
    expect(info.options.map((o) => [o.kind, o.name])).toEqual([
      ["option", "port"],
      ["flag", "dry-run"],
      ["count", "verbose"],
    ]);
    expect(info.options[0]).toMatchObject({
      aliases: ["p", "P"],
      env: "PORT",
      group: "net",
    });
    expect(info.options[1]).toMatchObject({ negatable: true, default: false });
    expect(info.options[2]).toMatchObject({ hidden: true });
    expect(info.rest?.name).toBe("forward");
    expect(info.parser).toEqual({
      shortGroups: true,
      shortAttachedValues: true,
      duplicates: "last",
      unknownOptions: "ignore",
      optionPlacement: "scoped",
      optionValues: "safe",
    });
    expect(Object.isFrozen(info)).toBe(true);
    expect(inspect(cli)).toBe(info);
  });

  test("hides private symbols and keeps extensions", () => {
    const owner = Symbol("owner");
    const note = Symbol("note");
    const cli = command({
      ...meta({ name: "tool", [note]: "root" }),
      [owner]: { team: "x" },
      a: flag({ [note]: 1 }),
      sub: command({ [owner]: 2 }),
    });
    const info = inspect(cli);
    expect(info.extensions[owner]).toEqual({ team: "x" });
    expect(Object.getOwnPropertySymbols(info.extensions)).toEqual([
      note,
      owner,
    ]);
    expect(info.options[0]?.extensions[note]).toBe(1);
    expect(
      (info.commands[0] as { extensions: Record<symbol, unknown> }).extensions[
        owner
      ],
    ).toBe(2);
    expect(Object.getOwnPropertySymbols(info)).toEqual([]);
    expect(Object.getOwnPropertySymbols(info.options[0] ?? {})).toEqual([]);
  });

  test("parser policies inherit and override", () => {
    const cli = command({
      ...parser({ shortGroups: false, duplicates: "reject" }),
      child: command({ ...parser({ shortGroups: true }) }),
    });
    const info = inspect(cli);
    expect(info.parser).toEqual({
      shortGroups: false,
      shortAttachedValues: true,
      duplicates: "reject",
      unknownOptions: "ignore",
      optionPlacement: "scoped",
      optionValues: "safe",
    });
    expect((info.commands[0] as { parser: unknown }).parser).toEqual({
      shortGroups: true,
      shortAttachedValues: true,
      duplicates: "reject",
      unknownOptions: "ignore",
      optionPlacement: "scoped",
      optionValues: "safe",
    });
  });

  test("describes help and version declarations with defaults and overrides", () => {
    const info = inspect(
      command({
        ...help({ alias: ["?", "H"], description: "Show usage", hidden: true }),
        ...version("2.4.1", { alias: "v", description: "Show version" }),
      }),
    );
    expect(info.help).toEqual({
      aliases: ["?", "H"],
      description: "Show usage",
      hidden: true,
    });
    expect(info.version).toBe("2.4.1");
    expect(info.versionFlag).toEqual({
      aliases: ["v"],
      description: "Show version",
      hidden: false,
    });
    expect(inspect(command({ ...help(false), ...version("1") }))).toMatchObject(
      {
        help: undefined,
        versionFlag: { aliases: ["V"] },
      },
    );
  });

  test("subcommands: names, aliases, lazy not loaded", () => {
    let loaded = 0;
    const serve = command({ port: option(str) });
    const cli = command({
      ...meta({ defaultCommand: "run" }),
      run: command({ ...meta({ alias: "r", description: "runs" }) }),
      serveNow: lazy(
        async () => {
          loaded++;
          return { default: serve };
        },
        {
          description: "serve",
          alias: "s",
        },
      ),
    });
    const info = inspect(cli);
    expect(loaded).toBe(0);
    expect(info.commands[0]).toMatchObject({
      kind: "command",
      name: "run",
      aliases: ["r"],
      description: "runs",
    });
    expect(info.commands[1]).toMatchObject({
      kind: "lazy",
      name: "serve-now",
      aliases: ["s"],
      description: "serve",
    });
  });
});

describe("lazy", () => {
  test("load resolves default exports or commands, once", async () => {
    let calls = 0;
    const serve = command({ port: option(str) });
    const l = lazy(async () => {
      calls++;
      return { default: serve };
    });
    expect(await load(l)).toBe(serve);
    expect(await load(l)).toBe(serve);
    expect(calls).toBe(1);
    expect(await load(lazy(async () => serve))).toBe(serve);
  });

  test("copies alias arrays when registering lazy commands", () => {
    const aliases = ["short"];
    const entry = lazy(async () => command({}), { alias: aliases });
    aliases.push("changed");
    expect(inspect(command({ entry })).commands[0]?.aliases).toEqual(["short"]);
  });

  test("rejects modules without a command and retries after failure", async () => {
    const bad = lazy((async () => ({ default: 1 })) as never);
    await expect(load(bad)).rejects.toBeInstanceOf(DefinitionError);
  });
});

describe("eager definition errors", () => {
  test("schemas must be Standard Schema", () => {
    expect(() => option({} as never)).toThrow(DefinitionError);
  });

  test("duplicate spellings in one scope", () => {
    expect(
      definitionIssues(() =>
        loose({
          port: option(str, { alias: "p" }),
          path: option(str, { alias: "p" }),
        }),
      ),
    ).toEqual(["duplicate-spelling"]);
    expect(
      definitionIssues(() =>
        loose({ color: flag({ negatable: true }), noColor: flag() }),
      ),
    ).toEqual(["duplicate-spelling"]);
  });

  test("same short and long spelling are different", () => {
    expect(() =>
      loose({ v: flag(), verbose: count({ alias: "v" }) }),
    ).toThrow();
    expect(() => loose({ x: flag({ alias: "v" }), vv: flag() })).not.toThrow();
  });

  test("no naming conventions are enforced", () => {
    expect(() =>
      loose({ SCREAMING_Key: flag(), "weird.key": flag({ name: "no-thing" }) }),
    ).not.toThrow();
  });

  test("invalid names", () => {
    expect(
      definitionIssues(() => loose({ a: flag({ alias: "--x" }) })),
    ).toEqual(["invalid-name"]);
    expect(definitionIssues(() => loose({ a: flag({ name: "a b" }) }))).toEqual(
      ["invalid-name"],
    );
    expect(
      definitionIssues(() => loose({ a: flag({ alias: "a=b" }) })),
    ).toEqual(["invalid-name"]);
  });

  test("ancestor collisions, at any depth", () => {
    expect(
      definitionIssues(() =>
        loose({ port: option(str), serve: loose({ port: option(str) }) }),
      ),
    ).toEqual(["ancestor-collision"]);
    expect(
      definitionIssues(() =>
        loose({
          verbose: count({ alias: "v" }),
          a: loose({ b: loose({ quiet: flag({ alias: "v" }) }) }),
        }),
      ),
    ).toEqual(["ancestor-collision"]);
    expect(() =>
      loose({
        a: loose({ port: option(str) }),
        b: loose({ port: option(str) }),
      }),
    ).not.toThrow();
    expect(() =>
      loose({
        port: option(str),
        serve: loose({ ...meta({}), arg: argument(str) }),
      }),
    ).not.toThrow();
  });

  test("output key collisions use keys rather than CLI spellings", () => {
    expect(
      definitionIssues(() =>
        loose({
          quiet: option(str, { name: "silent" }),
          child: loose({ quiet: argument(str, { name: "value" }) }),
        }),
      ),
    ).toEqual(["ancestor-collision"]);
    expect(
      definitionIssues(() => loose({ command: flag(), child: loose({}) })),
    ).toEqual(["ancestor-collision"]);
    expect(
      definitionIssues(() => loose({ child: loose({ command: flag() }) })),
    ).toEqual(["ancestor-collision"]);
    expect(
      definitionIssues(() =>
        loose({ child: loose({ command: argument(str) }) }),
      ),
    ).toEqual(["ancestor-collision"]);
    expect(() => loose({ command: flag() })).not.toThrow();
    expect(() =>
      loose({ quiet: option(str), child: loose({ other: argument(str) }) }),
    ).not.toThrow();
  });

  test("rest, variadic arguments and commands", () => {
    expect(definitionIssues(() => loose({ a: rest(), b: rest() }))).toEqual([
      "multiple-rest",
    ]);
    expect(
      definitionIssues(() =>
        loose({
          a: argument(v.array(str), { multiple: true }),
          b: argument(str),
        }),
      ),
    ).toEqual(["variadic-not-last"]);
    expect(() =>
      loose({
        a: argument(str),
        b: argument(v.array(str), { multiple: true }),
        c: rest(),
      }),
    ).not.toThrow();
    expect(
      definitionIssues(() => loose({ a: argument(str), sub: loose({}) })),
    ).toEqual(["arguments-with-commands"]);
  });

  test("sibling command names", () => {
    expect(
      definitionIssues(() =>
        loose({
          a: loose({ ...meta({ alias: "x" }) }),
          b: loose({ ...meta({ alias: "x" }) }),
        }),
      ),
    ).toEqual(["duplicate-command"]);
    expect(
      definitionIssues(() =>
        loose({
          a: loose({}),
          b: lazy(async () => command({}), { alias: "a" }),
        }),
      ),
    ).toEqual(["duplicate-command"]);
  });

  test("meta and parser", () => {
    expect(
      definitionIssues(() =>
        loose({ ...meta({ defaultCommand: "x" }), a: loose({}) }),
      ),
    ).toEqual(["unknown-default-command"]);
    expect(
      definitionIssues(() =>
        loose({ ...meta({ defaultCommand: "x" }), a: flag() }),
      ),
    ).toEqual(["unknown-default-command"]);
    expect(() =>
      loose({
        ...meta({ defaultCommand: "r" }),
        a: loose({ ...meta({ alias: "r" }) }),
      }),
    ).not.toThrow();
    expect(
      definitionIssues(() =>
        loose({ ...parser({ duplicates: "first" as never }) }),
      ),
    ).toEqual(["invalid-parser"]);
  });

  test("anywhere placement rejects inconsistent eager option arity but skips lazy commands", () => {
    expect(
      definitionIssues(() =>
        loose({
          ...parser({ optionPlacement: "anywhere" }),
          child: loose({ value: option(str, { alias: "x" }) }),
          sibling: loose({ other: flag({ alias: "x" }) }),
        }),
      ),
    ).toEqual(["inconsistent-option-arity"]);
    expect(() =>
      loose({
        ...parser({ optionPlacement: "anywhere" }),
        child: lazy(
          async () => loose({ value: option(str, { alias: "x" }) }) as never,
        ),
        x: flag(),
      }),
    ).not.toThrow();
  });

  test("env", () => {
    expect(
      definitionIssues(() =>
        loose({
          a: option(v.array(str), { multiple: true, env: "X" } as never),
        }),
      ),
    ).toEqual(["env-with-multiple"]);
    expect(definitionIssues(() => loose({ a: flag({ env: "" }) }))).toEqual([
      "invalid-env",
    ]);
  });

  test("non-members are rejected and all issues are reported together", () => {
    try {
      loose({ a: 1, b: rest(), c: rest() } as never);
      throw new Error("expected");
    } catch (e) {
      expect((e as DefinitionError).issues.map((i) => i.code)).toEqual([
        "invalid-member",
        "multiple-rest",
      ]);
      expect((e as DefinitionError).issues[0]?.severity).toBe("error");
      expect((e as DefinitionError).issues[0]?.path).toEqual(["a"]);
    }
  });
});

test("effective request settings follow eager and lazy paths without leaking between trees", async () => {
  const aliases = ["v"];
  const shared = lazy(async () => command({}));
  const first = command({
    ...help(false),
    ...version("1", { alias: aliases }),
    child: command({ shared }),
  });
  aliases[0] = "other";
  const child = inspect(first).commands[0];
  if (child?.kind !== "command") throw new Error("Expected child");
  expect(child.help).toBeUndefined();
  expect(child.versionFlag?.aliases).toEqual(["v"]);
  const entry = child.commands[0];
  const other = inspect(command({ shared })).commands[0];
  if (entry?.kind !== "lazy" || other?.kind !== "lazy")
    throw new Error("Expected lazy commands");
  const loaded = await resolveCommand(entry);
  expect(loaded.version).toBe("1");
  expect(loaded.help).toBeUndefined();
  const second = await resolveCommand(other);
  expect(second.version).toBeUndefined();
  expect(second.help?.aliases).toEqual(["h"]);
});

test("rejects ambiguous or malformed built-ins and invalid policies", () => {
  expect(() => version("")).toThrow(DefinitionError);
  expect(() => help({ alias: "--help" })).toThrow(DefinitionError);
  expect(() =>
    inspect(
      command({ ...help({ alias: "v" }), ...version("1", { alias: "v" }) }),
    ),
  ).toThrow(DefinitionError);
  for (const key of ["unknownOptions", "optionPlacement", "optionValues"]) {
    expect(() => command({ ...parser({ [key]: "invalid" }) })).toThrow(
      DefinitionError,
    );
  }
});

test("reusing a leaf preserves alias, negation and output key collision checks", () => {
  const leaf = command({
    useCache: flag({ alias: ["🚀", "constructor"], negatable: true }),
    file: argument(str),
  });
  const branch = command({ leaf });
  expect(inspect(leaf).options[0]?.name).toBe("use-cache");
  for (const name of ["🚀", "constructor", "no-use-cache"]) {
    expect(
      definitionIssues(() => loose({ global: flag({ name }), leaf })),
    ).toEqual(["ancestor-collision"]);
    expect(
      definitionIssues(() => loose({ global: flag({ name }), branch })),
    ).toEqual(["ancestor-collision"]);
  }
  expect(
    definitionIssues(() =>
      loose({ file: flag({ name: "global-file" }), branch }),
    ),
  ).toEqual(["ancestor-collision"]);
});

test("inspection shares immutable metadata without exposing mutable caller arrays", () => {
  const alias = ["v"];
  const examples = ["tool -v"];
  const leaf = command({ ...meta({ examples }), verbose: flag({ alias }) });
  alias.push("extra");
  examples.length = 0;
  const info = inspect(leaf);
  expect(info.options[0]?.aliases).toEqual(["v"]);
  expect(info.examples).toEqual(["tool -v"]);
  for (const value of [
    leaf,
    info,
    info.examples,
    info.options,
    info.options[0],
    info.options[0]?.aliases,
    info.help,
    info.help?.aliases,
  ]) {
    expect(Object.isFrozen(value)).toBe(true);
  }
});
