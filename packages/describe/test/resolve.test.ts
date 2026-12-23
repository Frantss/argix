import { describe, expect, test } from "vite-plus/test";
import * as v from "valibot";
import {
  command,
  inspect,
  lazy,
  meta,
  option,
  parser,
  resolveCommand,
} from "../src/index.js";

describe("resolveCommand", () => {
  test("resolves lazily with canonical metadata and inherited parser policy", async () => {
    let calls = 0;
    const cli = command({
      ...parser({ shortGroups: false, duplicates: "reject" }),
      child: lazy(
        async () => {
          calls++;
          return command({
            ...meta({ name: "canonical", alias: ["c"], description: "loaded" }),
            grand: command({ value: option(v.string()) }),
          });
        },
        { description: "placeholder", hidden: true, alias: "go" },
      ),
    });
    const entry = inspect(cli).commands[0];
    expect(entry?.kind).toBe("lazy");
    if (entry?.kind !== "lazy") throw new Error("missing lazy command");
    expect(calls).toBe(0);
    const first = resolveCommand(entry);
    const second = resolveCommand(entry);
    expect(first).toBe(second);
    const info = await first;
    expect(calls).toBe(1);
    expect(info).toMatchObject({
      key: "child",
      name: "child",
      aliases: ["go"],
      description: "placeholder",
      hidden: true,
      parser: { shortGroups: false, duplicates: "reject" },
    });
    const grand = info.commands[0];
    expect(grand?.kind).toBe("command");
    if (grand?.kind !== "command") throw new Error("missing nested command");
    expect(grand.parser).toMatchObject({
      shortGroups: false,
      duplicates: "reject",
    });
  });

  test("retries a failed loader", async () => {
    let calls = 0;
    const cli = command({
      child: lazy(async () => {
        calls++;
        if (calls === 1) throw new Error("temporary");
        return command({ value: option(v.string()) });
      }),
    });
    const entry = inspect(cli).commands[0];
    if (entry?.kind !== "lazy") throw new Error("missing lazy command");
    await expect(resolveCommand(entry)).rejects.toThrow("temporary");
    expect((await resolveCommand(entry)).commands).toHaveLength(0);
    expect(calls).toBe(2);
  });
});
