import { expect, test } from "vite-plus/test";
import { terminal } from "../src/memory.js";
import { text } from "../src/text.js";

const options = [
  { value: "a", label: "Alpha" },
  { value: "b", label: "Beta" },
];

async function capture(
  keys: string[],
  run: (t: ReturnType<typeof terminal>) => Promise<unknown>,
  unicode = true,
) {
  const t = terminal({ keys, unicode, colors: false });
  await run(t);
  return t.stderr.text;
}

test("standalone input uses diamond markers and pointer", async () => {
  const out = await capture(["h", "i", "\r"], (t) => t.input(text("Name")));
  expect(out).toContain("◆  Name");
  expect(out).toContain("❯ hi");
  expect(out).toContain("◇  Name  hi");
});

test("standalone select uses radio without pointer", async () => {
  const out = await capture(["\u001b[B", "\r"], (t) =>
    t.select(text("Pick"), { options }),
  );
  expect(out).toContain("● Alpha");
  expect(out).toContain("○ Beta");
  expect(out).not.toContain("❯ Alpha");
  expect(out).toContain("◇  Pick  Beta");
});

test("confirm uses radio states", async () => {
  const out = await capture(["n", "\r"], (t) => t.confirm(text("Sure")));
  expect(out).toContain("○ Yes   ● No");
  expect(out).toContain("◇  Sure  No");
});

test("multiselect uses cursor and checkboxes", async () => {
  const out = await capture([" ", "\r"], (t) =>
    t.multiselect(text("Many"), { options }),
  );
  expect(out).toContain("[space] toggle  [a] all  [n] none  [i] invert");
  expect(out).toContain("❯ ■ Alpha");
  expect(out).toContain("  □ Beta\r\n[space] toggle");
  expect(out).toContain("◇  Many  Alpha");
});

test("password masks input and summary", async () => {
  const out = await capture(["s", "e", "c", "\r"], (t) =>
    t.password(text("Secret")),
  );
  expect(out).toContain("•••");
  expect(out).not.toContain("sec");
  expect(out).toContain("◇  Secret  ••••");
});

test("grouped prompts prefix remaining lines with the rail", async () => {
  const out = await capture(["x", "\r"], async (t) => {
    await t.group(async (g) => {
      await g.input(text("Name"));
    });
  });
  expect(out.startsWith("◆  Name\r\n│  ❯")).toBe(true);
  expect(out).not.toContain("│  ◇");
  expect(out).toContain("│  ❯ x");
  expect(out).toContain("│  ❯ x\r\n│  [enter] submit");
  expect(out).toContain("◇  Name  x");
});

test("ascii mode keeps ascii indicators", async () => {
  const out = await capture(
    [" ", "\r"],
    (t) => t.multiselect(text("Many"), { options }),
    false,
  );
  expect(out).toContain("> [x] Alpha");
  expect(out).toContain("[ ] Beta");
  expect(out).toContain("ok  Many  Alpha");
  expect(out).not.toMatch(/[◆◇❯■□●○]/);
});

test("keycaps use subtle truecolor surfaces and brackets on other terminals", async () => {
  const term = terminal({ keys: ["\r"], env: { COLORTERM: "truecolor" } });
  await term.multiselect("Targets", { options });
  expect(term.stderr.text).toContain(
    "38;2;206;202;192;48;2;34;36;32m space \x1b[0m",
  );
  expect(term.stderr.text).toContain("32m a \x1b[0m");
  expect(
    term.stderr.text
      .split("\r\n")
      .some((line) => line.includes("space") && line.includes("esc")),
  ).toBe(true);
  const light = terminal({
    keys: ["\r"],
    env: { COLORTERM: "24bit", COLORFGBG: "0;15" },
  });
  await light.input("Name");
  expect(light.stderr.text).toContain(
    "38;2;87;87;80;48;2;239;237;229m enter \x1b[0m",
  );
  const basic = terminal({ keys: ["\r"] });
  await basic.input("Name");
  expect(basic.stderr.text).toContain("[enter]");
  const plain = terminal({ keys: ["\r"], env: { NO_COLOR: "1" }, columns: 26 });
  await plain.group((g) =>
    g.multiselect("Targets", { options, searchable: true }),
  );
  for (const hint of [
    "[space] toggle",
    "[ctrl+a] all",
    "[ctrl+n] none",
    "[ctrl+r] invert",
    "[enter] submit",
    "[esc] cancel",
  ]) {
    expect(plain.stderr.text).toContain(hint);
  }
  expect(plain.stderr.text).not.toContain("\x1b[7m");
});
