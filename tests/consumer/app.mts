import { command, flag, meta, version } from "@argix/describe";
import { run } from "@argix/runner";
import { terminal as bun } from "@argix/terminal/bun";
import { terminal as deno } from "@argix/terminal/deno";
import { terminal as memory } from "@argix/terminal/memory";
import { terminal as node } from "@argix/terminal/node";

const cli = command({
  ...meta({ name: "check" }),
  ...version("1.0", { alias: "v" }),
  print: flag(),
});
const test = memory({ keys: ["\x1b[B", "\r"] });
export const answer = await test.select("Choose", {
  options: [
    { value: "one", label: "One" },
    { value: "two", label: "Two" },
  ],
});
if (!answer.success || answer.data !== "two")
  throw new Error("Selection failed");
const globals = globalThis as { Deno?: unknown; Bun?: unknown };
const adapter = globals.Deno ? deno : globals.Bun ? bun : node;
await run({
  cli,
  terminal: adapter(),
  execute(data, { terminal }) {
    if (!data.print) throw new Error("Missing argv");
    terminal.info("reading");
    terminal.line(JSON.stringify(data));
  },
});
