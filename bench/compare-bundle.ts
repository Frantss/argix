import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { brotliCompressSync, gzipSync } from "node:zlib";

const BENCH_DIR = resolve(import.meta.dir);
const ROOT_DIR = resolve(BENCH_DIR, "..");
const PACKAGES_DIR = join(ROOT_DIR, "packages");

interface Target {
  readonly name: string;
  readonly category: "CLI Parser" | "Terminal / Prompts" | "Full CLI + UI";
  readonly code: string;
  readonly pkgName?: string;
}

function installedVersion(pkgName: string): string {
  const pkgPath = join(BENCH_DIR, "node_modules", pkgName, "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
  return pkg.version;
}

const targets: readonly Target[] = [
  {
    name: "@argix/describe + @argix/parse",
    category: "CLI Parser",
    code: [
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "describe/dist/index.js"))};`,
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "parse/dist/index.js"))};`,
    ].join("\n"),
  },
  {
    name: "arg",
    pkgName: "arg",
    category: "CLI Parser",
    code: `export { default } from "arg";\nexport * from "arg";\n`,
  },
  {
    name: "citty",
    pkgName: "citty",
    category: "CLI Parser",
    code: `export * from "citty";\n`,
  },
  {
    name: "cac",
    pkgName: "cac",
    category: "CLI Parser",
    code: `export * from "cac";\n`,
  },
  {
    name: "commander",
    pkgName: "commander",
    category: "CLI Parser",
    code: `export * from "commander";\n`,
  },
  {
    name: "cleye",
    pkgName: "cleye",
    category: "CLI Parser",
    code: `export * from "cleye";\n`,
  },
  {
    name: "yargs",
    pkgName: "yargs",
    category: "CLI Parser",
    code: `export { default } from "yargs";\nexport * from "yargs/helpers";\n`,
  },
  {
    name: "@argix/terminal (+ /node)",
    category: "Terminal / Prompts",
    code: [
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "terminal/dist/index.js"))};`,
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "terminal/dist/node.js"))};`,
    ].join("\n"),
  },
  {
    name: "@clack/prompts",
    pkgName: "@clack/prompts",
    category: "Terminal / Prompts",
    code: `export * from "@clack/prompts";\n`,
  },
  {
    name: "@argix/* (all 4 packages)",
    category: "Full CLI + UI",
    code: [
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "describe/dist/index.js"))};`,
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "parse/dist/index.js"))};`,
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "terminal/dist/index.js"))};`,
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "terminal/dist/node.js"))};`,
      `export * from ${JSON.stringify(join(PACKAGES_DIR, "runner/dist/index.js"))};`,
    ].join("\n"),
  },
];

interface BundleResult {
  readonly name: string;
  readonly category: string;
  readonly minifiedBytes: number;
  readonly gzipBytes: number;
  readonly brotliBytes: number;
}

const fmt = (bytes: number): string => `${(bytes / 1024).toFixed(2)} KB`;

const tempDir = mkdtempSync(join(BENCH_DIR, ".tmp-bundle-"));
const results: BundleResult[] = [];

try {
  for (const target of targets) {
    const label = target.pkgName
      ? `${target.name}@${installedVersion(target.pkgName)}`
      : target.name;
    const entryPath = join(
      tempDir,
      `entry_${target.name.replace(/[^a-z0-9]/gi, "_")}.ts`,
    );
    writeFileSync(entryPath, target.code);

    const built = await Bun.build({
      entrypoints: [entryPath],
      target: "node",
      format: "esm",
      minify: true,
      packages: "bundle",
      root: BENCH_DIR,
    });

    if (!built.success) {
      throw new Error(
        `Failed to bundle ${label}: ${built.logs.map((l) => l.message).join("; ")}`,
      );
    }

    const output = built.outputs[0];
    if (output === undefined) {
      throw new Error(`No bundle output produced for ${label}`);
    }
    const bytes = Buffer.from(await output.arrayBuffer());
    results.push({
      name: label,
      category: target.category,
      minifiedBytes: bytes.length,
      gzipBytes: gzipSync(bytes, { level: 9 }).length,
      brotliBytes: brotliCompressSync(bytes).length,
    });
  }
} finally {
  rmSync(tempDir, { recursive: true, force: true });
}

if (process.argv.includes("--json")) {
  console.log(JSON.stringify(results, null, 2));
} else {
  console.log(
    "\nBundle Size Comparison (ESM, target=node, minified, all runtime deps bundled)\n",
  );
  console.log(
    "Library".padEnd(34),
    "Category".padEnd(20),
    "Minified".padStart(10),
    "Min+Gzip".padStart(10),
    "Min+Brotli".padStart(11),
  );
  console.log("-".repeat(90));
  for (const r of results) {
    console.log(
      r.name.padEnd(34),
      r.category.padEnd(20),
      fmt(r.minifiedBytes).padStart(10),
      fmt(r.gzipBytes).padStart(10),
      fmt(r.brotliBytes).padStart(11),
    );
  }
}
