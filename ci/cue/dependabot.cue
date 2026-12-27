package ci

import (
	"github.com/pyrlyn/ci/pipeline"
)

// Dependabot pull requests: run the repository's full CI on them, then merge
// patch-level updates only, and only when that CI run is green.
//
// How the gate works:
// - `ci` calls .github/workflows/ci.yml (its `workflow_call` trigger), so a
//   Dependabot pull request runs exactly the jobs any other CI run does.
// - `automerge` needs `ci`. A failed, cancelled or timed-out CI job fails `ci`,
//   and a job whose needs did not all succeed is skipped, so nothing merges.
// - Only `version-update:semver-patch` (version or security update) is merged:
//   a squash merge (the repository allows only squash), pinned to the head
//   commit CI tested. Minor and major updates get the `needs-review` label
//   and wait for a human, and so does a patch in the `toolchain` group (see
//   .github/dependabot.yml).
// - Notifications: only a major update assigns and mentions @listepo. A failed
//   Dependabot run posts nothing (as in ketch, CI failures notify only on main).
// - GitHub's auto-merge (`gh pr merge --auto`) is never used: with no branch
//   protection on main it merges at once, without waiting for any check.
workflows: dependabot: {
	name: "Dependabot"
	on: pull_request: {
		branches: ["main"]
		types:    pipeline.#PullRequestTypes
	}
	permissions: {}
	concurrency: {
		group:                "dependabot-pr-${{ github.event.pull_request.number }}"
		"cancel-in-progress": true
	}
	jobs: {
		ci: {
			name: "CI"
			// Dependabot's own pull requests only, from a branch of this repository.
			if:   "github.actor == 'dependabot[bot]' && github.event.pull_request.user.login == 'dependabot[bot]' && github.event.pull_request.head.repo.full_name == github.repository"
			uses: "./.github/workflows/ci.yml"
			// GitHub validates these against every job in ci.yml, including ones that
			// never run for a pull request (such as a push-only revert job). ci.yml's
			// workflow-level `permissions` still caps its build and test jobs, apart from
			// `actions: write` (stop the run after a failure) and `statuses: write`
			// (`manual result`).
			permissions: {
				actions:  "write"
				contents: "write"
				statuses: "write"
			}
		}
		automerge: {
			name:              "Merge patch update"
			needs:             ["ci"]
			if:                "success() && github.actor == 'dependabot[bot]' && github.event.pull_request.user.login == 'dependabot[bot]' && github.event.pull_request.head.repo.full_name == github.repository"
			"runs-on":         "ubuntu-latest"
			"timeout-minutes": 10
			permissions: {
				actions:         "read"
				contents:        "write"
				"pull-requests": "write"
			}
			env: {
				GH_TOKEN: "${{ github.token }}"
				GH_REPO:  "${{ github.repository }}"
				PR_URL:   "${{ github.event.pull_request.html_url }}"
				HEAD_SHA: "${{ github.event.pull_request.head.sha }}"
			}
			steps: [{
				name: "Fetch Dependabot metadata"
				id:   "meta"
				uses: pins.fetchMetadata.ref
			}, {

				// A `toolchain` group update needs its docs/TOOLCHAIN.md row and a
				// plan-notes.md line before it merges (.github/dependabot.yml), so it is
				// always left for review, patch or not.
				name: "Decide"
				id:   "decide"
				env: {
					UPDATE_TYPE: "${{ steps.meta.outputs.update-type }}"
					GROUP:       "${{ steps.meta.outputs.dependency-group }}"
				}
				run: """
					if [ "$UPDATE_TYPE" = "version-update:semver-patch" ] && [ "$GROUP" != "toolchain" ]; then
					  echo "merge=true" >> "$GITHUB_OUTPUT"
					else
					  echo "merge=false" >> "$GITHUB_OUTPUT"
					fi

					"""
			}, {
				name: "Refuse if another CI run on this commit did not pass"
				if:   "steps.decide.outputs.merge == 'true'"
				run: """
					# ci.yml may also run on the pull request by itself; a red, cancelled
					# or timed-out run there blocks the merge too. Runs still in progress
					# are not counted.
					bad=$(gh run list --workflow ci.yml --commit "$HEAD_SHA" \\
					  --json status,conclusion \\
					  --jq '[.[] | select(.status == "completed" and .conclusion != "success" and .conclusion != "skipped")] | length')
					if [ "$bad" != "0" ]; then
					  echo "::error::$bad ci.yml run(s) on $HEAD_SHA did not pass; not merging."
					  exit 1
					fi

					"""
			}, {
				name: "Merge patch update"
				if:   "steps.decide.outputs.merge == 'true'"
				run:  #"gh pr merge "$PR_URL" --squash --match-head-commit "$HEAD_SHA""#
			}, {
				name: "Label minor or major update for review"
				if:   "steps.decide.outputs.merge != 'true'"
				env: {
					UPDATE_TYPE: "${{ steps.meta.outputs.update-type }}"
					GROUP:       "${{ steps.meta.outputs.dependency-group }}"
				}
				run: """
					echo "Update type '$UPDATE_TYPE' (group '$GROUP') is not auto-merged; leaving it for manual review."
					gh pr edit "$PR_URL" --add-label needs-review

					"""
			}, {
				name: "Flag major update for @listepo"
				if:   "steps.meta.outputs.update-type == 'version-update:semver-major'"
				env: {
					DEPS: "${{ steps.meta.outputs.dependency-names }}"
					PREV: "${{ steps.meta.outputs.previous-version }}"
					NEW:  "${{ steps.meta.outputs.new-version }}"
				}
				run: """
					gh pr edit "$PR_URL" --add-assignee listepo \\
					  || echo "::warning::Could not assign listepo."
					gh pr edit "$PR_URL" --add-reviewer listepo \\
					  || echo "::warning::Could not request a review from listepo."
					gh pr comment "$PR_URL" --body "@listepo Major update of \\`$DEPS\\` ($PREV -> $NEW); CI is green. It is never auto-merged: please review and merge (or close) it."

					"""
			}]
		}
	}
}
