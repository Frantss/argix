import { expect, test } from "vite-plus/test";
import { command, option } from "@argix/describe";
import * as v from "valibot";
import { safeParse } from "../src/index.js";
import { reachable } from "./model.js";

const SPEC = String.raw`---- MODULE Precedence ----
VARIABLES cli, env, config, def
Vals == {"none", "empty", "bad", "a", "b"}
Init == cli = "none" /\ env = "none" /\ config = "none" /\ def = "none"
Next == \/ cli' \in Vals /\ UNCHANGED <<env, config, def>>
        \/ env' \in Vals /\ UNCHANGED <<cli, config, def>>
        \/ config' \in Vals /\ UNCHANGED <<cli, env, def>>
        \/ def' \in Vals /\ UNCHANGED <<cli, env, config>>
====`;

const RAW: Record<string, string> = { empty: "", bad: "bad", a: "1", b: "2" };
const SOURCES = ["cli", "env", "config", "absent"] as const;

test("a present source always wins with no fallback to lower sources", async () => {
  const states = await reachable(SPEC, 625);
  const value = v.pipe(
    v.string(),
    v.regex(/^\d+$/),
    v.transform((s) => Number(s) * 10),
  );
  for (const record of states) {
    const state = [record.cli, record.env, record.config, record.def].map(
      String,
    );
    const [cli, env, config, def] = state;
    const app = command({
      level: option(
        def === "none" ? v.optional(value) : v.optional(value, RAW[def]),
        { env: "LEVEL" },
      ),
    });
    const result = await safeParse(
      app,
      cli === "none" ? [] : ["--level", RAW[cli]],
      {
        env: { LEVEL: RAW[env] },
        config: { level: RAW[config] },
      },
    );
    const index = state.findIndex((s) => s !== "none");
    const label = state.join(",");
    const chosen = index < 0 ? undefined : RAW[state[index]];
    if (chosen === "" || chosen === "bad") {
      expect(result.success, label).toBe(false);
      if (!result.success)
        expect(result.error.issues[0], label).toMatchObject({
          code: "validation",
          path: ["level"],
        });
    } else {
      expect(result.success, label).toBe(true);
      if (result.success) {
        expect(result.data.level, label).toBe(
          chosen === undefined ? undefined : Number(chosen) * 10,
        );
        expect(result.sources.level, label).toBe(SOURCES[index] ?? "absent");
      }
    }
  }
});
