package ci

import "github.com/pyrlyn/ci/pipeline"

pipeline.#Project

// Actions that only this repository uses; the common ones are in github.com/pyrlyn/ci/steps.
pins: {
	fetchMetadata: {repo: "dependabot/fetch-metadata", sha: "25dd0e34f4fe68f24cc83900b1fe3fe149efef98", tag: "v3.1.0"}
}
