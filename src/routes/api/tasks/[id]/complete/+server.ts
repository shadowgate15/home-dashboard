import { json } from '@sveltejs/kit';
import { invalidate } from '#lib/server/ttl-cache.ts';
import { TASKS_CACHE_KEY, todoistFetch, todoistToken } from '#lib/server/tasks/todoist.ts';
import type { RequestHandler } from './$types';

/**
 * Completes a one-off Task by closing it in Todoist. A 404 means the Task is
 * already gone upstream, which is the outcome the Household wanted, so it is a
 * success too. Success evicts the `tasks` cache so the next read is fresh.
 */
export const POST: RequestHandler = async ({ params }) => {
	const token = todoistToken();
	if (!token) return json({ error: 'Tasks are not set up' }, { status: 503 });
	try {
		const res = await todoistFetch(token, `/tasks/${encodeURIComponent(params.id)}/close`, {
			method: 'POST'
		});
		if (res.status === 204 || res.status === 404) {
			invalidate(TASKS_CACHE_KEY);
			return new Response(null, { status: 204 });
		}
		console.error(`tasks: Todoist close responded ${res.status}`);
	} catch (err) {
		console.error('tasks: could not complete', err);
	}
	return json({ error: 'Could not complete the Task' }, { status: 502 });
};
