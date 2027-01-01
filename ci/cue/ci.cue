package ci

import (
	"github.com/pyrlyn/ci/pipeline"
	shared "github.com/pyrlyn/ci/steps"
)

// The Linux jobs and the checks before them. The macOS and Windows jobs wait for all of these.
_stage2: ["static", "frontend-coverage", "test262", "test262-report", "zig", "frontend", "runtime", "asan", "intl", "ffi"]

// Steps that several jobs share.
_steps: {
	checkout: {
		uses: shared.#Actions.checkout.ref
		with: "persist-credentials": false
	}
	setup: {
		uses: "./.github/actions/setup"
	}
	just: {
		uses: shared.#Actions.setupJust.ref
		with: "just-version": "1.59.0"
	}
	clang: {
		// statorc's default C compiler is the clang mise pins, and the justfiles' `clang` must be the
		// same one (plan/T35, plan-notes 410). Windows keeps the `clang` on PATH: mise.toml pins
		// clang for Linux and macOS only, and Windows never builds the runtime.
		name: "Install the pinned clang"
		if:   "runner.os != 'Windows'"
		uses: "./.github/actions/clang"
	}
	toolchain: {
		name:  "Record toolchain"
		shell: "bash"
		run: """
			node --version
			node -p "process.platform + '/' + process.arch"
			uname -srm || true

			"""
	}
	install: {
		run: "pnpm install --frozen-lockfile"
	}
	// The last step of a job: its failure cancels the run, but never one of a push to main, which
	// `revert-on-failure` judges.
	stopRun: {
		if:   "failure() && github.event_name != 'push'"
		uses: pipeline.#Uses.stopRun
	}
}

