import { TODOIST_API_TOKEN } from '$app/env/private';
import type { AddFailure } from '#lib/panels/tasks/types.ts';

const BASE = 'https://api.todoist.com/api/v1';

/** The `cached` key of the open-Tasks list, evicted when a Task is completed. */
export const TASKS_CACHE_KEY = 'tasks';

/** The Todoist API token, or undefined when it is unset or blank (Tasks not set up). */
export const todoistToken = () => TODOIST_API_TOKEN?.trim() || undefined;

/** A call to the Todoist API (`path` like '/tasks') with the bearer token and a 10 s timeout. */
export function todoistFetch(token: string, path: string | URL, init: RequestInit = {}) {
	const url = path instanceof URL ? path : new URL(`${BASE}${path}`);
	return fetch(url.toString(), {
		...init,
		headers: { ...init.headers, Authorization: `Bearer ${token}` },
		signal: AbortSignal.timeout(10_000)
	});
}

/** A URL on the Todoist API, for adding query parameters before `todoistFetch`. */
export const todoistUrl = (path: string) => new URL(`${BASE}${path}`);

/** The Todoist project the Tasks Panel reads, found by this name. */
export const PROJECT_NAME = 'Dashboard';

export type Project = { id: string; name: string };
type Page<T> = { results: T[]; next_cursor: string | null };

/** Todoist answered a list read with an error status. */
export class TodoistStatus extends Error {
	constructor(
		readonly status: number,
		path: string
	) {
		super(`tasks: Todoist ${path} responded ${status}`);
	}
}

/** The reason for a Todoist error status that isn't an ordinary 4xx refusal, if it is one. */
export function statusFailure(status: number): AddFailure | undefined {
	if (status === 401 || status === 403) return { reason: 'token-rejected' };
	if (status === 429) return { reason: 'rate-limited' };
	if (status >= 500) return { reason: 'upstream-error' };
}

/** Every page of a Todoist list endpoint, 200 items a page (the maximum), following `next_cursor`. */
export async function readAll<T>(token: string, path: string, params: Record<string, string> = {}) {
	const all: T[] = [];
	let cursor: string | null = null;
	do {
		const url = todoistUrl(path);
		url.searchParams.set('limit', '200');
		for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
		if (cursor) url.searchParams.set('cursor', cursor);
		const res = await todoistFetch(token, url);
		if (!res.ok) throw new TodoistStatus(res.status, path);
		const body = (await res.json()) as Page<T>;
		all.push(...body.results);
		cursor = body.next_cursor;
	} while (cursor);
	return all;
}

/** The Tasks project, or undefined when Todoist has no project of that name. */
export async function findTasksProject(token: string) {
	return (await readAll<Project>(token, '/projects')).find((p) => p.name === PROJECT_NAME);
}
