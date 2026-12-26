import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TasksResponse } from '#lib/panels/tasks/types.ts';
import type { RequestHandler } from './$types';

const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();

let GET: RequestHandler;
let POST: RequestHandler;
const call = () => GET({} as Parameters<RequestHandler>[0]);
const callJson = async () => (await call()).json() as Promise<TasksResponse>;

const TTL = 20 * 1000;
const BASE = 'https://api.todoist.com/api/v1';

async function load(env: { TODOIST_API_TOKEN?: string } = { TODOIST_API_TOKEN: 'tok' }) {
	vi.resetModules();
	vi.doMock('$app/env/private', () => ({ TODOIST_API_TOKEN: undefined, ...env }));
	({ GET, POST } = await import('./+server'));
}

const page = (results: unknown[], next_cursor: string | null = null) =>
	Response.json({ results, next_cursor });

/** Routes Todoist calls by path; `pages` maps a cursor ('' for the first page) to a response. */
function todoist(opts: {
	projects?: { id: string; name: string }[];
	taskPages?: Record<string, Response>;
	sections?: { id: string; name: string; section_order?: number }[];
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

const task = (
	id: string,
	content: string,
	section_id: string | null = null,
	extra: { parent_id?: string; child_order?: number; order_key?: string | null } = {}
) => ({
	id,
	content,
	section_id,
	parent_id: null,
	child_order: 0,
	order_key: null,
	...extra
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
			tasks: [{ id: 't1', content: 'Buy milk', depth: 0, sectionId: null, parentId: null }]
		});
		const taskCall = fetchMock.mock.calls.find(([u]) => new URL(u).pathname.endsWith('/tasks'))!;
		expect(new URL(taskCall[0]).searchParams.get('project_id')).toBe('p9');
		expect(new Headers(taskCall[1]?.headers).get('Authorization')).toBe('Bearer tok');
		expect(taskCall[0].startsWith(BASE)).toBe(true);
		for (const [u] of fetchMock.mock.calls)
			expect(new URL(u).searchParams.get('limit')).toBe('200');
	});

	const base = { depth: 0, sectionId: null, parentId: null };

	it('maps priority, description and labels, omitting empty ones', async () => {
		await load();
		todoist({
			taskPages: {
				'': page([
					{
						...task('t1', 'A', null, { child_order: 1 }),
						priority: 4,
						description: 'Details',
						labels: ['home', 'urgent']
					},
					{
						...task('t2', 'B', null, { child_order: 2 }),
						priority: 1,
						description: '',
						labels: []
					}
				])
			}
		});

		expect(((await callJson()) as { tasks: unknown[] }).tasks).toEqual([
			{
				id: 't1',
				content: 'A',
				...base,
				priority: 4,
				description: 'Details',
				labels: ['home', 'urgent']
			},
			{ id: 't2', content: 'B', ...base, priority: 1 }
		]);
	});

	it('maps a date-only, a timed and a recurring due', async () => {
		await load();
		const at = (n: number) => task(`t${n}`, `T${n}`, null, { child_order: n });
		todoist({
			taskPages: {
				'': page([
					{ ...at(1), due: { date: '2026-12-12', is_recurring: false } },
					{ ...at(2), due: { date: '2026-11-30T19:00:00', is_recurring: false } },
					{ ...at(3), due: { date: '2026-12-01', is_recurring: true } },
					{ ...at(4), due: null }
				])
			}
		});

		expect(((await callJson()) as { tasks: unknown[] }).tasks).toEqual([
			{ id: 't1', content: 'T1', ...base, due: { date: '2026-12-12', recurring: false } },
			{
				id: 't2',
				content: 'T2',
				...base,
				due: { date: '2026-11-30', time: '19:00', recurring: false }
			},
			{ id: 't3', content: 'T3', ...base, due: { date: '2026-12-01', recurring: true } },
			{ id: 't4', content: 'T4', ...base }
		]);
	});

	it('passes a fixed-timezone (UTC) due through as an instant', async () => {
		await load();
		todoist({
			taskPages: {
				'': page([
					{ ...task('t1', 'A'), due: { date: '2026-12-01T03:00:00Z', is_recurring: false } }
				])
			}
		});

		expect(((await callJson()) as { tasks: unknown[] }).tasks).toEqual([
			{
				id: 't1',
				content: 'A',
				...base,
				due: {
					date: '2026-12-01',
					time: '03:00',
					instant: '2026-12-01T03:00:00Z',
					recurring: false
				}
			}
		]);
	});

	it('keeps the Section a Task sits in', async () => {
		await load();
		todoist({
			sections: [{ id: 's1', name: 'S', section_order: 1 }],
			taskPages: { '': page([task('t1', 'A', 's1')]) }
		});

		expect(((await callJson()) as { tasks: unknown[] }).tasks).toEqual([
			{ id: 't1', content: 'A', depth: 0, sectionId: 's1', parentId: null }
		]);
	});

	describe('display order', () => {
		const ids = async () =>
			((await callJson()) as { tasks: { id: string }[] }).tasks.map((t) => t.id);

		it('puts Tasks outside any Section first, then each Section in section_order', async () => {
			await load();
			todoist({
				sections: [
					{ id: 's2', name: 'Later', section_order: 2 },
					{ id: 's1', name: 'Soon', section_order: 1 }
				],
				taskPages: {
					'': page([task('b', 'B', 's2'), task('a', 'A', 's1'), task('loose', 'Loose')])
				}
			});

			expect(await ids()).toEqual(['loose', 'a', 'b']);
			expect(((await callJson()) as { sections: unknown[] }).sections).toEqual([
				{ id: 's1', name: 'Soon' },
				{ id: 's2', name: 'Later' }
			]);
		});

		it('sorts siblings by order_key, falling back to child_order', async () => {
			await load();
			todoist({
				taskPages: {
					'': page([
						task('k3', 'K3', null, { order_key: 'c' }),
						task('k1', 'K1', null, { order_key: 'a' }),
						task('k2', 'K2', null, { order_key: 'b' }),
						task('o2', 'O2', null, { order_key: null, child_order: 2 }),
						task('o1', 'O1', null, { order_key: null, child_order: 1 })
					])
				}
			});

			// Without order_key on both sides the pair is compared by child_order, so the
			// keyless Tasks (child_order 1, 2) sit among the keyed ones (child_order 0).
			const order = await ids();
			expect(order.indexOf('k1')).toBeLessThan(order.indexOf('k2'));
			expect(order.indexOf('k2')).toBeLessThan(order.indexOf('k3'));
			expect(order.indexOf('o1')).toBeLessThan(order.indexOf('o2'));
		});

		it('orders by child_order when no Task has an order_key', async () => {
			await load();
			todoist({
				taskPages: {
					'': page([
						task('c', 'C', null, { child_order: 3 }),
						task('a', 'A', null, { child_order: 1 }),
						task('b', 'B', null, { child_order: 2 })
					])
				}
			});

			expect(await ids()).toEqual(['a', 'b', 'c']);
		});

		it('puts subtasks directly under their parent, depth-first, at three or more levels', async () => {
			await load();
			todoist({
				taskPages: {
					'': page([
						task('g2', 'Great-grandchild', null, { parent_id: 'g1', child_order: 1 }),
						task('top2', 'Top 2', null, { child_order: 2 }),
						task('c2', 'Child 2', null, { parent_id: 'top1', child_order: 2 }),
						task('g1', 'Grandchild', null, { parent_id: 'c1', child_order: 1 }),
						task('top1', 'Top 1', null, { child_order: 1 }),
						task('c1', 'Child 1', null, { parent_id: 'top1', child_order: 1 })
					])
				}
			});

			const body = (await callJson()) as {
				tasks: { id: string; depth: number; parentId: string | null }[];
			};
			expect(body.tasks.map((t) => [t.id, t.depth, t.parentId])).toEqual([
				['top1', 0, null],
				['c1', 1, 'top1'],
				['g1', 2, 'c1'],
				['g2', 3, 'g1'],
				['c2', 1, 'top1'],
				['top2', 0, null]
			]);
		});

		it('places a subtask under its parent, even when its own section_id differs', async () => {
			await load();
			todoist({
				sections: [{ id: 's1', name: 'S', section_order: 1 }],
				taskPages: {
					'': page([task('p', 'Parent', 's1'), task('c', 'Child', null, { parent_id: 'p' })])
				}
			});

			const body = (await callJson()) as { tasks: { id: string; sectionId: string | null }[] };
			expect(body.tasks.map((t) => [t.id, t.sectionId])).toEqual([
				['p', 's1'],
				['c', 's1']
			]);
		});

		it('keeps a Task whose parent is not in the list, as top level', async () => {
			await load();
			todoist({ taskPages: { '': page([task('o', 'Orphan', null, { parent_id: 'gone' })]) } });

			const body = (await callJson()) as { tasks: { id: string; depth: number }[] };
			expect(body.tasks).toMatchObject([{ id: 'o', depth: 0 }]);
		});

		it('shows a Task in a Section Todoist did not list outside any Section, not dropped', async () => {
			await load();
			todoist({ taskPages: { '': page([task('t', 'T', 'unknown')]) } });

			expect(((await callJson()) as { tasks: unknown[] }).tasks).toMatchObject([
				{ id: 't', sectionId: null }
			]);
		});

		it('returns every Section in section_order, including one with no open Tasks', async () => {
			await load();
			todoist({
				sections: [
					{ id: 's2', name: 'Full', section_order: 2 },
					{ id: 'empty', name: 'Empty', section_order: 1 }
				],
				taskPages: { '': page([task('a', 'A', 's2')]) }
			});

			expect(((await callJson()) as { sections: unknown[] }).sections).toEqual([
				{ id: 'empty', name: 'Empty' },
				{ id: 's2', name: 'Full' }
			]);
		});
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

	it('follows next_cursor through every page of Sections', async () => {
		await load();
		fetchMock.mockImplementation((url) => {
			const u = new URL(url);
			const path = u.pathname.replace('/api/v1', '');
			if (path === '/projects') return Promise.resolve(page([{ id: 'p1', name: 'Dashboard' }]));
			if (path === '/sections') {
				return Promise.resolve(
					u.searchParams.get('cursor') === 'c2'
						? page([{ id: 's2', name: 'Later', section_order: 2 }])
						: page([{ id: 's1', name: 'Soon', section_order: 1 }], 'c2')
				);
			}
			return Promise.resolve(page([task('t1', 'One', 's1'), task('t2', 'Two', 's2')]));
		});

		const body = (await callJson()) as { sections: { name: string }[] };
		expect(body.sections.map((s) => s.name)).toEqual(['Soon', 'Later']);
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

	it('answers 200 project-missing when there is no project named "Dashboard"', async () => {
		await load();
		todoist({ projects: [{ id: 'p1', name: 'Other' }] });

		const res = await call();
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ configured: true, problem: 'project-missing' });
		expect(console.error).toHaveBeenCalled();
	});

	it.each([401, 403])('answers 200 token-rejected when Todoist responds %i', async (status) => {
		await load();
		fetchMock.mockResolvedValue(new Response('nope', { status }));

		const res = await call();
		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ configured: true, problem: 'token-rejected' });
		expect(console.error).toHaveBeenCalled();
	});

	it.each([500, 503, 429])('answers an error status when Todoist responds %i', async (status) => {
		await load();
		fetchMock.mockResolvedValue(new Response('nope', { status }));

		expect((await call()).status).toBe(502);
	});

	it('answers an error status on a network error', async () => {
		await load();
		fetchMock.mockRejectedValue(new TypeError('fetch failed'));

		expect((await call()).status).toBe(502);
	});

	it('caches a problem for 20 s, then heals on a later read', async () => {
		await load();
		fetchMock.mockResolvedValue(new Response('nope', { status: 401 }));
		await call();
		const calls = fetchMock.mock.calls.length;
		await call();
		expect(fetchMock).toHaveBeenCalledTimes(calls);

		todoist({ taskPages: { '': page([task('t1', 'One')]) } });
		vi.advanceTimersByTime(TTL + 1000);
		const body = (await callJson()) as { tasks?: unknown[] };
		expect(body.tasks).toHaveLength(1);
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

describe('POST /api/tasks', () => {
	const addBody = {
		requestId: '0b6f3c1e-8a4d-4f2b-9c7e-1d2a3b4c5d6e',
		content: 'Buy milk',
		priority: 1,
		sectionId: null
	};
	const add = (body: unknown = addBody) =>
		POST({
			request: new Request('http://kiosk/api/tasks', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(body)
			})
		} as Parameters<RequestHandler>[0]);

	it('answers 503 not set up without calling Todoist when there is no token', async () => {
		await load({});

		const res = await add();

		expect(res.status).toBe(503);
		expect(await res.json()).toEqual({ configured: false });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	/** Todoist for an Add: projects, then Sync's item_add, then the added Task by id. */
	function todoistAdd(
		opts: {
			projects?: () => Response;
			section?: (id: string) => Response;
			sync?: () => Response;
			readBack?: () => Response;
			added?: Record<string, unknown>;
		} = {}
	) {
		fetchMock.mockImplementation((url) => {
			const path = new URL(url).pathname.replace('/api/v1', '');
			if (path === '/projects') {
				return Promise.resolve(opts.projects?.() ?? page([{ id: 'p1', name: 'Dashboard' }]));
			}
			const section = /^\/sections\/(.+)$/.exec(path);
			if (section) {
				const id = decodeURIComponent(section[1]);
				return Promise.resolve(
					opts.section?.(id) ??
						Response.json({ id, name: 'Groceries', project_id: 'p1', is_deleted: false })
				);
			}
			if (path === '/sync') {
				return Promise.resolve(
					opts.sync?.() ??
						Response.json({
							sync_status: { [addBody.requestId]: 'ok' },
							temp_id_mapping: { [addBody.requestId]: 'new1' }
						})
				);
			}
			if (path === '/tasks/new1') {
				return Promise.resolve(
					opts.readBack?.() ??
						Response.json({
							id: 'new1',
							content: 'Buy milk',
							section_id: null,
							parent_id: null,
							child_order: 7,
							priority: 1,
							labels: [],
							description: '',
							due: null,
							...opts.added
						})
				);
			}
			if (path === '/sections' || path === '/tasks') return Promise.resolve(page([]));
			return Promise.resolve(new Response('not found', { status: 404 }));
		});
	}
	const syncCall = () => fetchMock.mock.calls.find(([u]) => new URL(u).pathname.endsWith('/sync'))!;

	it('sends one item_add to the Tasks project, keyed by the request id, with the bearer token', async () => {
		await load();
		todoistAdd();

		await add();

		const [url, init] = syncCall();
		expect(url).toBe(`${BASE}/sync`);
		expect(init?.method).toBe('POST');
		expect(init?.headers).toMatchObject({
			Authorization: 'Bearer tok',
			'Content-Type': 'application/json'
		});
		expect(JSON.parse(init!.body as string)).toEqual({
			commands: [
				{
					type: 'item_add',
					uuid: addBody.requestId,
					temp_id: addBody.requestId,
					args: { content: 'Buy milk', project_id: 'p1', priority: 1, section_id: null }
				}
			]
		});
	});

	it('answers 201 with the added Task, read back from Todoist, as a TaskRow', async () => {
		await load();
		todoistAdd({ added: { priority: 4, labels: ['home'], due: { date: '2026-12-28' } } });

		const res = await add();

		expect(res.status).toBe(201);
		expect(await res.json()).toEqual({
			id: 'new1',
			content: 'Buy milk',
			depth: 0,
			sectionId: null,
			parentId: null,
			priority: 4,
			labels: ['home'],
			due: { date: '2026-12-28', recurring: false }
		});
		expect(fetchMock.mock.calls.at(-1)![0]).toBe(`${BASE}/tasks/new1`);
	});

	const projectReads = () =>
		fetchMock.mock.calls.filter(([u]) => new URL(u).pathname.endsWith('/projects')).length;

	it('evicts the Tasks cache on success, so the next read reloads', async () => {
		await load();
		todoistAdd();
		await call();
		await call();
		expect(projectReads()).toBe(1);

		await add();
		const before = projectReads();
		await call();

		expect(projectReads()).toBe(before + 1);
	});

	it('answers an error, and keeps the Tasks cache, when Todoist rejects the item_add', async () => {
		await load();
		todoistAdd({
			sync: () =>
				Response.json({
					sync_status: { [addBody.requestId]: { error: 'Item content is empty' } },
					temp_id_mapping: {}
				})
		});
		await call();

		const res = await add();
		const before = projectReads();
		await call();

		expect(res.ok).toBe(false);
		expect(projectReads()).toBe(before);
	});

	const failure = async (res: Response) => ({
		status: res.status,
		body: (await res.json()) as unknown
	});

	it.each([
		[401, 'token-rejected'],
		[403, 'token-rejected'],
		[429, 'rate-limited'],
		[500, 'upstream-error'],
		[503, 'upstream-error']
	])('answers 502 %s from Sync as %s, with no message', async (status, reason) => {
		await load();
		todoistAdd({
			sync: () => Response.json({ error: 'Invalid token', error_tag: 'X' }, { status })
		});

		expect(await failure(await add())).toEqual({ status: 502, body: { reason } });
	});

	it("answers 502 rejected with only Todoist's error text when Sync refuses the item_add", async () => {
		await load();
		todoistAdd({
			sync: () =>
				Response.json({
					sync_status: {
						[addBody.requestId]: {
							error: 'Date is invalid',
							error_code: 480,
							error_extra: { explanation: 'Unable to parse "due" value', retry_after: 4 },
							http_code: 400
						}
					},
					temp_id_mapping: {}
				})
		});

		expect(await failure(await add())).toEqual({
			status: 502,
			body: { reason: 'rejected', message: 'Date is invalid' }
		});
	});

	it("answers 502 rejected with only Todoist's error text on another 4xx from Sync", async () => {
		await load();
		todoistAdd({
			sync: () =>
				Response.json(
					{
						error: 'Invalid argument value',
						error_code: 20,
						error_tag: 'INVALID_ARGUMENT_VALUE',
						error_extra: { argument: 'commands', expected: 'Input should be a valid list' },
						http_code: 400
					},
					{ status: 400 }
				)
		});

		expect(await failure(await add())).toEqual({
			status: 502,
			body: { reason: 'rejected', message: 'Invalid argument value' }
		});
	});

	it('answers 502 rejected with no message when a 4xx body carries no error text', async () => {
		await load();
		todoistAdd({ sync: () => new Response('<html>Bad Request tok</html>', { status: 400 }) });

		expect(await failure(await add())).toEqual({ status: 502, body: { reason: 'rejected' } });
	});

	it.each([
		['cannot be reached', new TypeError('fetch failed')],
		// What fetch rejects with when todoistFetch's 10 s AbortSignal.timeout fires.
		['times out', new DOMException('The operation was aborted due to timeout', 'TimeoutError')]
	])('answers 502 upstream-unreachable when Todoist %s', async (_name, error) => {
		await load();
		fetchMock.mockRejectedValue(error);

		expect(await failure(await add())).toEqual({
			status: 502,
			body: { reason: 'upstream-unreachable' }
		});
	});

	it('answers 502 upstream-unreachable when only the Sync call times out', async () => {
		await load();
		todoistAdd({
			sync: () => {
				throw new DOMException('The operation was aborted due to timeout', 'TimeoutError');
			}
		});

		expect(await failure(await add())).toEqual({
			status: 502,
			body: { reason: 'upstream-unreachable' }
		});
	});

	it('answers 502 project-missing, without adding, when there is no project named "Dashboard"', async () => {
		await load();
		todoistAdd({ projects: () => page([{ id: 'p9', name: 'Inbox' }]) });

		expect(await failure(await add())).toEqual({
			status: 502,
			body: { reason: 'project-missing' }
		});
		expect(syncCall()).toBeUndefined();
	});

	it('answers 502 project-missing when Sync finds the Tasks project gone', async () => {
		await load();
		todoistAdd({
			sync: () =>
				Response.json({
					sync_status: {
						[addBody.requestId]: {
							error: 'Project not found',
							error_code: 21,
							error_tag: 'PROJECT_NOT_FOUND',
							error_extra: { project_id: 'p1' },
							http_code: 400
						}
					},
					temp_id_mapping: {}
				})
		});

		expect(await failure(await add())).toEqual({
			status: 502,
			body: { reason: 'project-missing' }
		});
	});

	it.each([
		[401, 'token-rejected'],
		[403, 'token-rejected'],
		[429, 'rate-limited'],
		[500, 'upstream-error']
	])('answers 502 %s from the project lookup as %s, without adding', async (status, reason) => {
		await load();
		todoistAdd({ projects: () => Response.json({ error: 'x' }, { status }) });

		expect(await failure(await add())).toEqual({ status: 502, body: { reason } });
		expect(syncCall()).toBeUndefined();
	});

	// Try again resends the same uuid, so Todoist replays the add and the read is retried.
	it.each([
		[401, 'token-rejected'],
		[429, 'rate-limited'],
		[503, 'upstream-error']
	])('answers 502 %s reading the added Task back as %s', async (status, reason) => {
		await load();
		todoistAdd({ readBack: () => Response.json({ error: 'x' }, { status }) });

		expect(await failure(await add())).toEqual({ status: 502, body: { reason } });
	});

	describe('the chosen Section', () => {
		const sectioned = { ...addBody, sectionId: 's-groceries' };
		const sectionReads = () =>
			fetchMock.mock.calls.filter(([u]) => new URL(u).pathname.includes('/sections/'));

		it('is checked with Todoist before the item_add', async () => {
			await load();
			todoistAdd();

			expect((await add(sectioned)).status).toBe(201);
			expect(sectionReads().map(([u]) => u)).toEqual([`${BASE}/sections/s-groceries`]);
			expect(sentArgs().section_id).toBe('s-groceries');
		});

		it('is not checked when the Add has no Section', async () => {
			await load();
			todoistAdd();

			await add();

			expect(sectionReads()).toEqual([]);
		});

		// Todoist would otherwise add the Task with no Section, without saying so.
		it.each([
			[
				'deleted',
				(id: string) => Response.json({ id, project_id: 'p1', is_deleted: true, name: 'Old' })
			],
			[
				'in another project',
				(id: string) =>
					Response.json({ id, project_id: 'p2', is_deleted: false, name: 'Elsewhere' })
			],
			[
				'unknown to Todoist',
				() =>
					Response.json(
						{ error: 'Section not found', error_tag: 'NOT_FOUND', http_code: 404 },
						{ status: 404 }
					)
			]
		])('answers 502 section-missing, without adding, when it is %s', async (_name, section) => {
			await load();
			todoistAdd({ section });

			expect(await failure(await add(sectioned))).toEqual({
				status: 502,
				body: { reason: 'section-missing' }
			});
			expect(syncCall()).toBeUndefined();
		});

		// The Kiosk refetches on section-missing; a cached list would bring the gone Section back.
		it('evicts the Tasks cache on section-missing, so the next read reloads', async () => {
			await load();
			todoistAdd({
				section: (id) => Response.json({ id, project_id: 'p1', is_deleted: true, name: 'Old' })
			});
			await call();

			expect((await failure(await add(sectioned))).body).toEqual({ reason: 'section-missing' });
			const before = projectReads();
			await call();

			expect(projectReads()).toBe(before + 1);
		});

		it('answers 502 section-missing when Sync does not know it', async () => {
			await load();
			todoistAdd({
				sync: () =>
					Response.json({
						sync_status: {
							[addBody.requestId]: {
								error: 'Section not found',
								error_code: 58,
								error_tag: 'SECTION_NOT_FOUND',
								error_extra: { section_id: 's-groceries' },
								http_code: 400
							}
						},
						temp_id_mapping: {}
					})
			});

			expect(await failure(await add(sectioned))).toEqual({
				status: 502,
				body: { reason: 'section-missing' }
			});
		});

		it.each([
			[401, 'token-rejected'],
			[429, 'rate-limited'],
			[500, 'upstream-error']
		])('answers 502 %s from the check as %s, without adding', async (status, reason) => {
			await load();
			todoistAdd({ section: () => Response.json({ error: 'x' }, { status }) });

			expect(await failure(await add(sectioned))).toEqual({ status: 502, body: { reason } });
			expect(syncCall()).toBeUndefined();
		});
	});

	it.each([
		['a blank title', { ...addBody, content: '   ' }],
		['no request id', { ...addBody, requestId: '' }],
		['a priority outside 1–4', { ...addBody, priority: 5 }],
		['a non-string Section', { ...addBody, sectionId: 7 }],
		['a title over 2048 characters', { ...addBody, content: 'x'.repeat(2049) }],
		['a non-object body', 'milk']
	])('answers 400 without calling Todoist for %s', async (_name, body) => {
		await load();
		todoistAdd();

		expect((await add(body)).status).toBe(400);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	const sentArgs = () =>
		(
			JSON.parse(syncCall()[1]!.body as string) as {
				commands: { args: Record<string, unknown> }[];
			}
		).commands[0].args;

	it('passes the due date, priority and Section on to Todoist', async () => {
		await load();
		todoistAdd();

		await add({ ...addBody, dueDate: '2026-12-28', priority: 4, sectionId: 's-groceries' });

		expect(sentArgs()).toEqual({
			content: 'Buy milk',
			project_id: 'p1',
			priority: 4,
			section_id: 's-groceries',
			due: { date: '2026-12-28' }
		});
	});

	it('sends no due when the Add has no due date', async () => {
		await load();
		todoistAdd();

		await add();

		expect(sentArgs()).not.toHaveProperty('due');
	});

	it.each([
		['a due date that is not YYYY-MM-DD', 'next monday'],
		['an impossible due date', '2026-13-45'],
		['a non-string due date', 20261228]
	])('answers 400 without calling Todoist for %s', async (_name, dueDate) => {
		await load();
		todoistAdd();

		expect((await add({ ...addBody, dueDate })).status).toBe(400);
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it('trims the title before sending it', async () => {
		await load();
		todoistAdd();

		await add({ ...addBody, content: '  Buy milk  ' });

		const body = JSON.parse(syncCall()[1]!.body as string) as {
			commands: { args: { content: string } }[];
		};
		expect(body.commands[0].args.content).toBe('Buy milk');
	});
});
