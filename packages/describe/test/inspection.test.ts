import { describe, expect, test } from "vite-plus/test";
import * as v from "valibot";
import {
  argument,
  command,
  flag,
  inspect,
  meta,
  option,
} from "../src/index.js";

describe("inspection", () => {
  test("uses normalized names as default argument and option metavars", () => {
    const cli = command({
      inputFile: argument(v.string()),
      outputPath: option(v.string()),
    });
    const info = inspect(cli);
    expect(info.arguments[0]).toMatchObject({
      name: "input-file",
      metavar: "INPUT-FILE",
    });
    expect(info.options[0]).toMatchObject({
      name: "output-path",
      metavar: "OUTPUT-PATH",
    });
  });

  test("keeps extension symbols declared through meta", () => {
    const source = Symbol("source");
    const cli = command({
      ...meta({ name: "tool", [source]: "fixture" }),
      [Symbol.for("plugin")]: true,
    });
    expect(inspect(cli).extensions[source]).toBe("fixture");
    expect(Object.getOwnPropertySymbols(inspect(cli).extensions)).toContain(
      source,
    );
  });

  test("describes the Aegeus analyze and nested inspect coupling shape", () => {
    const cli = command({
      ...meta({ name: "aegeus", defaultCommand: "analyze" }),
      analyze: command({
        include: option(v.array(v.string()), { multiple: true }),
        cache: flag({ negatable: true, default: true }),
        ref: option(v.string()),
      }),
      inspect: command({
        coupling: command({
          file: argument(v.string(), { metavar: "REPO-RELATIVE-FILE" }),
          repo: argument(v.optional(v.string())),
        }),
      }),
    });
    const info = inspect(cli);
    expect(info.defaultCommand).toBe("analyze");
    expect(info.commands.map((item) => item.name)).toEqual([
      "analyze",
      "inspect",
    ]);
    const analyze = info.commands[0];
    expect(analyze?.kind).toBe("command");
    if (analyze?.kind !== "command") throw new Error("missing analyze");
    expect(analyze.options.map((item) => item.name)).toEqual([
      "include",
      "cache",
      "ref",
    ]);
    expect(analyze.options[0]).toMatchObject({
      kind: "option",
      multiple: true,
      metavar: "INCLUDE",
    });
    expect(analyze.options[1]).toMatchObject({
      kind: "flag",
      negatable: true,
      default: true,
    });
    expect(analyze.options[2]).toMatchObject({ kind: "option", name: "ref" });
    const inspectCommand = info.commands[1];
    expect(inspectCommand?.kind).toBe("command");
    if (inspectCommand?.kind !== "command")
      throw new Error("missing inspect command");
    const coupling = inspectCommand.commands[0];
    expect(coupling?.kind).toBe("command");
    if (coupling?.kind !== "command") throw new Error("missing coupling");
    expect(coupling.arguments.map((item) => [item.name, item.metavar])).toEqual(
      [
        ["file", "REPO-RELATIVE-FILE"],
        ["repo", "REPO"],
      ],
    );
  });
});
