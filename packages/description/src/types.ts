import type { StandardSchemaV1 } from "@standard-schema/spec";
import type {
  commandTag,
  lazyTag,
  memberTag,
  metaTag,
  parserTag,
  typesTag,
} from "./symbols.js";

export type Extensions = { readonly [key: symbol]: unknown };

export interface Deprecated {
  readonly since?: string;
  readonly removal?: string;
  readonly replacement?: string;
  readonly message?: string;
}

interface Common extends Extensions {
  readonly description?: string;
  readonly hidden?: boolean;
  readonly group?: string;
  readonly deprecated?: Deprecated;
}

export interface ArgumentConfig extends Common {
  readonly name?: string;
  readonly metavar?: string;
}

export interface RestConfig extends Common {
  readonly name?: string;
  readonly metavar?: string;
}

interface OptionBase extends Common {
  readonly name?: string;
  readonly alias?: string | readonly string[];
  readonly metavar?: string;
}

/** `multiple: true` options cannot be bound to an environment variable. */
export type OptionConfig = OptionBase &
  (
    | { readonly multiple?: false; readonly env?: string }
    | { readonly multiple: true; readonly env?: undefined }
  );

export interface FlagConfig extends Common {
  readonly name?: string;
  readonly alias?: string | readonly string[];
  readonly default?: boolean;
  readonly negatable?: boolean;
  readonly env?: string;
}

export interface CountConfig extends Common {
  readonly name?: string;
  readonly alias?: string | readonly string[];
  readonly env?: string;
}

export type DuplicatePolicy = "last" | "reject";

export interface ParserConfig {
  readonly shortGroups?: boolean;
  readonly shortAttachedValues?: boolean;
  readonly duplicates?: DuplicatePolicy;
}

export interface ParserPolicy {
  readonly shortGroups: boolean;
  readonly shortAttachedValues: boolean;
  readonly duplicates: DuplicatePolicy;
}

export interface MetaConfig extends Extensions {
  readonly name?: string;
  readonly version?: string;
  readonly description?: string;
  readonly alias?: string | readonly string[];
  readonly defaultCommand?: string;
  readonly examples?: readonly string[];
  readonly hidden?: boolean;
  readonly group?: string;
  readonly deprecated?: Deprecated;
}

export interface LazyConfig extends Common {
  readonly name?: string;
  readonly alias?: string | readonly string[];
}

export type MemberKind = "argument" | "option" | "flag" | "count" | "rest";

/** Internal runtime shape of a member; not part of the public surface. */
export interface MemberDescriptor {
  readonly kind: MemberKind;
  readonly schema: StandardSchemaV1 | undefined;
  readonly config: Readonly<Record<string, any>> & Extensions;
}

export interface Member<K extends MemberKind, O, C> {
  readonly [memberTag]: MemberDescriptor;
  readonly [typesTag]?: {
    readonly kind: K;
    readonly output: O;
    readonly config: C;
  };
}

export type Argument<O> = Member<"argument", O, ArgumentConfig>;
export type Option<O, C = OptionConfig> = Member<"option", O, C>;
export type Flag<C = FlagConfig> = Member<"flag", boolean, C>;
export type Count<C = CountConfig> = Member<"count", number, C>;
export type Rest = Member<"rest", readonly string[], RestConfig>;
export type AnyMember = Member<MemberKind, any, any>;

export interface Command<M = any> {
  readonly [commandTag]: unknown;
  readonly [typesTag]?: { readonly members: M };
}
export type AnyCommand = Command<any>;

export interface Lazy<C extends AnyCommand = AnyCommand, Cfg = LazyConfig> {
  readonly [lazyTag]: unknown;
  readonly [typesTag]?: { readonly command: C; readonly config: Cfg };
}
export type AnyLazy = Lazy<any, any>;

/** What may be spread or placed into `command({...})`. */
export interface Members {
  readonly [key: string]: AnyMember | AnyCommand | AnyLazy;
  readonly [metaTag]?: MetaConfig;
  readonly [parserTag]?: ParserConfig;
  readonly [key: symbol]: unknown;
}

// ---------------------------------------------------------------- inference

type Simplify<T> = { [K in keyof T]: T[K] } & {};
type StrKeys<M> = Extract<keyof M, string>;
type Types<X> = X extends { readonly [typesTag]?: infer T }
  ? NonNullable<T>
  : never;
type KindOf<X> = Types<X> extends { readonly kind: infer K } ? K : never;
type OutputOf<X> = Types<X> extends { readonly output: infer O } ? O : never;
type ConfigOf<X> = Types<X> extends { readonly config: infer C } ? C : never;

