import type { StandardSchemaV1 } from "@standard-schema/spec";
import type {
  commandTag,
  helpTag,
  lazyTag,
  memberTag,
  metaTag,
  parserTag,
  typesTag,
  versionTag,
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
  readonly required?: boolean;
  readonly defaultDescription?: string;
}

export interface RestConfig extends Common {
  readonly name?: string;
  readonly metavar?: string;
}

interface OptionBase extends Common {
  readonly name?: string;
  readonly alias?: string | readonly string[];
  readonly metavar?: string;
  readonly required?: boolean;
  readonly defaultDescription?: string;
}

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
  readonly unknownOptions?: "ignore" | "reject";
  readonly optionPlacement?: "scoped" | "anywhere";
  readonly optionValues?: "safe" | "next";
}

export interface ParserPolicy {
  readonly shortGroups: boolean;
  readonly shortAttachedValues: boolean;
  readonly duplicates: DuplicatePolicy;
  readonly unknownOptions: "ignore" | "reject";
  readonly optionPlacement: "scoped" | "anywhere";
  readonly optionValues: "safe" | "next";
}

export interface HelpConfig {
  readonly alias?: string | readonly string[];
  readonly description?: string;
  readonly hidden?: boolean;
}
export type VersionConfig = HelpConfig;
export interface VersionDeclaration {
  readonly value: string;
  readonly config: VersionConfig;
}

