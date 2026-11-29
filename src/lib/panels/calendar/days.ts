import type { CalendarEvent } from './types';

export type Day = { key: string; heading: string; events: CalendarEvent[] };

const DAY_MS = 24 * 60 * 60 * 1000;

/** The local calendar date (`YYYY-MM-DD`) of an instant in a time zone. */
function localDate(date: Date, timeZone?: string): string {
	return new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(date);
}

/**
 * Today, Tomorrow and the day after, by the Kiosk's local date, each with the timed events that
 * start on it in start order.
 */
export function groupByDay(
	events: CalendarEvent[],
	now: Date,
	locale?: string,
	timeZone?: string
): Day[] {
	// Noon UTC of the local date, so adding whole days never lands on a DST edge.
	const [y, m, d] = localDate(now, timeZone).split('-').map(Number);
	const noon = Date.UTC(y, m - 1, d, 12);
	// Fixed "Sun 29 Nov" order, whatever order the locale would put the parts in.
	const part = (options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
	const weekday = part({ weekday: 'short' });
	const dayOfMonth = part({ day: 'numeric' });
	const month = part({ month: 'short' });
	const label = (at: Date) => `${weekday.format(at)} ${dayOfMonth.format(at)} ${month.format(at)}`;

	return [0, 1, 2].map((offset) => {
		const at = new Date(noon + offset * DAY_MS);
		const key = at.toISOString().slice(0, 10);
		return {
			key,
			heading:
				offset === 0
					? `Today · ${label(at)}`
					: offset === 1
						? `Tomorrow · ${label(at)}`
						: label(at),
			events: events
				.filter((e) => localDate(new Date(e.start), timeZone) === key)
				.sort((a, b) => a.start.localeCompare(b.start))
		};
	});
}
