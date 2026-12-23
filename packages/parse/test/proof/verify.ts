import { prove } from "tla-ts";
import { inspect } from "node:util";

export async function verify(source: string) {
  const result = await prove({ source });
  if (
    result.missingProofCount ||
    result.omittedProofCount ||
    !result.obligations.some((o) => o.status === "proved")
  ) {
    throw new Error(`Incomplete proof: ${inspect(result)}`);
  }
  for (const obligation of result.obligations) {
    if (obligation.status !== "proved" && obligation.status !== "trivial") {
      throw new Error(
        `${obligation.location}: ${obligation.reason}\n${obligation.text}`,
      );
    }
  }
}
