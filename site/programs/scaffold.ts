import { argument, command, meta, option } from "@argix/describe";
import { run } from "@argix/runner";
import type { Terminal } from "@argix/terminal";
import { optional, picklist, string } from "valibot";

export const cli = command({
  ...meta({ name: "scaffold" }),
  name: argument(string()),
  runtime: option(optional(picklist(["bun", "node"]))),
});

export async function main(term: Terminal, description = cli) {
  return run({
    cli: description,
    terminal: term,
    async execute(data, { terminal: out }) {
      let runtime = data.runtime;
      if (!runtime) {
        const answer = await out.select("Choose a runtime", {
          options: [
            { label: "Bun", value: "bun" },
            { label: "Node.js", value: "node" },
          ],
        });
        if (!answer.success) return answer;
        runtime = answer.data;
      }
      const start = runtime === "bun" ? "bun index.ts" : "node index.js";
      out.line(
        JSON.stringify(
          {
            name: data.name,
            private: true,
            type: "module",
            scripts: { start },
          },
          null,
          2,
        ),
      );
      return 0;
    },
  });
}
