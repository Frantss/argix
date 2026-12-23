import { expect, test } from "vite-plus/test";
import { declaration, describe } from "./describe";
import {
  findLessons,
  groups,
  lessons,
  original,
  pageFromUrl,
  programName,
  routes,
  samples,
  sourceFor,
  start,
  topics,
} from "./docs";
import { examples } from "./examples";
import { execute, prompts, runPrompt } from "./execute";

test("each lesson links to one example with no website commands", () => {
  for (const item of [start, ...lessons, ...samples]) {
    const path = [...routes].find(([, id]) => id === item.topic)?.[0];
    expect(path).toBeDefined();
    expect(pageFromUrl(new URL(`https://example.org${path}/`))).toBe(
      item.topic,
    );
    expect(sourceFor(item)).toContain("import ");
    if (item.topic === "terminal.select") continue;
    const name = describe(original(item)).name;
    if (!name) throw Error(`No command name for ${item.topic}`);
    for (const command of item.commands)
      expect(programName(command)).toBe(name);
  }
});

test("greet shows the effect of a flag and where it came from", async () => {
  const example = examples.find((item) => describe(item[2]).name === "greet");
  if (!example) throw Error("Missing greet");
  const cli = declaration(example[2]);
  for (const [command, on, source] of [
    ["greet", false, "absent"],
    ["greet --shout", true, "cli"],
    ["greet -s", true, "cli"],
    ["SHOUT=yes greet", true, "env"],
    ["SHOUT=yes greet --no-shout", false, "cli"],
  ] as const) {
    const run = await execute(cli, command);
    expect(run.values).toEqual({ shout: on });
    expect(run.sources).toEqual({ shout: source });
    expect(run.stdout).toBe(on ? "HELLO, ADA!" : "Hello, Ada!");
  }
  expect((await execute(cli, "greet --shout=false")).code).toBe(2);
  expect((await execute(cli, "greet --help")).stdout).toContain("shout");
});
test("links open a topic without running the CLI", () => {
  for (const lesson of lessons) {
    const path =
      lesson.topic === "precedence"
        ? "guides/precedence"
        : lesson.topic.replace(".", "/#");
    expect(pageFromUrl(new URL(`https://example.org/docs/${path}`))).toBe(
      lesson.topic,
    );
  }
  expect(pageFromUrl(new URL("https://example.org/docs/describe/flag/"))).toBe(
    "describe.flag",
  );
  expect(findLessons("validation").map((item) => item.topic)).toContain(
    "parse.safeParse",
  );
});

test("terminal selection formats the same address in two ways", async () => {
  const text = await runPrompt("format", 0);
  const server = JSON.parse(await runPrompt("format", 1));
  expect(text).toBe("localhost:8080");
  expect(text).toBe(`${server.host}:${server.port}`);
});

test("runner distinguishes successful execution, help and rejected input", async () => {
  const lesson = lessons.find((item) => item.topic === "runner.run");
  if (!lesson) throw Error("Missing runner lesson");
  const cli = declaration(original(lesson));
  const results = await Promise.all(
    lesson.commands.map((cmd) => execute(cli, cmd)),
  );
  expect(results.map(({ executed, code }) => [executed, code])).toEqual([
    [true, 0],
    [false, 0],
    [false, 2],
  ]);
  expect(results[1].stdout).toContain("Usage");
  expect(results[2].stderr).toContain("Unknown option");
});

test("every example offers two successful runs with different results", async () => {
  for (const item of samples) {
    const cli = declaration(original(item));
    const results = await Promise.all(
      item.commands.map((cmd) => execute(cli, cmd)),
    );
    const output = results
      .filter((result) => result.executed)
      .map((result) => result.stdout);
    expect(new Set(output).size).toBeGreaterThan(1);
    for (const result of results)
      expect(result.stdout || result.stderr).toBeTruthy();
  }
});

test("each topic links to three distinct runnable examples", async () => {
  for (const [topic, group] of groups) {
    expect(group).toHaveLength(3);
    const sources = new Set<string>();
    for (const { id } of group) {
      const item = topics.get(id);
      if (!item) throw Error(id);
      expect(item.topic).toBe(topic);
      const path = [...routes].find(([, value]) => value === id)?.[0];
      expect(pageFromUrl(new URL(`https://example.org${path}/`))).toBe(id);
      sources.add(sourceFor(item));
      if (item.prompt) {
        const results = await Promise.all(
          prompts[item.prompt].options.map((_, i) =>
            runPrompt(item.prompt ?? "format", i),
          ),
        );
        expect(new Set(results).size).toBe(results.length);
        continue;
      }
      const cli = declaration(original(item));
      const results = await Promise.all(
        item.commands.map((input) => execute(cli, input)),
      );
      expect(results[0].code).toBe(topic === "parse.safeParse" ? 2 : 0);
      expect(results.some((result) => result.executed)).toBe(true);
      for (const result of results)
        expect(result.stdout || result.stderr).toBeTruthy();
    }
    expect(sources.size).toBe(3);
  }
});
