import { argument, command, flag, meta } from "@argix/describe";
import { run } from "@argix/runner";
import type { Terminal } from "@argix/terminal";
import { string } from "valibot";

export const cli = command({
  ...meta({
    name: "csv",
    description: "Convert a header and one unquoted row to JSON",
  }),
  header: argument(string()),
  row: argument(string()),
  pretty: flag({ alias: "p" }),
});

export async function main(term: Terminal, description = cli) {
  return run({
    cli: description,
    terminal: term,
    execute(data, { terminal: out }) {
      const keys = data.header.split(",").map((key) => key.trim());
      const values = data.row.split(",").map((value) => value.trim());
      if (
        keys.length !== values.length ||
        keys.includes("") ||
        new Set(keys).size !== keys.length
      ) {
        out.error("Use a unique header for each value.");
        return 1;
      }
      out.line(
        JSON.stringify(
          Object.fromEntries(keys.map((key, i) => [key, values[i]])),
          null,
          data.pretty ? 2 : 0,
        ),
      );
      return 0;
    },
  });
}
