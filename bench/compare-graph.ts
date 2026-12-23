import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { command, flag, meta, option } from "@argix/describe";
import { run } from "@argix/runner";
import {
  bold,
  cyan,
  dim,
  green,
  type Text,
  text,
  yellow,
} from "@argix/terminal";
import { terminal } from "@argix/terminal/bun";
import type { StandardSchemaV1 } from "@standard-schema/spec";

interface BundleResult {
  readonly name: string;
  readonly category: string;
  readonly minifiedBytes: number;
  readonly gzipBytes: number;
  readonly brotliBytes: number;
}

interface PerfResult {
  readonly suite: string;
  readonly lib: string;
  readonly opsPerSec: number;
  readonly avgUs: number;
  readonly note?: string;
}

const optString: StandardSchemaV1<string | undefined, string | undefined> = {
  "~standard": {
    version: 1,
    vendor: "argix-bench",
    validate(value) {
      if (value === undefined || typeof value === "string") return { value };
      return { issues: [{ message: "Expected string" }] };
    },
  },
};

const onlySchema: StandardSchemaV1<
  string | undefined,
  "all" | "bundle" | "perf"
> = {
  "~standard": {
    version: 1,
    vendor: "argix-bench",
    validate(value) {
      const v = value ?? "all";
      if (v === "all" || v === "bundle" || v === "perf") return { value: v };
      return { issues: [{ message: 'Expected "all", "bundle", or "perf"' }] };
    },
  },
};

const widthSchema: StandardSchemaV1<string | undefined, number | undefined> = {
  "~standard": {
    version: 1,
    vendor: "argix-bench",
    validate(value) {
      if (value === undefined) return { value: undefined };
      const n = Number(value);
      if (Number.isInteger(n) && n >= 10 && n <= 120) return { value: n };
      return { issues: [{ message: "Expected integer between 10 and 120" }] };
    },
  },
};

const cli = command({
  ...meta({
    name: "bench:graph",
    description:
      "Render terminal and optional SVG comparison graphs for Argix benchmarks.",
    examples: [
      "bun run bench:graph",
      "bun run bench:graph -- --svg dist/bench-comparison.svg",
      "bun run bench:graph -- --only perf --bar-width 36",
    ],
  }),
  svg: option(optString, {
    alias: "s",
    metavar: "PATH",
    description: "Write a standalone SVG comparison chart to PATH",
  }),
  only: option(onlySchema, {
    alias: "o",
    metavar: "KIND",
    defaultDescription: "all",
    description: "Which benchmarks to render: all, bundle, or perf",
  }),
  barWidth: option(widthSchema, {
    alias: "w",
    metavar: "COLS",
    description: "Maximum bar width in characters (10-120)",
  }),
  noColor: flag({
    description: "Disable ANSI colors in terminal output",
  }),
});

const BENCH_DIR = resolve(import.meta.dir);

