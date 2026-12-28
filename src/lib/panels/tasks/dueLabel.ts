import { DAY_MS, isoDateToDay, localDay, localIsoDate } from '#lib/iso-date.ts';
import type { TaskDue } from './types';

export type DueLabel = { text: string; overdue: boolean };

/** A fixed-timezone due's date and time as seen in `timeZone`; a floating due as it is. */
function localDue(due: TaskDue, timeZone?: string): TaskDue {
	if (!due.instant) return due;
	const at = new Date(due.instant);
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).formatToParts(at);
	const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)!.value;
	return {
		...due,
		date: localIsoDate(at, timeZone),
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
	const dueDay = isoDateToDay(due.date);
	// Not a real date, so it can't be compared or formatted: show it as it is.
	if (dueDay === undefined) return { text: due.date, overdue: false };
	const diff = dueDay - localDay(now, timeZone);
	const at = new Date(dueDay * DAY_MS);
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
