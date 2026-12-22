# Who may change which calendar, for the Calendar component's onChange script. Copy this
# file into your project and adapt CALENDAR_WRITERS.
#
# data.calendars[].editable only hides controls in the browser. It is NOT access control:
# props reach the browser, and a client with a session on the page can send onChange with
# any payload without touching the UI, naming any event and any calendar. So the onChange
# script decides on the gateway, before it writes:
#
#   1. Look the event up in your stored data (your table), not in the payload: event and
#      previous both come from the client. A create has no stored row.
#   2. Pass refusal() every calendar the write touches: the stored row's calendar (what the
#      event is on now) and event.calendarId (where it would land). Moving an event out of a
#      calendar changes that calendar too.
#   3. Keep the permissions on the gateway (this dict or your own table), never in the
#      view's props, which a client can rewrite.
#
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
