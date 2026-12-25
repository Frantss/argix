import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const packages = readdirSync("packages")
  .map((folder) => {
    const path = `./packages/${folder}`;
    const manifest = JSON.parse(readFileSync(`${path}/package.json`, "utf8"));
    return { path, manifest };
  })
  .filter(({ manifest }) => !manifest.private);

const root = mkdtempSync(join(tmpdir(), "argix-jsr-"));
function run(...args) {
  execFileSync("deno", args, {
    cwd: root,
    stdio: "inherit",
  });
}
function config(folder, value) {
  writeFileSync(
    join(root, folder, "deno.json"),
    JSON.stringify(value, null, 2) + "\n",
  );
}

try {
  const imports = {};
  for (const { path, manifest } of packages) {
    const { name, version, license, dependencies, peerDependencies } = manifest;
    assert.equal(license, "MIT");
    const directory = `${path}/src`;
    mkdirSync(join(root, directory), { recursive: true });
    copyFileSync("LICENSE", join(root, path, "LICENSE"));
    for (const file of readdirSync(directory)) {
      if (!file.endsWith(".ts")) continue;
      const source = `${directory}/${file}`;
      copyFileSync(source, join(root, source));
      imports[source.replace(/\.ts$/, ".js")] = source;
    }
    const exports = {};
    for (const [key, target] of Object.entries(manifest.exports)) {
      assert.match(target.import, /^\.\/dist\/[^/]+\.js$/);
      exports[key] = target.import
        .replace("./dist/", "./src/")
        .replace(/\.js$/, ".ts");
    }
    const specifiers = {};
    for (const [dep, range] of Object.entries(dependencies ?? {})) {
      specifiers[dep] = `npm:${dep}@${range}`;
    }
    for (const [peer, range] of Object.entries(peerDependencies ?? {})) {
      assert.equal(range, "workspace:^");
      const sibling = packages.find((p) => p.manifest.name === peer);
      assert.ok(sibling, `Missing workspace peer: ${peer}`);
      specifiers[peer] = `jsr:${peer}@^${sibling.manifest.version}`;
    }
    config(path, {
      name,
      version,
      license,
      exports,
      imports: specifiers,
      publish: { include: ["src/*.ts", "LICENSE"] },
    });
  }
  config(".", { workspace: packages.map((p) => p.path), imports });
  run("publish", "--dry-run", "--no-lock");
  for (const file of ["cli.ts", "app.mts"]) {
    copyFileSync(`tests/consumer/${file}`, join(root, file));
    run("run", "--check", "--no-lock", file, "--print");
  }
} finally {
  rmSync(root, { recursive: true, force: true });
}
