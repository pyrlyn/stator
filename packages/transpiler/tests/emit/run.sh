#!/usr/bin/env bash
# Output-plan and noEmitOnError fixtures: no writes before validation, stable diagnostics.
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

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

hash_inputs() {
	local dir=$1
	find "$dir" -type f ! -path '*/dist/*' ! -path '*/out/*' ! -name '.emit-tree' ! -name '.emit-expect' -print0 |
		sort -z | xargs -0 sha256sum | sha256sum | awk '{print $1}'
}

list_outputs() {
	local dir=$1
	(
		cd "$dir"
		find . \( -path './dist/*' -o -path './out/*' \) -type f 2>/dev/null | sed 's|^\./||' | sort || true
	)
}

run_build() {
	local dir=$1 jobs=$2
	rm -rf "$dir/dist" "$dir/out" 2>/dev/null || true
	(
		cd "$dir"
		"$STATOR_TRANSPILER" build -p . -j "$jobs" >"$work/out.txt" 2>&1
		printf '%s' "$?"
	)
}

assert_case() {
	local name=$1 expect_exit=$2
	local dir=$here/fixtures/$name
	before=$(hash_inputs "$dir")
	exit1=$(run_build "$dir" 1)
	tree1=$(list_outputs "$dir")
	exit8=$(run_build "$dir" 8)
	tree8=$(list_outputs "$dir")
	after=$(hash_inputs "$dir")
	if [ "$exit1" != "$expect_exit" ] || [ "$exit8" != "$expect_exit" ]; then
		echo "FAIL $name: exit serial=$exit1 parallel=$exit8 want $expect_exit" >&2
		cat "$work/out.txt" >&2
		exit 1
	fi
	if [ "$before" != "$after" ]; then
		echo "FAIL $name: input files changed" >&2
		exit 1
	fi
	if [ "$tree1" != "$tree8" ]; then
		echo "FAIL $name: serial and parallel output trees differ" >&2
		exit 1
	fi
	if [ -f "$dir/.emit-expect" ]; then
		while read -r line; do
			[ -z "$line" ] && continue
			grep -q "$line" "$work/out.txt" || {
				echo "FAIL $name: missing '$line' in output" >&2
				cat "$work/out.txt" >&2
				exit 1
			}
		done <"$dir/.emit-expect"
	fi
	if [ -f "$dir/.emit-tree" ]; then
		expected=$(tr -d '\n' <"$dir/.emit-tree")
		if [ "$tree8" != "$expected" ]; then
			echo "FAIL $name: output tree mismatch (expected '$expected', got '$tree8')" >&2
			exit 1
		fi
	fi
	echo "ok $name"
}

chmod +x "$here/run.sh" 2>/dev/null || true
assert_case simple-out 0
assert_case no-emit-on-error 2
assert_case duplicate-output 2
assert_case overwrite-input 2
assert_case bad-config 2
echo "emit fixtures: all passed"