import { DAY_MS } from './constants';
import type { AllDayEvent, CalendarEvent, TimedEvent } from './types';

export type Chip = {
	event: AllDayEvent;
	/** "Day n/m" for an event covering more than one day. */
	label?: string;
};
export type Row = {
	event: TimedEvent;
	/** True on days after the event's start day, where it reads "until <end>". */
	continued: boolean;
};
export type Day = { key: string; heading: string; chips: Chip[]; rows: Row[] };

/** The local calendar date (`YYYY-MM-DD`) of an instant in a time zone. */
function localDate(date: Date, timeZone?: string): string {
	return new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(date);
}

const dayNumber = (date: string) => {
	const [y, m, d] = date.split('-').map(Number);
	return Date.UTC(y, m - 1, d) / DAY_MS;
};

/**
 * Today, Tomorrow and the day after, by the Kiosk's local date. Each has the all-day events
 * covering it as chips, and the timed events overlapping it in start order.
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
			chips: events.flatMap((e): Chip[] => {
				if (!e.allDay || e.start > key || e.end <= key) return [];
				const total = dayNumber(e.end) - dayNumber(e.start);
				return [
					total > 1
						? { event: e, label: `Day ${dayNumber(key) - dayNumber(e.start) + 1}/${total}` }
						: { event: e }
				];
			}),
			rows: events
				.flatMap((e): Row[] => {
					if (e.allDay) return [];
					const first = localDate(new Date(e.start), timeZone);
					// The end is exclusive, so an event ending at midnight doesn't reach the next day.
					const lastInstant = Math.max(Date.parse(e.start), Date.parse(e.end) - 1);
					const last = localDate(new Date(lastInstant), timeZone);
					return first <= key && key <= last ? [{ event: e, continued: first < key }] : [];
				})
				.sort((a, b) => a.event.start.localeCompare(b.event.start))
		};
	});
}
