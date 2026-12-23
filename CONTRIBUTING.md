# Contributing

Thanks for your interest in improving **Mustry Perspective Components**! This
guide covers how to build, test, and submit changes.

## Ground rules

- Be respectful. See our [Code of Conduct](CODE_OF_CONDUCT.md).
- By contributing you agree your work is licensed under the repository's
  [Apache-2.0 License](LICENSE).
- Found a security issue? **Do not** open a public issue. See
  [SECURITY.md](SECURITY.md).

## Prerequisites

- **JDK 17** (Temurin), **Node 22.18 or newer**, **Docker** (for the local dev
  gateway). **JDK 25** as well to build for the Ignition 2027 beta
  (`ops/README.md`).
- Gradle downloads its own Node, pinned in `web/build.gradle.kts`, and the CI
  lint job pins the same version. Your local Node runs everything outside
  Gradle (lint, `npm test`, `npx tsc`, the Playwright suite).
- The module builds with Gradle (`io.ia.sdk.modl`); the web components are
  React/TypeScript under `web/`.

## Build & test

```bash
./gradlew build          # compiles Java + web, runs jest + the schema guard
./gradlew build -PwebDev # unminified web bundle with source maps (debugging)
./gradlew :web:jestTest # web tests only (or: cd web && npm test)
cd web && npx tsc --noEmit && npx jest   # web-only fast loop
```

Signing is conditional: `./gradlew build` without signing properties produces
an unsigned module, and the ops scripts generate a self-signed keystore for the
local gateway.

End-to-end tests run against a real Ignition gateway in Docker:

```bash
ops/e2e.sh --fresh       # teardown + fresh gateway + full Playwright suite
ops/e2e.sh --no-deploy tests/branching.spec.ts   # one spec, reusing the gateway
```

See [`ops/README.md`](ops/README.md) for the dev-gateway lifecycle
(`ops/setup.sh` for a first-time gateway on http://localhost:9088,
`ops/deploy.sh` to rebuild and redeploy after a change).

### Tests

Unit tests use **Jest + ts-jest** (`web/jest.config.js`,
`web/tsconfig.test.json`) and run in a plain node environment: all the
non-trivial logic lives in pure, DOM-free modules. The suites cover shared
date/timezone math including DST resolution (`dateUtils`), recurrence
expansion, label packs, the CSV serialiser (quoting and injection guard),
picker logic and prop mapping, calendar grid/packing/gesture/editor logic
(including recurring detach and series scope) and prop mapping, and timeline
scale/tick/layout/gesture/editor logic and prop mapping, with a dedicated DST
regression suite pinned on the 2026 US transitions. `dstResolutionSuite` runs
the DST gap and overlap cases once per process zone
(`dstResolution.<zone>.test.ts`): each file sets its zone through
`web/jest-tz-environment.js` and checks that it took effect, so they run the
same under any `jest` invocation. `docSync.test.ts` fails the build when a
component is missing its page in `docs/components/`, its row in the README,
its verify route or its e2e spec.

Rendering is covered by the **Playwright e2e smoke suite** (`e2e/`, run via
`ops/e2e.sh`): each spec opens a route of the committed verify project in a
real Perspective session, asserts the component mounts and behaves (preset
write-back, view switch, group collapse, quick filter, 50k-row virtualization,
embedded-view interactivity, fly-to), and fails on any console error. CI runs
it on every pull request (not on drafts or docs-only changes) against a freshly
bootstrapped gateway (`ops/e2e.sh --fresh`). The manual checklists in
`docs/*-manual-test.md` remain for the deep gesture and editor flows that need
a human hand.

### Live verification

After changing a component, render it in a real Perspective session rather
than trusting a gateway 200: use `ops/verify/` (or the `/verify-component`
skill). See [`ops/verify/README.md`](ops/verify/README.md).

## Pull request flow

1. Branch off `main` (`feature/…`, `fix/…`, `docs/…`).
2. Make your change **with tests** (jest for pure logic, Playwright for
   rendered behavior) and a `CHANGELOG.md` entry under `## [Unreleased]`.
3. Open a PR. The three required checks, **Lint**, **Build & test** and
   **E2E smoke (Playwright)**, must pass.
4. A maintainer squash-merges. `main` is always releasable.

## Conventions

- **Additive-only prop schemas.** Perspective bakes prop values into saved
  views, so a removed/renamed `*.props.json` key silently resets that setting
  in every existing view. The CI **schema guard** enforces this; deliberate
  pre-1.0 breakage is acknowledged in `ops/schema-guard-acknowledged.txt`.
- **Pure logic separate from the DOM.** Layout/parse logic lives in
  node-tested `*Logic.ts` / reducers; React shells stay thin.
- Match the surrounding code style; keep components controlled (events out,
  no mutation of bound `data.*`).
- User-facing text ships in the module's built-in language packs: add all
  supported languages when you touch labels.
- A component's user documentation is its page in `docs/components/`, linked
  from the components table in the README.

## Releasing

Maintainers only. Releases are tag-driven, see [`RELEASING.md`](RELEASING.md).

## Roadmap and deferred work

**Next components to build** (ranked by validated demand): see
[`docs/component-ideas.md`](docs/component-ideas.md).

### Prop-schema versioning and migration (deferred)

**Status: not started, deliberately deferred until the components are in real
use.**

Perspective serializes each instance's configured **prop values** into the
view's JSON, not a live link to `props.json`. So when the schema changes across
a module upgrade (a renamed or re-nested prop), old saved values are orphaned
and the affected settings **silently reset to defaults**. During development
that's a non-issue (the only instances are the few in `ops/verify/` and we just
re-create them), but once real views are built on these components, the prop
schema becomes a contract that can't be freely broken.

**Do this before a v1.0 release or first real deployment:**

1. **Freeze the schema** and stop renaming or re-nesting published props.
2. **Additive-only policy** thereafter: new props are optional with defaults
   (non-breaking); renames and moves require a converter.
3. **Versioned converters**: confirm the exact Perspective 8.3 SDK hook
   (component descriptor version and prop converter; verify via `javap`) and
   register migrations that rewrite old prop trees forward. As a cheaper
   interim, the reducer can read legacy paths as fallbacks.
4. **Document the policy** here and in `AGENTS.md`.
5. ~~*(Optional)* a CI guard that flags a removed or renamed key in
   `props.json` versus the previous commit.~~ **Done:** `ops/schema-guard.sh`,
   wired into CI.

Until the components are actively used, breaking schema changes remain
acceptable.
