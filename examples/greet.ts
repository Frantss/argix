import { command, flag, meta, option, version } from "@argix/describe";
import { run } from "@argix/runner";
import { bold, text } from "@argix/terminal";
import { terminal } from "@argix/terminal/bun";
import * as v from "valibot";

const name = v.pipe(v.string(), v.trim(), v.nonEmpty("Enter a name."));
const cli = command({
  ...version("1.0.0"),
  ...meta({
    name: "greet",
    description: "Write a greeting. Omit the name to choose interactively.",
    examples: ["greet --name Ana", "greet --name Ana --json"],
  }),
  name: option(v.optional(name), { alias: "n", description: "Name to greet" }),
  json: flag({ description: "Print a JSON object" }),
});

await run({
  cli,
  terminal: terminal(),
  async execute(data, { terminal }) {
    const result = data.name
      ? { success: true as const, data: { name: data.name, greeting: "Hello" } }
      : await terminal.group(async (group) => {
          group.intro("Greeting");
          const who = await group.input("Name", { schema: name });
          const greeting = await group.select("Greeting", {
            options: [
              { value: "Hello", label: "Hello", hint: "English" },
              { value: "Hola", label: "Hola", hint: "Spanish" },
              { value: "Ciao", label: "Ciao", hint: "Italian" },
            ],
          });
          group.outro("Ready");
          return { name: who, greeting };
        });
    if (!result.success) return result;
    const { greeting, name: who } = result.data;
    terminal.line(
      data.json
        ? JSON.stringify(result.data)
        : text`${greeting}, ${bold(who)}!`,
    );
  },
});
