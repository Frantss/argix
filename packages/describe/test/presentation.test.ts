import { describe, expect, test } from "vite-plus/test";
import * as v from "valibot";
import { argument, command, flag, inspect, option } from "../src/index.js";

describe("presentation annotations", () => {
  test("exposes documentation annotations on arguments and options", () => {
    const cli = command({
      input: argument(v.string(), {
        required: false,
        defaultDescription: "the current directory",
      }),
      output: option(v.string(), {
        required: true,
        defaultDescription: "stdout",
      }),
      verbose: flag(),
    });

    const info = inspect(cli);
    expect(info.arguments[0]).toMatchObject({
      required: false,
      defaultDescription: "the current directory",
    });
    expect(info.options[0]).toMatchObject({
      required: true,
      defaultDescription: "stdout",
    });
    expect(info.options[1]).not.toHaveProperty("required");
    expect(info.options[1]).not.toHaveProperty("defaultDescription");
  });

  test("reports absent annotations as undefined", () => {
    const info = inspect(command({ input: argument(v.string()) }));
    expect(info.arguments[0]?.required).toBeUndefined();
    expect(info.arguments[0]?.defaultDescription).toBeUndefined();
  });
});
