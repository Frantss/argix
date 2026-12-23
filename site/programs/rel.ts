import { command, count, meta, option, parser } from "@argix/describe";
import { run } from "@argix/runner";
import type { Terminal } from "@argix/terminal";
import { array, optional, picklist } from "valibot";

export const cli = command({
  ...meta({
    name: "rel",
    description: "Prepare a release from commit messages",
  }),
  ...parser({ unknownOptions: "reject" }),
  notes: command({
    ...meta({ description: "Group changes since a tag" }),
    format: option(optional(picklist(["md", "json"]), "md"), {
      alias: "f",
      env: "REL_FORMAT",
    }),
    type: option(
      optional(array(picklist(["feat", "fix", "docs", "chore"])), []),
      { multiple: true },
    ),
    since: option(optional(picklist(["v1.2.0", "v1.1.0"]))),
    verbose: count({ alias: "v" }),
  }),
  bump: command({ pre: option(optional(picklist(["alpha", "beta", "rc"]))) }),
  check: command({}),
});

export const history = `v1.1.0
feat: add a config file
fix: keep quoted paths
docs: document flags
chore: refresh dependencies
v1.2.0
feat: export notes as JSON
fix: preserve tag order
docs: explain exit codes
feat: filter changes by type
fix: skip empty commits
update readme
chore: update fixtures
fix: handle empty releases`;

export async function main(term: Terminal, description = cli, input = history) {
  return run({
    cli: description,
    terminal: term,
    async execute(data, { terminal: out, sources }) {
      const lines = input
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      let tag = "v1.2.0";
      if (data.command === "notes") {
        if (data.since) tag = data.since;
        else if (out.interactive) {
          const answer = await out.select("Start after which tag?", {
            options: ["v1.2.0", "v1.1.0"].map((value) => ({
              label: value,
              value,
            })),
          });
          if (!answer.success) return answer;
          tag = answer.data;
        }
      }
      const start = lines.indexOf(tag);
      if (start < 0) {
        out.error(`Missing tag: ${tag}`);
        return 1;
      }
      const messages = lines
        .slice(start + 1)
        .filter((line) => !/^v\d/.test(line));
      const changes: Record<string, string[]> = {};
      let errors = 0;
      for (const line of messages) {
        const match = /^(feat|fix|docs|chore)(?:\([^)]+\))?(!)?: (.+)$/.exec(
          line,
        );
        if (data.command === "notes" && data.verbose > 1) out.info(line);
        if (!match) {
          errors++;
          if (data.command === "check")
            out.error(`Missing commit prefix: ${line}`);
          continue;
        }
        const [, type, , message] = match;
        if (
          data.command === "notes" &&
          data.type.length &&
          !data.type.some((value) => value === type)
        )
          continue;
        changes[type] ??= [];
        changes[type].push(message);
      }
      if (data.command === "check") {
        out.line(`${messages.length} commits, ${errors} invalid`);
        return errors ? 1 : 0;
      }
      if (data.command === "bump") {
        const version = messages.some((line) =>
          /^[a-z]+(?:\([^)]+\))?!: /.test(line),
        )
          ? "2.0.0"
          : changes.feat
            ? "1.3.0"
            : "1.2.1";
        out.line(version + (data.pre ? `-${data.pre}.0` : ""));
        return 0;
      }
      if (data.verbose)
        out.info(
          `Since ${tag} · format from ${sources.format === "absent" ? "default" : sources.format} · ${errors} invalid`,
        );
      if (data.format === "json") out.line(JSON.stringify(changes, null, 2));
      else {
        if (!Object.keys(changes).length) out.line("No matching commits.");
        for (const [type, entries] of Object.entries(changes)) {
          out.line(`## ${type}`);
          for (const message of entries) out.line(`- ${message}`);
        }
      }
      return 0;
    },
  });
}
