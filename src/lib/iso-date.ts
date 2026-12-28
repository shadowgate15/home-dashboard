// The calendar date, shared by the Kiosk and the Host, so nothing server-only here.
export const DAY_MS = 86_400_000;

/**
 * A real calendar date written `YYYY-MM-DD`, as a whole number of days since 1970-01-01, so
 * calendar arithmetic ignores zones and DST. Undefined when `value` isn't one, such as `2026-02-30`.
 */
export function isoDateToDay(value: string): number | undefined {
	if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
	const [y, m, d] = value.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d));
	if (date.getUTCMonth() !== m - 1 || date.getUTCDate() !== d) return undefined;
	return date.getTime() / DAY_MS;
}

/** The `YYYY-MM-DD` of a whole number of days since 1970-01-01. The inverse of `isoDateToDay`. */
export const dayToIsoDate = (day: number) => new Date(day * DAY_MS).toISOString().slice(0, 10);

/** The local `YYYY-MM-DD` of an instant in `timeZone` (the running machine's own when omitted). */
export const localIsoDate = (at: Date, timeZone?: string) =>
	new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(at);

/** `localIsoDate` as a day number. */
export const localDay = (at: Date, timeZone?: string) =>
	// An instant's local date is always a real one.
	isoDateToDay(localIsoDate(at, timeZone))!;
