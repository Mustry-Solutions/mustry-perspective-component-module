# Who may change which calendar, for the Calendar component's onChange script. Copy this
# file into your project and adapt CALENDAR_WRITERS.
#
# data.calendars[].editable only hides controls in the browser. It is NOT access control:
# props reach the browser, and a client with a session on the page can send onChange with
# any payload without touching the UI: any event id, any calendarId, any scope, seriesId
# and occurrenceDate, any previous. So the onChange script decides on the gateway, before
# it writes. The rule: authorize the calendar of every stored row you change, and the
# calendar it moves to. changeRefusal() applies it to the rows the reference onChange
# script writes:
#
#   - event.event.id is the row written or deleted. For scope 'series' it must be the
#     series id, for 'occurrence' the override id '<seriesId>-x-<occurrenceDate>' (an
#     occurrence also writes an EXDATE on its series row). Anything else is refused, so a
#     payload can't name one row for the check and write another.
#   - Each row's calendar is read from your stored data (findRow), never from the payload:
#     event and previous both come from the client. That store must not be client-writable:
#     not view props (unless PROTECTED) and not view.custom.
#   - Keep the permissions on the gateway (this dict or your own table), never in the
#     view's props, which a client can rewrite.
#
# If your script writes other rows than these, check their calendars too, with refusal().
# A calendar that isn't in CALENDAR_WRITERS is read-only for everyone (fail closed), and so
# is an event with no calendar. This guards the event script only: whatever a binding puts
# in data.events still reaches every session that can open the view.

# Change these to your project's calendars and roles.
CALENDAR_WRITERS = {
	'production': ['Planner', 'Administrator'],
	'maintenance': ['Maintenance', 'Administrator'],
	# 'holidays' isn't listed, so nobody changes it from the calendar.
}

# DEMO ONLY: delete this and its use below in a real project. The verify project doesn't ask
# anyone to log in, so an anonymous session in exactly these views gets DEMO_ROLES, to keep
# the sample working out of the box. A logged-in user never gets this exemption.
DEMO_ANONYMOUS_VIEWS = {
	'verify': ['CalendarCalendars'],
}
DEMO_ROLES = ['Planner', 'Maintenance']


def changeRefusal(component, event, findRow):
	"""Why this onChange must be refused, or None if it may go ahead.

	event is the onChange event. findRow(id) returns your stored row for that id (a dict
	with a 'calendarId'), or None. Refuses unless the user may write the calendar of every
	stored row the change writes or deletes, and the calendar event.event.calendarId moves
	it to.
	"""
	try:
		action = event.action
		ev = event.event
		evId = unicode(getattr(ev, 'id', '') or '')
		scope = getattr(event, 'scope', None)
		if action not in ('create', 'edit', 'move', 'resize', 'delete'):
			return _refuse('unknown action "%s"' % action)
		if scope not in (None, 'series', 'occurrence'):
			return _refuse('unknown scope "%s"' % scope)
		if not evId:
			return _refuse('the change names no event')
		calendars = []
		if action == 'create':
			if scope is not None:
				return _refuse('a create has no scope')
			if findRow(evId) is not None:
				return _refuse('event "%s" already exists' % evId)
		elif scope == 'occurrence':
			seriesId = unicode(getattr(event, 'seriesId', '') or '')
			overrideId = u'%s-x-%s' % (seriesId, getattr(event, 'occurrenceDate', '') or '')
			if evId != overrideId:
				return _refuse('event "%s" is not the override "%s"' % (evId, overrideId))
			series = findRow(seriesId)
			if series is None:
				return _refuse('no series "%s"' % seriesId)
			calendars.append(series.get('calendarId', ''))      # it gets the EXDATE
			override = findRow(evId)
			if override is not None:                            # detached before
				calendars.append(override.get('calendarId', ''))
		else:
			if scope == 'series' and evId != unicode(getattr(event, 'seriesId', '') or ''):
				return _refuse('event "%s" is not the series it names' % evId)
			row = findRow(evId)
			if row is None:
				return _refuse('no event "%s"' % evId)
			calendars.append(row.get('calendarId', ''))
		if action != 'delete':
			calendars.append(getattr(ev, 'calendarId', ''))     # where it lands
		return refusal(component, calendars)
	except:
		return _refuse('the authorization check failed')


def refusal(component, calendarIds):
	"""Why this write must be refused, or None if it may go ahead.

	It may go ahead only if the session user holds a writer role for every calendar in
	calendarIds. No calendars, an empty id or anything unexpected refuses (fail closed).
	"""
	try:
		ids = [unicode(c or '') for c in calendarIds or []]
		if not ids:
			return _refuse('the write names no calendar')
		roles = set(_roles(component))
		for cid in ids:
			if not roles & set(CALENDAR_WRITERS.get(cid, [])):
				return _refuse('calendar "%s" is read-only for this user' % cid)
		return None
	except:
		return _refuse('the authorization check failed')


def _roles(component):
	auth = component.session.props.auth
	if auth.authenticated == True:
		return [unicode(r) for r in auth.user.roles or []]
	if unicode(component.view.id).split('@')[0] in DEMO_ANONYMOUS_VIEWS.get(system.project.getProjectName(), []):
		return DEMO_ROLES
	return []


def _refuse(reason):
	system.util.getLogger('calendarAuth').warn('Refused a calendar write: ' + reason)
	return reason
