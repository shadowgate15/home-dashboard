import { json } from '@sveltejs/kit';
import { TODOIST_API_TOKEN } from '$app/env/private';
import { invalidate } from '#lib/server/ttl-cache.ts';
import type { RequestHandler } from './$types';

const BASE = 'https://api.todoist.com/api/v1';

/**
 * Completes a one-off Task by closing it in Todoist. A 404 means the Task is
 * already gone upstream, which is the outcome the Household wanted, so it is a
 * success too. Success evicts the `tasks` cache so the next read is fresh.
 */
export const POST: RequestHandler = async ({ params }) => {
	const token = TODOIST_API_TOKEN?.trim();
	if (!token) return json({ error: 'Tasks are not set up' }, { status: 503 });
	try {
		const res = await fetch(`${BASE}/tasks/${encodeURIComponent(params.id)}/close`, {
			method: 'POST',
			headers: { Authorization: `Bearer ${token}` },
			signal: AbortSignal.timeout(10_000)
		});
		if (res.status === 204 || res.status === 404) {
			invalidate('tasks');
			return new Response(null, { status: 204 });
		}
		console.error(`tasks: Todoist close responded ${res.status}`);
	} catch (err) {
		console.error('tasks: could not complete', err);
	}
	return json({ error: 'Could not complete the Task' }, { status: 502 });
};