function runJsonScript<T>(scriptName: string): T {
  const proc = Bun.spawnSync(
    ["bun", resolve(BENCH_DIR, scriptName), "--json"],
    {
      cwd: resolve(BENCH_DIR, ".."),
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  if (proc.exitCode !== 0) {
    const err = new TextDecoder().decode(proc.stderr).trim();
    throw new Error(`${scriptName} failed (exit ${proc.exitCode}): ${err}`);
  }
  const raw = new TextDecoder().decode(proc.stdout);
  return JSON.parse(raw) as T;
}

function isArgix(name: string): boolean {
  return name.startsWith("@argix/") || name.startsWith("argix");
}

function renderBar(ratio: number, maxWidth: number): string {
  if (ratio <= 0) return "";
  const exact = ratio * maxWidth;
  const full = Math.floor(exact);
  const frac = exact - full;
  let bar = "█".repeat(full);
  if (frac >= 0.5) bar += "▌";
  else if (full === 0) bar = "▏";
  return bar;
}

function fmtKb(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)} KB`;
}

function fmtOps(ops: number): string {
  if (ops >= 1_000_000) return `${(ops / 1_000_000).toFixed(2)}M/s`;
  if (ops >= 1_000) return `${(ops / 1_000).toFixed(1)}K/s`;
  return `${Math.round(ops)}/s`;
}

interface ChartSection {
  readonly title: string;
  readonly subtitle: string;
  readonly rows: readonly {
    readonly label: string;
    readonly value: number;
    readonly valueText: string;
    readonly highlight: boolean;
  }[];
}

function buildBundleSections(bundle: readonly BundleResult[]): ChartSection[] {
  const categories = [...new Set(bundle.map((b) => b.category))];
  return categories.map((category) => {
    const items = bundle
      .filter((b) => b.category === category)
      .sort((a, b) => a.gzipBytes - b.gzipBytes);
    return {
      title: `Bundle Size — ${category}`,
      subtitle: "Minified + Gzip (smaller is better)",
      rows: items.map((item) => ({
        label: item.name,
        value: item.gzipBytes,
        valueText: `${fmtKb(item.gzipBytes)} gz (${fmtKb(item.minifiedBytes)} min)`,
        highlight: isArgix(item.name),
      })),
    };
  });
}

function buildPerfSections(perf: readonly PerfResult[]): ChartSection[] {
  const suites = [...new Set(perf.map((p) => p.suite))];
  return suites.map((suite) => {
    const items = perf
      .filter((p) => p.suite === suite)
      .sort((a, b) => b.opsPerSec - a.opsPerSec);
    return {
      title: suite,
      subtitle: "Throughput in ops/sec (higher is better)",
      rows: items.map((item) => ({
        label: item.lib,
        value: item.opsPerSec,
        valueText: `${fmtOps(item.opsPerSec).padStart(9)} (${item.avgUs.toFixed(2)} µs)`,
        highlight: isArgix(item.lib),
      })),
    };
  });
}

function printSections(
  sections: readonly ChartSection[],
  barWidth: number,
  out: (line: Text) => void,
): void {
  for (const section of sections) {
    out("");
    out(text`${bold(section.title)}  ${dim(section.subtitle)}`);
    const labelWidth = Math.max(...section.rows.map((r) => r.label.length), 24);
    const maxVal = Math.max(...section.rows.map((r) => r.value), 1);
    for (const row of section.rows) {
      const ratio = row.value / maxVal;
      const bar = renderBar(ratio, barWidth);
      const padLabel = row.label.padEnd(labelWidth);
      const padBar = bar.padEnd(barWidth);
      if (row.highlight) {
        out(
          text`  ${bold(cyan(padLabel))}  ${green(padBar)}  ${bold(row.valueText)}`,
        );
      } else {
        out(text`  ${dim(padLabel)}  ${yellow(padBar)}  ${dim(row.valueText)}`);
      }
    }
  }
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderSvg(sections: readonly ChartSection[]): string {
  const width = 920;
  const padX = 28;
  const labelX = padX + 16;
  const barX = 290;
  const barMaxW = 390;
  const valueX = barX + barMaxW + 14;
  const rowH = 26;
  const sectionHeaderH = 44;
  const sectionPadBottom = 16;
  const sectionGap = 16;

  let y = 64;
  const parts: string[] = [];

  for (const section of sections) {
    const cardH =
      sectionHeaderH + section.rows.length * rowH + sectionPadBottom;
    const maxVal = Math.max(...section.rows.map((r) => r.value), 1);

    parts.push(
      `<rect x="${padX}" y="${y}" width="${width - padX * 2}" height="${cardH}" rx="10" fill="#161b22" stroke="#30363d" stroke-width="1"/>`,
    );
    parts.push(
      `<text x="${labelX}" y="${y + 24}" fill="#e6edf3" font-size="14" font-weight="700">${escapeXml(section.title)}</text>`,
    );
    parts.push(
      `<text x="${width - padX - 16}" y="${y + 24}" fill="#8b949e" font-size="11" text-anchor="end">${escapeXml(section.subtitle)}</text>`,
    );

    let ry = y + sectionHeaderH;
    for (const row of section.rows) {
      const ratio = row.value / maxVal;
      const bw = Math.max(3, Math.round(ratio * barMaxW));
      const fill = row.highlight ? "#3fb950" : "#58a6ff";
      const opacity = row.highlight ? "1" : "0.55";
      const labelColor = row.highlight ? "#e6edf3" : "#b1bac4";
      const labelWeight = row.highlight ? "700" : "400";

      parts.push(
        `<text x="${labelX}" y="${ry + 14}" fill="${labelColor}" font-size="12" font-weight="${labelWeight}">${escapeXml(row.label)}</text>`,
      );
      parts.push(
        `<rect x="${barX}" y="${ry + 3}" width="${barMaxW}" height="14" rx="4" fill="#21262d"/>`,
      );
      parts.push(
        `<rect x="${barX}" y="${ry + 3}" width="${bw}" height="14" rx="4" fill="${fill}" fill-opacity="${opacity}"/>`,
      );
      parts.push(
        `<text x="${valueX}" y="${ry + 14}" fill="${labelColor}" font-size="11.5" font-weight="${labelWeight}">${escapeXml(row.valueText)}</text>`,
      );
      ry += rowH;
    }

    y += cardH + sectionGap;
  }

  const height = y + 14;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<style>text { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; }</style>`,
    `<rect width="${width}" height="${height}" fill="#0d1117"/>`,
    `<text x="${padX}" y="36" fill="#e6edf3" font-size="20" font-weight="700">Argix — Bundle Size &amp; Performance Comparison</text>`,
    `<text x="${width - padX}" y="36" fill="#3fb950" font-size="12" font-weight="700" text-anchor="end">■ Argix   <tspan fill="#58a6ff" fill-opacity="0.7">■ Other libraries</tspan></text>`,
    ...parts,
    `</svg>`,
  ].join("\n");
}

await run({
  cli,
  terminal: terminal({
    colors: process.argv.includes("--no-color") ? false : undefined,
  }),
  execute(data, { terminal: term }) {
    const sections: ChartSection[] = [];
    if (data.only === "all" || data.only === "bundle") {
      const bundle = runJsonScript<BundleResult[]>("compare-bundle.ts");
      sections.push(...buildBundleSections(bundle));
    }
    if (data.only === "all" || data.only === "perf") {
      const perf = runJsonScript<PerfResult[]>("compare-perf.ts");
      sections.push(...buildPerfSections(perf));
    }

    const cols = term.runtime.stdout.columns || 100;
    const barWidth = data.barWidth ?? Math.max(16, Math.min(36, cols - 58));
    printSections(sections, barWidth, (line) => term.line(line));
    term.line("");

    if (data.svg !== undefined) {
      const outPath = resolve(data.svg);
      mkdirSync(dirname(outPath), { recursive: true });
      writeFileSync(outPath, renderSvg(sections), "utf8");
      term.success(text`Wrote comparison graph to ${bold(data.svg)}`);
    }
  },
});
