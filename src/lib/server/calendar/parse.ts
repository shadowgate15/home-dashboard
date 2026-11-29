import ICAL from 'ical.js';
import type { CalendarEvent } from '#lib/panels/calendar/types.ts';

/**
 * Parses one calendar object's ICS into one-off timed events. VTIMEZONEs shipped with the object
 * are registered so TZID times resolve to the right instants. Recurring and all-day events are not
 * handled yet.
 */
export function parseTimedEvents(ics: string, calendarId: string): CalendarEvent[] {
	const root = new ICAL.Component(ICAL.parse(ics));
	for (const vtimezone of root.getAllSubcomponents('vtimezone')) {
		ICAL.TimezoneService.register(new ICAL.Timezone(vtimezone));
	}

	const events: CalendarEvent[] = [];
	for (const vevent of root.getAllSubcomponents('vevent')) {
		const event = new ICAL.Event(vevent);
		if (event.isRecurring() || event.recurrenceId || event.startDate.isDate) continue;
		events.push({
			id: `${calendarId}:${event.uid}`,
			calendarId,
			title: event.summary || '(No title)',
			allDay: false,
			start: event.startDate.toJSDate().toISOString(),
			end: event.endDate.toJSDate().toISOString()
		});
	}
	return events;
}
