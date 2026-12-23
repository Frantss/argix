import { describe, expect, test } from "vite-plus/test";
import {
  argument,
  command,
  count,
  flag,
  help,
  lazy,
  meta,
  option,
  parser,
  rest,
  version,
} from "@argix/describe";
import * as v from "valibot";
import { parse, parseRequest, safeParse, UsageError } from "../src/index.js";

const port = v.pipe(v.string(), v.toNumber(), v.integer());

function aegeus(policy: Parameters<typeof parser>[0] = {}) {
  return command({
    ...meta({ name: "aegeus", defaultCommand: "analyze" }),
    ...parser({ optionPlacement: "anywhere", ...policy }),
    verbose: count({ alias: "v" }),
    analyze: command({
      path: argument(v.optional(v.string(), ".")),
      ref: option(v.optional(v.string(), "HEAD")),
    }),
    serve: command({
      port: option(v.optional(port, "7272"), { alias: "p" }),
      watch: flag({ negatable: true, default: true }),
    }),
    inspect: command({
      ...meta({ alias: "i" }),
      hotspots: command({
        limit: option(v.optional(v.string(), "10")),
        files: rest(),
      }),
      redundancy: command({ by: option(v.optional(v.string(), "line")) }),
    }),
  });
}

describe("optionPlacement anywhere", () => {
  test("binds command-local options and values before the command", async () => {
    const cli = aegeus();
    expect((await parse(cli, ["--port", "8080", "serve"])).data).toMatchObject({
      command: "serve",
      port: 8080,
    });
    expect(
      (await parse(cli, ["--limit", "5", "inspect", "hotspots"])).data,
    ).toMatchObject({ command: "inspect hotspots", limit: "5" });
    expect(
      (await parse(cli, ["inspect", "--by", "file", "redundancy"])).data,
    ).toMatchObject({ command: "inspect redundancy", by: "file" });
    expect(
      (await parse(cli, ["--limit=5", "i", "--nope", "hotspots"])).data,
    ).toMatchObject({ command: "inspect hotspots", limit: "5" });
  });

  test("keeps aliases, groups, repeated options and ancestor options", async () => {
    const cli = aegeus();
    expect(
      (await parse(cli, ["-p", "1", "serve", "-p", "2"])).data,
    ).toMatchObject({ port: 2 });
    expect((await parse(cli, ["-vp", "9", "serve", "-v"])).data).toMatchObject({
      port: 9,
      verbose: 2,
    });
    expect(
      (await parse(cli, ["--no-watch", "-p9", "serve"])).data,
    ).toMatchObject({
      watch: false,
      port: 9,
    });
  });

  test("keeps -- and the canonical path", async () => {
    const cli = aegeus();
    expect(
      (
        await parse(cli, [
          "--limit",
          "5",
          "i",
          "hotspots",
          "--",
          "--limit",
          "x",
        ])
      ).data,
    ).toMatchObject({ limit: "5", files: ["--limit", "x"] });
    expect(
      await parseRequest(cli, ["--limit", "5", "i", "hotspots", "--help"]),
    ).toEqual({ kind: "help", path: ["inspect", "hotspots"] });
    expect(await parseRequest(cli, ["--port", "1", "--help"])).toEqual({
      kind: "help",
      path: [],
    });
  });

  test("the default command still owns its own options", async () => {
    const cli = aegeus();
    expect((await parse(cli, ["--ref", "main", "src"])).data).toMatchObject({
      command: "analyze",
      ref: "main",
      path: "src",
    });
  });

  test("a default command does not capture explicit commands after shared local options", async () => {
    const cli = command({
      ...meta({ defaultCommand: "analyze" }),
      ...parser({ optionPlacement: "anywhere", unknownOptions: "reject" }),
      analyze: command({ output: option(v.string()) }),
      report: command({ output: option(v.string()) }),
    });
    expect((await parse(cli, ["--output", "analyze", "report"])).data).toEqual({
      command: "report",
      output: "analyze",
    });
    expect((await parse(cli, ["--output", "report"])).data).toEqual({
      command: "analyze",
      output: "report",
    });
  });
  test("misplaced options are ignored or rejected by policy", async () => {
    const cli = aegeus();
    expect(
      (await parse(cli, ["--by", "file", "inspect", "hotspots"])).data,
    ).toMatchObject({ command: "inspect hotspots", limit: "10" });
    const strict = aegeus({ unknownOptions: "reject" });
    const result = await safeParse(strict, [
      "--by",
      "file",
      "inspect",
      "hotspots",
    ]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0]?.code).toBe("unknown-option");
      expect(result.error.message).toContain("'--by'");
    }
    await expect(
      parse(strict, ["inspect", "hotspots", "--by", "file"]),
    ).rejects.toThrow("Unknown option '--by'");
  });

  test("never loads lazy commands to find option owners", async () => {
    let loads = 0;
    const cli = command({
      ...parser({ optionPlacement: "anywhere", unknownOptions: "reject" }),
      serve: lazy(async () => {
        loads++;
        return command({ port: option(v.optional(v.string(), "1")) });
      }),
    });
    await expect(parse(cli, ["--port", "8080", "serve"])).rejects.toThrow(
      "Unknown command '8080'",
    );
    expect(loads).toBe(0);
    expect((await parse(cli, ["--port=8080", "serve"])).data).toMatchObject({
      port: "8080",
    });
    expect(loads).toBe(1);
  });
});

