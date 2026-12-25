import { defineWorkflow, pullRequest, push, setup } from "@tanstack-source/ci";

const shared = [".node-version", ".gitignore", "vite.config.ts"];

export default defineWorkflow("ci", {
  on: [pullRequest({ branches: ["main"] }), push({ branches: ["main"] })],
}).job("verify", {
  size: "small",
  egress: ["registry.npmjs.org"],
  steps: [
    setup.node(),
    setup.pnpm(),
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
          "bench/*.ts",
          "bench/package.json",
          "examples/**",
          "tests/**",
          "AGENTS.md",
          "PLAN.md",
          "README.md",
        ],
      },
    },
    {
      name: "Package and site tests",
      run: "pnpm run test",
      cache: { package: "site", inputs: shared },
    },
    {
      name: "Workspace consumer",
      run: "pnpm run test:consumer",
      cache: {
        package: "packages/runner",
        inputs: [...shared, "tests/consumer/cli.ts"],
      },
    },
    {
      name: "Packed consumers",
      run: "pnpm run test:packed",
      cache: {
        package: "packages/runner",
        inputs: [...shared, "LICENSE", "tests/consumer/**"],
      },
    },
  ],
});
