<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/logo-dark.svg">
  <img src="docs/assets/logo.svg" alt="Perspective Components" width="420">
</picture>

<p>Free, open source Perspective components for Ignition 8.3: calendar, scheduling board, editable data grid, editors, admin screens and a screensaver.</p>

<p>
  <a href="https://github.com/Mustry-Solutions/mustry-perspective-component-module/actions/workflows/ci.yml"><img src="https://github.com/Mustry-Solutions/mustry-perspective-component-module/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/Mustry-Solutions/mustry-perspective-component-module/releases/latest"><img src="https://img.shields.io/github/v/release/Mustry-Solutions/mustry-perspective-component-module" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue" alt="License: Apache-2.0"></a>
  <a href="#install--quick-start"><img src="https://img.shields.io/badge/Ignition-8.3.6%2B%20%7C%202027%20beta-1F6FEB" alt="Ignition 8.3.6+, 2027 beta"></a>
</p>

<p>
  <a href="https://github.com/Mustry-Solutions/mustry-perspective-component-module/releases/latest">Download</a> ·
  <a href="#components">Components</a> ·
  <a href="https://mustrysolutions.com/ignition-modules/perspective-components">Website</a> ·
  <a href="CHANGELOG.md">Changelog</a>
</p>

<img src="docs/images/showcase-timeline.png" alt="Resource Timeline: day view of a scheduling board with grouped lines and crews, production, maintenance and downtime bands, a live now-line and a category legend">

</div>

