import assert from "node:assert/strict";
import { gzipSync } from "node:zlib";
import { build } from "esbuild";

for (const [specifier, budgets] of Object.entries({
  "@argix/describe": { "*": 5578, command: 3634 },
  "@argix/parse": { "*": 9187, parse: 8886 },
  "@argix/runner": { "*": 14382, diagnostic: 1582 },
  "@argix/terminal": { "*": 7781, red: 431 },
  "@argix/terminal/memory": { "*": 6904 },
  "@argix/terminal/node": { "*": 7413 },
  "@argix/terminal/bun": { "*": 7413 },
  "@argix/terminal/deno": { "*": 7412 },
})) {
  for (const [name, budget] of Object.entries({ unused: 0, ...budgets })) {
    const contents =
      name === "unused"
        ? `import '${specifier}'`
        : `export ${name === "*" ? "*" : `{ ${name} }`} from '${specifier}'`;
    const { outputFiles } = await build({
      stdin: { contents, resolveDir: process.cwd() },
      bundle: true,
      minify: true,
      write: false,
      format: "esm",
      target: "es2022",
      platform: "node",
      legalComments: "none",
      logLevel: "silent",
    });
    const output = outputFiles[0].contents;
    if (name === "unused") {
      assert.equal(output.length, 0, `Unused ${specifier} retained code`);
      continue;
    }
    assert.ok(output.length, `Missing ${specifier} ${name}`);
    const size = gzipSync(output, { level: 9 }).length;
    assert.ok(
      size <= budget,
      `${specifier} ${name}: ${size} gzip bytes exceeds ${budget}`,
    );
  }
}
