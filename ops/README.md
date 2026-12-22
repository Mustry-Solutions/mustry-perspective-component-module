# ops/ — local development gateway

Helper scripts for running a disposable **Ignition 8.3.11** gateway in Docker so you
can build, install, and test this module locally. The gateway is defined in
[`../docker-compose.yml`](../docker-compose.yml).

> **Development only.** This gateway accepts the EULA automatically and uses a fixed
> weak admin password (`admin` / `password`). The module is signed with a local
> self-signed dev certificate (auto-generated under `ops/signing/`, gitignored).
> Never use this configuration in production.

## Prerequisites

- Docker (Docker Desktop running)
- JDK 17 (the scripts point Gradle at Temurin 17 if installed in the standard macOS location)
- Internet access on first run (downloads the Ignition image and Gradle dependencies)

## Quick start

```bash
ops/setup.sh
```

This builds and signs the module, stages it for the gateway, and starts the gateway.
On a **fresh** gateway there is a one-time step: open <http://localhost:9088>, step
through the commissioning wizard, and **accept the certificate + license for
"Mustry Perspective Components"** when it's listed (Ignition 8.3 accepts
third-party modules right in the commissioning wizard). Then log in with
`admin` / `password` and find it under **Config → Modules**.

The accepted certificate persists in the gateway data volume, and the dev signing
certificate is stable across rebuilds — so redeploys (`ops/deploy.sh`) reload your
module with no prompt. You only commission again after `teardown.sh --purge`.

> **Ports:** the gateway is published on host port **9088** (HTTPS 9043) by default,
> the defaults in `../docker-compose.yml`. To change it for one run, set it in the
> shell (`GATEWAY_HTTP_PORT=9288 ops/e2e.sh --fresh`). To change it for good, put
> `GATEWAY_HTTP_PORT` / `GATEWAY_HTTPS_PORT` in a local `../.env` (gitignored). The
> shell wins over `.env`, the same rule compose uses. The gateway still listens on
> 8088 inside the container, so only the published host port changes.

> The Ignition gateway runs in **trial mode** (no license). Perspective works in
> trial; the trial resets every 2 hours — just click "reset trial" in the gateway.

