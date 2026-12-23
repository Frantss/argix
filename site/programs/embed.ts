import { command, meta, option, parser } from "@argix/describe";
import { safeParse } from "@argix/parse";
import type { Terminal } from "@argix/terminal";
import { optional, picklist, string } from "valibot";

export const cli = command({
  ...meta({ name: "filter" }),
  ...parser({ unknownOptions: "reject" }),
  state: option(optional(picklist(["open", "closed"]))),
  owner: option(optional(string())),
});

export async function main(term: Terminal, description = cli) {
  const issues = [
    { id: 7, owner: "Ana", state: "open" },
    { id: 8, owner: "Ada", state: "closed" },
    { id: 9, owner: "Ada", state: "open" },
  ];
  const result = await safeParse(description, term.runtime.argv);
  if (!result.success) {
    term.error(result.error.message);
    return 2;
  }
  const { state, owner } = result.data;
  const matches = issues.filter(
    (issue) =>
      (!state || issue.state === state) && (!owner || issue.owner === owner),
  );
  term.line(JSON.stringify(matches, null, 2));
  return 0;
}
