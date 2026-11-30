import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TasksResponse } from '#lib/panels/tasks/types.ts';
import type { RequestHandler } from './$types';

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

let GET: RequestHandler;
const call = () => GET({} as Parameters<RequestHandler>[0]);
const callJson = async () => (await call()).json() as Promise<TasksResponse>;

const TTL = 20 * 1000;
const BASE = 'https://api.todoist.com/api/v1';

async function load(env: { TODOIST_API_TOKEN?: string } = { TODOIST_API_TOKEN: 'tok' }) {
	vi.resetModules();
	vi.doMock('$app/env/private', () => ({ TODOIST_API_TOKEN: undefined, ...env }));
	({ GET } = await import('./+server'));
}

const page = (results: unknown[], next_cursor: string | null = null) =>
	Response.json({ results, next_cursor });

/** Routes Todoist calls by path; `pages` maps a cursor ('' for the first page) to a response. */
function todoist(opts: {
	projects?: { id: string; name: string }[];
	taskPages?: Record<string, Response>;
	sections?: { id: string; name: string }[];
}) {
	fetchMock.mockImplementation((url) => {
		const u = new URL(url);
		const path = u.pathname.replace('/api/v1', '');
		if (path === '/projects') {
			return Promise.resolve(page(opts.projects ?? [{ id: 'p1', name: 'Dashboard' }]));
		}
		if (path === '/sections') return Promise.resolve(page(opts.sections ?? []));
		if (path === '/tasks') {
			return Promise.resolve(
				(opts.taskPages ?? { '': page([]) })[u.searchParams.get('cursor') ?? ''].clone()
			);
		}
		return Promise.resolve(new Response('not found', { status: 404 }));
	});
}

const task = (id: string, content: string, section_id: string | null = null) => ({
	id,
	content,
	section_id
});

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-11-29T15:00:00Z'));
	fetchMock.mockReset();
	vi.stubGlobal('fetch', fetchMock);
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('GET /api/tasks', () => {
	it('answers { configured: false } without calling Todoist when there is no token', async () => {
		await load({});

		expect(await callJson()).toEqual({ configured: false });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('treats a blank token as no token', async () => {
		await load({ TODOIST_API_TOKEN: '  ' });

		expect(await callJson()).toEqual({ configured: false });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('reads the open Tasks of the project named exactly "Dashboard", with the bearer token', async () => {
		await load();
		todoist({
			projects: [
				{ id: 'x', name: 'Dashboard 2' },
				{ id: 'y', name: 'dashboard' },
				{ id: 'p9', name: 'Dashboard' }
			],
			taskPages: { '': page([task('t1', 'Buy milk')]) },
			sections: [{ id: 's1', name: 'Today' }]
		});

		expect(await callJson()).toEqual({
			configured: true,
			sections: [{ id: 's1', name: 'Today' }],
			tasks: [{ id: 't1', content: 'Buy milk' }]
		});
		const taskCall = fetchMock.mock.calls.find(([u]) => new URL(u).pathname.endsWith('/tasks'))!;
		expect(new URL(taskCall[0]).searchParams.get('project_id')).toBe('p9');
		expect(new Headers(taskCall[1]?.headers).get('Authorization')).toBe('Bearer tok');
		expect(taskCall[0].startsWith(BASE)).toBe(true);
	});

	it('keeps the Section a Task sits in', async () => {
		await load();
		todoist({ taskPages: { '': page([task('t1', 'A', 's1')]) } });

		expect(((await callJson()) as { tasks: unknown[] }).tasks).toEqual([
			{ id: 't1', content: 'A', sectionId: 's1' }
		]);
	});

	it('maps priority, description and labels, omitting empty ones', async () => {
		await load();
		todoist({
			taskPages: {
				'': page([
					{
						...task('t1', 'A'),
						priority: 4,
						description: 'Details',
						labels: ['home', 'urgent']
					},
					{ ...task('t2', 'B'), priority: 1, description: '', labels: [] }
				])
			}
		});

		expect(((await callJson()) as { tasks: unknown[] }).tasks).toEqual([
			{ id: 't1', content: 'A', priority: 4, description: 'Details', labels: ['home', 'urgent'] },
			{ id: 't2', content: 'B', priority: 1 }
		]);
	});

	it('maps a date-only, a timed and a recurring due', async () => {
		await load();
		todoist({
			taskPages: {
				'': page([
					{ ...task('d', 'D'), due: { date: '2026-12-12', is_recurring: false } },
					{ ...task('t', 'T'), due: { date: '2026-11-30T19:00:00', is_recurring: false } },
					{ ...task('r', 'R'), due: { date: '2026-12-01', is_recurring: true } },
					{ ...task('n', 'N'), due: null }
				])
			}
		});

		expect(((await callJson()) as { tasks: unknown[] }).tasks).toEqual([
			{ id: 'd', content: 'D', due: { date: '2026-12-12', recurring: false } },
			{ id: 't', content: 'T', due: { date: '2026-11-30', time: '19:00', recurring: false } },
			{ id: 'r', content: 'R', due: { date: '2026-12-01', recurring: true } },
			{ id: 'n', content: 'N' }
		]);
	});

	it('follows next_cursor through every page of Tasks', async () => {
		await load();
		todoist({
			taskPages: {
				'': page([task('t1', 'One')], 'c2'),
				c2: page([task('t2', 'Two')], 'c3'),
				c3: page([task('t3', 'Three')])
			}
		});

		const body = (await callJson()) as { tasks: { id: string }[] };
		expect(body.tasks.map((t) => t.id)).toEqual(['t1', 't2', 't3']);
	});

	it('finds the project on a later page of projects', async () => {
		await load();
		fetchMock.mockImplementation((url) => {
			const u = new URL(url);
			if (u.pathname.endsWith('/projects')) {
				return Promise.resolve(
					u.searchParams.get('cursor') === 'c2'
						? page([{ id: 'p2', name: 'Dashboard' }])
						: page([{ id: 'p1', name: 'Other' }], 'c2')
				);
			}
			return Promise.resolve(page([]));
		});

		await callJson();

		const taskCall = fetchMock.mock.calls.find(([u]) => new URL(u).pathname.endsWith('/tasks'))!;
		expect(new URL(taskCall[0]).searchParams.get('project_id')).toBe('p2');
	});

	it('answers 502 when there is no project named "Dashboard"', async () => {
		await load();
		todoist({ projects: [{ id: 'p1', name: 'Other' }] });

		expect((await call()).status).toBe(502);
	});

	it('answers 502 when Todoist responds with an error', async () => {
		await load();
		fetchMock.mockResolvedValue(new Response('nope', { status: 401 }));

		expect((await call()).status).toBe(502);
	});

	it('serves a second read within 20 s from the cache and calls Todoist again after', async () => {
		await load();
		todoist({ taskPages: { '': page([task('t1', 'One')]) } });
		await call();
		const calls = fetchMock.mock.calls.length;
		expect(calls).toBeGreaterThan(0);

		vi.advanceTimersByTime(TTL - 1000);
		await call();
		expect(fetchMock).toHaveBeenCalledTimes(calls);

		vi.advanceTimersByTime(2000);
		await call();
		expect(fetchMock.mock.calls.length).toBe(calls * 2);
	});
});
