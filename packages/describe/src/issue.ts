export interface Issue {
  readonly code: string;
  readonly severity: "error" | "warning";
  readonly message: string;
  readonly path?: readonly PropertyKey[];
  readonly suggestions?: readonly string[];
}

export class DefinitionError extends Error {
  readonly issues: readonly Issue[];

  constructor(issues: readonly Issue[]) {
    const first = issues[0]?.message ?? "invalid definition";
    super(
      issues.length > 1 ? `${first} (and ${issues.length - 1} more)` : first,
    );
    this.name = "DefinitionError";
    this.issues = Object.freeze([...issues]);
  }
}

export function error(
  code: string,
  message: string,
  path: readonly PropertyKey[] = [],
): Issue {
  return Object.freeze({
    code,
    severity: "error",
    message,
    path: Object.freeze([...path]),
  });
}
