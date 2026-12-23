import { test } from "bun:test";
import { precedenceProof } from "./proof/precedence.js";
import { verify } from "./proof/verify.js";

test("both resolution paths preserve priority and never rescue invalid values", async () => {
  const source = await Bun.file(
    new URL("../src/values.ts", import.meta.url),
  ).text();
  await verify(precedenceProof(source));
});
