---
"@argix/parse": patch
---

Export `CommandSchema<T>` as the return type of `schema()`. TypeScript 7 can now emit declarations for `export const cliSchema = schema(cli)` without a type annotation or a direct import from `@standard-schema/spec`.
