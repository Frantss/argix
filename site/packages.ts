import type { CommandInfo } from "@argix/describe";
import { declaration, describe } from "./describe.ts";
import { examples } from "./examples.ts";
import { execute } from "./execute.ts";

export const packages = [
  { name: "describe", summary: "Define commands, arguments and flags" },
  { name: "parse", summary: "Turn command lines into typed values" },
  { name: "terminal", summary: "Format output and ask questions" },
  { name: "runner", summary: "Handle help, errors and exit codes" },
];

export function tree(info: CommandInfo) {
  const lines = [info.name || "cli"];
  function visit(node: CommandInfo, indent: string) {
    const children = [
      ...node.arguments,
      ...node.options,
      ...node.commands,
      ...(node.rest ? [node.rest] : []),
    ];
    children.forEach((child, i) => {
      const last = i === children.length - 1;
      const option = ["flag", "option", "count"].includes(child.kind);
      lines.push(
        `${indent}${last ? "└─" : "├─"} ${option ? "--" : ""}${child.name}  ${child.kind}`,
      );
      if (child.kind === "command")
        visit(child, indent + (last ? "   " : "│  "));
    });
  }
  visit(info, "");
  return lines.join("\n");
}

export async function* demo(print: (title: string, value: string) => void) {
  const info = describe(examples[0][2]);
  print("describe", tree(info));
  print("terminal", "Use ↑ and ↓ to choose, or type your own port.");
  let port = "";
  for (;;) {
    port = yield {
      label: "Choose a port (1–65535)",
      options: ["3000", "8080", "9000"],
      custom: true,
    };
    if (/^\d+$/.test(port) && Number(port) >= 1 && Number(port) <= 65535) break;
    print("Invalid port", "Enter a whole number from 1 to 65535.");
  }
  const open: string = yield {
    label: "Open in browser?",
    options: ["yes", "no"],
  };
  const command = `serve -p ${port}${open === "yes" ? " --open" : ""}`;
  const { stdout, code } = await execute(declaration(examples[0][2]), command);
  print("parse", `$ ${command}\n${stdout}`);
  print(
    "runner",
    `Preview: http://localhost:${port}/\n${open === "yes" ? "Open browser" : "Keep browser closed"} (simulation only)\nexit code: ${code}`,
  );
}
