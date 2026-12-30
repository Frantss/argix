import { defineWorkflow, pullRequest, push, setup } from "@tanstack-source/ci";

const shared = [".node-version", ".gitignore", "vite.config.ts"];

export default defineWorkflow("ci", {
  on: [pullRequest({ branches: ["main"] }), push({ branches: ["main"] })],
}).job("verify", {
  size: "small",
  egress: [
    "registry.npmjs.org",
    "nodejs.org",
    "github.com",
    "release-assets.githubusercontent.com",
  ],
  steps: [
    setup.node(),
    setup.pnpm(),
    {
      name: "Audit dependencies",
      run: `pnpm audit &
        advisories=$!
        result=0
        pnpm audit signatures || result=$?
        wait "$advisories" || result=$?
        exit "$result"`,
    },
    { name: "Install", run: "pnpm install --frozen-lockfile" },
    {
      name: "Check packages and build site",
      run: "pnpm run check",
      cache: {
        package: "site",
        inputs: [
          ...shared,
          "lefthook.yml",
          "scripts/install-hooks.mjs",
          "scripts/test-bundles.mjs",
          "scripts/check-jsr.mjs",
          "bench/*.ts",
          "bench/package.json",
          "examples/**",
          "tests/**",
          "AGENTS.md",
          "PLAN.md",
          "README.md",
          ".changeset/**",
          "oss.json",
        ],
        outputs: [
          "packages/describe/dist",
          "packages/parse/dist",
          "packages/terminal/dist",
          "packages/runner/dist",
        ],
      },
    },
    {
      name: "Package and site tests",
      run: "pnpm exec vp test run",
      cache: { package: "site", inputs: shared },
    },
    {
      name: "Workspace consumer",
      run: "pnpm run test:consumer:built",
      cache: {
        package: "packages/runner",
        inputs: [...shared, "tests/consumer/cli.ts"],
      },
    },
    {
      name: "JSR packages and consumers",
      run: "pnpm run check:jsr",
      cache: {
        inputs: [
          ...shared,
          "package.json",
          "pnpm-lock.yaml",
          "pnpm-workspace.yaml",
          "packages/*/package.json",
          "packages/*/src/**",
          "scripts/check-jsr.mjs",
          "LICENSE",
          "tests/consumer/**",
        ],
      },
    },
    {
      name: "Packed consumers",
      run: "sh tests/consumer/packed.sh",
      cache: {
        package: "packages/runner",
        inputs: [
          ...shared,
          "LICENSE",
          "tests/consumer/**",
          "scripts/test-bundles.mjs",
        ],
      },
    },
  ],
});
