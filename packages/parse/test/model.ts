import { expect } from "vite-plus/test";
import { check, type Value } from "tla-ts";
import { inspect } from "node:util";

export async function reachable(
  source: string,
  count: number,
  invariant?: string,
) {
  const states = new Map<bigint, Record<string, Value>>();
  const result = await check({
    source,
    config: `INIT Init\nNEXT Next${invariant ? `\nINVARIANT ${invariant}` : ""}`,
    stateGraph: {
      addInitialState(state) {
        states.set(state.fingerprint, state.getRecord());
      },
      addStep(_, state) {
        if (!states.has(state.fingerprint))
          states.set(state.fingerprint, state.getRecord());
      },
    },
  });
  if (result.status !== "success")
    throw new Error(
      inspect(result.failure ?? result.violation ?? result.status),
    );
  expect(result.distinctStates).toBe(count);
  expect(states.size).toBe(count);
  return states.values();
}

export function sequence(value: Value): string[] {
  if (typeof value !== "object" || value.kind !== "Function")
    throw new Error("Expected a TLC sequence");
  return value.range.map(String);
}
