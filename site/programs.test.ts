import { readFile } from "node:fs/promises";
import { expect, test } from "vite-plus/test";
import { terminal } from "@argix/terminal/memory";
import { describe } from "./describe";
import { routes } from "./docs";
import { books, guides } from "./guides";
import { invoke } from "./invoke";
import { history, main } from "./programs/rel";

async function release(
  argv: string[],
  input = history,
  env: Record<string, string> = {},
) {
  const term = terminal({ argv, env });
  const code = await main(term, undefined, input);
  return { code, out: term.stdout.text, err: term.stderr.text };
}
test("release notes honor tags, repeated filters and explicit format", async () => {
  const result = await release(
    [
      "notes",
      "-f",
      "json",
      "--type",
      "feat",
      "--type",
      "fix",
      "--since",
      "v1.1.0",
    ],
    history,
    { REL_FORMAT: "md" },
  );
  expect(result.code).toBe(0);
  const groups = JSON.parse(result.out);
  expect(Object.keys(groups)).toEqual(["feat", "fix"]);
  expect(groups.feat).toContain("add a config file");
  expect((await release(["notes", "--since", "v1.2.0"])).out).not.toContain(
    "add a config file",
  );
  expect((await release(["notes", "--since", "bad"])).code).toBe(2);
  expect((await release(["notes", "--fromat", "json"])).code).toBe(2);
  expect((await release(["notes", "--help"])).out).toContain("--format");
});
test("commit edits change diagnostics and version", async () => {
  const invalid = await release(["check"]);
  expect(invalid.code).toBe(1);
  expect(invalid.err).toContain("update readme");
  expect(
    (
      await release(
        ["check"],
        history.replace("update readme", "docs: update readme"),
      )
    ).code,
  ).toBe(0);
  expect((await release(["bump", "--pre", "alpha"])).out.trim()).toBe(
    "1.3.0-alpha.0",
  );
  expect((await release(["bump"], "v1.2.0\nfix: retry")).out.trim()).toBe(
    "1.2.1",
  );
  expect(
    (await release(["bump"], "v1.2.0\nfeat!: remove API")).out.trim(),
  ).toBe("2.0.0");
});
test("every guide destination has a route", () => {
  const ids = new Set(routes.values());
  for (const guide of Object.values(guides))
    for (const link of guide.links) expect(ids.has(link)).toBe(true);
});
test("cookbook declarations, prompts and handlers run together", async () => {
  for (const key of Object.keys(books) as (keyof typeof books)[]) {
    const file = await readFile(
      new URL(`./programs/${key}.ts`, import.meta.url),
      "utf8",
    );
    const source = file.match(/export const cli = ([\s\S]*?);\n\n/)?.[1];
    if (!source) throw Error(key);
    expect(describe(source).name).toBeTruthy();
    for (const command of books[key].commands) {
      const result = await invoke(key, source, command, history, async () => 1);
      expect(result.stdout || result.stderr).toBeTruthy();
      if (command === "rel notes")
        expect(result.stdout).toContain("add a config file");
      if (command === "scaffold hello")
        expect(JSON.parse(result.stdout).scripts.start).toBe("node index.js");
      if (command === "verify --strict")
        expect(result.stdout).toContain("PASS");
    }
  }
});
