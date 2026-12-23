const guards = new Map([
  ["cliVal!==UNSET", "cli # Unset"],
  [
    'env!==undefined&&member.kind!=="argument"&&member.env!==undefined&&Object.hasOwn(env,member.env)&&env[member.env]!==undefined',
    String.raw`envUsable /\ env # Unset`,
  ],
  [
    "config!==undefined&&Object.hasOwn(config,key)&&config[key]!==undefined",
    "config # Unset",
  ],
]);
const values = new Map([
  ["cliVal", "cli"],
  ["env[member.env]", "env"],
  ["config[key]", "config"],
]);

function selection(source: string) {
  const compact = source.replace(/"[^"\n]*"|\s+/g, (part) =>
    part.startsWith('"') ? part : "",
  );
  const blocks = [
    ...compact.matchAll(
      /assign\(data,key,raw\);continue;\}(.+?)assign\(sources,key,source\);/g,
    ),
  ];
  if (blocks.length !== 2 || blocks[0][1] !== blocks[1][1])
    throw new Error("Review sync and async source selection");
  if (compact.split('letsource:Source="absent";letraw:unknown;').length !== 3)
    throw new Error("Review source initialization");
  const branches = blocks[0][1].split("}else").map((arm) => {
    const match = /^if\((.+)\)\{raw=([^;]+);source=("[a-z]+");\}?$/.exec(arm);
    const guard = match && guards.get(match[1]);
    const raw = match && values.get(match[2]);
    if (!match || !guard || !raw)
      throw new Error(`Unknown source selection branch: ${arm}`);
    return { guard, raw, source: match[3] };
  });
  return (field: "raw" | "source", fallback: string) =>
    branches.reduceRight(
      (rest, b) => `IF ${b.guard} THEN ${b[field]} ELSE ${rest}`,
      fallback,
    );
}

