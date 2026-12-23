import {
  commandTag,
  helpTag,
  lazyTag,
  memberTag,
  metaTag,
  parserTag,
  typesTag,
  versionTag,
} from "./symbols.js";
import type { Extensions } from "./types.js";

export const EMPTY_EXTENSIONS: Extensions = Object.freeze({});

/** Collects third-party symbol-keyed metadata, skipping this library's private symbols. */
export function extensionsOf(source: object): Extensions {
  const symbols = Object.getOwnPropertySymbols(source);
  const len = symbols.length;
  if (len === 0) return EMPTY_EXTENSIONS;
  let out: Record<symbol, unknown> | undefined;
  for (let i = 0; i < len; i++) {
    const key = symbols[i] as symbol;
    if (
      key === commandTag ||
      key === lazyTag ||
      key === memberTag ||
      key === metaTag ||
      key === parserTag ||
      key === helpTag ||
      key === versionTag ||
      key === typesTag
    ) {
      continue;
    }
    if (!Object.prototype.propertyIsEnumerable.call(source, key)) continue;
    if (out === undefined) out = {};
    out[key] = (source as Record<symbol, unknown>)[key];
  }
  return out === undefined ? EMPTY_EXTENSIONS : Object.freeze(out);
}
