#!/usr/bin/env bash
# Compare artifacts and require() results separately from the diagnostic ratchet.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
compiler=${STATOR_TRANSPILER:-$root/zig-out/bin/stator-transpiler}
tsc=$root/tests/node_modules/.bin/tsc
work=$(mktemp -d "$root/tests/.commonjs-XXXXXXXX")
trap 'rm -rf "$work"' EXIT
cd "$work"
echo '{"type":"commonjs"}' >package.json
echo '{"compilerOptions":{"target":"ES2022","module":"NodeNext","rootDir":".","outDir":"dist","types":[],"noEmitOnError":true},"files":["value.ts","forced.cts","esm.mts"]}' >tsconfig.json
echo 'const value: number = 42; export = value;' >value.ts
echo 'export = (n: number) => n + 1;' >forced.cts
echo 'export default 10;' >esm.mts
"$tsc" -p . --outDir oracle
"$compiler" build -p . -j 1
for dir in oracle dist; do
	(cd "$dir" && find . -type f | sort) >"$dir.files"
	(cd "$dir" && node -p '[require("./value.js"), require("./forced.cjs")(9), require("./esm.mjs").default]') >"$dir.stdout"
done
diff -u oracle.files dist.files
diff -u oracle.stdout dist.stdout
cat dist.files dist.stdout
