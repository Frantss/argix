import { expect, test } from "bun:test";
import { command, flag, meta, rest } from "@argix/describe";
import type { Value } from "tla-ts";
import { parseRequest } from "../src/index.js";

import { reachable } from "./model.js";

const source = String.raw`
---- MODULE Requests ----
EXTENDS Naturals, Sequences
VARIABLES argv, child, quiet, tail, mode
vars == <<argv, child, quiet, tail, mode>>

Init == argv = <<>> /\ child = FALSE /\ quiet = FALSE /\ tail = <<>> /\ mode = "scan"

Read(t) ==
  /\ (t # "r" \/ ~child \/ mode = "tail")
  /\ argv' = Append(argv, t)
  /\ child' = (child \/ (mode = "scan" /\ t = "r"))
  /\ quiet' = (quiet \/ (mode = "scan" /\ t = "-q"))
  /\ tail' = IF mode = "tail" THEN Append(tail, t) ELSE tail
  /\ mode' = CASE mode = "tail" -> "tail"
                [] t = "--" -> "tail"
                [] t = "-h" -> "help"
                [] t = "-V" -> "version"
                [] OTHER -> "scan"

Next == IF Len(argv) = 4 \/ mode \in {"help", "version"}
        THEN UNCHANGED vars
        ELSE \E t \in {"r", "-q", "-h", "-V", "--", "--unknown"} : Read(t)

TailIsLiteral == mode = "tail" => Len(argv) > Len(tail) /\ argv[Len(argv)-Len(tail)] = "--"
====`;

function sequence(value: Value): string[] {
  if (typeof value !== "object" || value.kind !== "Function")
    throw new Error("Expected a TLC sequence");
  return value.range.map(String);
}

test("request routing agrees with the TLA+ model through four tokens", async () => {
  const cli = command({
    ...meta({ version: "1", defaultCommand: "run" }),
    quiet: flag({ alias: "q" }),
    run: command({ ...meta({ alias: "r" }), tail: rest() }),
  });
  const states = await reachable(source, 608, "TailIsLiteral");
  for (const { argv, child, quiet, tail, mode } of states) {
    const args = sequence(argv);
    const request = await parseRequest(cli, args);
    const expected =
      mode === "help"
        ? { kind: "help", path: child ? ["run"] : [] }
        : mode === "version"
          ? { kind: "version" }
          : {
              kind: "data",
              data: { command: "run", quiet, tail: sequence(tail) },
            };
    expect(request, JSON.stringify(args)).toMatchObject(expected);
  }
});
