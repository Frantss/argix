import { describe, expect, test } from "vite-plus/test";
import {
  command,
  count,
  flag,
  lazy,
  meta,
  option,
  parser,
  rest,
  version,
} from "@argix/describe";
import * as v from "valibot";
import { parse, parseRequest } from "../src/index.js";

describe("parseRequest", () => {
  test("returns data for ordinary input and bypasses validation for help", async () => {
    const cli = command({
      ...version("1.2.3"),
      verbose: count({ alias: "v" }),
      child: command({ value: option(v.string()) }),
    });
    expect(await parseRequest(cli, ["child", "--value", "ok"])).toMatchObject({
      kind: "data",
      data: { command: "child", value: "ok", verbose: 0 },
    });
    expect(await parseRequest(cli, ["child", "--help"])).toEqual({
      kind: "help",
      path: ["child"],
    });
    expect(await parseRequest(cli, ["--version"])).toEqual({
      kind: "version",
      version: "1.2.3",
    });
  });

  test("recognizes builtins only when not declared and not after --", async () => {
    const cli = command({
      ...version("1"),
      help: flag(),
      file: option(v.optional(v.string(), "default")),
    });
    expect(await parseRequest(cli, ["--help"])).toMatchObject({
      kind: "data",
      data: { help: true },
    });
  });
});

test("requests are opt-in and reuse the normal token grammar", async () => {
  const cli = command({
    ...version("2"),
    verbose: count({ alias: "v" }),
    path: option(v.optional(v.string()), { alias: "p" }),
    tail: rest(),
  });
  expect((await parse(cli, ["--help", "-v"])).data.verbose).toBe(1);
  expect(await parseRequest(cli, ["-vh"])).toEqual({ kind: "help", path: [] });
  expect(await parseRequest(cli, ["-vV"])).toEqual({
    kind: "version",
    version: "2",
  });
  expect(await parseRequest(cli, ["-ph", "--", "--help"])).toMatchObject({
    kind: "data",
    data: { path: "h", tail: ["--help"] },
  });
  expect(await parseRequest(cli, ["--path=--version"])).toMatchObject({
    kind: "data",
    data: { path: "--version" },
  });
  await expect(parseRequest(cli, ["--path", "--help"])).rejects.toThrow(
    "requires a value",
  );
  await expect(
    parseRequest(
      command({
        ...parser({ shortGroups: false }),
        verbose: count({ alias: "v" }),
      }),
      ["-vh"],
    ),
  ).rejects.toThrow("Combined short");
});

test("root help does not load defaults, nested requests use the selected canonical path", async () => {
  let loads = 0;
  const cli = command({
    ...meta({ defaultCommand: "serve" }),
    serve: lazy(
      async () => {
        loads++;
        return command({ host: option(v.string()) });
      },
      { alias: "s" },
    ),
  });
  expect(await parseRequest(cli, ["-h"])).toEqual({ kind: "help", path: [] });
  expect(loads).toBe(0);
  expect(await parseRequest(cli, ["s", "--help"])).toEqual({
    kind: "help",
    path: ["serve"],
  });
  expect(loads).toBe(1);
});
