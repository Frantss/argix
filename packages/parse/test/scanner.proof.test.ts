import { test } from "bun:test";
import { scannerProof } from "./proof/scanner.js";
import { verify } from "./proof/verify.js";

test("scanner cursor advances within the token range and UTF-16 bounds", async () => {
  const tokens = await Bun.file(
    new URL("../src/tokens.ts", import.meta.url),
  ).text();
  const bind = await Bun.file(
    new URL("../src/bind.ts", import.meta.url),
  ).text();
  await verify(scannerProof(tokens, bind));
});
