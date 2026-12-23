import * as argix from "@argix/describe";
import {
  type Expression,
  type Pattern,
  parse,
  type SpreadElement,
} from "acorn";
import { array, optional, picklist, string } from "valibot";

const helpers = new Map<string, (...args: never[]) => unknown>(
  Object.entries({
    command: argix.command,
    meta: argix.meta,
    option: argix.option,
    flag: argix.flag,
    count: argix.count,
    argument: argix.argument,
    rest: argix.rest,
    parser: argix.parser,
    string,
    optional,
    picklist,
    array,
  }),
);

function read(node: Expression | SpreadElement | Pattern): unknown {
  switch (node.type) {
    case "Literal":
      if (["boolean", "number", "string"].includes(typeof node.value))
        return node.value;
      break;
    case "ArrayExpression":
      return node.elements.map((item) => item && read(item));
    case "ObjectExpression": {
      const object = Object.create(null);
      for (const prop of node.properties) {
        if (prop.type === "SpreadElement") {
          Object.assign(object, read(prop.argument));
        } else if (
          !prop.computed &&
          prop.key.type === "Identifier" &&
          prop.kind === "init"
        ) {
          object[prop.key.name] = read(prop.value);
        } else throw new Error("Use plain property names.");
      }
      return object;
    }
    case "CallExpression": {
      const fn =
        node.callee.type === "Identifier" && helpers.get(node.callee.name);
      if (fn) return Reflect.apply(fn, undefined, node.arguments.map(read));
      break;
    }
  }
  throw new Error("Use Argix declarations, string() and literal values only.");
}

export function declaration(source: string) {
  const { body } = parse(source, { ecmaVersion: 2022 });
  if (body.length !== 1 || body[0].type !== "ExpressionStatement")
    throw new Error("Enter one command({ ... }) declaration.");
  return read(body[0].expression) as argix.AnyCommand;
}
export function describe(source: string) {
  return argix.inspect(declaration(source));
}

export function snippet(source: string) {
  const names = [...helpers.keys()].filter((name) =>
    new RegExp(`\\b${name}\\s*\\(`).test(source),
  );
  const validators = names.filter((name) =>
    ["string", "optional", "array", "picklist"].includes(name),
  );
  const schema = validators.length
    ? `import { ${validators.join(", ")} } from "valibot";\n`
    : "";
  return `import { ${names.filter((name) => !validators.includes(name)).join(", ")} } from "@argix/describe";\n${schema}\nconst cli = ${source.trim().replace(/;$/, "")};`;
}
