---
title: Review notes (Dec 27)
tags:
  - stator
  - research
---

# Review notes (Dec 27)

Third review pass on `main` at `f800004`. Covered: the `node:*` and `std/*` surfaces that are plain TypeScript (`std/encoding`, `node:path`, `node:url` and its `internal/url.ts`), checked against Node by fuzzing and the unit probes; the CI changes since Dec 24. The compiler, the transpiler, the engine and the C/Zig runtime were not reviewed in depth this time. The bugs found are fixed in a separate pull request (`fix/review-bugs-20261227`).

## `fileURLToPath` still differs from Node on inputs the URL parser rewrites

Fixed since (#539): the URL goes through the parser's steps, and only its host is not normalized.

[`packages/node/src/internal/url.ts`](../../packages/node/src/internal/url.ts) cuts the `file:` URL by hand instead of parsing it. After the dot-segment fix these still differ from Node's `fileURLToPath`:

- `file:///a\b` gives `/a\b`; Node gives `/a/b` (a backslash is a path separator in a special URL).
- `file:///a<TAB>b` and `file:///a<LF>b` keep the tab or newline; the URL parser strips them. A leading or trailing space (`" file:///a"`) is refused as `ERR_INVALID_URL`; Node trims it.
- `file:a` and `file:\\\a` are refused with `ERR_INVALID_FILE_URL_HOST`; Node gives `/a`.
- `file:///%C3` (an invalid UTF-8 escape) decodes to U+FFFD; Node's `decodeURIComponent` throws `URIError`.

The probe's comment calls the single-slash form out of scope. Suggest either listing these as known gaps in `docs/NODE.md` or running the WHATWG path parsing steps (strip C0/space, tab/newline removal, `\` as `/`) before the split.

## `pathToFileURL` on Windows

Fixed since (#539), with probes under the Windows rules on every host.

[`packages/node/src/url.ts`](../../packages/node/src/url.ts) passes a Windows path to `pathToFileHref`, which only knows POSIX: `C:\x` becomes `file://C:%5Cx` (host `C:`), where Node gives `file:///C:/x`. The golden suite runs on Linux and macOS only, so nothing catches it. Suggest a `win32` branch (drive letter, `\` to `/`, UNC host) with a unit probe on the Windows runner.

## A ready pull request turns on auto-merge

`.github/workflows/enable-auto-merge.yml` runs `gh pr merge --auto --squash` for every non-draft pull request from this repository. With the required checks in the `protect-main` ruleset, a review fix (or any agent's pull request) merges by itself as soon as those checks pass, with no human look. If merges are meant to wait for a person, limit the workflow to a label or to the owner's pull requests.
