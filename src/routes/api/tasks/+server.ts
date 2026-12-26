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
	type AddFailure,
	type AddTaskRequest,
	type TaskDue,
	type TaskRow,
	type TasksResponse
} from '#lib/panels/tasks/types.ts';
import type { RequestHandler } from './$types';

const TTL_MS = 20 * 1000;
const PROJECT_NAME = 'Dashboard';

/** Todoist answered a list read with an error status. */
class TodoistStatus extends Error {
	constructor(
		readonly status: number,
		path: string
	) {
		super(`tasks: Todoist ${path} responded ${status}`);
	}
}
/** Todoist refused the token (401/403): a setup problem, not an outage. */
class TokenRejected extends TodoistStatus {}

type Page<T> = { results: T[]; next_cursor: string | null };
type Project = { id: string; name: string };
type Section = { id: string; name: string; section_order: number };
type SyncCommandStatus = 'ok' | { error?: unknown; error_tag?: string };
type SyncResponse = {
	sync_status?: Record<string, SyncCommandStatus>;
	temp_id_mapping?: Record<string, string>;
};
type Task = {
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
		if (res.status === 401 || res.status === 403) throw new TokenRejected(res.status, path);
		if (!res.ok) throw new TodoistStatus(res.status, path);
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

/** Why an Add failed, as the Kiosk is told it. */
class AddFailed extends Error {
	constructor(readonly failure: AddFailure) {
		super(`tasks: Add failed: ${failure.reason}`);
	}
}

/**
 * A refusal for some other reason, with only Todoist's short top-level `error` text, never the
 * rest of its body (`error_extra` is jargon and may echo what was sent).
 */
function rejected(error: unknown): AddFailure {
	const message = typeof error === 'string' ? error.trim().slice(0, 200) : '';
	return { reason: 'rejected', ...(message && { message }) };
}

/** The reason for a Todoist error status that isn't an ordinary 4xx refusal, if it is one. */
function statusFailure(status: number): AddFailure | undefined {
	if (status === 401 || status === 403) return { reason: 'token-rejected' };
	if (status === 429) return { reason: 'rate-limited' };
	if (status >= 500) return { reason: 'upstream-error' };
}

/** The reason for a failed Todoist HTTP response. */
async function failureOf(res: Response): Promise<AddFailure> {
	const failure = statusFailure(res.status);
	if (failure) return failure;
	const body = (await res.json().catch(() => undefined)) as { error?: unknown } | undefined;
	return rejected(body?.error);
}

/** The reason a Sync command failed, told apart by `error_tag`, never by message text. */
function commandFailure(status: SyncCommandStatus | undefined): AddFailure {
	if (typeof status !== 'object') return { reason: 'upstream-error' };
	if (status.error_tag === 'PROJECT_NOT_FOUND') return { reason: 'project-missing' };
	// A Section id Todoist never had; a deleted one is caught by checkSection.
	if (status.error_tag === 'SECTION_NOT_FOUND') return { reason: 'section-missing' };
	return rejected(status.error);
}

/**
 * Fails with section-missing unless `sectionId` is a live Section of the Tasks project. Todoist
 * doesn't refuse a deleted Section: it adds the Task with no Section, without saying so. A
 * Section deleted between this check and the add still lands the Task unsectioned.
 */
async function checkSection(token: string, sectionId: string, projectId: string) {
	const res = await todoistFetch(token, `/sections/${encodeURIComponent(sectionId)}`);
	if (res.status === 404) throw new AddFailed({ reason: 'section-missing' });
	if (!res.ok) throw new AddFailed(await failureOf(res));
	const section = (await res.json()) as { project_id?: string; is_deleted?: boolean };
	if (section.is_deleted || section.project_id !== projectId) {
		throw new AddFailed({ reason: 'section-missing' });
	}
}

/** Todoist's uuid and temp_id are both the Kiosk's requestId, so a resent Add is applied once. */
async function addTask(token: string, add: AddTaskRequest) {
	const project = (await readAll<Project>(token, '/projects')).find((p) => p.name === PROJECT_NAME);
	if (!project) throw new AddFailed({ reason: 'project-missing' });
	if (add.sectionId) await checkSection(token, add.sectionId, project.id);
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
	if (!res.ok) throw new AddFailed(await failureOf(res));
	const body = (await res.json()) as SyncResponse;
	const status = body.sync_status?.[add.requestId];
	const id = body.temp_id_mapping?.[add.requestId];
	if (status !== 'ok') throw new AddFailed(commandFailure(status));
	if (!id) throw new Error('tasks: Todoist item_add gave no Task id');
	const added = await todoistFetch(token, `/tasks/${encodeURIComponent(id)}`);
	if (!added.ok) throw new AddFailed(await failureOf(added));
	// A new Task is top level, in the Section it was added to.
	const task = (await added.json()) as Task;
	return toRow(task, 0, task.section_id);
}

/** What the Kiosk is told about an error thrown while adding. */
function addFailure(err: unknown): AddFailure {
	if (err instanceof AddFailed) return err.failure;
	if (err instanceof TodoistStatus) return statusFailure(err.status) ?? { reason: 'rejected' };
	// fetch rejects with a TypeError when Todoist can't be reached, and with a DOMException
	// (TimeoutError) when todoistFetch's 10 s timeout fires.
	if (err instanceof TypeError || err instanceof DOMException) {
		return { reason: 'upstream-unreachable' };
	}
	return { reason: 'upstream-error' };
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
		const failure = addFailure(err);
		// The Kiosk refetches to drop the gone Section; a cached list would still hold it.
		if (failure.reason === 'section-missing') invalidate(TASKS_CACHE_KEY);
		return json(failure, { status: 502 });
	}
};