export function precedenceProof(source: string) {
  const pick = selection(source);
  return String.raw`---- MODULE Precedence ----
EXTENDS Naturals
CONSTANTS V, Valid, Unset, Default, Keys
ASSUME ValidSubset == Valid \subseteq V
ASSUME UnsetOutside == Unset \notin V
Opt == V \cup {Unset}

PickSource(cli, env, envUsable, config) == ${pick("source", '"absent"')}
PickRaw(cli, env, envUsable, config) == ${pick("raw", "Unset")}

Raw(cli, env, envUsable, config, absentRaw) ==
  IF PickSource(cli, env, envUsable, config) = "absent"
  THEN absentRaw
  ELSE PickRaw(cli, env, envUsable, config)

Passes(raw) == raw \in Valid

Outcome(cli, env, envUsable, config) ==
  LET raw == Raw(cli, env, envUsable, config, Default)
  IN [source |-> PickSource(cli, env, envUsable, config),
      ok |-> Passes(raw)]


SourceOf(f, k) == PickSource(f[k].cli, f[k].env, f[k].usable, f[k].config)

AllSources(f) == [k \in Keys |-> SourceOf(f, k)]

Present(f, k) == Passes(Raw(f[k].cli, f[k].env, f[k].usable, f[k].config, Default))

DataKeys(f) == {k \in Keys : Present(f, k)}

IssueKeys(f) == {k \in Keys : ~Present(f, k)}

Slot == [cli : Opt, env : Opt, usable : BOOLEAN, config : Opt]

THEOREM CliWins ==
  \A cli \in V, env, config \in Opt, u \in BOOLEAN :
    PickSource(cli, env, u, config) = "cli" /\ PickRaw(cli, env, u, config) = cli
  BY UnsetOutside DEF PickSource, PickRaw

THEOREM EnvWinsWithoutCli ==
  \A env \in V, config \in Opt :
    PickSource(Unset, env, TRUE, config) = "env"
      /\ PickRaw(Unset, env, TRUE, config) = env
  BY UnsetOutside DEF PickSource, PickRaw

THEOREM EnvIgnoredWhenUnusable ==
  \A cli, env, config \in Opt :
    PickSource(cli, env, FALSE, config) = PickSource(cli, Unset, TRUE, config)
      /\ PickRaw(cli, env, FALSE, config) = PickRaw(cli, Unset, TRUE, config)
  BY DEF PickSource, PickRaw

THEOREM ConfigOnlyAfterBoth ==
  \A config \in V, u \in BOOLEAN :
    PickSource(Unset, Unset, u, config) = "config"
      /\ PickRaw(Unset, Unset, u, config) = config
  BY UnsetOutside DEF PickSource, PickRaw

THEOREM AbsentOnlyWhenAllUnset ==
  \A cli, env, config \in Opt, u \in BOOLEAN :
    PickSource(cli, env, u, config) = "absent"
      <=> (cli = Unset /\ config = Unset /\ (~u \/ env = Unset))
  BY DEF PickSource

THEOREM SourceDomain ==
  \A cli, env, config \in Opt, u \in BOOLEAN :
    PickSource(cli, env, u, config) \in {"cli", "env", "config", "absent"}
  BY DEF PickSource

THEOREM RawMatchesSource ==
  \A cli, env, config \in Opt, u \in BOOLEAN :
    /\ PickSource(cli, env, u, config) = "cli" => PickRaw(cli, env, u, config) = cli
    /\ PickSource(cli, env, u, config) = "env" => PickRaw(cli, env, u, config) = env
    /\ PickSource(cli, env, u, config) = "config" => PickRaw(cli, env, u, config) = config
    /\ PickSource(cli, env, u, config) = "absent" => PickRaw(cli, env, u, config) = Unset
  BY DEF PickSource, PickRaw

THEOREM NoFallbackWhenCliPresent ==
  \A cli \in V, env1, env2, config1, config2 \in Opt, u1, u2 \in BOOLEAN :
    Outcome(cli, env1, u1, config1) = Outcome(cli, env2, u2, config2)
  BY UnsetOutside DEF Outcome, Raw, PickSource, PickRaw

THEOREM NoFallbackWhenEnvPresent ==
  \A env \in V, config1, config2 \in Opt :
    Outcome(Unset, env, TRUE, config1) = Outcome(Unset, env, TRUE, config2)
  BY UnsetOutside DEF Outcome, Raw, PickSource, PickRaw

THEOREM InvalidCliNeverRescued ==
  \A cli \in V, env, config \in Opt, u \in BOOLEAN :
    cli \notin Valid => ~Outcome(cli, env, u, config).ok
  BY UnsetOutside DEF Outcome, Raw, PickSource, PickRaw, Passes

THEOREM InvalidEnvNeverRescuedByConfig ==
  \A env \in V, config \in Opt :
    env \notin Valid => ~Outcome(Unset, env, TRUE, config).ok
  BY UnsetOutside DEF Outcome, Raw, PickSource, PickRaw, Passes

THEOREM ValidHigherSourceNeverBlockedByLower ==
  \A cli \in Valid, env, config \in Opt, u \in BOOLEAN :
    Outcome(cli, env, u, config).ok
      /\ Outcome(cli, env, u, config).source = "cli"
  BY ValidSubset, UnsetOutside DEF Outcome, Raw, PickSource, PickRaw, Passes

THEOREM AbsentUsesDefault ==
  \A u \in BOOLEAN :
    Outcome(Unset, Unset, u, Unset).source = "absent"
      /\ (Outcome(Unset, Unset, u, Unset).ok <=> Default \in Valid)
  BY DEF Outcome, Raw, PickSource, PickRaw, Passes

THEOREM SourcesTotal ==
  \A f \in [Keys -> Slot] :
    DOMAIN AllSources(f) = Keys
      /\ \A k \in Keys : AllSources(f)[k] \in {"cli", "env", "config", "absent"}
  BY DEF AllSources, SourceOf, PickSource

THEOREM KeysAreIndependent ==
  \A f, g \in [Keys -> Slot], k \in Keys :
    f[k] = g[k] => SourceOf(f, k) = SourceOf(g, k) /\ Present(f, k) = Present(g, k)
  BY DEF SourceOf, Present

THEOREM DataAndIssuesPartitionKeys ==
  \A f \in [Keys -> Slot] :
    /\ DataKeys(f) \cup IssueKeys(f) = Keys
    /\ DataKeys(f) \cap IssueKeys(f) = {}
  BY DEF DataKeys, IssueKeys

THEOREM NoIssuesMeansEveryKeyHasData ==
  \A f \in [Keys -> Slot] : IssueKeys(f) = {} <=> DataKeys(f) = Keys
  BY DEF DataKeys, IssueKeys

====`;
}
