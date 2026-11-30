import { TODOIST_API_TOKEN } from '$app/env/private';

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
