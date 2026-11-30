import { json } from '@sveltejs/kit';
import { TODOIST_API_TOKEN } from '$app/env/private';
import { cached } from '#lib/server/ttl-cache.ts';
import type { TaskDue, TasksResponse } from '#lib/panels/tasks/types.ts';
import type { RequestHandler } from './$types';

const TTL_MS = 20 * 1000;
const BASE = 'https://api.todoist.com/api/v1';
const PROJECT_NAME = 'Dashboard';

type Page<T> = { results: T[]; next_cursor: string | null };
type Project = { id: string; name: string };
type Section = { id: string; name: string };
type Task = {
	id: string;
	content: string;
	section_id: string | null;
	priority?: number;
	description?: string;
	labels?: string[];
	due?: { date: string; is_recurring?: boolean } | null;
};

/** Todoist's `due.date` is 'YYYY-MM-DD', or 'YYYY-MM-DDTHH:mm:ss[Z]' when it has a time. */
function mapDue(due: Task['due']): TaskDue | undefined {
	if (!due?.date) return undefined;
	const [date, time] = due.date.split('T');
	return {
		date,
		...(time && { time: time.slice(0, 5) }),
		recurring: due.is_recurring === true
	};
}

/** Every page of a Todoist list endpoint, following `next_cursor`. */
async function readAll<T>(token: string, path: string, params: Record<string, string> = {}) {
	const all: T[] = [];
	let cursor: string | null = null;
	do {
		const url = new URL(`${BASE}${path}`);
		for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
		if (cursor) url.searchParams.set('cursor', cursor);
		const res = await fetch(url.toString(), { headers: { Authorization: `Bearer ${token}` } });
		if (!res.ok) throw new Error(`tasks: Todoist ${path} responded ${res.status}`);
		const body = (await res.json()) as Page<T>;
		all.push(...body.results);
		cursor = body.next_cursor;
	} while (cursor);
	return all;
}

async function load(token: string): Promise<TasksResponse> {
	const project = (await readAll<Project>(token, '/projects')).find((p) => p.name === PROJECT_NAME);
	if (!project) throw new Error(`tasks: no project named "${PROJECT_NAME}"`);
	const params = { project_id: project.id };
	const [sections, tasks] = await Promise.all([
		readAll<Section>(token, '/sections', params),
		readAll<Task>(token, '/tasks', params)
	]);
	return {
		configured: true,
		sections: sections.map((s) => ({ id: s.id, name: s.name })),
		tasks: tasks.map((t) => ({
			id: t.id,
			content: t.content,
			...(t.section_id && { sectionId: t.section_id }),
			...(t.priority && { priority: t.priority }),
			...(t.description && { description: t.description }),
			...(t.labels?.length && { labels: t.labels }),
			...(mapDue(t.due) && { due: mapDue(t.due) })
		}))
	};
}

export const GET: RequestHandler = async () => {
	const token = TODOIST_API_TOKEN?.trim();
	if (!token) return json({ configured: false } satisfies TasksResponse);
	try {
		return json(await cached('tasks', TTL_MS, () => load(token)));
	} catch (err) {
		console.error('tasks: could not load', err);
		return json({ error: 'Tasks are unavailable' }, { status: 502 });
	}
};
