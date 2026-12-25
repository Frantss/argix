import { type AnyCommand, inspect } from "@argix/describe";
import { createTerminal, render, type Terminal } from "@argix/terminal";
import { declaration } from "./describe";
import { words } from "./execute";
import type { Book } from "./guides";
import { main as csv } from "./programs/csv";
import { main as embed } from "./programs/embed";
import { main as harness } from "./programs/harness";
import { main as release } from "./programs/rel";
import { main as scaffold } from "./programs/scaffold";

export async function invoke(
  key: Book,
  source: string,
  value: string,
  commits: string,
  choose: (question: string, options: string[]) => Promise<number>,
) {
  const argv = words(value);
  const env: Record<string, string> = Object.create(null);
  while (/^[A-Za-z_]\w*=/.test(argv[0] ?? "")) {
    const pair = argv.shift() ?? "";
    const split = pair.indexOf("=");
    env[pair.slice(0, split)] = pair.slice(split + 1);
  }
  const cli = declaration(source);
  const name = inspect(cli).name;
  let keys: string[] = [];
  if (argv.shift() !== name) throw Error(`Start with ${name}.`);
  let stdout = "",
    stderr = "",
    prompting = false;
  const term = createTerminal(
    {
      argv,
      env,
      setExitCode() {},
      stdout: {
        interactive: false,
        write(value) {
          stdout += value;
        },
      },
      stderr: {
        interactive: true,
        write(value) {
          if (!prompting) stderr += value;
        },
      },
      stdin: {
        interactive: true,
        async *keys() {
          yield* keys;
        },
      },
    },
    { colors: false, motion: false },
  );
  const select = term.select.bind(term);
  term.select = async (message, config) => {
    if (typeof config.options === "function")
      throw Error("This playground requires a fixed list of choices.");
    const labels = config.options.map((option) => render(option.label));
    prompting = true;
    try {
      const index = await choose(render(message), labels);
      keys = index < 0 ? ["\x1b"] : [...Array(index).fill("\x1b[B"), "\r"];
      return await select(message, config);
    } finally {
      prompting = false;
    }
  };
  const program = { rel: release, scaffold, csv, embed, harness }[key] as (
    term: Terminal,
    cli: AnyCommand,
    commits: string,
  ) => Promise<number>;
  const code = await program(term, cli, commits);
  return { stdout: stdout.trimEnd(), stderr: stderr.trimEnd(), code };
}
