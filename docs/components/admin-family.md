# Admin family

What the four admin components ([Schedule Manager](schedule-manager.md), [Roster Manager](roster-manager.md), [User Manager](user-manager.md) and [Holiday Manager](holiday-manager.md)) share.

## Rail row menu

Each rail row has a **⋯ menu**: hover-revealed, and always visible on the selected row so touch users reach it with one tap. It offers **Duplicate** (prefills the create flow from the source; Save fires the usual `isNew: true` event) and **Delete** (two-step confirm in the menu, per-row). Gated by `allowCreate` / `allowDelete`.

## Composing an Admin Console

The admin components are deliberately separate: tabs and page routing are the platform's job, and a page-level **security level** limits who can open a page, so putting "can edit shift schedules" and "can edit users" on separate pages lets you require different levels for each. That decides who can open the page; it doesn't authorize individual events, and this repo's tests don't exercise it. To get a single admin panel, compose them in a native **Tab Container** and use each component's capability flags (`editable`, `allowCreate`, `allowDelete`, `allowPasswordChange`, `allowRoleManagement`) to decide which controls each tab shows. The committed [`AdminConsole` view](../../ops/verify/project/com.inductiveautomation.perspective/views/AdminConsole) (route `/admin` in the verify project) is the reference: all four components live in tabs, sharing one refresh tick so a save in one tab refreshes the others.

## Capability flags are not security

The flags are a **UX layer, not a security boundary**. They hide controls in the browser, and that is all they do: anyone with a session on the page can send `onUserSave` or any other event with whatever payload they like, without touching the UI. Authorization belongs on the gateway, in the event script: the persistence is your script, so the check is too. A security level only limits who can open a page, and any session allowed on that page can still send a crafted event.

> **Warning: never expose the verify or demo project on a network you don't fully trust.** They don't ask anyone to log in, so `DEMO_ANONYMOUS_VIEWS` lets anonymous sessions write from the named sample views. That is a full takeover of the gateway's user source, including setting `admin`'s password, and `docker-compose.yml` publishes the gateway's ports on all interfaces, not only localhost. **Delete `DEMO_ANONYMOUS_VIEWS` in a real project.** Elsewhere an anonymous session holds no role and is refused, unless your project and view have the listed names (a project named `demo` with a view named `Admin` matches).

The reference scripts in the verify and demo projects show the pattern, using the short [`adminAuth` project library](../../ops/verify/project/ignition/script-python/adminAuth/code.py). Copy it and set its roles:

```python
refused = adminAuth.refusal(self, ['editable', 'allowDelete'], adminAuth.SECURITY_ROLES)
if refused:
    self.view.custom.lastEvent = 'onUserDelete REFUSED: ' + refused
    return
```

- **Check the session user's roles and re-read the flags in every event script before it writes, and refuse if anything is unexpected.** Passwords, role assignments, creating or deleting users and the role catalog take the strictest roles.
- **Set the access of each manager's `props.config` to `PROTECTED`.** By default a client can write component props, including the flag your script re-reads; the gateway ignores a client's write to a `PROTECTED` prop or anything under it. `PROTECTED` doesn't protect a binding's source: a flag bound to a value the client can write, such as `view.params` or `session.custom`, still changes when that value does. Bind flags only to sources the client can't write.
- **Treat the whole event as untrusted**, `isNew` included. The Schedule, Roster, Holiday and User scripts work out whether a save creates something from the gateway's data, and use `isNew` only to report a conflict instead of overwriting a record of that name. The Schedule script also refuses a rename onto an existing name, and only removes the old name once the new one is saved: otherwise a rename is a delete that gets around `allowDelete`. A rename onto an unused name still removes the old name with only `editable`, even with `allowCreate` and `allowDelete` off; tighten the script if that doesn't suit your project. Names are part of the event too: the managers check a name only in the browser, and the gateway itself stores an empty name, one with a line break, or `..`, so every save script checks a new name with `adminAuth.nameProblem()`. Read text with `unicode()`, not `str()`, in event scripts and binding transforms alike: `str()` garbles anything non-ASCII in Jython, and a garbled read is written back on the next save.
- **Flags and role checks don't protect reads.** Whatever a binding puts in a prop goes to every session that can open the view: `data.users` sends users' contact details and roles to the page. Limit who can open it, or bind only what they may see.
- **Decide what `WRITE_ROLES` may do to other accounts.** A Supervisor can edit any user's profile without the strict roles, including an Administrator's contact details and schedule, and those decide where and when alarm notifications reach that person. The reference script allows this; tighten it if it doesn't suit your project.
- **Never copy the demo seeding.** The binding transforms marked `DEMO ONLY` create demo users, with the known password `Demo-1234!`, and demo holidays for any session that opens the view, with no login and no check. A real binding only reads.

`e2e/tests/authz.spec.ts` fires crafted events at these scripts and checks that the data does not change.
