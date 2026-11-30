import type { TaskDue } from './types';

const DAY_MS = 86_400_000;

const dayNumber = (date: string) => {
	const [y, m, d] = date.split('-').map(Number);
	return Date.UTC(y, m - 1, d) / DAY_MS;
};

/** The local calendar date (`YYYY-MM-DD`) of an instant in a time zone. */
const localDate = (now: Date, timeZone?: string) =>
	new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit'
	}).format(now);

export type DueLabel = { text: string; overdue: boolean };

/** A fixed-timezone due's date and time as seen in `timeZone`; a floating due as it is. */
function localDue(due: TaskDue, timeZone?: string): TaskDue {
	if (!due.instant) return due;
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(new Date(due.instant));
	const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
	return {
		...due,
		date: `${get('year')}-${get('month')}-${get('day')}`,
		time: `${get('hour')}:${get('minute')}`
	};
}

/** "Today 7 PM", "Tomorrow", "Yesterday", a short weekday for 2–6 days ahead, otherwise "Dec 12". */
export function dueLabel(
	taskDue: TaskDue,
	now: Date,
	locale?: string,
	timeZone?: string
): DueLabel {
	const due = localDue(taskDue, timeZone);
	const diff = dayNumber(due.date) - dayNumber(localDate(now, timeZone));
	const at = new Date(dayNumber(due.date) * DAY_MS);
	const format = (options: Intl.DateTimeFormatOptions) =>
		new Intl.DateTimeFormat(locale, { timeZone: 'UTC', ...options }).format(at);

	let day: string;
	if (diff === 0) day = 'Today';
	else if (diff === 1) day = 'Tomorrow';
	else if (diff === -1) day = 'Yesterday';
	else if (diff >= 2 && diff <= 6) day = format({ weekday: 'short' });
	else day = format({ month: 'short', day: 'numeric' });

	let text = day;
	if (due.time) {
		const [h, m] = due.time.split(':').map(Number);
		text += ` ${new Intl.DateTimeFormat(locale, {
			timeZone: 'UTC',
			hour: 'numeric',
			...(m !== 0 && { minute: '2-digit' })
		}).format(new Date(Date.UTC(1970, 0, 1, h, m)))}`;
	}
	return { text, overdue: diff < 0 };
}
