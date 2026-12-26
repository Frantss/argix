set -eu
base=$PWD
dir=$(mktemp -d "${TMPDIR:-/tmp}/argix-packed.XXXXXX")
trap 'rm -rf "$dir"' EXIT
for package in describe parse terminal runner; do
  (cd "packages/$package" && pnpm pack --pack-destination "$dir" >/dev/null)
done
cp tests/consumer/cli.ts "$dir/cli.mts"
cp tests/consumer/app.mts "$dir/app.mts"
cd "$dir"
echo '{"name":"argix-consumer","private":true,"type":"module"}' > package.json
npm install --ignore-scripts --no-audit --no-fund ./argix-*.tgz
node "$base/scripts/test-bundles.mjs"
node --input-type=module <<'JS'
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";

for (const name of ["describe", "parse", "terminal", "runner"]) {
  const base = `node_modules/@argix/${name}`;
  const pkg = JSON.parse(readFileSync(`${base}/package.json`, "utf8"));
  assert.equal(pkg.type, "module", pkg.name);
  assert.equal(pkg.license, "MIT", pkg.name);
  assert.match(readFileSync(`${base}/LICENSE`, "utf8"), /MIT License/);
  for (const file of readdirSync(`${base}/dist`, { recursive: true })) {
    assert.doesNotMatch(file, /\.(cjs|cts)(\.map)?$/);
  }
  for (const [path, entry] of Object.entries(pkg.exports)) {
    const specifier = path === "." ? pkg.name : pkg.name + path.slice(1);
    assert.ok(!("require" in entry), specifier);
    assert.match(entry.types, /\.d\.ts$/, specifier);
    readFileSync(`${base}/${entry.types}`);
    await import(specifier);
  }
}
JS
"$base/node_modules/.bin/tsc" --strict --module NodeNext --target ES2022 --lib ES2022,DOM --declaration cli.mts app.mts
node cli.mjs
deno run --no-config --node-modules-dir=manual cli.mjs

check_output() {
  "$@" app.mjs --print >out 2>err
  test "$(cat out)" = '{"print":true}'
  test "$(cat err)" = '●  reading'
  "$@" app.mjs --version >out 2>err
  test "$(cat out)" = 'check 1.0'
  test ! -s err
  "$@" app.mjs -v >out 2>err
  test "$(cat out)" = 'check 1.0'
  test ! -s err
  "$@" app.mjs --help >out 2>err
  grep -q 'Usage' out
  test ! -s err
  status=0
  "$@" app.mjs unexpected >out 2>err || status=$?
  test "$status" -eq 2
  test ! -s out
  grep -q 'Unexpected argument' err
}
check_output node
check_output deno run --no-config --node-modules-dir=manual
