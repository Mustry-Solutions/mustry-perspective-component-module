# AGENTS.md

Ignition 8.3 Perspective module: fifteen custom components (date/time range
picker, calendar/scheduler, resource timeline, data grid, pan & zoom view,
branching diagram, rich text editor, code/JSON editor, colour picker,
on-screen keyboard, the admin family: schedule, roster, user and holiday
managers, and the Idle Guard screensaver). React 16 class components + TypeScript (full strict) on the web
side; Java scopes for gateway/designer registration. The component reference
is one page per component in docs/components/.

## Source-control workflow — READ FIRST

**Never commit or push to `main` directly. All changes go through a pull request.**

1. Branch off `main` (`git switch -c area/short-name`).
2. Commit logical chunks; push the branch.
3. Open a PR. The three required CI checks, **Lint**, **Build & test** and
   **E2E smoke (Playwright)**, must pass.
4. Squash-merge into `main`, delete the branch.

This is **enforced** by an active GitHub ruleset (`main-protection`): direct
pushes to `main` are blocked, changes must come through a PR, all three required
checks must pass with the **strict** up-to-date policy, and history must stay
linear (no force-pushes, no branch deletion). The strict policy has a workflow
consequence: a PR that is behind `main` cannot merge even with green checks —
after another PR lands, update the branch (`gh pr update-branch`), let CI
re-run, then merge. Parallel PRs therefore merge serially. `main` must always
stay releasable.

Verify before opening the PR: `cd web && npx tsc --noEmit && npm test`, and
`ops/e2e.sh --fresh` for anything with a runtime surface.

## Releases (tag-driven)

Cutting a release is: bump `CHANGELOG.md` (`[Unreleased]` → `[X.Y.Z] - date`) in
a normal PR, merge, then tag the merge commit `vX.Y.Z` and push the tag. The
**Release** workflow (`.github/workflows/release.yml`) derives the version from
the tag, builds + **signs** the `.modl` (from Actions secrets), and publishes a
GitHub Release. A `vX.Y.Z-ignition<sdk>` tag publishes a labelled beta build as a
prerelease instead. Full detail + the five signing-secret names in `RELEASING.md`.
Never commit keystores/certs (`signing/`, `*.p12`, `*.jks` are git-ignored).

## Build & test

```bash
./gradlew build          # full module (.modl): prod webpack bundle + jest + Java
./gradlew build -PwebDev # unminified web bundle with source maps (debugging)
cd web && npm test       # jest only (pure-logic suites, node env — no DOM)
cd web && npx tsc --noEmit
```

## Dev gateway & verification

```bash
ops/e2e.sh --fresh   # recreate the gateway UNATTENDED (no wizard, fresh 2h trial)
                     # + run the Playwright suite. Also the fix for an expired trial.
ops/deploy.sh        # rebuild + reload into the running gateway
ops/e2e.sh           # deploy + full e2e suite (real Perspective sessions)
ops/e2e.sh --no-deploy tests/grid.spec.ts   # quick re-run against what's deployed
ops/demo.sh [--fresh]   # sales demo ("Mustry Bottling Co.", ops/demo/) — every
                        # component in one story-driven app; see ops/demo/README.md
```

**Ignition 2027 beta** (needs JDK 25): `source ops/ignition-2027.env`, then use
the same scripts. Gateway on :9288 beside the 8.3 one on :9088, with its own
container, volume and `.modl` folder, built from the 2027 SDK. An 8.3 `.modl` and a
2027 `.modl` are not interchangeable. CI runs it as an advisory (not required) job on every main commit, and on PRs that
touch the build, the Java code, the gateway scripts or `ci.yml` (or on demand via
`workflow_dispatch`).

**Git worktrees** get their own gateway: the ops scripts write a `.env` with its
own container and a port in 19089-19187 (`ops/worktree-stack.sh prepare`). In a
worktree, use `GATEWAY_HTTP_PORT` from `.env` wherever this file says 9088, and
start the gateway with `ops/e2e.sh --fresh`. `remove` and `prune` clean up; see
ops/README.md.

The demo project's views are committed JSON generated data-free: they seed
`session.custom.demo` relative to "today" on session start. **Project-file
edits (ops/demo/, ops/verify/) are only read at gateway startup** on this
Docker-for-Mac setup — restart the gateway after editing them.

