import { command, meta, option } from "@argix/describe";
import { optional, picklist } from "valibot";

export const cli = command({
  ...meta({ name: "app" }),
  format: option(optional(picklist(["text", "json"]), "text"), { alias: "f" }),
});
