import { expect, test } from "bun:test";
import {
  argument,
  command,
  count,
  flag,
  help,
  lazy,
  option,
  rest,
  version,
} from "@argix/describe";
import * as v from "valibot";
import { parse, parseRequest } from "../src/index.js";

test("binds option values at both sides of the option-index threshold", async () => {
  for (const size of [16, 17]) {
    const options = Object.fromEntries(
      Array.from({ length: size }, (_, i) => [
        `option${i}`,
        option(v.optional(v.string())),
      ]),
    );
    const cli = command({
      ...options,
      first: argument(v.string()),
      tail: rest(),
    });
    expect(
      (await parse(cli, ["--option15", "value", "one", "--", "-x", "two"]))
        .data,
    ).toMatchObject({ option15: "value", first: "one", tail: ["-x", "two"] });
  }
});

test("binds inherited and deferred options with their correct indices", async () => {
  const cli = command({
    shared: count(),
    child: lazy(async () =>
      command({
        local: option(v.optional(v.string())),
        first: argument(v.string()),
        tail: rest(),
      }),
    ),
  });
  expect(
    (
      await parse(cli, [
        "--shared",
        "child",
        "--local",
        "value",
        "word",
        "--",
        "end",
      ])
    ).data,
  ).toEqual({
    command: "child",
    shared: 1,
    local: "value",
    first: "word",
    tail: ["end"],
  });
});

test("scans null-prototype property spellings", async () => {
  const cli = command({
    ["__proto__"]: option(v.optional(v.string())),
    constructor: flag(),
    toString: option(v.optional(v.string()), { name: "toString" }),
  });
  const data = (
    await parse(cli, ["--__proto__", "p", "--constructor", "--toString=t"])
  ).data;
  expect(Object.getOwnPropertyDescriptor(data, "__proto__")?.value).toBe("p");
  expect(data.constructor).toBe(true);
  expect(data.toString).toBe("t");
});

test("keeps builtin requests on optimized scanner paths", async () => {
  const cli = command({
    ...help({ alias: "?" }),
    ...version("3", { alias: "V" }),
    ...Object.fromEntries(
      Array.from({ length: 17 }, (_, i) => [`option${i}`, flag()]),
    ),
  });
  expect(await parseRequest(cli, ["-?"])).toEqual({ kind: "help", path: [] });
  expect(await parseRequest(cli, ["-V"])).toEqual({
    kind: "version",
    version: "3",
  });
});
