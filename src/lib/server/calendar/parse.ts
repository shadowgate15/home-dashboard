import ICAL from 'ical.js';
import type { CalendarEvent } from '#lib/panels/calendar/types.ts';

/**
 * Parses one calendar object's ICS into one-off events. VTIMEZONEs shipped with the object
 * are registered so TZID times resolve to the right instants. Recurring events are not handled yet.
 */
export function parseEvents(ics: string, calendarId: string): CalendarEvent[] {
	const root = ICAL.Component.fromString(ics);
	for (const vtimezone of root.getAllSubcomponents('vtimezone')) {
		ICAL.TimezoneService.register(new ICAL.Timezone(vtimezone));
	}

	const events: CalendarEvent[] = [];
	for (const vevent of root.getAllSubcomponents('vevent')) {
		const event = new ICAL.Event(vevent);
		if (event.isRecurring() || event.recurrenceId) continue;
		if (event.startDate.isDate) {
			// All-day: DTEND is exclusive and optional (absent means one day).
			const start = event.startDate;
			const end = vevent.hasProperty('dtend') ? event.endDate : start.clone();
			if (end.compare(start) <= 0) end.addDuration(ICAL.Duration.fromSeconds(86400));
			events.push({
				id: `${calendarId}:${event.uid}`,
				calendarId,
				title: event.summary || '(No title)',
				allDay: true,
				start: start.toString(),
				end: end.toString()
			});
			continue;
		}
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
