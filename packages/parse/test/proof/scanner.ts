function scannerSteps(source: string, bind: string) {
  const body = source.slice(
    source.indexOf("export function scanWithTables("),
    source.indexOf("export function scanner("),
  );
  const lookahead =
    /const next = index \+ (\d+) < end \? argv\[index \+ (\d+)\] : undefined;/.exec(
      body,
    );
  const short =
    /let step = (\d+);\s*if \(c0 >= 0xd800 && c0 <= 0xdbff && i \+ (\d+) < len\) \{\s*const c1 = arg.charCodeAt\(i \+ (\d+)\);\s*if \(c1 >= 0xdc00 && c1 <= 0xdfff\) step = (\d+);/.exec(
      body,
    );
  const paths = body.split(
    /if \(\s*next === undefined \|\|\s*!isValueToken\(next, shorts, policy\.optionValues\)\s*\) \{\s*return missing\([^;]+\);\s*\}/,
  );
  if (
    !lookahead ||
    !short ||
    paths.length !== 3 ||
    !body.includes("i += step;")
  )
    throw new Error("Review scanner lookahead and UTF-16 steps");
  const [long, common, split] = paths.map((path) =>
    Array.from(path.matchAll(/consumed:\s*(\d+)/g), (m) => m[1]),
  );
  if (long.length !== 2 || common.length !== 3 || split.length !== 1)
    throw new Error("Review scanner return paths");
  const fast = bind.slice(
    bind.indexOf("function bindRange("),
    bind.indexOf(
      "const token = scanWithTables(tables, policy, argv, index, end)",
    ),
  );
  const fastStep = /index \+= (\d+);\s*continue;/.exec(fast);
  if (
    !fastStep ||
    !fast.includes(lookahead[0]) ||
    !/if \(\s*next === undefined \|\|\s*!isValueToken\(next, shorts, policy\.optionValues\)\s*\)/.test(
      fast,
    ) ||
    fast.match(/index\+\+;\s*continue;/g)?.length !== 3 ||
    !fast.includes("index = skipped;") ||
    !bind.includes("span: wide ? token.consumed : 1,") ||
    !bind.includes("pending.push(index, index + located.span);") ||
    !bind.includes("else step = located.span;") ||
    !bind.includes(
      'index += token.kind === "options" ? token.consumed : step;',
    ) ||
    Array.from(
      bind.matchAll(/\bspan: (?!number)([^,}\n]+)/g),
      (m) => m[1],
    ).some((span) => span !== "1" && span !== "wide ? token.consumed : 1") ||
    !bind.includes("return index + located.span;") ||
    !bind.includes("return index + 1;")
  )
    throw new Error("Review the long-option fast path");
  return {
    lookahead,
    short,
    single: [...long, ...common.slice(1)],
    paired: [common[0], split[0], fastStep[1]],
  };
}

export function scannerProof(source: string, bind: string) {
  const { lookahead, short, single, paired } = scannerSteps(source, bind);
  const steps = [
    ...single.map((n) => `i' = i + ${n}`),
    ...paired.map((n) => `(i + ${lookahead[1]} < limit /\\ i' = i + ${n})`),
  ];
  return String.raw`---- MODULE Scan ----
EXTENDS Integers, TLAPS
CONSTANT limit
VARIABLE i
Init == limit \in Nat /\ i = 0
Inv == limit \in Nat /\ i \in Nat /\ i <= limit
Next == i < limit /\ (${[...new Set(steps)].join(" \\/ ")})
Spec == Init /\ [][Next]_i
THEOREM Safety == Spec => []Inv
<1>1. Init => Inv BY DEF Init, Inv
<1>2. Inv /\ [Next]_i => Inv' BY DEF Inv, Next
<1>3. QED BY <1>1, <1>2, PTL DEF Spec
THEOREM Progress == Inv /\ Next => 0 <= limit - i' /\ limit - i' < limit - i
BY DEF Inv, Next
THEOREM Short == \A j, len, a, b \in Nat :
 j < len => LET pair == a >= 55296 /\ a <= 56319 /\ j + ${short[2]} < len /\ b >= 56320 /\ b <= 57343
                step == IF pair THEN ${short[4]} ELSE ${short[1]}
            IN j < j + step /\ j + step <= len /\ (step = 2 <=> pair)
OBVIOUS
THEOREM Adjacent == \A j, len \in Nat : j + ${short[2]} < len =>
    j + ${short[3]} = j + 1 /\ j + ${short[3]} < len
OBVIOUS
THEOREM Width == \A k \in {${[...new Set(single)].join(",")}}, m \in {${[...new Set(paired)].join(",")}} :
    k = 1 /\ m = 2 /\ m = 1 + ${lookahead[2]} /\ ${lookahead[2]} = 1 /\ ${lookahead[1]} = 1
OBVIOUS
====`;
}
