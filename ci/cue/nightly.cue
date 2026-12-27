package ci

import (
	shared "github.com/pyrlyn/ci/steps"
)

workflows: nightly: {
	name: "nightly evidence"
	on: {
		schedule: [{
			cron: "0 2 * * *"
		}, {
			cron: "0 3 * * 0"
		}]
		workflow_dispatch: null
	}
	permissions: contents: "read"
	jobs: evidence: {
		if:        "github.event_name == 'workflow_dispatch' || github.event.schedule == '0 2 * * *' || github.event.schedule == '0 3 * * 0'"
		"runs-on": "ubuntu-26.04"
		// Differential (60 min) + a full instrumented impact recording + the weekly bench: the
		// ceiling is for the sum, not each step.
		"timeout-minutes": 180
		steps: [{
			uses: shared.#Actions.checkout.ref
			with: {
				"persist-credentials": false
				// The impact map is keyed to HEAD and later proven by `merge-base --is-ancestor`;
				// a shallow clone cannot answer that, so the recording job takes full history.
				"fetch-depth": 0
			}
		}, {
			uses: shared.#Actions.setupJust.ref
			with: "just-version": "1.59.0"
		}, {
			uses: "./.github/actions/setup"
		}, {
			// statorc's default C compiler, and the justfiles' `clang` (plan/T35, plan-notes 410).
			uses: "./.github/actions/clang"
		}, {
			name: "Install runtime dependencies"
			run:  "sudo apt-get update && sudo apt-get install -y libsqlite3-dev llvm"
		}, {
			run: "pnpm install --frozen-lockfile"
		}, {
			run: "pnpm run runtime"
		}, {
			name: "Engine tests"
			run:  "pnpm run engine:test"
		}, {
			name: "Differential fuzzing"
			if:   "github.event_name == 'workflow_dispatch' || github.event.schedule == '0 2 * * *'"
			run:  "pnpm run differential -- --minutes=60 --seed=${{ github.run_number }}"
		}, {
			name: "Upload differential findings"
			if:   "always() && (github.event_name == 'workflow_dispatch' || github.event.schedule == '0 2 * * *')"
			uses: shared.#Actions.uploadArtifact.ref
			with: {
				name:                "differential-${{ github.run_number }}"
				path:                "packages/tests/differential/failures"
				"if-no-files-found": "ignore"
			}
		}, {

			// Task 6.17 step 4: nightly also records the impact map, so a quiet week on `main` still
			// refreshes what pull requests restore. Same handoff as ci.yml's `impact-map` job: an
			// artifact for humans, a cache entry (`impact-map-<sha>`) that the PR job's
			// `restore-keys: impact-map-` picks up as the newest map.
			name: "Record impact map"
			if:   "github.event_name == 'workflow_dispatch' || github.event.schedule == '0 2 * * *'"
			run:  "pnpm run test:impact:record"
		}, {
			name: "Upload impact map artifact"
			if:   "always() && (github.event_name == 'workflow_dispatch' || github.event.schedule == '0 2 * * *')"
			uses: shared.#Actions.uploadArtifact.ref
			with: {
				name:                "impact-map-${{ github.run_number }}"
				path:                ".cache/impact/impact-map.json"
				"if-no-files-found": "ignore"
			}
		}, {
			name: "Save impact map cache"
			if:   "always() && (github.event_name == 'workflow_dispatch' || github.event.schedule == '0 2 * * *')"
			uses: shared.#Actions.cacheSave.ref
			with: {
				path: ".cache/impact/impact-map.json"
				key:  "impact-map-${{ github.sha }}"
			}
		}, {
			name: "Record benchmark"
			if:   "github.event.schedule == '0 3 * * 0'"
			// `pipefail` is NOT the default for a `run:` step, so without it `tee` decides this step's
			// exit status and a failed recording would still be green -- the same defect already fixed
			// in ci.yml's Test262 step (plan-notes 175), in the job that publishes the numbers.
			shell: "bash"
			run: """
				set -o pipefail
				pnpm run bench:record 2>&1 | tee benchmark.log

				"""
		}, {
			name: "Publish benchmark summary"
			if:   "always() && github.event.schedule == '0 3 * * 0'"
			// The generated page IS the summary. Grepping the one `bench:` progress line put a file
			// path in the summary and left the numbers in an artifact nobody opens, which is the
			// weak-signal version of §9's rule -- a green job that reports less than it measured.
			run: """
				cat packages/tests/bench/README.md >> "$GITHUB_STEP_SUMMARY" || true
				grep '^bench:' benchmark.log >> "$GITHUB_STEP_SUMMARY" || true

				"""
		}, {
			name: "Upload benchmark result"
			if:   "always() && github.event.schedule == '0 3 * * 0'"
			uses: shared.#Actions.uploadArtifact.ref
			with: {
				name:                "benchmark-${{ github.run_number }}"
				path:                "packages/tests/bench/results"
				"if-no-files-found": "error"
			}
		}]
	}
}