workflows: ci: {
	name: "ci"
	on: {
		// Main pushes run the same jobs as pull requests. The revert job is push-only
		// (`github.event_name == 'push'` below); without this trigger it never fires,
		// and a merge to main would have no test gate of its own.
		push: {
			branches: ["main"]
		}
		// Once per pull request: drafts and later pushes start nothing. A `/ci` or `run ci` comment
		// (ci-command.yml) starts `workflow_dispatch` for the last commit.
		pull_request: {
			types: pipeline.#PullRequestTypes
		}
		workflow_dispatch: null
		// Dependabot pull requests: dependabot.yml calls this workflow so they get the
		// same jobs before its patch-only auto-merge.
		workflow_call: null
	}

	// A push that supersedes an in-flight run cancels it: six platforms times five jobs is a lot of
	// runner time to spend proving something about a commit nobody is waiting on any more.
	concurrency: {
		// github.workflow, not a literal: called from dependabot.yml it names the
		// caller, so that run does not cancel (or get cancelled by) this workflow's
		// own pull_request run on the same ref. A pull request and the manual runs on its branch share a
		// group, so a new run replaces the old one.
		group:                "${{ github.workflow }}-${{ github.event_name == 'push' && github.ref || github.event.pull_request.head.label || format('{0}:{1}', github.repository_owner, github.ref_name) }}"
		"cancel-in-progress": true
	}

	// `pnpm run ci` is ONE SERIAL CHAIN by design -- it is the gate a human runs before claiming a task
	// done (AGENTS.md golden rule 1), and serial is what makes its first failure the interesting one.
	// CI wants the opposite: every step that does not feed another should run at the same time. So the
	// chain is decomposed here, and this map is what says nothing was dropped in the process:
	//
	//   typecheck   -> static (once) + frontend (every platform); builds stator-transpiler first (plan/T65)
	//   lint        -> static
	//   dupes       -> static
	//   check-js-sources -> static
	//   test        -> frontend
	//   test:coverage -> frontend (linux/x64; lcov artifact)
	//   runtime     -> runtime
	//   test:runtime-> runtime
	//   test:subset -> frontend
	//   test:golden -> runtime
	//   test:selfhost -> runtime
	//   test:builtins-> runtime
	//   test:node-coverage -> static
	//   test:leak   -> runtime
	//   test:asan   -> asan (STATOR_ASAN_FORCE=1 in CI: always the full pass, never the hash skip)
	//   test:ffi    -> ffi
	//
	// Three stages (owner request), each starting only when the one before it is green:
	//   1. `static` -- typecheck, lint, format, dupes, generated files, workflow lint.
	//   2. every Linux job; `frontend (linux/x64)` owns the coverage.
	//   3. every macOS and Windows job, plus `impact map` on main.
	// `impact select`, `compile jobs smoke` and `gcc goldens` are stage 2 but not in stage 3's `needs`:
	// a skipped stage 3 turns `correctness gate` red, and on main that would revert the push for a job
	// outside the gate. On a pull request their failure still stops the run.
	//
	// A failed job cancels the rest of the run (`stop-run`, `fail-fast`), except on a push to main:
	// there `revert-on-failure` looks for a `failure` result, and a cancelled job reports `cancelled`.
	//
	// Plus `test:intl`, which is deliberately NOT part of `pnpm run ci` (the ICU feature build is off by
	// default, plan.md Task 4.4) and therefore had no coverage at all until this job existed.
	// Same for `test:ffi`: it needs clang and the built archive, so it lives in its own job and in
	// `moon run tests:ci`, not in the serial gate — which stays offline-runnable.
	//
	// Test steps always run. `SKIP_CI_TESTS` is not consulted: a green job used to mean the suite was
	// skipped (issue #358, plan-notes 416). `MACOS_CI_DISABLED` still drops the macOS matrix entries,
	// because a required check that never appears would block every merge (plan-notes 370).
	// Build and test jobs need only to read the repository; a job that needs more
	// (revert-on-failure) declares its own. This also caps these jobs when
	// dependabot.yml calls this workflow with wider permissions.
	permissions: {
		contents: "read"
	}
	jobs: {
		test262: {
			name:  "test262 conformance (shard ${{ matrix.shard }}/8)"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			"runs-on": "ubuntu-26.04"
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: shard: [1, 2, 3, 4, 5, 6, 7, 8]
			}
			"timeout-minutes": 120
			steps: [_steps.checkout, _steps.setup, {
				// The in-process builds compile with statorc's default, the clang mise pins (plan/T35).
				uses: "./.github/actions/clang"
			}, {
				uses: shared.#Actions.cache.ref
				with: {
					path: "packages/tests/test262/corpus"
					key:  "test262-${{ hashFiles('packages/tests/test262/pin.json') }}"
				}
			}, _steps.install, {
				run: "pnpm run test262:fetch"
			}, {
				name: "Run Test262"
				// STATOR_TEST_JOBS left unset: pool width defaults to os.availableParallelism() on the runner.
				run: "pnpm run test262 -- --shard=${{ matrix.shard }}/8"
			}, {
				uses: shared.#Actions.uploadArtifact.ref
				with: {
					name:                "test262-shard-${{ matrix.shard }}"
					path:                "packages/tests/test262/results-${{ matrix.shard }}-of-8.json"
					"if-no-files-found": "error"
				}
			}, _steps.stopRun]
		}

		// Where the run is actually judged. A shard sees a slice of the corpus, and both gates are
		// statements about the whole of it -- the ratchet compares corpus totals and expected-fail.txt
		// names individual tests -- so `--aggregate` reassembles the shards and applies them once.
		"test262-report": {
			name:              "test262 conformance"
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 60
			needs:             "test262"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			// `needs` alone would skip this job when a shard fails, and a skipped gate reports nothing --
			// the dishonest version of a conformance heartbeat (§9's opening paragraph). Run it whenever the
			// shards ran at all; `--aggregate` fails loudly on a missing shard file.
			if: "${{ !cancelled() && (needs.test262.result == 'success' || needs.test262.result == 'failure') }}"
			steps: [_steps.checkout, _steps.setup, _steps.install, {
				uses: shared.#Actions.downloadArtifact.ref
				with: {
					pattern: "test262-shard-*"
					path:    "shards"
				}
			}, {
				name: "Aggregate and gate"
				// `pipefail` is NOT the default for a `run:` step, and without it `tee` decides this job's
				// exit status -- the ratchet could fail and the job would still be green, which is the
				// dishonest version of a conformance heartbeat (§9's opening paragraph).
				shell: "bash"
				run: """
					set -o pipefail
					pnpm run test262 -- --aggregate shards 2>&1 | tee test262.log

					"""
			}, {
				name: "Publish conformance summary"
				if:   "always()"
				run:  #"grep '^test262:' test262.log >> "$GITHUB_STEP_SUMMARY" || true"#
			}, _steps.stopRun]
		}

		// STAGE 1. Host-independent by construction: no native code, no filesystem semantics, no clang.
		// Running these six times would prove the same thing six times.
		static: {
			name: "static analysis"
			// The other jobs of a draft are skipped through `needs`.
			if:                pipeline.#NotDraft
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.setup, _steps.install, {
				run: "pnpm run typecheck"
			}, {
				run: "pnpm run lint"
			}, {
				run: "pnpm run dupes"
			}, {
				run: "node scripts/check-js-sources.ts"
			}, {
				run: "pnpm run test:node-coverage"
			}, {
				// Workflow lint, not part of `pnpm run ci`: arbitre with .github/arbitre.yaml and its
				// baseline, the check the pre-push hook (hk.pkl) runs. Last, so mise's PATH never shadows the
				// Node above; install_args installs only arbitre (version as in mise.toml), and
				// shellcheck comes from the runner image.
				uses: shared.#Actions.mise.ref
				with: {
					version:      "2026.12.15"
					install_args: "github:jdx/arbitre@3.2.0"
				}
			}, {
				run: "arbitre --color"
			}, {
				// Fails when a workflow file differs from ci/cue. The step above installed mise, which brings cue.
				run: "bash ci/cue/gen.sh check"
			}]
		}

		// STAGE 2. The compiler itself on linux/x64, which owns coverage: it builds the runtime archive,
		// so native-only unit tests actually run, and one platform is enough for the lcov artifact.
		// Keeps the check name `frontend (linux/x64)` it had as a matrix entry.
		"frontend-coverage": {
			name:  "frontend (linux/x64)"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, _steps.toolchain, _steps.install, {
				run: "pnpm run typecheck"
			}, {
				run: "pnpm run test:subset"
			}, {
				name: "Build runtime archive"
				run:  "pnpm run runtime"
			}, {
				name: "Unit tests with coverage"
				run:  "pnpm run test:coverage"
			}, {
				name: "Upload coverage"
				if:   "always()"
				uses: shared.#Actions.uploadArtifact.ref
				with: {
					name:                "coverage-lcov"
					path:                "coverage/lcov.info"
					"if-no-files-found": "ignore"
				}
			}, _steps.stopRun]
		}

		// Zig suites (pyrlyn/stator#339). setup installs the pinned Zig. interp:test and zigdiff link
		// libjsrt.a, so the runtime archive is built first (zig-core does not need it). engine:test
		// includes a GC-stress pass with a 5-minute budget per script, so it lives on nightly.yml; pull
		// requests keep core, interp and zigdiff.
		zig: {
			name:  "zig suites"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, _steps.toolchain, _steps.install, {
				uses: shared.#Actions.cache.ref
				with: {
					path: """
						~/.cache/zig
						packages/compiler-zig/.zig-cache
						packages/engine/.zig-cache
						packages/runtime/.zig-cache
						packages/std/.zig-cache
						packages/transpiler/.zig-cache

						"""
					key: "zig-${{ runner.os }}-${{ hashFiles('**/build.zig.zon', 'mise.toml') }}"
					"restore-keys": """
						zig-${{ runner.os }}-

						"""
				}
			}, {
				name: "zig version"
				run:  "zig version"
			}, {
				run: "pnpm run zig-core:test"
			}, {
				name: "Build runtime archive"
				run:  "pnpm run runtime"
			}, {
				run: "pnpm run interp:test"
			}, {
				name: "Build statorc-zig"
				run:  "zig build --build-file packages/compiler-zig/build.zig"
			}, {
				run: "pnpm run test:zigdiff"
			}, {
				// The comparison with the real tsc (`tests/differential.sh`) and the TS7 ratchet stay
				// local: the first exits 1 on main today, the second fetches TypeScript's tests.
				name: "Stator Transpiler suites"
				run: """
					cd packages/transpiler
					zig build test install --summary all
					npm ci --ignore-scripts --prefix tests
					export STATOR_TRANSPILER="$PWD/zig-out/bin/stator-transpiler"
					bash tests/emit/run.sh
					bash tests/cli/run.sh
					bash tests/emit/commonjs.sh

					"""
			}, _steps.stopRun]
		}

		// The compiler itself, which is portable TypeScript -- so this is the half of the suite Windows
		// can reach, and the reason Windows is in the matrix at all. `lint` is NOT here: `.gitattributes`
		// checks out the same LF bytes everywhere, so the one run in `static` covers them. No coverage on
		// any of these (plain `pnpm run test`); linux/x64 (above) is the only coverage owner.
		// This job is the Linux arm64 leg; the same steps run for macOS/Windows in stage 3 below.
		frontend: {
			name:  "frontend (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "linux", arch: "arm64", os: "ubuntu-24.04-arm"}]
			}
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, {
				uses: shared.#Actions.setupJust.ref
				if:   "runner.os != 'Windows'"
				with: "just-version": "1.59.0"
			}, _steps.setup, _steps.clang, _steps.toolchain, _steps.install, {
				run: "pnpm run typecheck"
			}, {
				run: "pnpm run test:subset"
			}, {
				// A handful of unit tests compile and execute a native binary, so they need the archive the
				// Unix justfile builds. Windows has no such toolchain, so those tests skip THEMSELVES there
				// (`NATIVE_ONLY` in tests/unit/helpers.ts) and the rest of the file still runs -- which is
				// why unit tests below are unconditional and only this build step is gated.
				name: "Build runtime archive"
				if:   "runner.os != 'Windows'"
				run:  "pnpm run runtime"
			}, {
				name: "Unit tests"
				run:  "pnpm run test"
			}, _steps.stopRun]
		}

		// STAGE 3. macOS and Windows frontend legs: only after stages 1 and 2 passed.
		"frontend-desktop": {
			name:  "frontend (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: _stage2
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: {
					// Keys and runner labels are exact: a leading space in a key made `matrix.platform`
					// empty (check names became `frontend (/x64)`), which can never match a required
					// status check context (T21).
					include: #"${{ fromJSON(vars.MACOS_CI_DISABLED == 'true' && '[{"platform": "windows", "arch": "x64", "os": "windows-2025"}, {"platform": "windows", "arch": "arm64", "os": "windows-11-arm"}]' || '[{"platform": "macos", "arch": "arm64", "os": "macos-26"}, {"platform": "windows", "arch": "x64", "os": "windows-2025"}, {"platform": "windows", "arch": "arm64", "os": "windows-11-arm"}]') }}"#
				}
			}
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, {
				uses: shared.#Actions.setupJust.ref
				if:   "runner.os != 'Windows'"
				with: "just-version": "1.59.0"
			}, _steps.setup, _steps.clang, _steps.toolchain, _steps.install, {
				run: "pnpm run typecheck"
			}, {
				run: "pnpm run test:subset"
			}, {
				// A handful of unit tests compile and execute a native binary, so they need the archive the
				// Unix justfile builds. Windows has no such toolchain, so those tests skip THEMSELVES there
				// (`NATIVE_ONLY` in tests/unit/helpers.ts) and the rest of the file still runs -- which is
				// why unit tests below are unconditional and only this build step is gated.
				name: "Build runtime archive"
				if:   "runner.os != 'Windows'"
				run:  "pnpm run runtime"
			}, {
				name: "Unit tests"
				run:  "pnpm run test"
			}, _steps.stopRun]
		}

		// The C runtime and everything that links it. Unix only: the runtime's just/clang toolchain is
		// not ported to Windows, and pretending otherwise with a red job helps nobody.
		// runtime / asan / intl / ffi each come as two jobs with the same steps: the Linux one (stage 2)
		// and a `-macos` twin (stage 3). Job ids differ, check names do not.
		runtime: {
			name:  "runtime (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "linux", arch: "x64", os: "ubuntu-24.04"}, {platform: "linux", arch: "arm64", os: "ubuntu-24.04-arm"}]
			}
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {

				// The collector is pyrlyn/zgc, fetched as a Zig package (plan/T66): no system GC to install.
				// mise's clang carries its own sanitizer runtime but, on Linux, no llvm-symbolizer, so the
				// distro llvm stays for ASan's stack traces (plan-notes 410).
				name:  "Install llvm-symbolizer"
				if:    "runner.os == 'Linux'"
				shell: "bash"
				run:   "sudo apt-get update && sudo apt-get install -y llvm"
			}, {
				name:  "Record toolchain"
				shell: "bash"
				run: """
					clang --version
					uname -srm

					"""
			}, _steps.install, {
				run: "pnpm run runtime"
			}, {
				run: "pnpm run test:runtime"
			}, {
				run: "pnpm run test:golden"
			}, {
				run: "pnpm run test:selfhost"
			}, {
				run: "pnpm run test:builtins"
			}, {
				run: "pnpm run test:leak"
			}, _steps.stopRun]
		}
		"runtime-macos": {
			name:  "runtime (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: _stage2
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "macos", arch: "arm64", os: "macos-26"}]
			}
			// Org variable MACOS_CI_DISABLED=true skips this macOS job.
			if:                "vars.MACOS_CI_DISABLED != 'true'"
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {

				// The collector is pyrlyn/zgc, fetched as a Zig package (plan/T66): no system GC to install.
				// mise's clang carries its own sanitizer runtime but, on Linux, no llvm-symbolizer, so the
				// distro llvm stays for ASan's stack traces (plan-notes 410).
				name:  "Install llvm-symbolizer"
				if:    "runner.os == 'Linux'"
				shell: "bash"
				run:   "sudo apt-get update && sudo apt-get install -y llvm"
			}, {
				name:  "Record toolchain"
				shell: "bash"
				run: """
					clang --version
					uname -srm

					"""
			}, _steps.install, {
				run: "pnpm run runtime"
			}, {
				run: "pnpm run test:runtime"
			}, {
				run: "pnpm run test:golden"
			}, {
				run: "pnpm run test:selfhost"
			}, {
				run: "pnpm run test:builtins"
			}, {
				run: "pnpm run test:leak"
			}, _steps.stopRun]
		}

		// Its own job rather than the tail of `runtime`: an ASan build is a second full compile of the
		// runtime AND of every golden fixture's generated C, so serializing it behind the ordinary
		// golden run doubles the platform's wall clock for no ordering reason.
		asan: {
			name:  "asan (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "linux", arch: "x64", os: "ubuntu-24.04"}, {platform: "linux", arch: "arm64", os: "ubuntu-24.04-arm"}]
			}
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {
				// The collector is pyrlyn/zgc, fetched as a Zig package (plan/T66): no system GC to install.
				// mise's clang carries its own sanitizer runtime but, on Linux, no llvm-symbolizer, so the
				// distro llvm stays for ASan's stack traces (plan-notes 410).
				name:  "Install llvm-symbolizer"
				if:    "runner.os == 'Linux'"
				shell: "bash"
				run:   "sudo apt-get update && sudo apt-get install -y llvm"
			}, _steps.install, {
				run: "pnpm run test:asan"
				env: STATOR_ASAN_FORCE: "1"
			}, _steps.stopRun]
		}
		"asan-macos": {
			name:  "asan (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: _stage2
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "macos", arch: "arm64", os: "macos-26"}]
			}
			// Org variable MACOS_CI_DISABLED=true skips this macOS job.
			if:                "vars.MACOS_CI_DISABLED != 'true'"
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {
				// The collector is pyrlyn/zgc, fetched as a Zig package (plan/T66): no system GC to install.
				// mise's clang carries its own sanitizer runtime but, on Linux, no llvm-symbolizer, so the
				// distro llvm stays for ASan's stack traces (plan-notes 410).
				name:  "Install llvm-symbolizer"
				if:    "runner.os == 'Linux'"
				shell: "bash"
				run:   "sudo apt-get update && sudo apt-get install -y llvm"
			}, _steps.install, {
				run: "pnpm run test:asan"
				env: STATOR_ASAN_FORCE: "1"
			}, _steps.stopRun]
		}

		// The ICU FEATURE build (plan.md Task 4.4), which the default archive must stay byte-identical
		// without -- so it is a separate build directory, a separate archive, and a separate job.
		intl: {
			name:  "intl (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "linux", arch: "x64", os: "ubuntu-24.04"}, {platform: "linux", arch: "arm64", os: "ubuntu-24.04-arm"}]
			}
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {

				// icu4c is keg-only on Homebrew, so its .pc files are not on the default search path and
				// `just runtime-intl` would report ICU missing on a machine that has it.
				name:  "Install ICU"
				shell: "bash"
				run: """
					if [ "${{ runner.os }}" = "Linux" ]; then
					  sudo apt-get update && sudo apt-get install -y libicu-dev
					else
					  brew install icu4c
					  echo "PKG_CONFIG_PATH=$(brew --prefix icu4c)/lib/pkgconfig" >> "$GITHUB_ENV"
					fi

					"""
			}, _steps.install, {
				run: "pnpm run test:intl"
			}, _steps.stopRun]
		}
		"intl-macos": {
			name:  "intl (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: _stage2
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "macos", arch: "arm64", os: "macos-26"}]
			}
			// Org variable MACOS_CI_DISABLED=true skips this macOS job.
			if:                "vars.MACOS_CI_DISABLED != 'true'"
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {

				// icu4c is keg-only on Homebrew, so its .pc files are not on the default search path and
				// `just runtime-intl` would report ICU missing on a machine that has it.
				name:  "Install ICU"
				shell: "bash"
				run: """
					if [ "${{ runner.os }}" = "Linux" ]; then
					  sudo apt-get update && sudo apt-get install -y libicu-dev
					else
					  brew install icu4c
					  echo "PKG_CONFIG_PATH=$(brew --prefix icu4c)/lib/pkgconfig" >> "$GITHUB_ENV"
					fi

					"""
			}, _steps.install, {
				run: "pnpm run test:intl"
			}, _steps.stopRun]
		}

		// Its own job rather than the tail of `runtime`: FFI failures (link plumbing, boundary
		// checks, header determinism) have different owners from runtime failures, and serializing
		// them behind the golden/leak runs would hide which half broke. Unix only, like `runtime`:
		// the harness links against the just/clang-built archive.
		ffi: {
			name:  "ffi (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "linux", arch: "x64", os: "ubuntu-24.04"}, {platform: "linux", arch: "arm64", os: "ubuntu-24.04-arm"}]
			}
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {

				// SQLite ships in the macOS SDK; Linux needs the -dev package for sqlite3.h + libsqlite3.
				name:  "Install SQLite"
				if:    "runner.os == 'Linux'"
				shell: "bash"
				run:   "sudo apt-get update && sudo apt-get install -y libsqlite3-dev llvm"
			}, _steps.install, {
				run: "pnpm run runtime"
			}, {
				run: "pnpm run test:ffi"
			}, {
				// Task 7.2 step 9: the C-consumer example — a C main() calling an exported TS unit
				// through the emitted header (success + last_error paths, header double-build cmp).
				// `--emit-header`/`--unit-name` exist (cli/main.ts), so this builds, links, runs, and
				// byte-compares like the unit-level stub proof, as a CI step.
				run: "node packages/tests/ffi/example-c-consumer/c-consumer.ts"
			}, {
				// Task 7.4 Check: `--emit=lib` archives used through pkg-config alone from a directory
				// with no repo paths, byte-identical across two builds, and two libraries (two private
				// runtimes, two private collectors) in one C program over forced collections. The versions are the
				// evidence plan-notes 342 cites for each object format's localization.
				name:  "Static library (--emit=lib)"
				shell: "bash"
				run: """
					clang --version | head -n 1
					if [ "${{ runner.os }}" = "Linux" ]; then
					  ld --version | head -n 1; objcopy --version | head -n 1; ar --version | head -n 1
					else
					  ld -v 2>&1 | head -n 1
					fi
					node packages/tests/ffi/example-c-consumer/static-lib.ts

					"""
			}, {

				// Task 7.3 Check: the SQLite demo's C main() against the emitted sqlitedemo header
				// (row-count success + nonzero-convention error paths, header double-build cmp).
				run: "node examples/ffi/sqlite/sqlite-c-main.ts"
			}, _steps.stopRun]
		}
		"ffi-macos": {
			name:  "ffi (${{ matrix.platform }}/${{ matrix.arch }})"
			needs: _stage2
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			strategy: {
				"fail-fast": "${{ github.event_name != 'push' }}"
				matrix: include: [{platform: "macos", arch: "arm64", os: "macos-26"}]
			}
			// Org variable MACOS_CI_DISABLED=true skips this macOS job.
			if:                "vars.MACOS_CI_DISABLED != 'true'"
			"runs-on":         "${{ matrix.os }}"
			"timeout-minutes": 60
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, {

				// SQLite ships in the macOS SDK; Linux needs the -dev package for sqlite3.h + libsqlite3.
				name:  "Install SQLite"
				if:    "runner.os == 'Linux'"
				shell: "bash"
				run:   "sudo apt-get update && sudo apt-get install -y libsqlite3-dev llvm"
			}, _steps.install, {
				run: "pnpm run runtime"
			}, {
				run: "pnpm run test:ffi"
			}, {
				// Task 7.2 step 9: the C-consumer example — a C main() calling an exported TS unit
				// through the emitted header (success + last_error paths, header double-build cmp).
				// `--emit-header`/`--unit-name` exist (cli/main.ts), so this builds, links, runs, and
				// byte-compares like the unit-level stub proof, as a CI step.
				run: "node packages/tests/ffi/example-c-consumer/c-consumer.ts"
			}, {
				// Task 7.4 Check: `--emit=lib` archives used through pkg-config alone from a directory
				// with no repo paths, byte-identical across two builds, and two libraries (two private
				// runtimes, two private collectors) in one C program over forced collections. The versions are the
				// evidence plan-notes 342 cites for each object format's localization.
				name:  "Static library (--emit=lib)"
				shell: "bash"
				run: """
					clang --version | head -n 1
					if [ "${{ runner.os }}" = "Linux" ]; then
					  ld --version | head -n 1; objcopy --version | head -n 1; ar --version | head -n 1
					else
					  ld -v 2>&1 | head -n 1
					fi
					node packages/tests/ffi/example-c-consumer/static-lib.ts

					"""
			}, {

				// Task 7.3 Check: the SQLite demo's C main() against the emitted sqlitedemo header
				// (row-count success + nonzero-convention error paths, header double-build cmp).
				run: "node examples/ffi/sqlite/sqlite-c-main.ts"
			}, _steps.stopRun]
		}

		// Task 6.17 step 4: the impact map is recorded on main (and by nightly.yml) and handed to pull
		// requests, which run `test:impact` against it. Recording is a full instrumented run of every
		// harness at a clean HEAD -- it is the only thing that produces `.cache/impact/impact-map.json`
		// -- so it is a main-only job and never a required check. `record.ts` writes nothing when a test
		// fails (a map recorded on red would under-select exactly the code that broke).
		//
		// Handoff: the map is published twice. (1) an artifact on this run, named `impact-map`, which a
		// human or a later workflow can download; (2) a cache entry keyed `impact-map-<sha>`, which is
		// the mechanism the PR job restores with `restore-keys: impact-map-` -- GitHub serves the most
		// recently created matching cache, and caches from the default branch are readable from every
		// pull request. The cache is what makes "newest main map" a one-line restore; the artifact is
		// the inspectable copy.
		"impact-map": {
			name:              "impact map"
			needs:             _stage2
			if:                "github.event_name == 'push' && github.ref == 'refs/heads/main'"
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 180
			steps: [{
				// fetch-depth 0: the map is keyed to HEAD and the selector later proves
				// `merge-base --is-ancestor <map.commit> HEAD`, which a shallow clone cannot answer.
				uses: shared.#Actions.checkout.ref
				with: {
					"persist-credentials": false
					"fetch-depth":         0
				}
			}, _steps.just, _steps.setup, _steps.clang, {

				// Same native deps as `ffi`, so the ffi harness is recorded rather than skipped -- a map
				// that never saw a harness selects conservatively and loses the whole point of step 4.
				name: "Install SQLite"
				run:  "sudo apt-get update && sudo apt-get install -y libsqlite3-dev llvm"
			}, _steps.install, {
				name: "Record impact map"
				run:  "pnpm run test:impact:record"
			}, {
				name: "Upload impact map artifact"
				if:   "always()"
				uses: shared.#Actions.uploadArtifact.ref
				with: {
					name:                "impact-map"
					path:                ".cache/impact/impact-map.json"
					"if-no-files-found": "ignore"
				}
			}, {
				name: "Save impact map cache"
				if:   "always()"
				uses: shared.#Actions.cacheSave.ref
				with: {
					path: ".cache/impact/impact-map.json"
					key:  "impact-map-${{ github.sha }}"
				}
			}]
		}

		// The pull-request half of Task 6.17 step 4: restore the newest `main` map and run
		// `pnpm run test:impact`, which prints the selection (or `impact: FULL RUN — <why>` and runs
		// everything) in this job's log. Not a required check -- `test` and `pnpm run ci` stay the
		// gate (AGENTS.md). This is the fast iteration signal, and its log is where a reviewer sees
		// "selection made from a main map".
		"impact-select": {
			name:  "impact select"
			needs: "static"
			if:    "github.event_name != 'push'"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 120
			steps: [{
				uses: shared.#Actions.checkout.ref
				with: {
					"persist-credentials": false
					"fetch-depth":         0
				}
			}, _steps.just, _steps.setup, _steps.clang, {
				name: "Install SQLite"
				run:  "sudo apt-get update && sudo apt-get install -y libsqlite3-dev llvm"
			}, _steps.install, {
				// restore-keys prefix finds the most recently created `impact-map-*` cache, which the
				// impact-map job on main writes. Caches from the default branch are visible to every PR,
				// so this is the newest main map without an API lookup. A miss leaves the path empty and
				// `test:impact` falls back to the full run, saying why -- never a silent narrowing.
				name: "Restore newest main impact map"
				uses: shared.#Actions.cacheRestore.ref
				with: {
					path: ".cache/impact/impact-map.json"
					key:  "impact-map-pr-${{ github.sha }}"
					"restore-keys": """
						impact-map-

						"""
				}
			}, {
				name: "Show map provenance"
				run: """
					if [ -f .cache/impact/impact-map.json ]; then
					  node -e "const m=require('./.cache/impact/impact-map.json'); console.log('impact: map from commit', m.commit, 'on Node', m.node, m.platform, 'dirty=' + String(m.dirty))"
					else
					  echo "impact: no map restored — test:impact will fall back to the full run"
					fi

					"""
			}, {
				name: "Run tests the change reaches"
				run:  "pnpm run test:impact"
			}, _steps.stopRun]
		}

		// T10.3 step 5: a race in the parallel clang path (`STATOR_COMPILE_JOBS>1`) must fail the
		// build. The default jobs stay serial for log readability; this non-required smoke compiles
		// the multi-module golden fixture under `STATOR_COMPILE_JOBS=2` so a shared-state race shows
		// up here. Not a required check — `static analysis`, `frontend (linux/x64)`,
		// `frontend (windows/x64)` and `frontend (windows/arm64)` keep their names.
		"compile-jobs-smoke": {
			name:  "compile jobs smoke"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 30
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.clang, _steps.install, {
				name: "Build runtime archive"
				run:  "pnpm run runtime"
			}, {
				name: "Parallel clang smoke (STATOR_COMPILE_JOBS=2)"
				env: STATOR_COMPILE_JOBS: "2"
				run: """
					node packages/compiler/src/cli/main.ts build packages/tests/golden/ts/modules/main.ts -o "$RUNNER_TEMP/stator-jobs-smoke" --mode=ts
					"$RUNNER_TEMP/stator-jobs-smoke"

					"""
			}, {
				name: "compile-jobs unit tests under STATOR_COMPILE_JOBS=2"
				env: STATOR_COMPILE_JOBS: "2"
				run: "pnpm exec vitest run packages/tests/unit/compile-jobs.test.ts"
			}, {
				name: "statorc pack smoke (#359)"
				run:  "pnpm run test:pack"
			}, _steps.stopRun]
		}

		// plan/T35: the goldens with gcc as the C compiler (`CC=gcc`), runtime archive included, so a
		// clang-only flag or a gcc-only warning in the runtime or the emitted C fails here. Not a
		// required check, like `compile jobs smoke`.
		"gcc-goldens": {
			name:  "gcc goldens"
			needs: "static"
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 45
			env: CC: "gcc"
			steps: [_steps.checkout, _steps.just, _steps.setup, _steps.install, {
				name: "gcc version"
				run:  "gcc --version"
			}, {
				name: "Build runtime archive with gcc"
				run:  "pnpm run runtime"
			}, {
				name: "golden tests with CC=gcc"
				run:  "pnpm run test:golden"
			}, _steps.stopRun]
		}

		// Aggregate job results, then the result of every test step in them. See docs/TOOLCHAIN.md for
		// the separate main ruleset and for the matrix legs omitted when MACOS_CI_DISABLED=true (issue
		// #358).
		"correctness-gate": {
			name:              "correctness gate"
			"runs-on":         "ubuntu-26.04"
			"timeout-minutes": 5
			needs: [
				"test262",
				"test262-report",
				"static",
				"frontend-coverage",
				"frontend",
				"frontend-desktop",
				"runtime",
				"runtime-macos",
				"asan",
				"asan-macos",
				"intl",
				"intl-macos",
				"ffi",
				"ffi-macos",
				"zig",
			]
			if: "always() && (github.event_name != 'pull_request' || !github.event.pull_request.draft)"
			permissions: {
				contents: "read"
				actions:  "read" // list this run's jobs, to see which test steps ran
			}
			steps: [_steps.checkout, {
				name: "Require executed correctness suites"
				env: {
					GITHUB_TOKEN:      "${{ github.token }}"
					NEEDS_JSON:        "${{ toJSON(needs) }}"
					MACOS_CI_DISABLED: "${{ vars.MACOS_CI_DISABLED }}"
					GITHUB_SHA:        "${{ github.sha }}"
				}
				run: "node scripts/ci-correctness-gate.ts"
			}]
		}
		"revert-on-failure": {
			name: "revert-on-failure"
			needs: [
				"test262",
				"test262-report",
				"static",
				"frontend-coverage",
				"frontend",
				"frontend-desktop",
				"runtime",
				"runtime-macos",
				"asan",
				"asan-macos",
				"intl",
				"intl-macos",
				"ffi",
				"ffi-macos",
				"zig",
				"correctness-gate",
			]
			if:                "always() && github.event_name == 'push' && github.ref == 'refs/heads/main' && contains(join(needs.*.result, ','), 'failure')"
			"runs-on":         "ubuntu-latest"
			"timeout-minutes": 60
			permissions: contents: "write"
			steps: [{
				uses: shared.#Actions.checkout.ref
				with: "fetch-depth": 0
			}, {
				name: "Revert commits from this push"
				env: {
					BEFORE: "${{ github.event.before }}"
					AFTER:  "${{ github.sha }}"
				}
				run: """
					set -euo pipefail
					if [ "$BEFORE" = "0000000000000000000000000000000000000000" ]; then
					  echo "No parent (new branch); skip revert"
					  exit 0
					fi
					subject=$(git log -1 --format=%s "$AFTER")
					author=$(git log -1 --format=%an "$AFTER")
					case "$subject" in
					  "ci: auto-revert"*) echo "Already an auto-revert; skip"; exit 0 ;;
					esac
					if [ "$author" = "github-actions[bot]" ]; then
					  echo "Last commit is from actions bot; skip"
					  exit 0
					fi
					# A revert of a push that touched .github/ would rewrite workflow files, which the
					# job's GITHUB_TOKEN cannot push without the `workflows` permission (and granting it
					# would let CI push workflow changes by itself). Leave those failures to a human.
					if git diff --name-only "$BEFORE" "$AFTER" -- .github/ | grep -q .; then
					  echo "Push touched .github/; auto-revert needs 'workflows' permission — skipping"
					  exit 0
					fi
					git config user.name "github-actions[bot]"
					git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
					parent_count=$(git rev-list --parents -n 1 "$AFTER" | awk '{print NF}')
					if [ "$parent_count" -gt 2 ]; then
					  git revert --no-edit -m 1 "$AFTER"
					else
					  git revert --no-commit "$BEFORE".."$AFTER"
					  if git diff --cached --quiet; then
					    echo "Nothing to revert"
					    exit 0
					  fi
					  short=$(git rev-parse --short "$AFTER")
					  git commit -m "ci: auto-revert $short — main CI failed"
					fi
					git push origin HEAD:main

					"""
			}]
		}

		// GitHub does not count a manual run on a pull request, so its result, the checks the
		// `protect-main` ruleset requires included, is copied to the commit.
		"manual-result": pipeline.#ManualResult & {
			needs: ["test262", "test262-report", "static", "frontend-coverage", "frontend", "frontend-desktop", "runtime", "runtime-macos", "asan", "asan-macos", "intl", "intl-macos", "ffi", "ffi-macos", "zig", "impact-select", "compile-jobs-smoke", "gcc-goldens", "correctness-gate"]
			with: required: "static analysis=static\nfrontend (linux/x64)=frontend-coverage\nfrontend (windows/x64)=frontend-desktop\nfrontend (windows/arm64)=frontend-desktop\ntest262 conformance=test262-report\ntest262 conformance (shard 1/8)=test262\ntest262 conformance (shard 2/8)=test262\ntest262 conformance (shard 3/8)=test262\ntest262 conformance (shard 4/8)=test262\ntest262 conformance (shard 5/8)=test262\ntest262 conformance (shard 6/8)=test262\ntest262 conformance (shard 7/8)=test262\ntest262 conformance (shard 8/8)=test262\nzig suites=zig\n"
		}
	}
}
