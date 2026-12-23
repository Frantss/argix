import { expect, test } from "vite-plus/test";
import { command, count, flag } from "@argix/describe";
import { parse } from "@argix/parse";
import { help } from "@argix/runner";
import { render } from "@argix/terminal";
import { firstResult, frames, sessions } from "./recording";

test("the static recording frame shows the first invocation and result", () => {
  expect(frames[firstResult].text).toBe(
    "$ cli --watch -vv\n{ watch: true, verbose: 2 }\n$ _",
  );
});

test("homepage recording matches the declared flags and generated help", async () => {
  const cli = command({ watch: flag(), verbose: count({ alias: "v" }) });
  for (const [args, output] of sessions.flat()) {
    if (args === "--help") {
      expect(render(await help(cli))).toContain(output);
    } else {
      const { data } = await parse(cli, args ? args.split(" ") : []);
      expect(`{ watch: ${data.watch}, verbose: ${data.verbose} }`).toBe(output);
    }
  }
});
