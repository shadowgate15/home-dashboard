import { DAY_MS, dayToIsoDate, isoDateToDay, localDay, localIsoDate } from '#lib/iso-date.ts';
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

/** "Day n/m" for day `day` of an all-day event covering more than one day. */
function dayOfEventLabel(event: AllDayEvent, day: number): string | undefined {
	const start = isoDateToDay(event.start);
	const end = isoDateToDay(event.end);
	if (start === undefined || end === undefined || end - start <= 1) return undefined;
	return `Day ${day - start + 1}/${end - start}`;
}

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
	const today = localDay(now, timeZone);
	// Fixed "Sun 29 Nov" order, whatever order the locale would put the parts in.
	const part = (options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options });
	const weekday = part({ weekday: 'short' });
	const dayOfMonth = part({ day: 'numeric' });
	const month = part({ month: 'short' });
	const dateLabel = (at: Date) =>
		`${weekday.format(at)} ${dayOfMonth.format(at)} ${month.format(at)}`;

	return [0, 1, 2].map((offset) => {
		const dayNumber = today + offset;
		const at = new Date(dayNumber * DAY_MS);
		const key = dayToIsoDate(dayNumber);
		return {
			key,
			heading:
				offset === 0
					? `Today · ${dateLabel(at)}`
					: offset === 1
						? `Tomorrow · ${dateLabel(at)}`
						: dateLabel(at),
			chips: events.flatMap((e): Chip[] => {
				if (!e.allDay || e.start > key || e.end <= key) return [];
				const label = dayOfEventLabel(e, dayNumber);
				return [{ event: e, ...(label && { label }) }];
			}),
			rows: events
				.flatMap((e): Row[] => {
					if (e.allDay) return [];
					const first = localIsoDate(new Date(e.start), timeZone);
					// The end is exclusive, so an event ending at midnight doesn't reach the next day.
					const lastInstant = Math.max(Date.parse(e.start), Date.parse(e.end) - 1);
					const last = localIsoDate(new Date(lastInstant), timeZone);
					return first <= key && key <= last ? [{ event: e, continued: first < key }] : [];
				})
				.sort((a, b) => a.event.start.localeCompare(b.event.start))
		};
	});
}
