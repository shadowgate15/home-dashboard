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
