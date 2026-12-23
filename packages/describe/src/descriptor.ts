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
      readonly name: string;
      readonly type: "member";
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
}

export interface LazyDescriptor {
  readonly loader: () => PromiseLike<unknown>;
  readonly config: Readonly<LazyConfig>;
  pending: Promise<AnyCommand> | undefined;
}
