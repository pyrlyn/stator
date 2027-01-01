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

dir=$here/fixtures/missing-extends
out=$("$STATOR_TRANSPILER" check -p "$dir" 2>&1 || true)
expect_lines missing-extends "$out" "$dir/.cli-expect"

# The output needs these names, so `noEmit` leaves only the class: .cli-expect is what tsc 7.1.2 prints.
dir=$here/fixtures/commonjs-reserved-names
for flags in "" --noEmit; do
	out=$(cd "$dir" && "$STATOR_TRANSPILER" check $flags 2>&1 || true)
	expect=$(if [ -n "$flags" ]; then grep TS2725 "$dir/.cli-expect"; else cat "$dir/.cli-expect"; fi)
	diff -u <(sort <<<"$expect") <(grep "error TS" <<<"$out" | sort) || {
		echo "fixture commonjs-reserved-names: wrong errors with '$flags'" >&2
		exit 1
	}
done

echo "cli fixtures: ok"