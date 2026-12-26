import { json } from '@sveltejs/kit';
import { cached, invalidate } from '#lib/server/ttl-cache.ts';
import {
	TASKS_CACHE_KEY,
	todoistFetch,
	todoistToken,
	todoistUrl
} from '#lib/server/tasks/todoist.ts';
import {
	ADD_TITLE_MAX,
	type AddTaskRequest,
	type TaskDue,
	type TaskRow,
	type TasksResponse
} from '#lib/panels/tasks/types.ts';
import type { RequestHandler } from './$types';

const TTL_MS = 20 * 1000;
const PROJECT_NAME = 'Dashboard';

/** Todoist refused the token (401/403): a setup problem, not an outage. */
class TokenRejected extends Error {}

type Page<T> = { results: T[]; next_cursor: string | null };
type Project = { id: string; name: string };
type Section = { id: string; name: string; section_order: number };
type SyncResponse = {
	sync_status?: Record<string, 'ok' | { error: string; error_tag?: string }>;
	temp_id_mapping?: Record<string, string>;
};
type Task = {
	id: string;
	content: string;
	section_id: string | null;
	parent_id: string | null;
	child_order: number;
	order_key?: string | null;
	priority?: number;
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

/** Every page of a Todoist list endpoint, 200 items a page (the maximum), following `next_cursor`. */
async function readAll<T>(token: string, path: string, params: Record<string, string> = {}) {
	const all: T[] = [];
	let cursor: string | null = null;
	do {
		const url = todoistUrl(path);
		url.searchParams.set('limit', '200');
		for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
		if (cursor) url.searchParams.set('cursor', cursor);
		const res = await todoistFetch(token, url);
		if (res.status === 401 || res.status === 403) {
			throw new TokenRejected(`tasks: Todoist ${path} responded ${res.status}`);
		}
		if (!res.ok) throw new Error(`tasks: Todoist ${path} responded ${res.status}`);
		const body = (await res.json()) as Page<T>;
		all.push(...body.results);
		cursor = body.next_cursor;
	} while (cursor);
	return all;
}

/** One Task as the Panel shows it, at `depth` in the tree and in `sectionId`'s group. */
function toRow(t: Task, depth: number, sectionId: string | null): TaskRow {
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
function inDisplayOrder(tasks: Task[], sections: Section[]) {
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
		if (!(err instanceof TokenRejected)) throw err;
		console.error('tasks: token rejected', err);
		return { configured: true, problem: 'token-rejected' };
	}
}

async function loadTasks(token: string): Promise<TasksResponse> {
	const project = (await readAll<Project>(token, '/projects')).find((p) => p.name === PROJECT_NAME);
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

/** Whether `value` is a real calendar date written as `YYYY-MM-DD`. */
function isCalendarDate(value: unknown): value is string {
	if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
	const [y, m, d] = value.split('-').map(Number);
	const date = new Date(Date.UTC(y, m - 1, d));
	return date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** The request body as an AddTaskRequest with its title trimmed, or undefined when it isn't one. */
function parseAdd(body: unknown): AddTaskRequest | undefined {
	if (typeof body !== 'object' || body === null) return undefined;
	const { requestId, content, dueDate, priority, sectionId } = body as Record<string, unknown>;
	const title = typeof content === 'string' ? content.trim() : '';
	if (typeof requestId !== 'string' || !requestId) return undefined;
	if (!title || title.length > ADD_TITLE_MAX) return undefined;
	if (priority !== 1 && priority !== 2 && priority !== 3 && priority !== 4) return undefined;
	if (sectionId !== null && typeof sectionId !== 'string') return undefined;
	if (dueDate !== undefined && !isCalendarDate(dueDate)) return undefined;
	return {
		requestId,
		content: title,
		...(dueDate !== undefined && { dueDate }),
		priority,
		sectionId
	};
}

/** Todoist's uuid and temp_id are both the Kiosk's requestId, so a resent Add is applied once. */
async function addTask(token: string, add: AddTaskRequest) {
	const project = (await readAll<Project>(token, '/projects')).find((p) => p.name === PROJECT_NAME);
	if (!project) throw new Error(`tasks: no project named "${PROJECT_NAME}"`);
	const res = await todoistFetch(token, '/sync', {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({
			commands: [
				{
					type: 'item_add',
					uuid: add.requestId,
					temp_id: add.requestId,
					args: {
						content: add.content,
						project_id: project.id,
						priority: add.priority,
						section_id: add.sectionId,
						...(add.dueDate && { due: { date: add.dueDate } })
					}
				}
			]
		})
	});
	if (!res.ok) throw new Error(`tasks: Todoist /sync responded ${res.status}`);
	const body = (await res.json()) as SyncResponse;
	const id = body.temp_id_mapping?.[add.requestId];
	if (body.sync_status?.[add.requestId] !== 'ok' || !id) {
		throw new Error(`tasks: Todoist item_add failed: ${JSON.stringify(body.sync_status)}`);
	}
	const added = await todoistFetch(token, `/tasks/${encodeURIComponent(id)}`);
	if (!added.ok) throw new Error(`tasks: Todoist /tasks/${id} responded ${added.status}`);
	// A new Task is top level, in the Section it was added to.
	const task = (await added.json()) as Task;
	return toRow(task, 0, task.section_id);
}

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
		return json({ error: 'Could not add the Task' }, { status: 502 });
	}
};