type KeysWhere<M, P> = {
  [K in StrKeys<M>]: M[K] extends P ? K : never;
}[StrKeys<M>];
type ValueKeys<M> = KeysWhere<M, AnyMember>;
type ChildKeys<M> = KeysWhere<M, AnyCommand | AnyLazy>;
type InheritableKeys<M> = {
  [K in ValueKeys<M>]: KindOf<M[K]> extends "option" | "flag" | "count"
    ? K
    : never;
}[ValueKeys<M>];

type Own<M> = Simplify<{ readonly [K in ValueKeys<M>]: OutputOf<M[K]> }>;
type Inheritable<M> = { readonly [K in InheritableKeys<M>]: OutputOf<M[K]> };

type MembersOf<C> =
  C extends Command<infer M>
    ? M
    : C extends Lazy<infer L, any>
      ? MembersOf<L>
      : never;

export type Kebab<
  S extends string,
  P extends string = "",
> = S extends `${infer C}${infer R}`
  ? `${NeedsSep<C, P, R> extends true ? "-" : ""}${Lowercase<C>}${Kebab<R, C>}`
  : "";
type IsUpper<C extends string> = C extends Lowercase<C> ? false : true;
type NeedsSep<C extends string, P extends string, R extends string> =
  IsUpper<C> extends true
    ? P extends ""
      ? false
      : P extends "-" | "_"
        ? false
        : IsUpper<P> extends false
          ? true
          : R extends `${infer F}${string}`
            ? F extends Uppercase<F>
              ? false
              : true
            : false
    : false;

type ChildName<K, C> =
  C extends Lazy<any, infer Cfg>
    ? Cfg extends { readonly name: infer N extends string }
      ? N
      : Kebab<K & string>
    : MembersOf<C> extends {
          readonly [metaTag]: { readonly name: infer N extends string };
        }
      ? N
      : Kebab<K & string>;

type Join<P extends string, N extends string> = P extends "" ? N : `${P} ${N}`;

type Leaves<M, P extends string, Inh> = [ChildKeys<M>] extends [never]
  ? { readonly command: P; readonly data: Simplify<Inh & Own<M>> }
  : {
      [K in ChildKeys<M>]: Leaves<
        MembersOf<M[K]>,
        Join<P, ChildName<K, M[K]>>,
        Inh & Inheritable<M>
      >;
    }[ChildKeys<M>];

/**
 * A command without subcommands yields its values. A command with subcommands
 * yields a flat union of `{ command: "space separated path", data: values }`,
 * where data includes options inherited from ancestors.
 */
export type InferOutput<C extends AnyCommand> = [
  ChildKeys<MembersOf<C>>,
] extends [never]
  ? Own<MembersOf<C>>
  : Leaves<MembersOf<C>, "", {}>;

/** Union of runnable command paths of a command tree ("" for a leaf root). */
export type CommandPath<C extends AnyCommand> = [
  ChildKeys<MembersOf<C>>,
] extends [never]
  ? ""
  : PathOf<Leaves<MembersOf<C>, "", {}>>;
type PathOf<L> = L extends { readonly command: infer P extends string }
  ? P
  : never;

// ---------------------------------------------------------- conflict checks

type Spell<S extends string> = S extends `${string}${infer R}`
  ? R extends ""
    ? `-${S}`
    : `--${S}`
  : never;
type NameOf<K, C> = C extends { readonly name: infer N extends string }
  ? N
  : Kebab<K & string>;
type AliasesOf<C> = C extends { readonly alias: infer A }
  ? A extends string
    ? A
    : A extends readonly (infer E)[]
      ? E & string
      : never
  : never;
type Negation<K, C> = C extends { readonly negatable: true }
  ? `no-${NameOf<K, C>}`
  : never;
type Spellings<K, X> =
  KindOf<X> extends "option" | "flag" | "count"
    ? Spell<
        | NameOf<K, ConfigOf<X>>
        | AliasesOf<ConfigOf<X>>
        | Negation<K, ConfigOf<X>>
      >
    : never;
type PairsOf<K, S> = S extends string
  ? string extends S
    ? never
    : [K, S]
  : never;
type Pairs<M> = {
  [K in StrKeys<M>]: PairsOf<K, Spellings<K, M[K]>>;
}[StrKeys<M>];
type DupSpellings<M, P = Pairs<M>> = P extends [infer K, infer S]
  ? [Exclude<Extract<Pairs<M>, [any, S]>, [K, S]>] extends [never]
    ? never
    : S
  : never;

/** Resolves to `unknown` unless two members share an ambiguous spelling in one scope. */
export type Check<M> = [DupSpellings<M>] extends [never]
  ? unknown
  : {
      readonly "~definition-error": `ambiguous spelling ${DupSpellings<M> & string}`;
    };
