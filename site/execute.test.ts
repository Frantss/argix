import { expect, test } from "vite-plus/test";
import { declaration } from "./describe";
import { examples } from "./examples";
import { execute } from "./execute";

test("each sample command matches its declaration", async () => {
  expect(
    await Promise.all(
      examples.map(
        async ([, , code, input]) =>
          (await execute(declaration(code), input)).values,
      ),
    ),
  ).toEqual([
    { port: "8080", open: true },
    { source: "my file", target: "backup" },
    { color: false, quiet: true },
    { include: ["src", "lib"] },
    { verbose: 3 },
    { url: "./demo", command: "clone" },
    { region: "eu" },
    { program: "node", args: ["-v"] },
    { shout: true },
  ]);
});

test("command errors identify missing and unknown inputs", async () => {
  const serve = declaration(examples[0][2]);
  expect((await execute(serve, "serve -p")).stderr).toContain(
    "requires a value",
  );
  expect((await execute(serve, "serve --wrong")).stderr).toContain(
    "Unknown option",
  );
  await expect(execute(serve, 'serve -p "123')).rejects.toThrow("quoted");
  expect(
    (await execute(declaration(examples[1][2]), "copy file")).stderr,
  ).toContain("target");
});

test("nested help uses the selected command", async () => {
  expect(
    (await execute(declaration(examples[5][2]), "repo clone --help")).stdout,
  ).toContain("repo clone [options]");
});

test("edited options use their new names", async () => {
  const cli = declaration("command({serverPort:option(string())})");
  expect((await execute(cli, "cli --server-port=80")).values).toEqual({
    serverPort: "80",
  });
});
