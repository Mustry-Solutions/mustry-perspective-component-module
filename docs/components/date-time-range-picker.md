# Date/Time Range Picker

A Booking.com-style start/end date-time range picker. Component id `mustrysolutions.perspective.input.datetimerangepicker`.

## Features

- **Range selection** with a hover preview band and a two-click (anchor → endpoint) state machine.
- **Responsive layouts**: `compact`, `oneMonth`, `twoMonths`, or `auto` (size-driven via breakpoints).
- **Inline or popover** display (`config.display`): popover shows a trigger field and floats the calendar in a portal.
- **Time precision** via `config.granularity` (`day` / `hour` / `minute` / `second`).
- **Selectable-range constraints**: `disableDates` (past/future/none), `dateBounds`, and `spanDays` min/max, with tooltips explaining why a day or preset is disabled.
- **Presets**: `rolling` (amount × unit from now, looking **back** by default; `disableDates: 'past'` flips them forward and relabels "Last …" → "Next …" for booking UIs) and `calendar` (today, this/last week/month/year…); conflicting presets are auto-disabled.
- **Realtime mode** (opt-in, `config.realtime`): clicking a *rolling* preset arms a **live window** that re-derives from "now" every `refreshSeconds` (default **300**; the Alarm-Journal-style "last 8 hours, live"); the armed preset shows a pulsing dot, any manual selection stops it, and `output.isRealtime` reports the state. The armed window lives in `selection.rollingAmount`/`rollingUnit` (writable), so a dashboard can open already-live without a click. Each tick rewrites the selection, so bound queries re-run at that rate, so lower `refreshSeconds` deliberately. **Designer note:** while a window is armed, the ticking selection writes will keep marking an open view as modified in the Designer; disarm (set `selection.rollingAmount` to 0) or leave `config.realtime.enabled` off while designing.
- **Localisation**: `config.timezone`, `config.locale` (dates **and** the built-in UI-text language: en, fr, de, es, nl, it, pt), `config.weekStart`, and per-key UI-string overrides via `config.labels`.
- **Theming**: every colour is a CSS variable defaulting to the active Perspective theme (see [Theming](#theming)).
- **Component events**: `onRangeChanged`, `onPresetSelected`.

## Property reference

All public props are grouped under `config` / `selection` / `output` (+ standard `style`). Each prop carries an inline description visible in the Designer; this is the high-level map.

**`config`**: behaviour & appearance
| Prop | Notes |
|---|---|
| `enabled` | When false, display-only and dimmed. |
| `display` | `inline` \| `popover`. |
| `popover` | `{ placeholder, closeOnSelect, dateFormat }` (popover trigger). `dateFormat` tokens: `YYYY YY MM M DD D`; 24h time auto-appended per granularity. |
| `disableDates` | `none` (default) \| `future` \| `past`. Also sets the rolling direction: `none`/`future` make rolling presets and the realtime window look **back** from now ("Last 24 hours"); `past` mutes past dates **and** flips them forward ("Next 24 hours", for booking-style UIs). |
| `dateBounds` | `{ earliest, latest }` (YYYY-MM-DD). |
| `spanDays` | `{ min, max }` allowed range length. |
| `granularity` | `day` \| `hour` \| `minute` \| `second`. |
| `durationLabelThresholdHours` | Below this span, the label shows time units instead of days. |
| `weekStart` | Any weekday, `monday` (default) to `sunday`. |
| `timezone`, `locale` | Empty = browser/session default. |
| `layout` | `auto` \| `compact` \| `oneMonth` \| `twoMonths`. |
| `breakpoints` | `{ compactBelowWidth, compactBelowHeight, twoMonthsAboveWidth }` (drive `auto`). |
| `showClear`, `showPresets` | Toggle the Clear button / preset row. |
| `presets` | `[{ label, type, rolling:{amount,unit}, calendar:{period} }]`. |
| `realtime` | `{ enabled, refreshSeconds }` (default off / 300 s): rolling presets arm a live window that re-derives from now (see Features; note the Designer caveat there). |
| `labels` | Override UI text: `startTime, endTime, startDate, endDate, clear, selectRange, invalidRange, sameDay, previousMonth, nextMonth`. |

**`selection`**: two-way; set to pre-select
`startDate`, `endDate` (YYYY-MM-DD); `startTimeSec`, `endTimeSec` (seconds since midnight); `rollingAmount`, `rollingUnit` (the armed live window when `config.realtime.enabled`; `rollingAmount: 0` = not armed; write these to open a view already-live).

**`output`**: read-only, derived
`startDateTime` / `endDateTime` (ISO 8601 + offset), `startEpochMs` / `endEpochMs` (UTC ms), `durationDays`, `durationHours`, `durationLabel`, `isValid`, `isRealtime`.

## Events

- **`onRangeChanged`**: fires when the selection or its derived outputs change. Payload mirrors `output.*`.
- **`onPresetSelected`**: fires on a preset click. Payload: `{ label, type, amount, unit, period }`.

## Theming

Colours come from CSS custom properties that default to the active Perspective theme (the `--neutral-*` scale for text/border/background, `--callToAction` for the accent), each with a hex fallback. Override them, without rebuilding, via a Perspective style class on the component or the project stylesheet:

```css
.mustry-datetime-range-picker { --dtrp-accent: #2e7d32; --dtrp-range: #c8e6c9; }
```

Variables: `--dtrp-accent`, `--dtrp-accent-text`, `--dtrp-range`, `--dtrp-text`, `--dtrp-muted`, `--dtrp-border`, `--dtrp-bg`.
