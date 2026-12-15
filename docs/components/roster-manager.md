# Roster Manager

A runtime UI over the gateway's **alarm-notification rosters**: Vision's Roster Management, which Perspective lacks. Second of the [admin family](admin-family.md) (see also [`docs/admin-components-plan.md`](../admin-components-plan.md)). Component id `mustrysolutions.perspective.admin.rostermanager`.

## Features

- **Order is the point**: a roster is the escalation sequence alarm pipelines walk, so rows carry *Contact 1 / Contact 2 / …* ordinals and reorder by **dragging a row's grip**.
- **Typeahead directory picker** (`+ Add user`) over the bound `data.availableUsers` directory; rows resolve display names and contact points from it, and **warn when a user has no contact info**: the failure mode roster admins are actually hunting.
- **Create / delete** (`config.allowCreate` / `allowDelete`), draft-only edits with the shared Save/Discard tail, name validation, `output.count` / `isDirty` / `validationErrors`, two-way `state.selectedRoster`. Labels in the same 7 languages, `--adm-*` family theming.
- **Controlled write-back**: `system.roster` is **append-only** (no reorder primitive), so Save fires **`onRosterSave`** `{name, users, isNew}` with the FULL desired ordered list and the author's script reconciles: `createRoster` when new, `removeUsers(current)`, then `addUsers(users)` in order. Delete fires **`onRosterDelete`** `{name}`. The `/roster` demo ships the reconcile script and seeds a demo directory.

## Theming

The shared admin-family `--adm-*` variables (see [Schedule Manager](schedule-manager.md#theming)).
