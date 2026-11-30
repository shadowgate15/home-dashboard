import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestHandler as CompleteHandler } from './$types';
import type { RequestHandler as TasksHandler } from '../../$types';

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

let POST: CompleteHandler;
let GET: TasksHandler;
const complete = (id = 't1') => POST({ params: { id } } as Parameters<CompleteHandler>[0]);
const readTasks = () => GET({} as Parameters<TasksHandler>[0]);

async function load(env: { TODOIST_API_TOKEN?: string } = { TODOIST_API_TOKEN: 'tok' }) {
	vi.resetModules();
	vi.doMock('$app/env/private', () => ({ TODOIST_API_TOKEN: undefined, ...env }));
	({ POST } = await import('./+server'));
	({ GET } = await import('../../+server'));
}

/** Todoist: reading answers one Task; the close call answers `closeStatus`. */
function todoist(closeStatus: number) {
	fetchMock.mockImplementation((url) => {
		const u = new URL(url);
		const path = u.pathname.replace('/api/v1', '');
		if (path.endsWith('/close'))
			return Promise.resolve(new Response(null, { status: closeStatus }));
		const results =
			path === '/projects'
				? [{ id: 'p1', name: 'Dashboard' }]
				: path === '/tasks'
					? [{ id: 't1', content: 'A', section_id: null }]
					: [];
		return Promise.resolve(Response.json({ results, next_cursor: null }));
	});
}
const reads = () => fetchMock.mock.calls.filter(([u]) => u.includes('/projects')).length;

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('POST /api/tasks/[id]/complete', () => {
	it('closes the Task upstream with the bearer token and answers 204', async () => {
		await load();
		todoist(204);

		const res = await complete('abc 1');

		expect(res.status).toBe(204);
		const [url, init] = fetchMock.mock.calls[0];
		expect(url).toBe('https://api.todoist.com/api/v1/tasks/abc%201/close');
		expect(init?.method).toBe('POST');
		expect(init?.headers).toMatchObject({ Authorization: 'Bearer tok' });
	});

	it('answers 204 when the Task is already gone upstream (404)', async () => {
		await load();
		todoist(404);

		expect((await complete()).status).toBe(204);
	});

	it.each([400, 401, 403, 429, 500, 503])('answers an error for upstream %i', async (status) => {
		await load();
		todoist(status);

		const res = await complete();

		expect(res.ok).toBe(false);
		expect(res.status).not.toBe(204);
	});

	it('answers an error when the upstream call cannot be made', async () => {
		await load();
		fetchMock.mockRejectedValue(new Error('offline'));

		expect((await complete()).ok).toBe(false);
	});

	it('answers an error without calling Todoist when there is no token', async () => {
		await load({});

		expect((await complete()).ok).toBe(false);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('evicts the tasks cache on success, so the next read reloads', async () => {
		await load();
		todoist(204);
		await readTasks();
		await readTasks();
		expect(reads()).toBe(1);

		await complete();
		await readTasks();

		expect(reads()).toBe(2);
	});

	it('evicts the cache when the Task was already gone (404)', async () => {
		await load();
		todoist(404);
		await readTasks();

		await complete();
		await readTasks();

		expect(reads()).toBe(2);
	});

	it('leaves the cache alone on an error', async () => {
		await load();
		todoist(500);
		await readTasks();

		await complete();
		await readTasks();

		expect(reads()).toBe(1);
	});
});
