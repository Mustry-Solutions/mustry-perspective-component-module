# User Manager

A runtime UI over a gateway **user source**: Vision's User Management, which Perspective lacks. Third of the [admin family](admin-family.md) (see also [`docs/admin-components-plan.md`](../admin-components-plan.md)). Component id `mustrysolutions.perspective.admin.usermanager`.

## Features

- **Master-detail**: a filterable user rail (client-side typeahead over username/name) and a detail form editing first/last name, schedule (dropdown from `data.availableSchedules`), language, notes, **role chips** (from `data.availableRoles`) and **contact-info rows** (email/sms/phone type + value, add/remove).
- **Role-catalog management, opt-in**: `config.allowRoleManagement` (default **off**) adds a manage mode to the Roles section: add, inline-rename and two-step-delete roles, firing **`onRoleSave`** `{name, oldName?}` / **`onRoleDelete`** `{name}` immediately (persist via `system.user.addRole`/`editRole`/`removeRole`). Renames keep user assignments (the source stores role ids), but security policies reference roles **by name**, which the UI warns about.
- **Passwords are opt-in and payload-only**: `config.allowPasswordChange` (default **off**) reveals a staged-password field; the value travels ONLY in the `onUserSave` payload, never through props, state or `output.*`. Before enabling, authorize the write in the event script (see [Capability flags are not security](admin-family.md#capability-flags-are-not-security)) and use TLS.
- **Create / delete** (`config.allowCreate` / `allowDelete`) with username validation; draft-only edits with the shared Save/Discard tail; `output.count` / `isDirty` / `validationErrors`; two-way `state.selectedUser`. Labels in the same 7 languages, `--adm-*` family theming.
- **Availability adjustments**: per-user schedule overrides (vacation, extra on-call cover) edited as rows (from/until instants, available toggle, note) inside the detail form; partially filled or inverted rows block Save (`'adjustmentInvalid'` in `output.validationErrors`); persisted wholesale via `system.user.createScheduleAdjustment` in the reference script.
- **Read-only degrade**: AD/LDAP-backed sources can't be written through `system.user`; set `config.editable: false` and the component becomes a directory viewer (it cannot detect writability itself).
- **Controlled write-back**: `data.users` mirrors PyUser (bind via `system.user.getUsers()`); Save fires **`onUserSave`** `{user, isNew, password?}` and Delete fires **`onUserDelete`** `{username}`; the author's script persists via `system.user.addUser`/`editUser`/`removeUser`. The `/users` demo ships reference scripts (including the roles/contacts wholesale rebuild and a guard that refuses to delete `admin`). Note that the user source's password complexity policy applies to staged passwords.

## Theming

The shared admin-family `--adm-*` variables (see [Schedule Manager](schedule-manager.md#theming)).
