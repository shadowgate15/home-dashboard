import type { TaskDue, TaskRow } from '#lib/panels/tasks/types.ts';

/** A Task as Todoist's API returns it. */
export type Task = {
	id: string;
	content: string;
	section_id: string | null;
	parent_id: string | null;
	child_order: number;
	order_key?: string | null;
	priority?: TaskRow['priority'];
	description?: string;
	labels?: string[];
	due?: { date: string; is_recurring?: boolean } | null;
};

/**
 * Todoist's `due.date` is 'YYYY-MM-DD', or 'YYYY-MM-DDTHH:mm:ss[Z]' when it has a time.
 * A trailing `Z` marks a fixed-timezone due: it is passed on as `instant` for the client
 * to place in the Kiosk's time zone.
 */
function mapDue(due: Task['due']): TaskDue | undefined {
	if (!due?.date) return undefined;
	const [date, time] = due.date.split('T');
	return {
		date,
		...(time && { time: time.slice(0, 5) }),
		...(due.date.endsWith('Z') && { instant: due.date }),
		recurring: due.is_recurring === true
	};
}

/** One Task as the Panel shows it, at `depth` in the tree and in `sectionId`'s group. */
export function toRow(t: Task, depth: number, sectionId: string | null): TaskRow {
	const due = mapDue(t.due);
	return {
		id: t.id,
		content: t.content,
		depth,
		sectionId,
		parentId: depth > 0 ? t.parent_id : null,
		...(t.priority && { priority: t.priority }),
		...(t.description && { description: t.description }),
		...(t.labels?.length && { labels: t.labels }),
		...(due && { due })
	};
}
