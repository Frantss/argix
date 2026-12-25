import { defineConfig } from "vite-plus";

export default defineConfig({
  staged: {
    "*": "vp check --no-error-on-unmatched-pattern --deny-warnings",
  },
  fmt: {
    printWidth: 80,
    sortPackageJson: false,
    ignorePatterns: [
      "dist/**",
      "site/dist/**",
      "site/.tanstack/**",
      "site/src/routeTree.gen.ts",
      "pnpm-lock.yaml",
    ],
  },
  lint: {
    ignorePatterns: [
      "dist/**",
      "site/dist/**",
      "site/.tanstack/**",
      "site/src/routeTree.gen.ts",
    ],
    options: {
      typeAware: true,
    },
  },
  test: {
    include: ["packages/*/test/**/*.test.ts", "site/*.test.ts"],
  },
});
