import { expect, expectTypeOf, test } from "vite-plus/test";
import { command, type InferOutput, option } from "@argix/describe";
import type { StandardSchemaV1 } from "@standard-schema/spec";
import * as v from "valibot";
import { type CommandSchema, schema } from "../src/index.js";

test("Standard Schema adapter accepts argv and returns the inferred command", async () => {
  const cli = command({
    serve: command({
      port: option(v.pipe(v.string(), v.toNumber()), { env: "PORT" }),
    }),
  });
  const spec = schema(cli, { env: { PORT: "9000" } });
  expectTypeOf(spec).toEqualTypeOf<CommandSchema<InferOutput<typeof cli>>>();
  expectTypeOf<StandardSchemaV1.InferInput<typeof spec>>().toEqualTypeOf<
    readonly string[]
  >();
  expectTypeOf<StandardSchemaV1.InferOutput<typeof spec>>().toEqualTypeOf<
    InferOutput<typeof cli>
  >();
  const standard = spec["~standard"];
  expect(standard.version).toBe(1);
  expect(standard.vendor).toBe("argix");
  expect(await standard.validate(["serve"])).toEqual({
    value: { command: "serve", port: 9000 },
  });
  const invalid = await standard.validate(["serve", "--port", "bad"]);
  expect(invalid.issues?.[0]?.path).toEqual(["port"]);
  const sparse: string[] = [];
  sparse.length = 1;
  for (const value of [null, "serve", [1], sparse])
    expect((await standard.validate(value)).issues).toHaveLength(1);
});
