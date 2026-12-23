import { expect, test } from "vite-plus/test";
import { complete } from "./complete";
import { describe } from "./describe";
import { examples } from "./examples";

const infos = examples.map(([, , code]) => describe(code));
const names = infos.map((info) => String(info.name));
const suggest = (value: string) => complete(value, names, (i) => infos[i]);

test("only CLI names and options are suggested", () => {
  expect(suggest("docs ")).toEqual([]);
  expect(suggest("greet --sh")).toEqual(["--shout"]);
  expect(suggest("se")).toEqual(["serve"]);
  expect(suggest("edit re")).toEqual([]);
  expect(suggest("repo ")).toEqual(["init", "clone", "--help"]);
  expect(suggest("repo clone --")).toEqual(["--help"]);
});
test("aliases, negative flags and repeated options", () => {
  expect(suggest("serve -")).toContain("-p");
  expect(suggest("print --n")).toEqual(["--no-color"]);
  expect(suggest("serve -p 80 --")).toEqual(["--open", "--help"]);
  expect(suggest("build -i src --i")).toEqual(["--include"]);
  expect(suggest("DEPLOY_REGION=eu deploy --r")).toEqual(["--region"]);
});
test("leave values and forwarded arguments alone", () => {
  for (const text of [
    "",
    "serve --port ",
    'copy "a ',
    "exec node -- -",
    "clear ",
  ])
    expect(suggest(text)).toEqual([]);
});
test("suggestions follow the edited declaration", () => {
  const info = describe("command({dryRun:flag(),secret:flag({hidden:true})})");
  expect(complete("cli --", ["cli"], () => info)).toEqual([
    "--dry-run",
    "--help",
  ]);
});
