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

export interface ScannerTables {
  readonly longs: Map<string, OptionLikeInfo>;
  readonly shorts: Map<string, OptionLikeInfo>;
  readonly negations: Map<string, OptionLikeInfo>;
  readonly hasRequests: boolean;
}

const negativeNumber = /^-(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/;

const END_TOKEN: Token = { kind: "end" };
const UNKNOWN_TOKEN: Token = { kind: "unknown" };
const HELP_TOKEN: Token = { kind: "request", request: "help" };
const VERSION_TOKEN: Token = { kind: "request", request: "version" };

function usage(code: string, message: string, option: OptionLikeInfo): Token {
  return {
    kind: "error",
    issue: { code, severity: "error", message, path: [option.key] },
  };
}

function isShortName(name: string): boolean {
  const len = name.length;
  if (len === 1) return true;
  if (len === 2) {
    const c0 = name.charCodeAt(0);
    const c1 = name.charCodeAt(1);
    return c0 >= 0xd800 && c0 <= 0xdbff && c1 >= 0xdc00 && c1 <= 0xdfff;
  }
  return false;
}

export function isNegativeNumber(token: string): boolean {
  if (token.length < 2 || token.charCodeAt(0) !== 45) return false;
  const c1 = token.charCodeAt(1);
  if ((c1 < 48 || c1 > 57) && c1 !== 46) return false;
  return negativeNumber.test(token);
}

export function isValueToken(
  token: string,
  shorts: ReadonlyMap<string, unknown>,
): boolean {
  if (token.length === 0 || token.charCodeAt(0) !== 45 || token === "-") {
    return true;
  }
  if (token === "--") return false;
  return isNegativeNumber(token) && !shorts.has(token[1] as string);
}

function missing(option: OptionLikeInfo, spelling: string): Token {
  return usage("missing-value", `Option ${spelling} requires a value`, option);
}

export const [helpFlag, versionFlag] = inspect(
  command({ help: flag({ alias: "h" }), version: flag({ alias: "V" }) }),
).options as [OptionLikeInfo, OptionLikeInfo];

export function buildTables(
  options: readonly OptionLikeInfo[],
  requests?: boolean,
): ScannerTables {
  const longs = new Map<string, OptionLikeInfo>();
  const shorts = new Map<string, OptionLikeInfo>();
  const negations = new Map<string, OptionLikeInfo>();
  for (let i = 0; i < options.length; i++) {
    const option = options[i] as OptionLikeInfo;
    const name = option.name;
    if (isShortName(name)) shorts.set(name, option);
    else longs.set(name, option);
    const aliases = option.aliases;
    for (let j = 0; j < aliases.length; j++) {
      const alias = aliases[j] as string;
      if (isShortName(alias)) shorts.set(alias, option);
      else longs.set(alias, option);
    }
    if (option.kind === "flag" && option.negatable) {
      negations.set(`no-${name}`, option);
    }
  }
  if (requests !== undefined) {
    if (!longs.has("help")) longs.set("help", helpFlag);
    if (!shorts.has("h")) shorts.set("h", helpFlag);
    if (requests) {
      if (!longs.has("version")) longs.set("version", versionFlag);
      if (!shorts.has("V")) shorts.set("V", versionFlag);
    }
  }
  return { longs, shorts, negations, hasRequests: requests !== undefined };
}

export function scanWithTables(
  tables: ScannerTables,
  policy: ParserPolicy,
  argv: readonly string[],
  index: number,
  end: number = argv.length,
): Token {
  if (index >= end) return END_TOKEN;
  const arg = argv[index];
  if (arg === undefined || arg === "--") return END_TOKEN;
  if (arg.length === 0 || arg.charCodeAt(0) !== 45 || arg === "-") {
    return { kind: "word", value: arg };
  }
  const { longs, shorts, negations, hasRequests } = tables;
  if (isNegativeNumber(arg) && !shorts.has(arg[1] as string)) {
    return { kind: "word", value: arg };
  }

  const next = index + 1 < end ? argv[index + 1] : undefined;

  if (arg.charCodeAt(1) === 45) {
    // Long option: --...
    const eq = arg.indexOf("=", 2);
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    const direct = longs.get(name);
    const option = direct ?? negations.get(name);
    if (option === undefined) return UNKNOWN_TOKEN;
    const spelling = eq === -1 ? arg : `--${name}`;
    if (option.kind !== "option") {
      if (inline !== undefined) {
        return usage(
          "unexpected-value",
          `${option.kind === "count" ? "Counter" : "Flag"} ${spelling} does not take a value`,
          option,
        );
      }
      if (hasRequests) {
        if (option === helpFlag) return HELP_TOKEN;
        if (option === versionFlag) return VERSION_TOKEN;
      }
      return {
        kind: "options",
        items: [{ option, value: direct !== undefined, spelling }],
        consumed: 1,
      };
    }
    if (inline !== undefined) {
      return {
        kind: "options",
        items: [{ option, value: inline, spelling }],
        consumed: 1,
      };
    }
    if (next === undefined || !isValueToken(next, shorts)) {
      return missing(option, spelling);
    }
    return {
      kind: "options",
      items: [{ option, value: next, spelling }],
      consumed: 2,
    };
  }

  // Short option(s): -...
  const len = arg.length;
  const items: OptionToken[] = [];
  let valueOption: OptionLikeInfo | undefined;
  let valueSpelling = "";
  let attached: string | undefined;
  let inlineOn: OptionLikeInfo | undefined;

  for (let i = 1; i < len; ) {
    const c0 = arg.charCodeAt(i);
    let step = 1;
    if (c0 >= 0xd800 && c0 <= 0xdbff && i + 1 < len) {
      const c1 = arg.charCodeAt(i + 1);
      if (c1 >= 0xdc00 && c1 <= 0xdfff) step = 2;
    }
    const char = step === 1 ? (arg[i] as string) : arg.slice(i, i + 2);
    if (char === "=" && items.length > 0) {
      inlineOn = (items[items.length - 1] as OptionToken).option;
      break;
    }
    const option = shorts.get(char);
    if (option === undefined) return UNKNOWN_TOKEN;
    const spelling = `-${char}`;
    if (option.kind === "option") {
      valueOption = option;
      valueSpelling = spelling;
      if (i + step < len) attached = arg.slice(i + step);
      break;
    }
    items.push({ option, value: true, spelling });
    i += step;
  }

  if (inlineOn !== undefined) {
    return usage(
      "unexpected-value",
      `${inlineOn.kind === "count" ? "Counter" : "Flag"} ${(items[items.length - 1] as OptionToken).spelling} does not take a value`,
      inlineOn,
    );
  }

  if (
    items.length + (valueOption !== undefined ? 1 : 0) > 1 &&
    !policy.shortGroups
  ) {
    return usage(
      "short-groups-disabled",
      `Combined short switches such as ${arg} are not allowed`,
      (items[0] as OptionToken).option,
    );
  }

  if (valueOption === undefined) {
    if (hasRequests) {
      for (let k = 0; k < items.length; k++) {
        const opt = (items[k] as OptionToken).option;
        if (opt === helpFlag) return HELP_TOKEN;
        if (opt === versionFlag) return VERSION_TOKEN;
      }
    }
    return { kind: "options", items, consumed: 1 };
  }

  if (attached !== undefined) {
    let value = attached;
    if (attached.charCodeAt(0) === 61) value = attached.slice(1);
    else if (!policy.shortAttachedValues) {
      return usage(
        "short-attached-values-disabled",
        `Attached values such as ${arg} are not allowed; use ${valueSpelling} VALUE or ${valueSpelling}=VALUE`,
        valueOption,
      );
    }
    items.push({ option: valueOption, value, spelling: valueSpelling });
    if (hasRequests) {
      for (let k = 0; k < items.length; k++) {
        const opt = (items[k] as OptionToken).option;
        if (opt === helpFlag) return HELP_TOKEN;
        if (opt === versionFlag) return VERSION_TOKEN;
      }
    }
    return { kind: "options", items, consumed: 1 };
  }

  if (next === undefined || !isValueToken(next, shorts)) {
    return missing(valueOption, valueSpelling);
  }
  items.push({ option: valueOption, value: next, spelling: valueSpelling });
  if (hasRequests) {
    for (let k = 0; k < items.length; k++) {
      const opt = (items[k] as OptionToken).option;
      if (opt === helpFlag) return HELP_TOKEN;
      if (opt === versionFlag) return VERSION_TOKEN;
    }
  }
  return { kind: "options", items, consumed: 2 };
}

export function scanner(
  options: readonly OptionLikeInfo[],
  policy: ParserPolicy,
  requests?: boolean,
) {
  const tables = buildTables(options, requests);
  return (argv: readonly string[], index: number): Token =>
    scanWithTables(tables, policy, argv, index);
}