An Ignition **8.3.6** module that adds custom [Perspective](https://www.inductiveautomation.com/) components, written as React/TypeScript module components. It ships fifteen components, plus toast notifications you call from any script. The components sit in one palette category and follow the same contract: bound data in, events out.

- **Module ID:** `com.mustrysolutions.perspective.components`
- **Palette category:** `Mustry Solutions`

## Components

Each name links to its reference page: features, props, events, write-back scripts and theming.

| Component | What it does |
|---|---|
| [Date/Time Range Picker](docs/components/date-time-range-picker.md) | Start and end date/time range picker with presets, inline or as a popover, and an optional live rolling window. |
| [Calendar / Scheduler](docs/components/calendar-scheduler.md) | Month, week, day and list calendar: drag to create, move and resize, recurrence, CSV and iCalendar export. |
| [Resource Timeline](docs/components/resource-timeline.md) | Scheduling board with resources as rows on a zoomable time axis, from a week down to milliseconds. |
| [Data Grid](docs/components/data-grid.md) | Editable, virtualized grid: typed editors, validation, batch save, paste from Excel, frozen columns. |
| [Pan & Zoom View](docs/components/pan-zoom-view.md) | Embeds any Perspective view and navigates it like a map, with a minimap and fly-to targets. |
| [Branching Diagram](docs/components/branching-diagram.md) | Decision tree and flow path renderer with an automatic layered layout. |
| [Rich Text Editor](docs/components/rich-text-editor.md) | WYSIWYG editor and safe read-only display for SOPs, shift notes and work orders. |
| [Code / JSON Editor](docs/components/code-json-editor.md) | CodeMirror 6 editor and viewer for JSON, SQL, Python and XML, with live JSON validation. |
| [Color Picker](docs/components/color-picker.md) | Colour input for the runtime: HSV panel, swatches, recent colours, eyedropper. |
| [On-Screen Keyboard](docs/components/on-screen-keyboard.md) | Numeric keypad and QWERTY keyboard that never raises the operating system's keyboard. |
| [Schedule Manager](docs/components/schedule-manager.md) | Edit the gateway's user schedules by painting availability on a week grid. |
| [Roster Manager](docs/components/roster-manager.md) | Edit alarm notification rosters and their escalation order. |
| [User Manager](docs/components/user-manager.md) | Manage the users of a gateway user source: roles, contact info, schedule adjustments. |
| [Holiday Manager](docs/components/holiday-manager.md) | Edit the gateway's holiday list that schedules observe. |
| [Idle Guard](docs/components/idle-guard.md) | Alarm-aware screensaver for Perspective pages on screens nobody is touching. |
| [Toasts](docs/components/toasts.md) | `system.mustry.toast()`: toast notifications on a page from any script, with no component to place. |

The four managers form the **admin family**. What they share, including how to compose them into one Admin Console, is in [Admin family](docs/components/admin-family.md). Read [Capability flags are not security](docs/components/admin-family.md#capability-flags-are-not-security) before you put one on a page.

## Showcase

| | |
|---|---|
| ![Branching Diagram: a decision tree with per-edge colour, dashed and dotted styling, and arrows](docs/images/showcase-branching.png) | ![Calendar / Scheduler: month view with events](docs/images/showcase-calendar.png) |
| **Branching Diagram**: layered decision tree and flow renderer | **Calendar / Scheduler**: month, week, day and list, editable |
| ![Editable Data Grid: typed inline editing and conditional styling](docs/images/showcase-grid.png) | ![Admin family: Schedule, Roster, User and Holiday managers composed in a tab container](docs/images/admin-console.png) |
| **Data Grid**: typed inline editing, validation, conditional styling | **Admin family**: schedules, rosters, users, holidays |

## Install & quick start

**Requirements:** an Ignition **8.3.6+** gateway. Maker Edition gateways are supported: the module declares itself Maker Edition compatible, which Maker requires of every module it loads.

**Ignition 2027 beta:** 8.3 builds don't load on 2027. Separate builds for the 2027 beta are published as [prereleases](https://github.com/Mustry-Solutions/mustry-perspective-component-module/releases), named `BETA for Ignition <version>`. They are for testing the beta, not for production.

1. **Download** the latest `Mustry-Perspective-Components.modl` from the [Releases](https://github.com/Mustry-Solutions/mustry-perspective-component-module/releases/latest) page. Each release also carries the user manual as `user_manual.pdf`.
2. **Install** it on the gateway: in the Gateway web interface, open the **Modules** section of the config and install or upgrade with the `.modl`. Accept the signing certificate and the license when prompted. The module loads immediately (no gateway restart needed).
3. **Use** the components: open a Perspective view in the Designer and find them in the palette under the **Mustry Solutions** category. Drag one in and bind its `data.*` props. Components are controlled: they fire events like `onCellEdit` or `onScheduleSave` and never change your bound data, and they expose read-only `output.*` and two-way `state.*` props for bindings and scripting.

Each component has a live demo in the bundled [`ops/verify/`](ops/verify/README.md) project.

## Licensing & support

The components are **free and open source** under the [Apache-2.0 License](LICENSE). Use them in any Perspective project, on any number of gateways, at no cost. The module is not license-gated: there's no trial, activation or fee. Bundled open source components are credited in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Need more than the components? **Professional support, custom components and integration work** are available from Mustry Solutions: get in touch at [mustrysolutions.com/contact-us](https://mustrysolutions.com/contact-us).

Contributions are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md), [SECURITY.md](SECURITY.md) and our [Code of Conduct](CODE_OF_CONDUCT.md).

## Accessibility

Every interactive surface is keyboard-reachable: toolbar, legend and navigator controls are real buttons, and events (calendar chips and time blocks, timeline bars and state bands, group headers) are focusable with a visible accent focus ring. **Enter or Space activates them like a click** (opens the editor or fires the event; dragging stays pointer-only). The built-in editors are `role="dialog"` (`aria-modal`), focus their first field, and close on Escape. Full grid arrow-key navigation and keyboard drag are not implemented.

## Project layout

| Path | Scope |
|---|---|
| `common/` | Component descriptors (one `Components.ALL` registry) and the props/event JSON schemas (`src/main/resources`). |
| `gateway/` | Gateway hook (registers components, mounts web resources, adds `system.mustry.toast`) and the Idle Guard's alarm feed (`gateway/guard`). |
| `designer/` | Designer hook (registers components in the Designer). |
| `web/` | React/TypeScript front end and styles, built by webpack (production bundle by default). |
| `e2e/` | Playwright smoke suite that renders every component in a live session, run through `ops/e2e.sh`. |
| `ops/` | Local dev gateway (Docker) and scripts. See [`ops/README.md`](ops/README.md). |
| `ops/verify/` | Committed Perspective "verify" project with demo views per component. See [`ops/verify/README.md`](ops/verify/README.md). |
| `docs/` | Component reference (`docs/components/`), the user manual source, and manual-test checklists for the deep gesture and touch flows the e2e suite doesn't automate. |

## Build

Requires JDK 17 (`JAVA_HOME`), plus JDK 25 to build for the Ignition 2027 beta (`ops/README.md`). Node 22.23.2 (pinned in `web/build.gradle.kts`) is downloaded by the build.

```bash
./gradlew build      # the .modl: production web bundle, jest and Java
cd web && npm test   # the TypeScript unit tests only
ops/e2e.sh --fresh   # fresh local gateway in Docker and the Playwright suite
```

Without signing properties, `./gradlew build` produces an unsigned module. Tests, live verification and the pull request flow are in [CONTRIBUTING.md](CONTRIBUTING.md). Releases are tag-driven: see [RELEASING.md](RELEASING.md).
