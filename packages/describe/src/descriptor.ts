import type {
  AnyCommand,
  Extensions,
  HelpConfig,
  LazyConfig,
  MemberDescriptor,
  MetaConfig,
  ParserConfig,
  VersionDeclaration,
} from "./types.js";

export type Entry =
  | {
      readonly key: string;
      readonly type: "member";
      readonly name: string;
      readonly member: MemberDescriptor;
    }
  | {
      readonly key: string;
      readonly type: "command";
      readonly command: CommandDescriptor;
    }
  | {
      readonly key: string;
      readonly type: "lazy";
      readonly lazy: LazyDescriptor;
    };

export interface CommandDescriptor {
  readonly entries: readonly Entry[];
  readonly meta: Readonly<MetaConfig>;
  readonly parser: Readonly<ParserConfig>;
  readonly help: HelpConfig | false | undefined;
  readonly version: VersionDeclaration | undefined;
  readonly extensions: Extensions;
  /** Every option spelling declared in this scope or below, mapped to a printable location. */
  readonly subtree: ReadonlyMap<string, string>;
  /** Every member output key declared in this scope or below, mapped to its relative path (string for own key, array for nested). */
  readonly subtreeKeys: ReadonlyMap<string, string | readonly string[]>;
}

export interface LazyDescriptor {
  readonly loader: () => PromiseLike<unknown>;
  readonly config: Readonly<LazyConfig>;
  pending: Promise<AnyCommand> | undefined;
}
