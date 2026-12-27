import { json } from '@sveltejs/kit';
import { cached, invalidate } from '#lib/server/ttl-cache.ts';
import { addFailure, addTask, parseAdd } from '#lib/server/tasks/add.ts';
import { toRow, type Task } from '#lib/server/tasks/rows.ts';
import {
	PROJECT_NAME,
	TASKS_CACHE_KEY,
	TodoistStatus,
	findTasksProject,
	readAll,
	statusFailure,
	todoistToken
} from '#lib/server/tasks/todoist.ts';
import type { SectionRef, TaskRow, TasksResponse } from '#lib/panels/tasks/types.ts';
import type { RequestHandler } from './$types';

const TTL_MS = 20 * 1000;

type Section = SectionRef & { section_order: number };

/**
 * Sibling order: `order_key` (plain string compare) when both have one, else `child_order`.
 * A pair where only one side has a key falls back to `child_order` for that comparison.
 */
function bySibling(a: Task, b: Task) {
	if (a.order_key && b.order_key && a.order_key !== b.order_key) {
		return a.order_key < b.order_key ? -1 : 1;
	}
	return a.child_order - b.child_order;
}

/** Tasks in the order the Todoist app shows them: no Section first, then Sections, subtasks depth-first. */
function inDisplayOrder(
	tasks: Task[],
	sections: Section[]
): { sections: SectionRef[]; tasks: TaskRow[] } {
	const byId = new Map<string, Task>();
	for (const t of tasks) byId.set(t.id, t); // dedupe: concurrent edits can repeat an item across pages
	const unique = [...byId.values()];

	const known = new Set(sections.map((s) => s.id));
	const sectionOf = (t: Task) => (t.section_id && known.has(t.section_id) ? t.section_id : null);
	const children = new Map<string, Task[]>();
	const roots = new Map<string | null, Task[]>();
	for (const t of unique) {
		// An orphan (parent not in the list) is top level in its own Section.
		const group =
			t.parent_id && byId.has(t.parent_id)
				? (children.get(t.parent_id) ?? children.set(t.parent_id, []).get(t.parent_id)!)
				: (roots.get(sectionOf(t)) ?? roots.set(sectionOf(t), []).get(sectionOf(t))!);
		group.push(t);
	}

	const rows: TaskRow[] = [];
	const walk = (list: Task[], depth: number, sectionId: string | null) => {
		for (const t of [...list].sort(bySibling)) {
			rows.push(toRow(t, depth, sectionId));
			walk(children.get(t.id) ?? [], depth + 1, sectionId);
		}
	};
	// Every Section, even one with no open Tasks, so the Add sheet can offer it.
	const ordered = [...sections].sort((a, b) => a.section_order - b.section_order);
	walk(roots.get(null) ?? [], 0, null);
	for (const s of ordered) walk(roots.get(s.id) ?? [], 0, s.id);
	return { sections: ordered.map((s) => ({ id: s.id, name: s.name })), tasks: rows };
}

/** Permanent problems resolve to a cached 200 answer; anything else throws (transient). */
async function load(token: string): Promise<TasksResponse> {
	try {
		return await loadTasks(token);
	} catch (err) {
		const rejected =
			err instanceof TodoistStatus && statusFailure(err.status)?.reason === 'token-rejected';
		if (!rejected) throw err;
		console.error('tasks: token rejected', err);
		return { configured: true, problem: 'token-rejected' };
	}
}

async function loadTasks(token: string): Promise<TasksResponse> {
	const project = await findTasksProject(token);
	if (!project) {
		console.error(`tasks: no project named "${PROJECT_NAME}"`);
		return { configured: true, problem: 'project-missing' };
	}
	const params = { project_id: project.id };
	const [sections, tasks] = await Promise.all([
		readAll<Section>(token, '/sections', params),
		readAll<Task>(token, '/tasks', params)
	]);
	return { configured: true, ...inDisplayOrder(tasks, sections) };
}

export const GET: RequestHandler = async () => {
	const token = todoistToken();
	if (!token) return json({ configured: false } satisfies TasksResponse);
	try {
		return json(await cached(TASKS_CACHE_KEY, TTL_MS, () => load(token)));
	} catch (err) {
		console.error('tasks: could not load', err);
		return json({ error: 'Tasks are unavailable' }, { status: 502 });
	}
};

export const POST: RequestHandler = async ({ request }) => {
	const token = todoistToken();
	if (!token) return json({ configured: false } satisfies TasksResponse, { status: 503 });
	const add = parseAdd(await request.json().catch(() => undefined));
	if (!add) return json({ error: 'Invalid Task' }, { status: 400 });
	try {
		const row = await addTask(token, add);
		invalidate(TASKS_CACHE_KEY);
		return json(row, { status: 201 });
	} catch (err) {
		console.error('tasks: could not add', err);
		const failure = addFailure(err);
		// The Kiosk refetches to drop the gone Section; a cached list would still hold it.
		if (failure.reason === 'section-missing') invalidate(TASKS_CACHE_KEY);
		return json(failure, { status: 502 });
	}
};
