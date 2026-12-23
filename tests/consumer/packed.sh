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
npm install --silent --no-audit --no-fund ./argix-*.tgz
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
