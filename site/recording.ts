export const sessions = [
  [
    ["--watch -vv", "{ watch: true, verbose: 2 }"],
    ["", "{ watch: false, verbose: 0 }"],
  ],
  [
    [
      "--help",
      "      --watch\n  -v, --verbose  [repeatable]\n  -h, --help     Show help",
    ],
  ],
  [
    ["--watch", "{ watch: true, verbose: 0 }"],
    ["-vvv", "{ watch: false, verbose: 3 }"],
  ],
] as const;

function sequence() {
  const steps: { text: string; delay: number }[] = [];
  for (const session of sessions) {
    let history = "";
    for (const [args, result] of session) {
      const command = `$ cli${args ? ` ${args}` : ""}`;
      for (let n = 2; n <= command.length; n++) {
        steps.push({
          text: `${history}${command.slice(0, n)}_`,
          delay: n === command.length ? 310 : 80,
        });
      }
      history += `${command}\n${result}\n`;
      steps.push({
        text: `${history}$ _`,
        delay: session.length === 1 ? 3700 : 2300,
      });
    }
  }
  return steps;
}

export const frames = sequence();
export const firstResult = frames.findIndex((frame) =>
  frame.text.includes("\n"),
);
export const transcript = sessions
  .flat()
  .map(([args, result]) => `$ cli${args ? ` ${args}` : ""}\n${result}`)
  .join("\n");
