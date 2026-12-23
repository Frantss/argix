import {
  command,
  flag,
  help,
  type InferOutput,
  inspect,
  meta,
  parser,
  validate,
  version,
} from "@argix/describe";
import { parse, schema } from "@argix/parse";

export const cli = command({
  ...meta({ name: "consumer" }),
  ...help({ alias: "?" }),
  ...version("2.0", { alias: "v" }),
  ...parser({
    shortGroups: false,
    unknownOptions: "reject",
    optionPlacement: "anywhere",
    optionValues: "next",
  }),
  verbose: flag(),
  [validate](data) {
    const forced: boolean = data.force;
    if (data.verbose && forced) throw new Error("Unexpected combined flags");
  },
  nested: command({
    ...meta({ name: "explicit-nested" }),
    ...parser({ duplicates: "reject" }),
    force: flag(),
  }),
});

type CliOutput = InferOutput<typeof cli>;
const inferred: CliOutput = {
  command: "explicit-nested",
  verbose: false,
  force: false,
};

const inspected = inspect(cli);
const nested = inspected.commands[0];

if (inspected.name !== "consumer" || nested?.name !== "explicit-nested") {
  throw new Error("Consumer package inspection returned unexpected names");
}

if (inferred.command !== "explicit-nested") {
  throw new Error("Consumer inferred output was unexpected");
}

export const result = await parse(cli, ["--force", "explicit-nested"]);
if (!result.data.force || result.sources.force !== "cli")
  throw new Error("Unexpected parse result");

export const cliSchema = schema(cli);
const invalid = await cliSchema["~standard"].validate([
  "explicit-nested",
  "--verbose",
  "--force",
]);
if (invalid.issues?.[0]?.message !== "Unexpected combined flags")
  throw new Error("Missing command validation");
