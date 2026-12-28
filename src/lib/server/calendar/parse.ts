import ICAL from 'ical.js';
import { DAY_MS, dayToIsoDate } from '#lib/iso-date.ts';
import type { CalendarEvent } from '#lib/panels/calendar/types.ts';

/** Lower-cased email of a `mailto:` address or bare email; undefined for anything else. */
export const emailOf = (address: string) => {
	const email = address.trim().replace(/^mailto:/i, '');
	return email.includes('@') && !email.includes('/') ? email.toLowerCase() : undefined;
};

const isDeclinedBy = (item: ICAL.Event, owner: ReadonlySet<string>) =>
	item.attendees.some((a) => {
		const email = emailOf(String(a.getFirstValue()));
		return a.getParameter('partstat') === 'DECLINED' && !!email && owner.has(email);
	});

/** The UTC date `days` after that of `at`. */
const dayOffset = (at: Date, days: number) =>
	dayToIsoDate(Math.floor(at.getTime() / DAY_MS) + days);

export type Window = { start: Date; end: Date };

// A moved occurrence is yielded at its original RECURRENCE-ID, so iterate a little past the window.
const MOVE_SLACK_MS = 14 * DAY_MS;
// Only a guard against a runaway iterator: the loop is bounded by time. A daily event from 100k
// occurrences back is ~270 years old.
const MAX_OCCURRENCES = 100_000;

/**
 * Parses one calendar object's ICS into timed events overlapping `window`. VTIMEZONEs shipped with
 * the object are registered so TZID times resolve to the right instants whatever the server's own
 * zone. Occurrences the account owner declined (as any of the lower-cased `owner` emails) are dropped; tentative ones stay. RRULE masters are expanded here (iCloud's `<expand>` strips the VTIMEZONE, ADR-0006), with
 * EXDATEs honoured and overrides applied by RECURRENCE-ID. All-day events keep date-only start and exclusive end.
 */
export function parseEvents(
	ics: string,
	calendarId: string,
	window: Window,
	owner: ReadonlySet<string>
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
		for (const v of vevents) if (v !== master) event.relateException(new ICAL.Event(v));

		const iterator = event.iterator();
		const limit = window.end.getTime() + MOVE_SLACK_MS;
		for (let n = 0; ; n++) {
			if (n === MAX_OCCURRENCES) {
				console.warn(`calendar: stopped expanding "${uid}" after ${MAX_OCCURRENCES} occurrences`);
				break;
			}
			const next = iterator.next();
			if (!next || next.toJSDate().getTime() >= limit) break;
			const details = event.getOccurrenceDetails(next);
			if (isDeclinedBy(details.item, owner)) continue;
			const base = (id: string) => ({
				id,
				calendarId,
				title: details.item.summary || '(No title)'
			});
			if (details.startDate.isDate) {
				// Date-only values: compare by date with a day of slack either way; the Panel is exact.
				const startDate = details.startDate.toString();
				const endDate = details.endDate.toString();
				if (endDate <= dayOffset(window.start, -1) || startDate >= dayOffset(window.end, 1))
					continue;
				events.push({
					...base(`${calendarId}:${uid}:${details.recurrenceId.toString()}`),
					allDay: true,
					start: startDate,
					end: endDate
				});
				continue;
			}
			const start = details.startDate.toJSDate();
			const end = details.endDate.toJSDate();
			if (end <= window.start || start >= window.end) continue;
			events.push({
				...base(`${calendarId}:${uid}:${details.recurrenceId.toJSDate().toISOString()}`),
				allDay: false,
				start: start.toISOString(),
				end: end.toISOString()
			});
		}
	}
	return events;
}
