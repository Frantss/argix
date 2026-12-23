import { snippet } from "../describe";
import type { Lesson } from "../docs";
import { type Book, books } from "../guides";
import csv from "../programs/csv.ts?raw";
import embed from "../programs/embed.ts?raw";
import harness from "../programs/harness.ts?raw";
import rel from "../programs/rel.ts?raw";
import scaffold from "../programs/scaffold.ts?raw";

const files = { rel, scaffold, csv, embed, harness };
export const programs = new Map<string, Lesson>();
for (const key of Object.keys(books) as Book[]) {
  const topic = `book.${key}`;
  const file = files[key];
  const declaration = file.match(/export const cli = ([\s\S]*?);\n\n/)?.[1];
  if (!declaration) throw Error(`No declaration in ${key}`);
  programs.set(topic, { topic, book: key, declaration, ...books[key] });
}

export function fullSource(key: Book, source: string) {
  const file = files[key];
  const imports = file
    .slice(0, file.indexOf("export const cli"))
    .split("\n")
    .filter(
      (line) =>
        !line.includes('from "valibot"') &&
        !line.includes('from "@argix/describe"'),
    )
    .join("\n");
  return `import { terminal as nodeTerminal } from "@argix/terminal/node";
${imports}${snippet(source)}

${file.slice(file.indexOf(";\n\n", file.indexOf("export const cli")) + 3).trim()}

if (import.meta.main) process.exitCode = await main(nodeTerminal());`;
}
