export type TimePart = { text: string; dayPeriod: boolean };

export type ClockFormat = {
	/** True when the locale shows a day period (AM/PM), i.e. it uses a 12h clock. */
	hasDayPeriod: boolean;
	time(date: Date): TimePart[];
	date(date: Date): string;
};

/**
 * Builds the Clock's formatters once per locale. The hour cycle comes from the
 * locale. The time is returned as parts so the day period can render smaller
 * than the digits.
 */
export function createClockFormat(locale?: string): ClockFormat {
	const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
	const date = new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' });

	return {
		hasDayPeriod: time.formatToParts(new Date(0)).some((part) => part.type === 'dayPeriod'),
		time: (now) =>
			time.formatToParts(now).map((part) => ({
				text: part.value,
				dayPeriod: part.type === 'dayPeriod'
			})),
		date: (now) => date.format(now)
	};
}
