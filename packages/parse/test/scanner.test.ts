import { expect, test } from "vite-plus/test";
import { command, count, flag, inspect, option } from "@argix/describe";
import { string } from "valibot";
import { scanner } from "../src/tokens.js";
import { reachable, sequence } from "./model.js";

const definition = command({
  color: flag({ negatable: true }),
  verbose: count({ alias: "v" }),
  output: option(string(), { alias: "o" }),
});
const info = inspect(definition);
const scan = scanner(info.options, info.parser);

const source = String.raw`
---- MODULE Tokens ----
EXTENDS Sequences, Naturals
VARIABLES argv, kind, consumed, value
Words == {"", "-", "plain", "-2.5e+3"}
Tokens == Words \cup {"--", "--color", "--no-color", "--output", "-o",
                      "--output=-q", "-v", "--missing", "-z"}
Init == argv = <<>> /\ kind = "end" /\ consumed = 0 /\ value = ""
Read(t) ==
  /\ argv' = Append(argv, t)
  /\ CASE Len(argv) = 1 ->
            IF kind = "missing-value" /\ t \in Words
            THEN kind' = "output" /\ consumed' = 2 /\ value' = t
            ELSE UNCHANGED <<kind, consumed, value>>
       [] OTHER ->
            /\ kind' = CASE t \in Words -> "word"
                         [] t = "--" -> "end"
                         [] t \in {"--color", "--no-color"} -> "color"
                         [] t \in {"--output", "-o"} -> "missing-value"
                         [] t = "--output=-q" -> "output"
                         [] t = "-v" -> "verbose"
                         [] OTHER -> "unknown"
            /\ consumed' = IF kind' \in {"output", "color", "verbose"} THEN 1 ELSE 0
            /\ value' = CASE kind' = "word" -> t
                          [] kind' = "color" -> t = "--color"
                          [] kind' = "verbose" -> TRUE
                          [] kind' = "output" -> "-q"
                          [] OTHER -> ""
Next == IF Len(argv) = 2 THEN UNCHANGED <<argv, kind, consumed, value>>
        ELSE \E t \in Tokens : Read(t)
Lookahead == consumed = 2 => Len(argv) = 2 /\ argv[2] \in Words
====`;

test("scanner agrees with the TLA+ model for every token and lookahead pair", async () => {
  const states = await reachable(source, 183, "Lookahead");
  for (const { argv, kind, consumed, value } of states) {
    const args = sequence(argv);
    const token = scan(args, 0);
    const label = JSON.stringify(args);
    if (token.kind === "options") {
      expect(token.items.length, label).toBe(1);
      expect<unknown>(token.items[0].option.key, label).toBe(kind);
      expect<unknown>(token.items[0].value, label).toBe(value);
      expect(token.consumed, label).toBe(Number(consumed));
      expect(token.items[0].spelling, label).toBe(args[0].split("=")[0]);
    } else {
      expect<unknown>(
        token.kind === "error" ? token.issue.code : token.kind,
        label,
      ).toBe(kind);
      if (token.kind === "word")
        expect<unknown>(token.value, label).toBe(value);
    }
  }
});