describe("optionPlacement scoped", () => {
  test("rejects misplaced switches in strict mode and names the owner", async () => {
    const cli = aegeus({ optionPlacement: "scoped", unknownOptions: "reject" });
    await expect(parse(cli, ["--port", "8080", "serve"])).rejects.toThrow(
      "belongs to 'serve'",
    );
    expect((await parse(cli, ["serve", "--port", "8080"])).data).toMatchObject({
      port: 8080,
    });
  });
});

describe("unknownOptions reject", () => {
  const cli = aegeus({ optionPlacement: "scoped", unknownOptions: "reject" });

  test("reports unknown spellings", async () => {
    const result = await safeParse(cli, ["serve", "--prot", "1"]);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error).toBeInstanceOf(UsageError);
      expect(result.error.issues[0]).toMatchObject({
        code: "unknown-option",
        message: "Unknown option '--prot'",
      });
    }
    await expect(parse(cli, ["--nope", "serve"])).rejects.toThrow(
      "Unknown option '--nope'",
    );
    await expect(parse(cli, ["serve", "-z"])).rejects.toThrow("'-z'");
  });

  test("accepts known options, negative numbers and values after --", async () => {
    expect((await parse(cli, ["serve", "--no-watch"])).data).toMatchObject({
      watch: false,
    });
    expect((await parse(cli, ["serve", "-p", "-5"])).data).toMatchObject({
      port: -5,
    });
    expect(
      (await parse(cli, ["inspect", "hotspots", "--", "--nope"])).data,
    ).toMatchObject({ files: ["--nope"] });
  });
});

describe("optionValues next", () => {
  const strictValues = command({
    ...parser({ optionValues: "next" }),
    ref: option(v.optional(v.string(), "HEAD")),
    quiet: flag({ alias: "q" }),
  });
  const safe = command({
    ref: option(v.optional(v.string(), "HEAD")),
    quiet: flag({ alias: "q" }),
  });

  test("takes the next token even when it looks like an option", async () => {
    expect((await parse(strictValues, ["--ref", "-odd"])).data.ref).toBe(
      "-odd",
    );
    expect((await parse(strictValues, ["--ref", "-q"])).data).toMatchObject({
      ref: "-q",
      quiet: false,
    });
    expect((await parse(strictValues, ["--ref", "--"])).data.ref).toBe("--");
    await expect(parse(strictValues, ["--ref"])).rejects.toThrow(
      "requires a value",
    );
  });

  test("safe values keep rejecting option-like tokens", async () => {
    await expect(parse(safe, ["--ref", "-odd"])).rejects.toThrow(
      "requires a value",
    );
  });

  test("consumed values are not requests", async () => {
    const cli = command({
      ...parser({ optionValues: "next" }),
      ref: option(v.string()),
    });
    expect(await parseRequest(cli, ["--ref", "--help"])).toMatchObject({
      kind: "data",
      data: { ref: "--help" },
    });
  });

  test("applies to options that are bound after the command", async () => {
    const cli = command({
      ...parser({ optionValues: "next", optionPlacement: "anywhere" }),
      serve: command({ ref: option(v.optional(v.string(), "HEAD")) }),
    });
    expect((await parse(cli, ["--ref", "-odd", "serve"])).data).toMatchObject({
      ref: "-odd",
    });
  });
});

describe("builtin spellings", () => {
  test("configures aliases and disables help", async () => {
    const cli = command({
      ...help({ alias: ["?", "usage"] }),
      ...version("2", { alias: "v" }),
      file: option(v.optional(v.string(), "x"), { alias: "f" }),
    });
    expect(await parseRequest(cli, ["-?"])).toEqual({ kind: "help", path: [] });
    expect(await parseRequest(cli, ["--usage"])).toEqual({
      kind: "help",
      path: [],
    });
    expect(await parseRequest(cli, ["--help"])).toEqual({
      kind: "help",
      path: [],
    });
    expect(await parseRequest(cli, ["-v"])).toEqual({
      kind: "version",
      version: "2",
    });
    expect(await parseRequest(cli, ["-h"])).toMatchObject({ kind: "data" });
    expect(await parseRequest(cli, ["-V"])).toMatchObject({ kind: "data" });
    expect(await parseRequest(cli, ["--file=-?"])).toMatchObject({
      kind: "data",
      data: { file: "-?" },
    });

    const off = command({ ...help(false), ...version("1") });
    expect(await parseRequest(off, ["--help"])).toMatchObject({ kind: "data" });
    expect(await parseRequest(off, ["-h"])).toMatchObject({ kind: "data" });
    expect(await parseRequest(off, ["--version"])).toEqual({
      kind: "version",
      version: "1",
    });
    const strict = command({
      ...help(false),
      ...parser({ unknownOptions: "reject" }),
    });
    await expect(parseRequest(strict, ["--help"])).rejects.toThrow(
      "Unknown option",
    );
  });

  test("declared options still override builtin spellings", async () => {
    const cli = command({
      ...version("1"),
      verbose: count({ alias: "V" }),
      help: flag(),
    });
    expect(await parseRequest(cli, ["-V"])).toMatchObject({
      kind: "data",
      data: { verbose: 1 },
    });
    expect(await parseRequest(cli, ["--help"])).toMatchObject({
      kind: "data",
      data: { help: true },
    });
    expect(await parseRequest(cli, ["--version"])).toEqual({
      kind: "version",
      version: "1",
    });
  });
});