> **Warning: keep the gateway off any network you don't fully trust.** The verify and demo
> projects don't ask anyone to log in, and `DEMO_ANONYMOUS_VIEWS` in their `adminAuth` library
> lets anonymous sessions write from the sample views. Anyone who can reach those views can take
> over the gateway's user source, including setting `admin`'s password, and
> `docker-compose.yml` publishes the ports on all interfaces, not only localhost. See
> ["Capability flags are not security"](../docs/components/admin-family.md#capability-flags-are-not-security).

## Scripts

| Script | What it does |
|--------|--------------|
| `setup.sh` | Build the module, start the gateway, install the module. Safe to re-run. |
| `deploy.sh` | Rebuild after code changes and reload the module into the running gateway. |
| `teardown.sh` | Stop/remove the gateway. Keeps the data volume. |
| `teardown.sh --purge` | Also delete the gateway data volume (completely clean slate). |
| `logs.sh` | Tail the gateway logs (`Ctrl-C` to stop). |
| `status.sh` | Show container status, health, URL, and the staged `.modl`. |
| `e2e.sh` | Rebuild + redeploy, then run the Playwright smoke suite (`e2e/`) against the verify project. |
| `e2e.sh --fresh` | Wipe the gateway and bring it back **fully unattended** (no wizard, fresh 2h trial), then run the suite. What CI runs. |
| `demo.sh` | Open the **sales demo** ("Mustry Bottling Co.", `ops/demo/`) in the browser, starting the gateway if needed. |
| `demo.sh --fresh` | Pre-meeting ritual: wipe + unattended re-provision with a fresh 2h trial, then open the demo. See [`ops/demo/README.md`](demo/README.md). |
| `worktree-stack.sh` | Give a git worktree its own gateway (`prepare`), remove it (`remove`), or clean up after deleted worktrees (`prune`). See [Git worktrees](#git-worktrees). |

## Typical workflow

```bash
ops/setup.sh        # first time (or after --purge)
# ... edit module code ...
ops/deploy.sh       # rebuild + reload into the running gateway
ops/logs.sh         # watch what the gateway is doing
ops/teardown.sh     # stop when done (keeps state)
```

## How it works

- The gateway is `inductiveautomation/ignition:8.3.11`, edition `standard` (includes Perspective).
- `ops/lib.sh` generates a self-signed dev keystore under `ops/signing/` (once), then
  builds **and signs** the module by passing `-Pignition.signing.*` to Gradle. A plain
  `./gradlew build` with no signing properties still works and produces an *unsigned* build.
- The signed `.modl` is staged into `ops/modules/`, bind-mounted to `/external-modules`
  in the container. The gateway is pointed there with
  `-Dignition.gateway.externalModulesFolder=/external-modules` and discovers the module.
- Ignition 8.3 quarantines any module whose certificate hasn't been accepted. You accept
  the dev certificate once in the commissioning wizard; it's recorded in the data volume.
  Because the dev cert is reused for every build, later redeploys load without re-prompting.

> **Designer saves land in your working tree.** The verify project is a
> two-way bind mount: saving in the Designer rewrites the committed JSON under
> `ops/verify/project/` directly. Review those diffs like any other change —
> CI's e2e job renders every route from the committed tree, so a broken save
> can't reach main unnoticed.

> **Hands-off alternative:** Ignition 8.3 records third-party acceptance in
> `data/modules.json` (`certFingerprint` = SHA-1 of the signing cert). `e2e.sh --fresh`
> exploits that: it lets a fresh gateway commission headlessly (EULA/admin/edition come
> from compose env), then stops it, merges the module's entry into the gateway-written
> `modules.json`, and restarts — no wizard. CI uses this; locally it also gives you a
> fresh 2h Perspective trial whenever the old one expires.

## Troubleshooting

- **Module doesn't appear:** make sure you completed the commissioning wizard at
  <http://localhost:9088> and accepted the module's certificate. Check `ops/status.sh`;
  if the gateway shows `NEEDS_COMMISSIONING`, finish the wizard. In a running gateway,
  a quarantined module can also be accepted under **Config → Modules**.
- **Wrong / stale version:** `ops/teardown.sh --purge && ops/setup.sh` for a clean cycle.
- **Port already in use:** another service (maybe another gateway) is using the host
  port. Set `GATEWAY_HTTP_PORT` (and `GATEWAY_HTTPS_PORT`) in the shell or in a local
  `../.env`, then re-run.
- **Gateway slow to start:** first launch initializes the database; give it a minute
  and watch `ops/logs.sh`.

## Git worktrees

Every checkout shares `docker-compose.yml`, so a second worktree would fight the main
checkout over the `mspc-ignition` container and port 9088. To prevent that, in a linked
worktree every gateway script first runs `ops/worktree-stack.sh prepare`, which writes the
worktree's `.env` with its own container, data volume and ports. T3 Code also runs it when
it creates a worktree (`../t3.json`). The port is `GATEWAY_HTTP_PORT` in that `.env`.

```bash
ops/e2e.sh --fresh   # a new gateway needs the unattended path (or the wizard)
```

Worktree gateways get HTTP 19089-19187 and HTTPS 19444-19542. Each one is a full
Ignition gateway, so stop the ones you aren't using. Before deleting a worktree, run
`ops/worktree-stack.sh remove` in it to drop its container and data volume. If the
worktree is already gone, `ops/worktree-stack.sh prune` (from any checkout) removes the
worktree gateways and data volumes that no worktree uses any more. T3 Code runs it each
time it creates a worktree. It counts a worktree whose folder is missing (moved by hand,
unmounted disk) as gone and deletes its data.

`source ops/ignition-2027.env` still uses its fixed container and port 9288, so run the
2027 gateway from one checkout at a time.

## Ignition 2027 beta

To run a 2027 gateway beside the 8.3 one, source the env file first. The scripts
work as usual, in that shell:

```bash
source ops/ignition-2027.env
ops/e2e.sh --fresh      # http://localhost:9288, or any other ops/ script
```

It selects the 2027 image and SDK, plus its own container, data volume, ports and
`ops/modules-2027/` folder, so the two gateways never touch each other's module.
The rest is shared, so don't assume full isolation:

- **`build/`:** run one build at a time.
- **`e2e/test-results`:** run one Playwright suite at a time, or one run can clear
  the other's results.
- **Verify and demo projects:** both gateways bind-mount the same folders. A
  Designer save on 2027 writes into the repo in whatever format 2027 uses, and a
  running 8.3 gateway shares those files too: review the diff before committing,
  and don't keep a Designer open on both.

JDK 25 must be installed: 2027's SDK is Java 25 bytecode. Gradle can launch on
Java 17 and discover JDK 25 as the toolchain.

To move to a new beta, change the tag and SDK version in `ops/ignition-2027.env`,
then run `ops/e2e.sh --fresh`. `deploy.sh` and plain `e2e.sh` keep the old image, and
the gateway's accepted-module entry names the old file.
