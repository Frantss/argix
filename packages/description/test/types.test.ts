import { describe, expect, test } from "bun:test";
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
            readonly data: {
              readonly verbose: number;
              readonly json: boolean;
              readonly depth: number;
              readonly target: string;
            };
          }
        | {
            readonly command: "inspect scan";
            readonly data: {
              readonly verbose: number;
              readonly json: boolean;
              readonly fast: boolean;
            };
          }
        | {
            readonly command: "serve";
            readonly data: { readonly verbose: number; readonly port: number };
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