export interface MetaConfig extends Extensions {
  readonly name?: string;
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

export interface MemberConfig extends Extensions {
  readonly name?: string;
  readonly alias?: string | readonly string[];
  readonly description?: string;
  readonly metavar?: string;
  readonly hidden?: boolean;
  readonly group?: string;
  readonly deprecated?: Deprecated;
  readonly multiple?: boolean;
  readonly env?: string;
  readonly default?: boolean;
  readonly negatable?: boolean;
  readonly required?: boolean;
  readonly defaultDescription?: string;
}

export interface MemberDescriptor {
  readonly kind: MemberKind;
  readonly schema: StandardSchemaV1 | undefined;
  readonly config: Readonly<MemberConfig>;
}

export type Empty = Record<never, never>;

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
export type AnyMember = Member<MemberKind, unknown, unknown>;

export interface Command<M = unknown, Meta = unknown> {
  readonly [commandTag]: unknown;
  readonly [typesTag]?: { readonly members: M; readonly meta: Meta };
}
export type AnyCommand = Command<unknown, unknown>;

export interface Lazy<C extends AnyCommand = AnyCommand, Cfg = LazyConfig> {
  readonly [lazyTag]: unknown;
  readonly [typesTag]?: { readonly command: C; readonly config: Cfg };
}
export type AnyLazy = Lazy<AnyCommand, unknown>;

export interface Members {
  readonly [key: string]: AnyMember | AnyCommand | AnyLazy;
  readonly [metaTag]?: MetaConfig;
  readonly [parserTag]?: ParserConfig;
  readonly [helpTag]?: HelpConfig | false;
  readonly [versionTag]?: VersionDeclaration;
  readonly [key: symbol]: unknown;
}

// ---------------------------------------------------------------- inference

type Simplify<T> = { [K in keyof T]: T[K] };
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
  C extends Command<infer M, unknown>
    ? M
    : C extends Lazy<infer L, unknown>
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
  C extends Lazy<AnyCommand, infer Cfg>
    ? Cfg extends { readonly name: infer N extends string }
      ? N
      : Kebab<K & string>
    : C extends Command<unknown, infer Meta>
      ? Meta extends { readonly name: infer N extends string }
        ? N
        : Kebab<K & string>
      : Kebab<K & string>;

type Join<P extends string, N extends string> = P extends "" ? N : `${P} ${N}`;

type Leaves<M, P extends string, Inh> = [ChildKeys<M>] extends [never]
  ? Simplify<{ readonly command: P } & Inh & Own<M>>
  : {
      [K in ChildKeys<M>]: Leaves<
        MembersOf<M[K]>,
        Join<P, ChildName<K, M[K]>>,
        Inh & Inheritable<M>
      >;
    }[ChildKeys<M>];

/**
 * Without subcommands: the values object. With subcommands: a flat union of
 * `{ command: "space separated path", ...inherited and own values }`.
 */
export type InferOutput<C extends AnyCommand> = [
  ChildKeys<MembersOf<C>>,
] extends [never]
  ? Own<MembersOf<C>>
  : Leaves<MembersOf<C>, "", unknown>;

export type CommandPath<C extends AnyCommand> = [
  ChildKeys<MembersOf<C>>,
] extends [never]
  ? ""
  : PathOf<Leaves<MembersOf<C>, "", unknown>>;
type PathOf<L> = L extends { readonly command: infer P extends string }
  ? P
  : never;

type Literal<S extends string> = S extends unknown
  ? Empty extends Record<S, 1>
    ? never
    : S
  : never;

type RawInput<S extends StandardSchemaV1, Raw> =
  unknown extends StandardSchemaV1.InferInput<S>
    ? unknown
    : [
          Extract<
            Exclude<StandardSchemaV1.InferInput<S>, undefined>,
            Exclude<Raw, undefined>
          >,
        ] extends [never]
      ? {
          readonly "~input-error": "schema input is incompatible with the raw CLI value";
        }
      : unknown;

export type ScalarSchema<S extends StandardSchemaV1> = S &
  RawInput<S, string | undefined>;
export type ListSchema<S extends StandardSchemaV1> = S &
  RawInput<S, readonly string[] | undefined>;

type Spell<S extends string> = S extends `${string}${infer R}`
  ? R extends ""
    ? `-${S}`
    : `--${S}`
  : never;
type NameOf<K, C> = "name" extends keyof C
  ? C extends { readonly name: infer N extends string }
    ? Literal<N>
    : never
  : Kebab<K & string>;
type AliasesOf<C> = C extends { readonly alias: infer A }
  ? Literal<
      A extends string
        ? A
        : A extends readonly (infer E extends string)[]
          ? E
          : never
    >
  : never;
type Negation<K, C> = C extends { readonly negatable: true }
  ? Literal<`no-${NameOf<K, C>}`>
  : never;
type Spellings<K, X> =
  KindOf<X> extends "option" | "flag" | "count"
    ?
        | Spell<NameOf<K, ConfigOf<X>>>
        | Spell<AliasesOf<ConfigOf<X>>>
        | Spell<Negation<K, ConfigOf<X>>>
    : never;
type Pairs<M> = {
  [K in StrKeys<M>]: Spellings<K, M[K]> extends infer S
    ? S extends string
      ? [K, S]
      : never
    : never;
}[StrKeys<M>];
type DupSpellings<M, P = Pairs<M>> = P extends [infer K, infer S]
  ? [Exclude<Extract<Pairs<M>, [unknown, S]>, [K, S]>] extends [never]
    ? never
    : S
  : never;

type DescendantKeys<M, Depth extends unknown[] = []> = Depth["length"] extends 8
  ? never
  :
      | Literal<ValueKeys<M>>
      | {
          [K in ChildKeys<M>]: DescendantKeys<
            MembersOf<M[K]>,
            [...Depth, unknown]
          >;
        }[ChildKeys<M>];
type FieldCollisions<M> =
  | {
      [K in ChildKeys<M>]: Extract<
        Literal<InheritableKeys<M>>,
        DescendantKeys<MembersOf<M[K]>>
      >;
    }[ChildKeys<M>]
  | ([ChildKeys<M>] extends [never]
      ? never
      : Extract<"command", DescendantKeys<M>>);

type Problems<M> =
  | `ambiguous spelling ${DupSpellings<M> & string}`
  | `output field "${FieldCollisions<M> & string}" is declared twice in one command path`;

export type Check<M> = [Problems<M>] extends [never]
  ? unknown
  : { readonly "~definition-error": Problems<M> };