**Never call a component change done because the gateway returned 200.** Deploy
and render it: `ops/e2e.sh` at minimum; look at it in a browser session
(http://localhost:9088/data/perspective/client/verify, or the worktree's port,
+ route per component) when the change is visual. The verify project (`ops/verify/project/`) is
bind-mounted into the gateway — Designer saves write back into the repo.

## Architecture conventions

- **Three layers per component** (`web/typescript/components/<name>/`): pure
  `*Logic.ts`/`*Props.ts` (node-tested, no DOM), a gesture controller
  (DOM-facing, untested by design — keep it thin), and the class component
  composing presentational subcomponents (`MonthView`, `TimelineTrack`,
  `GridCells`, …). New render code goes in subcomponents, not the class.
- **Drag gestures** extend `shared/dragGestureController.ts` (pointer capture,
  doc listeners, click-vs-drag threshold, cancel, commit dispatch). Subclasses
  contribute geometry only. Pan & zoom is deliberately separate (continuous
  multi-pointer, no preview/commit).
- **Labels/i18n**: per-component packs in `shared/labels/`, re-exported through
  `shared/labelPacks.ts`. `config.locale` picks the pack; `config.labels.*`
  overrides per key.
- **Component identity** must match in three places: `COMPONENT_ID` in the Java
  descriptor, `COMPONENT_TYPE` in the TSX, and registration in BOTH
  `common/.../comp/Components.ALL` (drives both hooks) and
  `web/typescript/index.ts`.

## Props schemas (common/src/main/resources/*.props.json)

- Sections: `config` (set-and-forget) / `data` (bound content) / `state`
  (two-way) / `output` (read-only). Everything locked with
  `additionalProperties: false` — except data-array ITEM schemas, which stay
  open (rows/events carry user fields).
- **Never put per-key defaults on label-like keys** — they materialize into
  views and shadow the code fallbacks/locale packs. Array defaults merge
  per-index. Old-module residue can survive redeploys: validate schema changes
  on a fresh gateway (`ops/e2e.sh --fresh`).
- Pre-1.0, breaking schema changes are sanctioned but never accidental:
  `ops/schema-guard.sh` (CI) flags removed/renamed keys; acknowledge deliberate
  breaks in `ops/schema-guard-acknowledged.txt`. Versioning/migration is
  deliberately deferred until real deployments exist (see the roadmap in
  CONTRIBUTING.md).

## Idle Guard (screensaver) — safety rules, non-negotiable

`web/typescript/components/guard/` + `gateway/.../gateway/guard/`. Detail in
`docs/idle-guard.md`; read it before changing the guard.

- An active Critical alarm is never covered, whatever the props say
  (`evaluateAlarms` clamps the wake priority; tested in jest and e2e).
- No feed, no cover: a stale or missing alarm feed removes the overlay and
  prevents idling (fail open). Never add a code path that shows the overlay
  without a fresh feed.
- The input that wakes the page must never reach the page, and a held press
  (a hold-to-run button) never goes idle and always gets its release. If you
  touch the input handling, run the e2e click, key and tap tests AND check they
  still fail with swallowing disabled (make `handleInput` never cancel, set
  `FADE_MS` to 0).
- The gateway `AlarmFeed` polls only while a guard is subscribed; keep it that
  way, gateways without guards must pay nothing.
- Never market or document the guard as an access control or a safety
  function. It is a browser overlay.
- Its verify views are GENERATED (`ops/verify/tools/build_guard_views.py`):
  edit the script, rerun it, commit the JSON. Canvas modes: `npm run
  preview:guard` (in web/), open `web/build/guard-preview/index.html#<mode>`.

## Working agreements

- Commit style: Conventional Commits, `type(scope): what changed` + a body
  explaining why; logical chunks. The scope is the area (`fix(data-grid): ...`).
  PR titles follow the same format, since squash-merge makes them the commit
  on `main`.
- Components are controlled: they never mutate their own bound data — gestures
  and editors fire events (`onChange`, `onCellEdit`, …) and the author's
  script persists. Demo views in the verify project ship reference scripts.
- Touch support is implemented but NOT yet verified on real hardware; the
  checklists in `docs/*-manual-test.md` are the script for that tablet session.
- `docs/component-ideas.md` is temporary (owner: Sam) — don't extend it.
