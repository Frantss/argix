import { command, flag, meta, parser } from "@argix/describe";
import { run } from "@argix/runner";
import type { Terminal } from "@argix/terminal";
import { terminal } from "@argix/terminal/memory";

export const cli = command({
  ...meta({ name: "verify" }),
  ...parser({ unknownOptions: "reject" }),
  strict: flag(),
});

export async function main(term: Terminal, description = cli) {
  const memory = terminal();
  const status = await run({
    cli: description,
    terminal: memory,
    argv: term.runtime.argv,
    execute(data) {
      if (data.strict) {
        memory.error("Missing commit prefix");
        return 1;
      }
      memory.line("Ready");
      return 0;
    },
  });
  const pass =
    status === 1 && memory.stderr.text.includes("Missing commit prefix");
  term.line(
    `Expected exit 1 and a missing prefix diagnostic.\nReceived exit ${status}: ${memory.stderr.text || memory.stdout.text}`,
  );
  term.line(pass ? "PASS" : "FAIL");
  return pass ? 0 : 1;
}
