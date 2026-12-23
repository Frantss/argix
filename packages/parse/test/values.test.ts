import { describe, expect, test } from "vite-plus/test";
import {
  type AnyCommand,
  argument,
  command,
  count,
  flag,
  inspect,
  option,
  rest,
} from "@argix/describe";
import * as v from "valibot";
import { type Binding, resolveValues } from "../src/values.js";

function bindings(cli: AnyCommand): Binding[] {
  const info = inspect(cli);
  return [
    ...info.arguments,
    ...info.options,
    ...(info.rest ? [info.rest] : []),
  ];
}

describe("resolveValues", () => {
  test("selects CLI, env, config and absent values and transforms schema results", async () => {
    const members = bindings(
      command({
        port: option(v.pipe(v.string(), v.transform(Number)), { env: "PORT" }),
        name: argument(v.string()),
        label: option(v.string()),
      }),
    );
    const result = await resolveValues(members, new Map([["port", "42"]]), {
      env: { PORT: "7" },
      config: { port: 9, name: "config", label: "configured" },
    });
    expect(result.data).toEqual({
      port: 42,
      name: "config",
      label: "configured",
    });
    expect(result.sources).toEqual({
      port: "cli",
      name: "config",
      label: "config",
    });
  });

  test("normalizes config arrays and validates absent repeated values", async () => {
    const result = await resolveValues(
      bindings(
        command({
          values: option(v.array(v.string()), { multiple: true }),
          args: argument(v.array(v.string()), { multiple: true }),
        }),
      ),
      new Map(),
      { config: { values: [1, true] } },
    );
    expect(result.data).toEqual({ values: ["1", "true"], args: [] });
    expect(result.sources).toEqual({ values: "config", args: "absent" });
  });

  test("handles flags, counts and rest; ignores inherited and undefined config", async () => {
    const result = await resolveValues(
      bindings(
        command({
          enabled: flag({ env: "ENABLED" }),
          retries: count({ env: "COUNT" }),
          rest: rest(),
          absent: option(v.optional(v.string())),
          inherited: option(v.optional(v.string())),
        }),
      ),
      new Map(),
      {
        env: { ENABLED: " YES ", COUNT: "3" },
        config: Object.assign(Object.create({ inherited: "no" }), {
          rest: ["ignored"],
          absent: undefined,
        }),
      },
    );
    expect(result.data).toEqual({
      enabled: true,
      retries: 3,
      rest: [],
      absent: undefined,
      inherited: undefined,
    });
    expect(result.sources).toEqual({
      enabled: "env",
      retries: "env",
      rest: "absent",
      absent: "absent",
      inherited: "absent",
    });
  });

  test("rejects non-boolean flag config and supports special keys safely", async () => {
    const definition = command({
      ["__proto__"]: option(v.string()),
      constructor: option(v.string()),
      enabled: flag(),
    });
    const info = inspect(definition);
    const config = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(config, "__proto__", {
      value: "safe",
      enumerable: true,
    });
    Reflect.set(config, "constructor", 8);
    Reflect.set(config, "enabled", "true");
    const result = await resolveValues(info.options, new Map(), { config });
    expect(Object.hasOwn(result.data, "__proto__")).toBe(true);
    expect(Reflect.get(result.data, "__proto__")).toBe("safe");
    expect(Reflect.get(result.data, "constructor")).toBe("8");
    expect(result.issues.map((issue) => issue.code)).toEqual([
      "invalid-config",
    ]);
  });

  test("awaits async validation and maps nested issue paths", async () => {
    const asyncSchema = v.pipeAsync(
      v.string(),
      v.transformAsync(async (value) => value.trim()),
      v.minLength(2),
    );
    const result = await resolveValues(
      bindings(
        command({
          title: option(asyncSchema),
          detail: option(v.array(v.pipe(v.string(), v.minLength(2))), {
            multiple: true,
          }),
        }),
      ),
      new Map<string, unknown>([
        ["title", " okay "],
        ["detail", ["x"]],
      ]),
      {},
    );
    expect(result.data.title).toBe("okay");
    expect(result.issues[0]?.path).toEqual(["detail", 0]);
  });
});
