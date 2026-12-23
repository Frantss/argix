import {
  command,
  flag,
  type Issue,
  inspect,
  type OptionLikeInfo,
  type ParserPolicy,
} from "@argix/describe";

export interface OptionToken {
  readonly option: OptionLikeInfo;
  readonly value: string | boolean;
  readonly spelling: string;
}

export type Token =
  | { readonly kind: "request"; readonly request: "help" | "version" }
  | { readonly kind: "word"; readonly value: string }
  | { readonly kind: "end" }
  | { readonly kind: "unknown" }
  | { readonly kind: "error"; readonly issue: Issue }
  | {
      readonly kind: "options";
      readonly items: readonly OptionToken[];
      readonly consumed: number;
    };

const negativeNumber = /^-(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

function usage(code: string, message: string, option: OptionLikeInfo): Token {
  return {
    kind: "error",
    issue: { code, severity: "error", message, path: [option.key] },
  };
}

function names(option: OptionLikeInfo): string[] {
  return [option.name, ...option.aliases];
}

function isShort(name: string): boolean {
  return [...name].length === 1;
}

function isValue(token: string, shorts: ReadonlyMap<string, unknown>): boolean {
  if (token === "--" || !token.startsWith("-") || token === "-") {
    return token !== "--";
  }
  return negativeNumber.test(token) && !shorts.has(token[1] as string);
}

function missing(option: OptionLikeInfo, spelling: string): Token {
  return usage("missing-value", `Option ${spelling} requires a value`, option);
}

const [helpFlag, versionFlag] = inspect(
  command({ help: flag({ alias: "h" }), version: flag({ alias: "V" }) }),
).options;

export function scanner(
  options: readonly OptionLikeInfo[],
  policy: ParserPolicy,
  requests?: boolean,
) {
  const longs = new Map<string, OptionLikeInfo>();
  const shorts = new Map<string, OptionLikeInfo>();
  const negations = new Map<string, OptionLikeInfo>();
  for (const option of options) {
    for (const name of names(option)) {
      if (isShort(name)) shorts.set(name, option);
      else longs.set(name, option);
    }
    if (option.kind === "flag" && option.negatable)
      negations.set(`no-${option.name}`, option);
  }

  if (requests !== undefined) {
    if (!longs.has("help")) longs.set("help", helpFlag);
    if (!shorts.has("h")) shorts.set("h", helpFlag);
    if (requests) {
      if (!longs.has("version")) longs.set("version", versionFlag);
      if (!shorts.has("V")) shorts.set("V", versionFlag);
    }
  }
  function scan(argv: readonly string[], index: number): Token {
    const arg = argv[index];
    if (arg === undefined || arg === "--") return { kind: "end" };
    if (!arg.startsWith("-") || arg === "-")
      return { kind: "word", value: arg };
    if (negativeNumber.test(arg) && !shorts.has(arg[1] as string))
      return { kind: "word", value: arg };

    const next = argv[index + 1];

    if (arg.startsWith("--")) {
      const body = arg.slice(2);
      const eq = body.indexOf("=");
      const name = eq === -1 ? body : body.slice(0, eq);
      const inline = eq === -1 ? undefined : body.slice(eq + 1);
      const spelling = `--${name}`;
      const direct = longs.get(name);
      const option = direct ?? negations.get(name);
      if (option === undefined) return { kind: "unknown" };
      if (option.kind !== "option") {
        if (inline !== undefined)
          return usage(
            "unexpected-value",
            `${option.kind === "count" ? "Counter" : "Flag"} ${spelling} does not take a value`,
            option,
          );
        const value = direct !== undefined;
        return {
          kind: "options",
          items: [{ option, value, spelling }],
          consumed: 1,
        };
      }
      if (inline !== undefined)
        return {
          kind: "options",
          items: [{ option, value: inline, spelling }],
          consumed: 1,
        };
      if (next === undefined || !isValue(next, shorts))
        return missing(option, spelling);
      return {
        kind: "options",
        items: [{ option, value: next, spelling }],
        consumed: 2,
      };
    }

    const chars = [...arg.slice(1)];
    const items: OptionToken[] = [];
    let valueOption:
      | {
          option: OptionLikeInfo;
          spelling: string;
          attached: string | undefined;
        }
      | undefined;
    let inlineOn: OptionLikeInfo | undefined;
    for (let i = 0; i < chars.length; i++) {
      const char = chars[i] as string;
      const previous = items[items.length - 1];
      if (char === "=" && previous !== undefined) {
        inlineOn = previous.option;
        break;
      }
      const option = shorts.get(char);
      if (option === undefined) return { kind: "unknown" };
      const spelling = `-${char}`;
      if (option.kind === "option") {
        const rest = chars.slice(i + 1).join("");
        valueOption = {
          option,
          spelling,
          attached: rest === "" ? undefined : rest,
        };
        break;
      }
      items.push({ option, value: true, spelling });
    }

    if (inlineOn !== undefined)
      return usage(
        "unexpected-value",
        `${inlineOn.kind === "count" ? "Counter" : "Flag"} ${items.at(-1)?.spelling} does not take a value`,
        inlineOn,
      );

    if (
      items.length + Number(valueOption !== undefined) > 1 &&
      !policy.shortGroups
    ) {
      return usage(
        "short-groups-disabled",
        `Combined short switches such as ${arg} are not allowed`,
        items[0].option,
      );
    }

    if (valueOption === undefined) {
      return { kind: "options", items, consumed: 1 };
    }

    const { option, spelling, attached } = valueOption;
    if (attached !== undefined) {
      let value = attached;
      if (attached.startsWith("=")) value = attached.slice(1);
      else if (!policy.shortAttachedValues)
        return usage(
          "short-attached-values-disabled",
          `Attached values such as ${arg} are not allowed; use ${spelling} VALUE or ${spelling}=VALUE`,
          option,
        );
      return {
        kind: "options",
        items: [...items, { option, value, spelling }],
        consumed: 1,
      };
    }
    if (next === undefined || !isValue(next, shorts))
      return missing(option, spelling);
    return {
      kind: "options",
      items: [...items, { option, value: next, spelling }],
      consumed: 2,
    };
  }
  if (requests === undefined) return scan;
  return (argv: readonly string[], index: number): Token => {
    const token = scan(argv, index);
    if (token.kind === "options") {
      for (const { option } of token.items) {
        if (option === helpFlag) return { kind: "request", request: "help" };
        if (option === versionFlag)
          return { kind: "request", request: "version" };
      }
    }
    return token;
  };
}
