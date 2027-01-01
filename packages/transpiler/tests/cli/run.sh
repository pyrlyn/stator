#!/usr/bin/env bash
# tsc-compatible CLI/config contract fixtures (#361 phase 1).
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/../.." && pwd)
if [ -z "${STATOR_TRANSPILER:-}" ]; then
	(cd "$root" && mise exec -- zig build)
	STATOR_TRANSPILER=$root/zig-out/bin/stator-transpiler
fi
if [ -z "${STATOR_TRANSPILER_LIB:-}" ]; then
	export STATOR_TRANSPILER_LIB=$(node -e '
		const path=require("path");
		const base=path.join("'$here'","..");
		console.log(path.join(path.dirname(require.resolve("typescript/package.json",{paths:[base]})),"lib"));
	')
fi

expect_lines() {
	local name=$1 out=$2 expect=$3
	while IFS= read -r line; do
		[ -z "$line" ] && continue
		grep -qF "$line" <<<"$out" || {
			echo "fixture $name: missing expected: $line" >&2
			echo "$out" >&2
			exit 1
		}
	done <"$expect"
}

dir=$here/fixtures/unknown-flag
out=$("$STATOR_TRANSPILER" check -p "$dir" --notARealOption 2>&1 || true)
expect_lines unknown-flag "$out" "$dir/.cli-expect"

dir=$here/fixtures/misspelled-option
out=$("$STATOR_TRANSPILER" check -p "$dir" --noEmitOnErr 2>&1 || true)
expect_lines misspelled-option "$out" "$dir/.cli-expect"

dir=$here/fixtures/missing-extends
out=$("$STATOR_TRANSPILER" check -p "$dir" 2>&1 || true)
expect_lines missing-extends "$out" "$dir/.cli-expect"

# Option values against the pinned tsc: the same config errors, word for word. Errors that follow from
# an option rather than name it (no lib, a module kind the default resolution refuses) are left out.
tsc=$here/../node_modules/.bin/tsc
values=$(mktemp -d)
trap 'rm -rf "$values"' EXIT
echo 'export const a = 1;' >"$values/a.ts"

option_errors() {
	sed -n 's/^.*error \(TS\(5023\|5024\|5025\|5102\|5108\|6044\|6046\|6266\): .*\)$/\1/p' | sort
}

same_errors() {
	local options=$1 expected actual
	shift
	echo "{\"compilerOptions\":{$options},\"files\":[\"a.ts\"]}" >"$values/tsconfig.json"
	expected=$("$tsc" -p "$values" --noEmit --pretty false "$@" | option_errors || true)
	actual=$("$STATOR_TRANSPILER" check -p "$values" "$@" | option_errors || true)
	if [ "$expected" != "$actual" ]; then
		echo "option values {$options} $*: tsc and stator-transpiler differ" >&2
		diff <(echo "$expected") <(echo "$actual") >&2 || true
		exit 1
	fi
	cases=$((cases + 1))
}

cases=0
for option in target module moduleResolution moduleDetection jsx newLine; do
	for value in '"zzz"' '""' '" es2022"' 3 null; do same_errors "\"$option\":$value"; done
done
for value in es3 es5 ES6 es2022 ESNext; do
	same_errors "\"target\":\"$value\""
	same_errors "" --target "$value"
done
for value in none amd UMD System commonjs CommonJS NodeNext preserve; do same_errors "\"module\":\"$value\""; done
for value in classic Node node10 bundler; do same_errors "\"moduleResolution\":\"$value\""; done
for value in '["ES2022","dom ",""]' '["es2022","yy","zz"]' '["es2022",3,null]' '"es2022"'; do same_errors "\"lib\":$value"; done
same_errors '"types":[3]'
same_errors '"typeRoots":[1]'
same_errors '"newLine":"CRLF","jsx":"React"'
same_errors "" --module foo
same_errors "" --jsx solid
same_errors "" --lib es2022,dom
same_errors "" --lib 'es2022, zz'
same_errors "" --lib
same_errors "" --strict false
same_errors '"target":"es2022"' --target null

# The word after a boolean option is its value, so the last run writes and the one before does not.
echo '{"compilerOptions":{"outDir":"dist","types":[]},"files":["a.ts"]}' >"$values/tsconfig.json"
"$STATOR_TRANSPILER" build -p "$values" --noEmit true
[ ! -e "$values/dist" ] || { echo "--noEmit true wrote output" >&2; exit 1; }
"$STATOR_TRANSPILER" build -p "$values" --noEmit false
[ -f "$values/dist/a.js" ] || { echo "--noEmit false wrote nothing" >&2; exit 1; }

echo "cli fixtures: ok, $cases option cases match tsc"
