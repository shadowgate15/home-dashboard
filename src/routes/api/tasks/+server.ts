import { json } from '@sveltejs/kit';
import { cached } from '#lib/server/ttl-cache.ts';
import {
	TASKS_CACHE_KEY,
	todoistFetch,
	todoistToken,
	todoistUrl
} from '#lib/server/tasks/todoist.ts';
import type { TaskDue, TaskRow, TasksResponse } from '#lib/panels/tasks/types.ts';
import type { RequestHandler } from './$types';

const TTL_MS = 20 * 1000;
const PROJECT_NAME = 'Dashboard';

/** Todoist refused the token (401/403): a setup problem, not an outage. */
class TokenRejected extends Error {}

type Page<T> = { results: T[]; next_cursor: string | null };
type Project = { id: string; name: string };
type Section = { id: string; name: string; section_order: number };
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
			const due = mapDue(t.due);
			rows.push({
				id: t.id,
				content: t.content,
				depth,
				sectionId,
				parentId: depth > 0 ? t.parent_id : null,
				...(t.priority && { priority: t.priority }),
				...(t.description && { description: t.description }),
				...(t.labels?.length && { labels: t.labels }),
				...(due && { due })
			});
			walk(children.get(t.id) ?? [], depth + 1, sectionId);
		}
	};
	const used: { id: string; name: string }[] = [];
	walk(roots.get(null) ?? [], 0, null);
	for (const s of [...sections].sort((a, b) => a.section_order - b.section_order)) {
		const list = roots.get(s.id);
		if (!list?.length) continue; // a Section with no open Tasks gets no header
		used.push({ id: s.id, name: s.name });
		walk(list, 0, s.id);
	}
	return { sections: used, tasks: rows };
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
