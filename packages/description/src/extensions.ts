import {
  commandTag,
  lazyTag,
  memberTag,
  metaTag,
  parserTag,
  typesTag,
} from "./symbols.js";
import type { Extensions } from "./types.js";

const reserved = new Set<symbol>([
  commandTag,
  lazyTag,
  memberTag,
  metaTag,
  parserTag,
  typesTag,
]);

/** Collects third-party symbol-keyed metadata, skipping this library's private symbols. */
export function extensionsOf(source: object): Extensions {
  const out: Record<symbol, unknown> = {};
  for (const key of Object.getOwnPropertySymbols(source)) {
    if (reserved.has(key)) continue;
    if (!Object.prototype.propertyIsEnumerable.call(source, key)) continue;
    out[key] = (source as Record<symbol, unknown>)[key];
  }
  return Object.freeze(out);
}
