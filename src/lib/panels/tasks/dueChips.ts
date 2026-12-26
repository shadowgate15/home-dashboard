/** The Add sheet's quick due-date chips. "Pick a date" is the native date input beside them. */
export type DueChip = 'today' | 'tomorrow' | 'weekend' | 'nextweek';

export const DUE_CHIPS: { chip: DueChip; label: string }[] = [
	{ chip: 'today', label: 'Today' },
	{ chip: 'tomorrow', label: 'Tomorrow' },
	{ chip: 'weekend', label: 'This weekend' },
	{ chip: 'nextweek', label: 'Next week' }
];

const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` as a whole number of days, so calendar arithmetic ignores zones and DST. */
const toDay = (date: string) => {
	const [y, m, d] = date.split('-').map(Number);
	return Date.UTC(y, m - 1, d) / DAY_MS;
};
const fromDay = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/**
 * The `YYYY-MM-DD` a chip means at `now`, on the calendar of `timeZone` (the Kiosk's own when
 * omitted): today; tomorrow; this weekend, which is today on a Saturday or Sunday and otherwise
 * the coming Saturday; next week, which is next Monday, always 1–7 days ahead.
 */
export function chipDate(chip: DueChip, now: Date, timeZone?: string): string {
	const today = toDay(
		new Intl.DateTimeFormat('en-CA', {
			timeZone,
			year: 'numeric',
			month: '2-digit',
			day: '2-digit'
		}).format(now)
	);
	// 0 is Sunday. Day 0 of the epoch, 1970-01-01, was a Thursday.
	const weekday = (today + 4) % 7;
	const ahead = {
		today: 0,
		tomorrow: 1,
		weekend: weekday === 0 ? 0 : 6 - weekday,
		nextweek: (8 - weekday) % 7 || 7
	}[chip];
	return fromDay(today + ahead);
}

/** A `YYYY-MM-DD` as the sheet shows it, such as "Sat, Dec 5". */
export const shortDate = (date: string, locale?: string) =>
	new Intl.DateTimeFormat(locale, {
		weekday: 'short',
		month: 'short',
		day: 'numeric',
		timeZone: 'UTC'
	}).format(new Date(toDay(date) * DAY_MS));
