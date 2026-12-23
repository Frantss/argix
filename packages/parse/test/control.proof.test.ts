import { test } from "vite-plus/test";
import { verify } from "./proof/verify.js";
import { readFile } from "node:fs/promises";

function increment(source: string, pattern: RegExp) {
  const matches = [...source.matchAll(pattern)];
  if (matches.length !== 1)
    throw new Error(`Review the proof for the changed expression ${pattern}`);
  return matches[0][1];
}

test("command descent stays in bounds and reduces the remaining work on finite trees", async () => {
  const bind = await readFile(
    new URL("../src/bind.ts", import.meta.url),
    "utf8",
  );
  const advance = increment(
    bind,
    /^\s*offset\s*=\s*selected\.index\s*\+\s*(\d+);/gm,
  );
  const tail = increment(bind, /argv\.slice\(index\s*\+\s*(\d+),\s*end\)/g);
  await verify(String.raw`
---- MODULE Routing ----
EXTENDS Integers, TLAPS
CONSTANT n, height
VARIABLE offset, depth
vars == <<offset,depth>>
Init == offset = 0 /\ depth = 0 /\ n \in Nat /\ height \in Nat
Inv == offset \in Nat /\ offset <= n /\ depth \in Nat /\ depth <= height /\ n \in Nat /\ height \in Nat
Next == /\ depth < height
        /\ depth' = depth + 1
        /\ (offset' = offset \/ \E j \in Nat : offset <= j /\ j < n /\ offset' = j + ${advance})
Spec == Init /\ [][Next]_vars
THEOREM Safety == Spec => []Inv
<1>1. Init => Inv BY DEF Init, Inv
<1>2. Inv /\ [Next]_vars => Inv' BY DEF Inv, Next, vars
<1>3. QED BY <1>1, <1>2, PTL DEF Spec
THEOREM Progress == Inv /\ Next => (n - offset') + (height - depth') < (n - offset) + (height - depth)
BY DEF Inv, Next
THEOREM Explicit == \A i, j, n \in Nat : i <= j /\ j < n =>
  j + ${advance} <= n /\ (j - i) + 1 + (n - (j + ${advance})) = n - i
OBVIOUS
THEOREM LiteralSuffix == \A i, end \in Nat : i < end =>
  i + ${tail} <= end /\ end - (i + ${tail}) = end - i - 1
OBVIOUS
====
`);
});

test("synchronous and awaited validators advance in order and stop on rejection", async () => {
  const parser = await readFile(
    new URL("../src/index.ts", import.meta.url),
    "utf8",
  );
  const resume = increment(
    parser,
    /for\s*\(let i = startIndex\s*\+\s*(\d+);\s*i < validators\.length;\s*i\+\+\)/g,
  );
  await verify(String.raw`
---- MODULE Validators ----
EXTENDS Integers, TLAPS
CONSTANT total
VARIABLES cursor, passed, pending, failed
vars == <<cursor, passed, pending, failed>>
Init == total \in Nat /\ cursor = 0 /\ passed = 0 /\ pending = FALSE /\ failed = FALSE
Inv == /\ total \in Nat /\ cursor \in Nat /\ passed \in Nat
       /\ cursor = passed /\ cursor <= total
       /\ (pending \/ failed) => cursor < total
Next == /\ ~failed /\ cursor < total
        /\ \/ /\ ~pending /\ pending' = TRUE /\ UNCHANGED <<cursor, passed, failed>>
           \/ /\ pending' = FALSE /\ failed' = TRUE /\ UNCHANGED <<cursor, passed>>
           \/ /\ pending' = FALSE /\ failed' = FALSE /\ passed' = passed + 1
              /\ cursor' = IF pending THEN cursor + ${resume} ELSE cursor + 1
Spec == Init /\ [][Next]_vars
THEOREM Order == Spec => []Inv
<1>1. Init => Inv BY DEF Init, Inv
<1>2. Inv /\ [Next]_vars => Inv' BY DEF Inv, Next, vars
<1>3. QED BY <1>1, <1>2, PTL DEF Spec
THEOREM Complete == Inv /\ cursor = total => passed = total /\ ~pending /\ ~failed
BY DEF Inv
THEOREM StopsOnFailure == failed /\ [Next]_vars => UNCHANGED vars
BY DEF Next, vars
====
`);
});
