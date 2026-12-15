# Holiday Manager

A runtime UI over the gateway's **holiday list**: the missing quarter of the schedule story: schedules can *observe holidays* (they're inactive on those dates), but nothing in the runtime showed or edited which dates those are. Fourth component of the [admin family](admin-family.md). Component id `mustrysolutions.perspective.admin.holidaymanager`.

## Features

- **Master-detail**: a rail sorted by **next occurrence** (annual repeats compute their next date, Feb-29 repeats observe Feb 28 off-leap-years, past one-offs sink and dim with a *past* badge) and a small detail form: name (rename via `oldName`), date, repeat-annually. "Today" for the sort and the *past* badge is read in `config.timezone` (IANA); empty means the gateway's zone (`session.props.gateway.timezone.id`), as for the Schedule Manager.
- **Strict date validation**: calendar-checked `YYYY-MM-DD` (no silent Date-object rollover of Feb 31 into March); an invalid or missing date blocks Save and surfaces in `output.validationErrors`.
- **Create / delete** (`config.allowCreate` / `allowDelete`), draft-only edits with the shared Save/Discard tail, two-way `state.selectedHoliday`, `output.count` / `isDirty` / `validationErrors`. Labels in the same 7 languages, `--adm-*` family theming.
- **Controlled write-back**: `data.holidays` mirrors Ignition's `HolidayModel` (bind via `system.user.getHolidays()`); Save fires **`onHolidaySave`** `{holiday, isNew, oldName?}` and Delete fires **`onHolidayDelete`** `{name}`; the author's script persists via `system.user.addHoliday`/`editHoliday`/`removeHoliday`. The `/holidays` demo ships the reference scripts; the Admin Console gains a fourth tab.

## Theming

The shared admin-family `--adm-*` variables (see [Schedule Manager](schedule-manager.md#theming)).
