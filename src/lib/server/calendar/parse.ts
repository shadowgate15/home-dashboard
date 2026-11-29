import ICAL from 'ical.js';
import type { CalendarEvent } from '#lib/panels/calendar/types.ts';

const isDeclinedBy = (item: ICAL.Event, ownerEmail: string) =>
	item.attendees.some(
		(a) =>
			a.getParameter('partstat') === 'DECLINED' &&
			String(a.getFirstValue())
				.replace(/^mailto:/i, '')
				.toLowerCase() === ownerEmail.toLowerCase()
	);

export type Window = { start: Date; end: Date };

// A moved occurrence is yielded at its original RECURRENCE-ID, so iterate a little past the window.
const MOVE_SLACK_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_OCCURRENCES = 2000;

/**
 * Parses one calendar object's ICS into timed events overlapping `window`. VTIMEZONEs shipped with
 * the object are registered so TZID times resolve to the right instants whatever the server's own
 * zone. Occurrences the account owner (`ownerEmail`) declined are dropped; tentative ones stay. RRULE masters are expanded here (iCloud's `<expand>` strips the VTIMEZONE, ADR-0006), with
 * EXDATEs honoured and overrides applied by RECURRENCE-ID. All-day events are not handled yet.
 */
export function parseTimedEvents(
	ics: string,
	calendarId: string,
	window: Window,
	ownerEmail: string
): CalendarEvent[] {
	const root = ICAL.Component.fromString(ics);
	for (const vtimezone of root.getAllSubcomponents('vtimezone')) {
		ICAL.TimezoneService.register(new ICAL.Timezone(vtimezone));
	}

	const byUid = new Map<string, ICAL.Component[]>();
	for (const vevent of root.getAllSubcomponents('vevent')) {
		const uid = String(vevent.getFirstPropertyValue('uid'));
		byUid.set(uid, [...(byUid.get(uid) ?? []), vevent]);
	}

	const events: CalendarEvent[] = [];
	for (const [uid, vevents] of byUid) {
		const master = vevents.find((v) => !v.hasProperty('recurrence-id'));
		if (!master) continue;
		const event = new ICAL.Event(master);
		if (event.startDate.isDate) continue;
		for (const v of vevents) if (v !== master) event.relateException(new ICAL.Event(v));

		const iterator = event.iterator();
		const limit = window.end.getTime() + MOVE_SLACK_MS;
		for (let n = 0; n < MAX_OCCURRENCES; n++) {
			const next = iterator.next();
			if (!next || next.toJSDate().getTime() >= limit) break;
			const details = event.getOccurrenceDetails(next);
			if (isDeclinedBy(details.item, ownerEmail)) continue;
			const start = details.startDate.toJSDate();
			const end = details.endDate.toJSDate();
			if (end <= window.start || start >= window.end) continue;
			events.push({
				id: `${calendarId}:${uid}:${details.recurrenceId.toJSDate().toISOString()}`,
				calendarId,
				title: details.item.summary || '(No title)',
				allDay: false,
				start: start.toISOString(),
				end: end.toISOString()
			});
		}
	}
	return events;
}
