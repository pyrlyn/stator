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
	STATOR_TRANSPILER_LIB=$(node -e '
		const path=require("path");
		const base=path.join(process.argv[1],"..");
		const pkg = "@typescript/typescript-" + process.platform + "-" + process.arch + "/package.json";
		console.log(path.join(path.dirname(require.resolve(pkg,{paths:[base]})),"lib"));
	' "$here")
	export STATOR_TRANSPILER_LIB
fi

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# Include empty directories and links as well as file contents, even under outDir.
snapshot() {
	(
		cd "$1"
		find . -type d | sort
		find . -type l | sort | while IFS= read -r link; do echo "$link -> $(readlink "$link")"; done
		find . -type f -print0 | sort -z | xargs -0 sha256sum
	)
}

assert_case() {
	local name=$1 expect_exit=$2 source jobs dir status line tree
	source=$here/fixtures/$name
	if [ -d "$work/$name" ]; then source=$work/$name; fi
	for jobs in 1 8; do
		dir=$work/$name-$jobs
		cp -R "$source" "$dir"
		if [ "$name" = hardlink ]; then ln "$dir/src/a.ts" "$dir/dist/a.js"; fi
		snapshot "$dir" >"$work/before"
		status=0
		(cd "$dir" && "$STATOR_TRANSPILER" build -p . -j "$jobs") >"$work/log" 2>&1 || status=$?
		if [ "$status" != "$expect_exit" ]; then
			echo "FAIL $name -j $jobs: exit $status, expected $expect_exit" >&2
			cat "$work/log" >&2
			exit 1
		fi
		if [ -f "$source/.emit-expect" ]; then
			while IFS= read -r line || [ -n "$line" ]; do
				[ -z "$line" ] && continue
				grep -qF "$line" "$work/log" || { cat "$work/log" >&2; exit 1; }
			done <"$source/.emit-expect"
		fi
		snapshot "$dir" >"$work/tree-$jobs"
		if [ "$expect_exit" = 2 ]; then
			diff -u "$work/before" "$work/tree-$jobs"
		elif [ "$expect_exit" = 0 ]; then
			tree=$(cd "$dir" && find . -type f | sed -n 's|^\./dist/|dist/|p;s|^\./out/|out/|p' | sort)
			[ "$tree" = "$(cat "$source/.emit-tree")" ] || { echo "FAIL $name: $tree" >&2; exit 1; }
			(cd "$dir" && find . -type f ! -path './out/*' ! -path './dist/*' -print0 | sort -z | xargs -0 sha256sum) >"$work/inputs"
			(cd "$source" && find . -type f -print0 | sort -z | xargs -0 sha256sum) | diff -u - "$work/inputs"
		fi
	done
	diff -u "$work/tree-1" "$work/tree-8"
	echo "ok $name"
}

assert_case simple-out 0
assert_case no-emit-on-error 2
assert_case duplicate-output 2
assert_case overwrite-input 2
assert_case bad-config 2

cross=$work/cross-input
mkdir -p "$cross/dist"
echo '{"compilerOptions":{"allowJs":true,"rootDir":".","outDir":"dist","target":"ES2022","module":"ESNext","types":[],"noEmitOnError":true},"files":["app.ts","ok.ts","dist/app.js"]}' >"$cross/tsconfig.json"
echo 'export const id: number = 1;' >"$cross/app.ts"
echo 'export const ok = true;' >"$cross/ok.ts"
echo 'export const id = 0;' >"$cross/dist/app.js"
echo 'error TS5055:' >"$cross/.emit-expect"
assert_case cross-input 2

escape=$work/escape
mkdir -p "$escape/src/sub/deeper" "$escape/dist" "$escape/dist-other"
ln -s ../dist-other "$escape/dist/sub"
echo '{"compilerOptions":{"rootDir":"src","outDir":"dist","target":"ES2022","types":[]},"files":["src/sub/deeper/a.ts","src/good.ts"]}' >"$escape/tsconfig.json"
echo 'export const a = 1;' >"$escape/src/sub/deeper/a.ts"
echo 'export const good = 2;' >"$escape/src/good.ts"
echo 'error TS5033:' >"$escape/.emit-expect"
assert_case escape 2

cp -R "$here/fixtures/simple-out" "$work/hardlink"
mkdir "$work/hardlink/dist"
echo 'error TS5055:' >"$work/hardlink/.emit-expect"
assert_case hardlink 2

# A directory at the final filename allows planning but prevents writing.
blocked=$work/write-failure
cp -R "$here/fixtures/simple-out" "$blocked"
mkdir -p "$blocked/dist/a.js"
echo 'could not write 1 output file' >"$blocked/.emit-expect"
assert_case write-failure 1
echo "emit fixtures: all passed"
