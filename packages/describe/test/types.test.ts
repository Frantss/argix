import { describe, expect, test } from "vite-plus/test";
import * as v from "valibot";
import {
  argument,
  type CommandPath,
  command,
  count,
  flag,
  type InferOutput,
  lazy,
  meta,
  option,
  rest,
} from "../src/index.js";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2
    ? true
    : false;
const assertType = <_T extends true>() => {};

const num = v.pipe(v.string(), v.transform(Number));

describe("type inference", () => {
  test("flat command values", () => {
    const cli = command({
      file: argument(v.string()),
      port: option(v.optional(num, "8080")),
      tag: option(v.array(v.string()), { multiple: true }),
      verbose: count(),
      quiet: flag(),
      passthrough: rest(),
      sources: argument(v.array(v.string()), { multiple: true }),
    });
    type Out = InferOutput<typeof cli>;
    assertType<
      Equal<
        Out,
        {
          readonly file: string;
          readonly port: number;
          readonly tag: string[];
          readonly verbose: number;
          readonly quiet: boolean;
          readonly passthrough: readonly string[];
          readonly sources: string[];
        }
      >
    >();
    assertType<Equal<CommandPath<typeof cli>, "">>();
    expect(cli).toBeDefined();
  });

  test("nested paths with inherited options", () => {
    const inspectCoupling = command({
      depth: option(num),
      target: argument(v.string()),
    });
    const cli = command({
      ...meta({ name: "tool" }),
      verbose: count({ alias: "v" }),
      inspect: command({
        json: flag(),
        coupling: inspectCoupling,
        "quick-scan": command({ ...meta({ name: "scan" }), fast: flag() }),
      }),
      serve: command({ port: option(num) }),
    });
    type Out = InferOutput<typeof cli>;
    assertType<
      Equal<
        Out,
        | {
            readonly command: "inspect coupling";
            readonly verbose: number;
            readonly json: boolean;
            readonly depth: number;
            readonly target: string;
          }
        | {
            readonly command: "inspect scan";
            readonly verbose: number;
            readonly json: boolean;
            readonly fast: boolean;
          }
        | {
            readonly command: "serve";
            readonly verbose: number;
            readonly port: number;
          }
      >
    >();
    assertType<
      Equal<
        CommandPath<typeof cli>,
        "inspect coupling" | "inspect scan" | "serve"
      >
    >();
    expect(cli).toBeDefined();
  });

  test("lazy commands contribute their paths", () => {
    const serve = command({ port: option(num) });
    const cli = command({
      serveNow: lazy(async () => ({ default: serve }), {
        description: "serve",
      }),
    });
    assertType<Equal<CommandPath<typeof cli>, "serve-now">>();
    expect(cli).toBeDefined();
  });

  test("kebab-case names including acronyms", () => {
    const cli = command({
      a: command({}),
      parseURL: command({}),
      URLParse: command({}),
      v2Beta: command({}),
    });
    assertType<
      Equal<
        CommandPath<typeof cli>,
        "a" | "parse-url" | "url-parse" | "v2-beta"
      >
    >();
    expect(cli).toBeDefined();
  });
});

describe("schema inputs", () => {
  test("accepts unknown, literal and optional array inputs", () => {
    const cli = command({
      any: option(v.unknown()),
      mode: option(v.picklist(["a", "b"])),
      maybe: option(v.optional(v.string())),
      list: option(v.optional(v.array(v.string())), { multiple: true }),
      anyList: argument(v.unknown(), { multiple: true }),
    });
    const tuple = command({
      pair: argument(v.tuple([v.string(), v.string()]), { multiple: true }),
    });
    expect(tuple).toBeDefined();
    assertType<Equal<InferOutput<typeof cli>["mode"], "a" | "b">>();
    assertType<Equal<InferOutput<typeof cli>["list"], string[] | undefined>>();
    expect(cli).toBeDefined();
  });

  test("rejects incompatible inputs", () => {
    const check = () => {
      // @ts-expect-error number input
      option(v.number());
      // @ts-expect-error optional number is still a number
      option(v.optional(v.number()));
      // @ts-expect-error optional number argument
      argument(v.optional(v.number()));
      // @ts-expect-error optional string for a list
      option(v.optional(v.string()), { multiple: true });
      // @ts-expect-error optional list of numbers
      option(v.optional(v.array(v.number())), { multiple: true });
      // @ts-expect-error undefined alone
      option(v.undefined());
      // @ts-expect-error boolean input
      argument(v.boolean());
      // @ts-expect-error list of numbers
      option(v.array(v.number()), { multiple: true });
      // @ts-expect-error scalar schema for a list
      argument(v.string(), { multiple: true });
    };
    expect(check).toBeDefined();
  });
});

describe("static conflict analysis", () => {
  test("dynamic names and aliases never produce static conflicts", () => {
    const dynamic: string = "q";
    const dynamicName: string = "long-c";
    const aliases: readonly string[] = ["r", "s"];
    const cli = command({
      a: option(v.string(), { alias: dynamic }),
      b: option(v.string(), { alias: aliases }),
      c: option(v.string(), { name: dynamicName }),
      d: option(v.string(), { alias: "x" }),
      e: flag({ negatable: true }),
    });
    expect(cli).toBeDefined();
  });

  test("inferred field collisions", () => {
    const check = () => {
      // @ts-expect-error child field port collides with the inherited port
      command({
        port: option(v.string()),
        serve: command({ port: option(v.string(), { name: "p2" }) }),
      });
      // @ts-expect-error nested descendants count too
      command({
        port: option(v.string()),
        a: command({
          b: command({ port: option(v.string(), { name: "deep" }) }),
        }),
      });
      // @ts-expect-error command is the discriminant of nested results
      command({ command: option(v.string()), a: command({}) });
      command({
        port: option(v.string()),
        a: command({ other: flag() }),
        b: command({ port2: flag() }),
      });
      command({ command: option(v.string()) });
    };
    expect(check).toBeDefined();
  });
});

describe("type-level errors", () => {
  test("schema input mismatches", () => {
    const check = () => {
      // @ts-expect-error numeric input is not a raw string
      option(v.number());
      // @ts-expect-error multiple needs a schema over string arrays
      option(v.string(), { multiple: true });
      // @ts-expect-error array schema without multiple
      argument(v.array(v.string()));
      // @ts-expect-error multiple options cannot bind env
      option(v.array(v.string()), { multiple: true, env: "X" });
    };
    expect(check).toBeDefined();
  });

  test("ambiguous spellings", () => {
    const check = () => {
      // @ts-expect-error -p is used twice
      command({
        port: option(v.string(), { alias: "p" }),
        path: option(v.string(), { alias: "p" }),
      });
      // @ts-expect-error --no-color collides with the negation of color
      command({
        color: flag({ negatable: true }),
        noColor: option(v.string()),
      });
      command({
        a: option(v.string(), { alias: "x" }),
        b: flag({ alias: "y" }),
      });
    };
    expect(check).toBeDefined();
  });
});
