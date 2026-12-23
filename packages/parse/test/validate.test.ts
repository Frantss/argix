import { expect, expectTypeOf, test } from "vite-plus/test";
import { command, flag, meta, option, validate } from "@argix/describe";
import * as v from "valibot";
import { parse, safeParse } from "../src/index.js";

test("cross-field validation runs on typed values after schema validation", async () => {
  let calls = 0;
  const cli = command({
    database: option(v.optional(v.string())),
    noCache: flag(),
    port: option(v.pipe(v.string(), v.toNumber())),
    async [validate]({ database, noCache, port }) {
      expectTypeOf(port).toEqualTypeOf<number>();
      calls++;
      if (port === 9000 && database !== undefined && noCache)
        throw new Error("Conflicting database options");
    },
  });
  const result = await safeParse(cli, [
    "--database=x",
    "--no-cache",
    "--port=9000",
  ]);
  if (result.success) throw new Error("unexpected success");
  expect(result.error.issues).toEqual([
    {
      code: "validation",
      severity: "error",
      message: "Conflicting database options",
      path: [],
    },
  ]);
  await safeParse(cli, ["--database=x"]);
  expect(calls).toBe(1);
});

test("each selected command sees the canonical path relative to itself", async () => {
  const paths: string[] = [];
  const cli = command({
    validate: flag(),
    inspect: command({
      check: command({
        ...meta({ alias: "c" }),
        quiet: flag(),
        [validate](values) {
          paths.push(String(values.quiet));
        },
      }),
      [validate](values) {
        const path: "check" = values.command;
        paths.push(path);
      },
    }),
    other: command({
      [validate]() {
        throw new Error("unselected");
      },
    }),
    [validate](values) {
      if (values.command === "inspect check" && values.quiet)
        paths.push(values.command);
    },
  });
  expect((await parse(cli, ["inspect", "c", "--quiet"])).data).toEqual({
    command: "inspect check",
    quiet: true,
    validate: false,
  });
  expect(paths).toEqual(["inspect check", "check", "true"]);
});
