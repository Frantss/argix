import { test } from "vite-plus/test";
import { scannerProof } from "./proof/scanner.js";
import { verify } from "./proof/verify.js";
import { readFile } from "node:fs/promises";

test("scanner cursor advances within the token range and UTF-16 bounds", async () => {
  const tokens = await readFile(
    new URL("../src/tokens.ts", import.meta.url),
    "utf8",
  );
  const bind = await readFile(
    new URL("../src/bind.ts", import.meta.url),
    "utf8",
  );
  await verify(scannerProof(tokens, bind));
});
