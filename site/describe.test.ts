import { expect, test } from "vite-plus/test";
import { describe, snippet } from "./describe";
import { examples } from "./examples";

for (const [name, , source] of examples) {
  test(name, () => {
    expect(describe(source).name).toBeTruthy();
    expect(snippet(source)).toContain('from "@argix/describe"');
  });
}

test("edits use Argix naming and alias rules", () => {
  const info = describe('command({ dryRun: flag({ alias: "d" }) })');
  expect(info.options[0]).toMatchObject({ name: "dry-run", aliases: ["d"] });
});

test("only declaration expressions can run", () => {
  for (const input of [
    "",
    "alert()",
    "command({}); command({})",
    "command({ ...window })",
  ]) {
    expect(() => describe(input)).toThrow();
  }
});
