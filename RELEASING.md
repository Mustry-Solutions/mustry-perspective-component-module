# Releasing

This repo follows **GitHub Flow** with tag-driven releases.

## Day-to-day flow

1. Branch off `main` for any change (`git switch -c feature/…`).
2. Open a pull request. CI (**Lint**, **Build & test** and
   **E2E smoke (Playwright)**) must pass.
3. Squash-merge into `main`. `main` is always releasable.

Direct pushes to `main` are blocked by branch protection — everything goes
through a PR, and the three required CI checks must pass to merge.

## Cutting a release

Releases are driven entirely by an annotated git tag `vX.Y.Z`.

1. **Update the changelog.** Rename the `## [Unreleased]` heading to
   `## [X.Y.Z] - YYYY-MM-DD` and add a fresh empty `## [Unreleased]` above it.
   Do this in a normal PR and merge it.
   Take `X.Y.Z` from the fallback version in `build.gradle.kts` (or higher, for a
   minor or major release). Normal releases and beta builds share one rising
   sequence of numbers, so a release can skip numbers that beta builds used;
   the gaps are expected.
2. **Tag the merge commit and push the tag:**
   ```bash
   git switch main && git pull
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin v0.2.0
   ```
3. The **Release** workflow (`.github/workflows/release.yml`) then:
   - derives the module version from the tag (`v0.2.0` → `0.2.0`) —
     **plain `x.y.z` tags only** (apart from the beta builds below): other
     prerelease suffixes are rejected because Ignition's `module.xml` version
     parser is numeric-only,
   - checks that the changelog has a non-empty `[0.2.0]` section and stops
     before it builds anything if not, so do step 1 before tagging,
   - builds and **signs** the `.modl` (which carries `license.html`, the
     install-time EULA) and verifies the signature landed,
   - builds the branded **user-manual PDF** (`scripts/build_manual_pdf.sh`
     from `docs/user_manual.md`),
   - creates a **draft** GitHub Release named `v0.2.0`, attaches the
     signed `.modl` and the manual PDF, then flips it public — using the
     changelog's `[0.2.0]` section as the notes (`ops/changelog-notes.py`
     folds each `###` entry into a collapsible block titled with its
     heading).

4. **Bump the dev version.** In a follow-up PR, set the fallback version in
   `build.gradle.kts` to the next patch as a SNAPSHOT (after `v0.2.0`:
   `0.2.1-SNAPSHOT`), and never lower it. module.xml drops the `-SNAPSHOT` suffix, so a dev build
   left on the old number would claim to be the release it follows and
   install as a downgrade.

The tag must point at a commit already on `main` (hence already green: the
release build signs the artifact rather than re-running the e2e gateway). The
workflow stops before it builds anything if the commit isn't on `main`.

Versioning is semver; pre-1.0 the prop schemas may still change (the CI schema
guard flags removed/renamed keys — see `CHANGELOG.md`).

## Beta builds for a future Ignition version

While an Ignition line is in beta (now: 2027), its builds ship as GitHub
**prereleases**, separate from normal releases. Ignition gates modules on the
year version, so the same `.modl` can't load on both 8.3 and 2027.

To publish one:

1. Pick a commit on `main` where **E2E Ignition 2027 beta (advisory)** passed.
   It isn't a required check, so `main` can be red on it. The workflow stops if
   the commit isn't on `main`, if the job didn't pass, if the tag's SDK isn't the
   one in `ops/ignition-2027.env`, or if `X.Y.Z` isn't higher than every published
   beta build's. If the job was pending when you tagged, wait for it to pass.
   Confirm from the failed run that signing never started, then push a fresh
   release tag for a new build. Reruns can only restore signed artifacts.
2. Tag that commit `vX.Y.Z-ignition<sdk>`, with `X.Y.Z` taken from the fallback
   version in `build.gradle.kts` on `main` as it is now (not at an older commit
   you may be tagging), and push the tag:
   ```bash
   git tag -a v0.10.1-ignition2027.2.0-beta3 -m "0.10.1 for Ignition 2027.2.0-beta3"
   git push origin v0.10.1-ignition2027.2.0-beta3
   ```

The Release workflow reads the SDK from the tag, builds and signs on Java 25, and:

- checks that the beta label reached the file and module names,
- publishes a prerelease that never becomes "latest", with the notes from
  `ops/beta-release-notes.md` (no CHANGELOG section or changelog PR needed),
- names the file `Mustry-Perspective-Components-ignition-<sdk>.modl` and the
  module `Mustry Perspective Components (BETA for Ignition <sdk>)`,
- stamps the plain module version `X.Y.Z`. A fourth field (`X.Y.Z.<beta>`)
  would sort above the final `X.Y.Z`, so moving a gateway from the beta build
  to the final 2027 build of that release would be a downgrade.

Each new beta build needs a higher `X.Y.Z` than the last one, so after
publishing one, bump the fallback SNAPSHOT version to the next patch in a
follow-up PR, as after a release.

**The first beta build is an exception.** `v0.9.1-ignition2027.2.0-beta1` was
published before this rule and installs as `0.9.1.1`, so every later 2027 build,
beta or final, must be `0.9.2` or higher.

When Inductive Automation ships a new beta, change the image and SDK in
`ops/ignition-2027.env` in a PR, let the advisory job run, and publish a new build
from a commit where it passed. A beta
build may not survive a later Ignition beta.

**When 2027 is released:** build on the final SDK, give that build a higher
`X.Y.Z` than the last published beta build, make the 2027 job a required check,
and have the normal `vX.Y.Z` release publish both `.modl` files. That last
step isn't implemented yet because the final SDK doesn't exist.

## Signing secrets

Only a pushed release tag uses DigiCert KeyLocker. The release builds unsigned,
then signs each tested `.modl` once and verifies its contents. Ignition requires
a signature for each file inside the module. Manuals and other downloads stay
outside this step. CI and manual dry runs use no DigiCert signatures.

The signing action needs the organisation secrets `SM_HOST`, `SM_API_KEY`,
`SM_CLIENT_CERT_FILE_B64`, `SM_CLIENT_CERT_PASSWORD` and `SM_KEYPAIR_ALIAS`.
A run that already reached signing refuses another attempt for the same target.

## Local / dev builds

`./gradlew build` locally produces the fallback SNAPSHOT version from
`build.gradle.kts` (the `releaseVersion` property is unset), one patch ahead
of the latest tag, a beta build's included. module.xml carries it without the
suffix (`0.9.2-SNAPSHOT` → `0.9.2`). Only the tagged Release workflow stamps a real
version. `ops/setup.sh`/`deploy.sh` sign with the local dev keystore for
the disposable gateway, which is independent of release signing.
