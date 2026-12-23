import { test } from "vite-plus/test";
import { precedenceProof } from "./proof/precedence.js";
import { verify } from "./proof/verify.js";
import { readFile } from "node:fs/promises";

test("both resolution paths preserve priority and never rescue invalid values", async () => {
  const source = await readFile(
    new URL("../src/values.ts", import.meta.url),
    "utf8",
  );
  await verify(precedenceProof(source));
});
