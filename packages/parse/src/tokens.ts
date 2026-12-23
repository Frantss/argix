import type {
  BuiltinInfo,
  CommandInfo,
  Issue,
  OptionLikeInfo,
  ParserPolicy,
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

export interface Requests {
  readonly help: OptionLikeInfo | undefined;
  readonly version: OptionLikeInfo | undefined;
}

export type OptionDict = Readonly<Record<string, OptionLikeInfo | undefined>>;

export interface ScannerTables {
  readonly longs: OptionDict;
  readonly shorts: OptionDict;
  readonly negations: OptionDict;
  readonly help: OptionLikeInfo | undefined;
  readonly version: OptionLikeInfo | undefined;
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
  shorts: OptionDict,
  values: ParserPolicy["optionValues"] = "safe",
): boolean {
  if (values === "next") return true;
  if (token.length === 0 || token.charCodeAt(0) !== 45 || token === "-") {
    return true;
  }
  if (token === "--") return false;
  return isNegativeNumber(token) && shorts[token[1] as string] === undefined;
}

function missing(option: OptionLikeInfo, spelling: string): Token {
  return usage("missing-value", `Option ${spelling} requires a value`, option);
}

const EMPTY_EXTENSIONS = Object.freeze({});
const EMPTY_OPTION_DICT: OptionDict = Object.freeze(Object.create(null));

function builtinOption(
  key: "help" | "version",
  info: BuiltinInfo,
): OptionLikeInfo {
  const aliases: string[] = [];
  for (let i = 0; i < info.aliases.length; i++) {
    const alias = info.aliases[i] as string;
    if (alias !== key) aliases.push(alias);
  }
  return {
    kind: "flag",
    key,
    name: key,
    aliases,
    default: undefined,
    negatable: false,
    env: undefined,
    description: info.description.length > 0 ? info.description : undefined,
    hidden: info.hidden,
    group: undefined,
    deprecated: undefined,
    extensions: EMPTY_EXTENSIONS,
  };
}

const requestsCache = new WeakMap<CommandInfo, Requests>();

export function requestsOf(root: CommandInfo): Requests {
  let requests = requestsCache.get(root);
  if (requests === undefined) {
    requests = {
      help:
        root.help === undefined ? undefined : builtinOption("help", root.help),
      version:
        root.versionFlag === undefined
          ? undefined
          : builtinOption("version", root.versionFlag),
    };
    requestsCache.set(root, requests);
  }
  return requests;
}

function addBuiltin(
  longs: Record<string, OptionLikeInfo | undefined>,
  shorts: Record<string, OptionLikeInfo | undefined>,
  builtin: OptionLikeInfo | undefined,
) {
  if (builtin === undefined) return;
  const name = builtin.name;
  const nameTable = isShortName(name) ? shorts : longs;
  if (nameTable[name] === undefined) nameTable[name] = builtin;
  const aliases = builtin.aliases;
  for (let i = 0; i < aliases.length; i++) {
    const alias = aliases[i] as string;
    const table = isShortName(alias) ? shorts : longs;
    if (table[alias] === undefined) table[alias] = builtin;
  }
}

export function buildTables(
  options: readonly OptionLikeInfo[],
  requests?: Requests,
): ScannerTables {
  const longs: Record<string, OptionLikeInfo | undefined> = Object.create(null);
  let shorts: Record<string, OptionLikeInfo | undefined> | undefined;
  let negations: Record<string, OptionLikeInfo | undefined> | undefined;
  for (let i = 0; i < options.length; i++) {
    const option = options[i] as OptionLikeInfo;
    const name = option.name;
    if (isShortName(name)) {
      if (shorts === undefined) shorts = Object.create(null);
      (shorts as Record<string, OptionLikeInfo | undefined>)[name] = option;
    } else {
      longs[name] = option;
    }
    const aliases = option.aliases;
    for (let j = 0; j < aliases.length; j++) {
      const alias = aliases[j] as string;
      if (isShortName(alias)) {
        if (shorts === undefined) shorts = Object.create(null);
        (shorts as Record<string, OptionLikeInfo | undefined>)[alias] = option;
      } else {
        longs[alias] = option;
      }
    }
    if (option.kind === "flag" && option.negatable) {
      if (negations === undefined) negations = Object.create(null);
      (negations as Record<string, OptionLikeInfo | undefined>)[`no-${name}`] =
        option;
    }
  }
  const help = requests?.help;
  const version = requests?.version;
  if (help !== undefined || version !== undefined) {
    if (shorts === undefined) shorts = Object.create(null);
    addBuiltin(
      longs,
      shorts as Record<string, OptionLikeInfo | undefined>,
      help,
    );
    addBuiltin(
      longs,
      shorts as Record<string, OptionLikeInfo | undefined>,
      version,
    );
  }
  return {
    longs,
    shorts: shorts ?? EMPTY_OPTION_DICT,
    negations: negations ?? EMPTY_OPTION_DICT,
    help,
    version,
  };
}

function requestOf(tables: ScannerTables, option: OptionLikeInfo) {
  if (option === tables.help) return HELP_TOKEN;
  if (option === tables.version) return VERSION_TOKEN;
  return undefined;
}

function requestIn(tables: ScannerTables, items: readonly OptionToken[]) {
  for (let k = 0; k < items.length; k++) {
    const request = requestOf(tables, (items[k] as OptionToken).option);
    if (request !== undefined) return request;
  }
  return undefined;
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
  const { longs, shorts, negations } = tables;
  if (isNegativeNumber(arg) && shorts[arg[1] as string] === undefined) {
    return { kind: "word", value: arg };
  }

  const next = index + 1 < end ? argv[index + 1] : undefined;

  if (arg.charCodeAt(1) === 45) {
    // Long option: --...
    const eq = arg.indexOf("=", 2);
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq);
    const inline = eq === -1 ? undefined : arg.slice(eq + 1);
    const direct = longs[name];
    const option = direct ?? negations[name];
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
      const request = requestOf(tables, option);
      if (request !== undefined) return request;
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
    if (
      next === undefined ||
      !isValueToken(next, shorts, policy.optionValues)
    ) {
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
    const option = shorts[char];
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
    const request = requestIn(tables, items);
    if (request !== undefined) return request;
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
    const request = requestIn(tables, items);
    if (request !== undefined) return request;
    return { kind: "options", items, consumed: 1 };
  }

  if (next === undefined || !isValueToken(next, shorts, policy.optionValues)) {
    return missing(valueOption, valueSpelling);
  }
  items.push({ option: valueOption, value: next, spelling: valueSpelling });
  const request = requestIn(tables, items);
  if (request !== undefined) return request;
  return { kind: "options", items, consumed: 2 };
}

export function scanner(
  options: readonly OptionLikeInfo[],
  policy: ParserPolicy,
  requests?: Requests,
) {
  const tables = buildTables(options, requests);
  return (argv: readonly string[], index: number): Token =>
    scanWithTables(tables, policy, argv, index);
}
