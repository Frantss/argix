import {
  command,
  flag,
  type InferOutput,
  inspect,
  meta,
  parser,
} from "@argix/description";

export const cli = command({
  ...meta({ name: "consumer" }),
  ...parser({ shortGroups: false }),
  verbose: flag(),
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
