import type { TaskRow } from './types';

/** The ids of every Task nested under `id`, at any depth. */
export function descendantIds(tasks: TaskRow[], id: string): Set<string> {
	const found = new Set<string>();
	let grew = true;
	while (grew) {
		grew = false;
		for (const t of tasks)
			if (t.parentId && (t.parentId === id || found.has(t.parentId)) && !found.has(t.id)) {
				found.add(t.id);
				grew = true;
			}
	}
	return found;
}

/** Whether `task` or any Task above it is pending, so its row shows struck. */
export function hasPendingAncestor(
	byId: Map<string, TaskRow>,
	task: TaskRow,
	pending: Record<string, unknown>
): boolean {
	for (let t: TaskRow | undefined = task; t; t = t.parentId ? byId.get(t.parentId) : undefined)
		if (t.id in pending) return true;
	return false;
}

/**
 * `current` with the rows of `previous` whose ids are in `restore` put back, each right
 * after the nearest row that preceded it in `previous`. Rows already present are untouched.
 */
export function restoreRows(
	current: TaskRow[],
	previous: TaskRow[],
	restore: Set<string>
): TaskRow[] {
	const rows = [...current];
	const present = new Set(rows.map((t) => t.id));
	previous.forEach((t, i) => {
		if (!restore.has(t.id) || present.has(t.id)) return;
		let at = 0;
		for (let j = i - 1; j >= 0; j--) {
			const k = rows.findIndex((r) => r.id === previous[j].id);
			if (k !== -1) {
				at = k + 1;
				break;
			}
		}
		rows.splice(at, 0, t);
		present.add(t.id);
	});
	return rows;
}
