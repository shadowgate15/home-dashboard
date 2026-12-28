import { DAY_MS, dayToIsoDate, isoDateToDay, localDay } from '#lib/iso-date.ts';

/** The Add sheet's quick due-date chips. "Pick a date" is the native date input beside them. */
export type DueChip = 'today' | 'tomorrow' | 'weekend' | 'nextweek';

export const DUE_CHIPS: { chip: DueChip; label: string }[] = [
	{ chip: 'today', label: 'Today' },
	{ chip: 'tomorrow', label: 'Tomorrow' },
	{ chip: 'weekend', label: 'This weekend' },
	{ chip: 'nextweek', label: 'Next week' }
];

/**
 * The `YYYY-MM-DD` a chip means at `now`, on the calendar of `timeZone` (the Kiosk's own when
 * omitted): today; tomorrow; this weekend, which is today on a Saturday or Sunday and otherwise
 * the coming Saturday; next week, which is next Monday, always 1–7 days ahead.
 */
export function chipDate(chip: DueChip, now: Date, timeZone?: string): string {
	const today = localDay(now, timeZone);
	// 0 is Sunday. Day 0 of the epoch, 1970-01-01, was a Thursday.
	const weekday = (today + 4) % 7;
	const ahead = {
		today: 0,
		tomorrow: 1,
		weekend: weekday === 0 ? 0 : 6 - weekday,
		nextweek: (8 - weekday) % 7 || 7
	}[chip];
	return dayToIsoDate(today + ahead);
}

/** A `YYYY-MM-DD` as the sheet shows it, such as "Sat, Dec 5". An impossible date is shown as it is. */
export function shortDate(date: string, locale?: string): string {
	const day = isoDateToDay(date);
	if (day === undefined) return date;
	return new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(day * DAY_MS));
}
