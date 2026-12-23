set -eu
base=$PWD
dir=$(mktemp -d "${TMPDIR:-/tmp}/argix-packed.XXXXXX")
trap 'rm -rf "$dir"' EXIT
for package in describe parse; do
  (cd "packages/$package" && bun pm pack --destination "$dir" --quiet)
done
cp tests/consumer/cli.ts "$dir/cli.mts"
cd "$dir"
echo '{"name":"argix-consumer","private":true,"type":"module"}' > package.json
bun add ./argix-*.tgz
"$base/node_modules/.bin/tsc" --strict --module NodeNext --target ES2022 --lib ES2022 --declaration cli.mts
bun cli.mjs
node cli.mjs
deno run --no-config --node-modules-dir=manual cli.mjs
