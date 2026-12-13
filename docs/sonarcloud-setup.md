# SonarCloud OSS setup (stator)

Maintainer guide for the SonarCloud analysis and the scanner configuration in
`sonar-project.properties`.

**No workflow in this repository runs the scan today.** It used to run from
`.github/workflows/pipeline.yml`, a caller of a shared reusable workflow configured by
`.github/infra.yml`; both files were removed together with that shared workflow. What is left is
the scanner configuration (`sonar-project.properties`, and `.sonarcloud.properties` for SonarCloud's
Automatic Analysis) and the `coverage/lcov.info` the ci.yml `frontend (linux/x64)` job produces.
Sections 1–4 are what a CI scan needs first; section 5 says what such a job has to do.

The `sonar.organization` / `sonar.projectKey` values (`listepo` / `listepo_stator`) are
**placeholders** until they match the SonarCloud UI after you import the project.
As of 2026-09-25 the public SonarCloud API reports no organization with the key
`listepo`, so the organization still has to be created (bound to the `listepo`
GitHub account) on first import.

## 1. Import the repository

1. Sign in at [sonarcloud.io](https://sonarcloud.io) with GitHub.
2. Create or pick the organization bound to the **listepo** GitHub account and choose
   the free plan for open-source (public) projects.
3. Import the **listepo/stator** repository.
4. Compare the **organization key** and **project key** shown in the UI with
   `sonar-project.properties`. If they differ, update the file so they match exactly;
   a mismatch makes the scan fail or report into the wrong project.

## 2. Turn Automatic Analysis off

A CI scan (`SonarSource/sonarqube-scan-action`) needs SonarCloud's **Automatic Analysis**
**off**. With both enabled, the CI scan fails with an error about Automatic Analysis
being enabled.

In the SonarCloud project: **Administration → Analysis Method → Automatic Analysis → off**.

While it is still on (the `pyrlyn_stator` project runs it as "SonarCloud Code Analysis"), it
reads `.sonarcloud.properties`, not `sonar-project.properties`. That file excludes
`packages/transpiler/tests/**`: Stator Transpiler's checker fixtures, whose odd code is deliberate, and
`packages/tests/engine/scripts/**`: the engine's scripts, which run NaN arithmetic, default sorts
and dead code after a throw because Node's answer to those is what they compare against.

## 3. Create a token

1. Open <https://sonarcloud.io/account/security>
   (**My Account → Security**, section **Access Tokens / Personal Tokens**).
2. Generate a token (for example `stator-github-actions`).
3. Copy the value; it is shown only once.

## 4. Add the `SONAR_TOKEN` secret

On the repository: **Settings → Secrets and variables → Actions → New repository secret**

- Name: `SONAR_TOKEN`
- Value: the token from step 3

Never commit the token. Fork pull requests do not receive it.

## 5. Running the scan from CI

A scan job has to, in order: install dependencies and build the runtime archive
(`pnpm run runtime`, because a few unit tests compile and run native binaries), produce
`coverage/lcov.info` with `pnpm run test:coverage` or download the `frontend (linux/x64)` job's
artifact, then run `SonarSource/sonarqube-scan-action` with `SONAR_TOKEN`. Skip it when the token
is absent (fork pull requests), and do not read a green skipped run as an analysis.

To make the analysis blocking once the dashboard looks sane, add `sonar.qualitygate.wait=true` to
`sonar-project.properties` so the scan step fails when the Quality Gate fails, and optionally mark
the job's check as required in the `main` ruleset.

## 6. Coverage

`pnpm run test:coverage` is vitest under c8, which collects V8 coverage from the test workers and
every CLI subprocess the tests spawn (plan-notes 285); the ci.yml `frontend (linux/x64)` job
(`frontend-coverage`, stage 1) runs it. It writes `coverage/lcov.info`, which Sonar reads via
**`sonar.javascript.lcov.reportPaths`**.

Scope: the compiler (`packages/compiler/src`) is the analyzed source; `packages/tests` is
test code. Golden programs, the Test262 corpus, benchmark programs, differential-test
scratch and the FFI example consumer are excluded from analysis, as are the `site/` and
the whole runtime tree (`packages/runtime/**`, including `vendor/` and `src/`; C-family analysis is
off until `compile_commands.json` lands, and GC-owned buffers read as leaks to the scanner).

### C, C++ and Objective-C

SonarCloud's C-family analyzer needs a compilation database (`compile_commands.json`)
or build-wrapper output. This repository does not produce one in CI yet, so C, C++ and
Objective-C analysis is turned off in `sonar-project.properties` via
`sonar.c.file.suffixes=-`, `sonar.cpp.file.suffixes=-` and `sonar.objc.file.suffixes=-`.
Follow-up: generate `compile_commands.json` for the C runtime in `packages/runtime/src` (built with `just`/clang), set
`sonar.cfamily.compile-commands`, and remove those three lines.

The Zig memory core (`packages/runtime/src/*.zig`) is not a SonarCloud language.

## 7. Local dry run (optional)

Run the scanner locally only with `SONAR_TOKEN` exported in your shell; never write the
token into the repository.

## References

- Scanner configuration: `sonar-project.properties`
- Automatic Analysis configuration: `.sonarcloud.properties`
- [SonarQube Cloud documentation](https://docs.sonarsource.com/sonarqube-cloud/)
