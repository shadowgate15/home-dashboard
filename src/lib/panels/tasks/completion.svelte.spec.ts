import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import type { createCompletion } from './completion.svelte';
import CompletionHarness from './CompletionHarness.svelte';
import type { createAddMutation, createTasksQuery } from './query';
import { taskList, type TaskRow } from './types';

const task = (id: string, extra: Partial<TaskRow> = {}): TaskRow => ({
	id,
	content: id,
	depth: 0,
	sectionId: null,
	parentId: null,
	...extra
});
const recurring = (date: string, time?: string) =>
	task('r', { due: { date, ...(time && { time }), recurring: true } });

type Held = { url: string; answer: (status: number) => void };

describe('completing a Task', () => {
	/** Todoist's open Tasks; a successful completion applies `onCompleted` to them. */
	let server: TaskRow[];
	let onCompleted: (id: string) => void;
	let listFetches: number;
	/** Every completion request sent. */
	let completes: { url: string; init: RequestInit }[];
	/** While true, completions wait in `held` instead of being answered with `status`. */
	let hold: boolean;
	let held: Held[];
	let status: number;
	let answerAdd: (res: Response) => void;

	beforeEach(() => {
		vi.useFakeTimers();
		server = [task('a'), task('b')];
		onCompleted = (id) => (server = server.filter((t) => t.id !== id));
		listFetches = 0;
		completes = [];
		hold = false;
		held = [];
		status = 204;
		vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
			if (!init) {
				listFetches++;
				return Promise.resolve(Response.json({ configured: true, sections: [], tasks: server }));
			}
			if (url === '/api/tasks') return new Promise<Response>((resolve) => (answerAdd = resolve));
			completes.push({ url, init });
			return new Promise<Response>((resolve) => {
				const answer = (code: number) => {
					if (code === 204) onCompleted(url.split('/')[3]);
					resolve(new Response(null, { status: code }));
				};
				if (hold) held.push({ url, answer });
				else answer(status);
			});
		});
	});
	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllGlobals();
	});

	const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);

	async function start() {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		const screen = await render(CompletionHarness, { client });
		await tick(10);
		// typescript-eslint can't see a .svelte file's exports, so name them.
		const { completion, query, add } = screen.component as {
			completion: ReturnType<typeof createCompletion>;
			query: ReturnType<typeof createTasksQuery>;
			add: ReturnType<typeof createAddMutation>;
		};
		const tasks = () => taskList(query.data)!.tasks;
		const find = (id: string) => tasks().find((t) => t.id === id)!;
		return {
			query,
			add,
			unmount: () => screen.unmount(),
			ids: () => tasks().map((t) => t.id),
			tap: (id: string) => completion.tap(find(id)),
			row: (id: string) => completion.row(find(id)),
			refetch: async () => {
				await client.invalidateQueries({ queryKey: ['tasks'] });
				await tick(10);
			}
		};
	}

	/** Answers the oldest held completion of `id`. */
	async function answer(id: string, code: number) {
		const i = held.findIndex((h) => h.url === `/api/tasks/${id}/complete`);
		held.splice(i, 1)[0].answer(code);
		await tick(10);
	}
	/** Fails `id`'s held completion and its one retry. */
	async function fail(id: string) {
		await answer(id, 502);
		await tick(1000);
		await answer(id, 502);
	}

	it('sends one request after 5 s, then the Task leaves', async () => {
		const { tap, row, ids } = await start();

		tap('a');
		await tick(4999);
		expect(row('a').phase).toBe('undoable');
		expect(completes).toHaveLength(0);
		await tick(11);

		expect(completes.map((c) => c.url)).toEqual(['/api/tasks/a/complete']);
		expect(ids()).toEqual(['b']);
	});

	it('refetches after a completion settles during an Add that then fails', async () => {
		server = [recurring('2026-11-29')];
		onCompleted = () => (server = [recurring('2026-12-06')]);
		const { tap, row, add } = await start();
		const before = listFetches;

		tap('r');
		await tick(4990);
		const adding = add.mutateAsync({
			requestId: 'x',
			content: 'Milk',
			priority: 1,
			sectionId: null
		});
		adding.catch(() => {});
		await tick(20);
		expect(completes).toHaveLength(1);
		answerAdd(Response.json({ reason: 'upstream-error' }, { status: 502 }));
		await expect(adding).rejects.toThrow('upstream-error');
		await tick(100);

		expect(listFetches - before).toBe(1);
		expect(row('r').completed).toEqual({ next: { date: '2026-12-06', recurring: true } });
	});

	// Behind the ingress SvelteKit takes its own origin to be https, so its CSRF check answers 403
	// to a POST with a form content type or none at all.
	it('sends the completion as JSON, so the CSRF check lets it through', async () => {
		const { tap } = await start();

		tap('a');
		await tick(5010);

		const { url, init } = completes[0];
		const sent = new Request(new URL(url, location.href), init);
		expect(sent.method).toBe('POST');
		expect(sent.headers.get('content-type')).toBe('application/json');
	});

	it('sends nothing when undone, and can be completed again', async () => {
		const { tap, row } = await start();

		tap('a');
		await tick(4000);
		tap('a');
		expect(row('a')).toEqual({
			phase: undefined,
			pending: false,
			struck: false,
			subtasks: 0,
			completed: undefined
		});
		await tick(10_000);
		expect(completes).toHaveLength(0);

		tap('a');
		await tick(4990);
		expect(completes).toHaveLength(0);
		await tick(20);
		expect(completes).toHaveLength(1);
	});

	it('cannot be undone once sent', async () => {
		server = [recurring('2026-11-29')];
		hold = true;
		const { tap, row } = await start();

		tap('r');
		await tick(5010);
		expect(row('r').phase).toBe('sent');
		tap('r');
		await tick(10_000);

		expect(row('r').phase).toBe('sent');
		expect(completes).toHaveLength(1);
	});

	it('stays undoable through a refetch mid-window', async () => {
		const { tap, row, refetch } = await start();

		tap('a');
		await tick(2000);
		await refetch();

		expect(listFetches).toBe(2);
		expect(row('a')).toMatchObject({ phase: 'undoable', struck: true });
	});

	it('sends nothing when the pending Task vanishes from a refetch', async () => {
		const { tap, ids, refetch } = await start();

		tap('a');
		await tick(2000);
		server = [task('b')];
		await refetch();
		await tick(10_000);

		expect(ids()).toEqual(['b']);
		expect(completes).toHaveLength(0);
	});

	it('sends nothing when unmounted mid-window, leaving no timer', async () => {
		const { tap, unmount } = await start();
		const before = vi.getTimerCount();
		tap('a');
		expect(vi.getTimerCount()).toBe(before + 1);

		await unmount();
		expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
		await tick(10_000);

		expect(completes).toHaveLength(0);
	});

	describe('a Task with subtasks', () => {
		beforeEach(() => {
			server = [
				task('p'),
				task('c1', { depth: 1, parentId: 'p' }),
				task('g1', { depth: 2, parentId: 'c1' }),
				task('c2', { depth: 1, parentId: 'p' }),
				task('o')
			];
		});

		it('strikes its subtasks and counts them, until undone', async () => {
			const { tap, row, ids } = await start();
			const struck = () => ids().filter((id) => row(id).struck);

			tap('p');
			expect(struck()).toEqual(['p', 'c1', 'g1', 'c2']);
			expect(row('p').subtasks).toBe(3);
			expect(row('c1')).toMatchObject({ phase: undefined, subtasks: 0 });

			tap('p');
			expect(struck()).toEqual([]);
		});

		it('leaves with its subtasks, which all come back in place if it fails', async () => {
			hold = true;
			const { tap, ids } = await start();

			tap('p');
			await tick(5010);
			expect(ids()).toEqual(['o']);
			await fail('p');

			expect(ids()).toEqual(['p', 'c1', 'g1', 'c2', 'o']);
		});
	});

	describe('when it fails', () => {
		it('comes back failed after one retry, with no Stale, until tapped again', async () => {
			status = 502;
			const { tap, row, ids, query } = await start();

			tap('a');
			await tick(5010);
			expect(ids()).toEqual(['b']); // still retrying
			await tick(1000);
			expect(completes).toHaveLength(2);
			expect(query.isError).toBe(false);

			await tick(60_000); // polls don't clear it
			expect(row('a')).toMatchObject({ phase: 'failed', struck: false });
			expect(row('b').phase).toBeUndefined();

			status = 204;
			tap('a');
			expect(row('a').phase).toBe('undoable');
			await tick(5010);
			expect(ids()).toEqual(['b']);
		});

		it('is forgotten once the Task leaves the list', async () => {
			status = 502;
			const { tap, row, refetch } = await start();
			tap('a');
			await tick(6010);
			expect(row('a').phase).toBe('failed');

			const all = server;
			server = [task('b')];
			await refetch();
			server = all; // reopened in Todoist
			await refetch();

			expect(row('a').phase).toBeUndefined();
		});
	});

	describe('overlapping completions', () => {
		/** Sends `first`, then `second` a second later, and holds both. */
		async function sendBoth(tap: (id: string) => void, first: string, second: string) {
			hold = true;
			tap(first);
			await tick(1000);
			tap(second);
			await tick(5010);
			expect(held).toHaveLength(2);
		}

		it('refetches once, after the last one settles', async () => {
			const { tap } = await start();
			const before = listFetches;
			await sendBoth(tap, 'a', 'b');

			await answer('a', 204);
			expect(listFetches - before).toBe(0);
			await answer('b', 204);
			expect(listFetches - before).toBe(1);
		});

		it('refetches once when they settle at the same moment', async () => {
			const { tap, ids } = await start();
			const before = listFetches;
			await sendBoth(tap, 'a', 'b');

			held.splice(0).forEach((h) => h.answer(204));
			await tick(10);

			expect(listFetches - before).toBe(1);
			expect(ids()).toEqual([]);
		});

		it('restores only the one that fails, and it can be completed again', async () => {
			const { tap, row, ids } = await start();
			await sendBoth(tap, 'a', 'b');

			await fail('a');
			expect(ids()).toEqual(['a']);
			await answer('b', 204);

			expect(ids()).toEqual(['a']);
			expect(row('a')).toMatchObject({ phase: 'failed', struck: false });
			tap('a');
			expect(row('a').phase).toBe('undoable');
		});

		it('flashes a recurring Task that settled first', async () => {
			server = [recurring('2026-11-29'), task('b')];
			onCompleted = (id) =>
				(server = id === 'r' ? [recurring('2026-12-06'), task('b')] : [recurring('2026-12-06')]);
			const { tap, row } = await start();
			await sendBoth(tap, 'r', 'b');

			await answer('r', 204);
			expect(row('r')).toMatchObject({ phase: undefined, struck: false, completed: {} });
			expect(row('r').completed?.next).toBeUndefined();
			await answer('b', 204);

			expect(row('r').completed?.next?.date).toBe('2026-12-06');
		});
	});

	describe('a recurring Task', () => {
		beforeEach(() => {
			server = [recurring('2026-11-29')];
			onCompleted = () => (server = [recurring('2026-12-06')]);
		});

		it('stays, and flashes its next due for 4 s', async () => {
			const { tap, row, ids } = await start();

			tap('r');
			await tick(5010);
			expect(ids()).toEqual(['r']);
			expect(row('r')).toEqual({
				phase: undefined,
				pending: false,
				struck: false,
				subtasks: 0,
				completed: { next: { date: '2026-12-06', recurring: true } }
			});

			await tick(3900);
			expect(row('r').completed).toBeDefined();
			await tick(100);
			expect(row('r').completed).toBeUndefined();
		});

		it('flashes when only the time moves on the same day', async () => {
			server = [recurring('2026-11-29', '09:00')];
			onCompleted = () => (server = [recurring('2026-11-29', '13:00')]);
			const { tap, row } = await start();

			tap('r');
			await tick(5010);

			expect(row('r').completed?.next?.time).toBe('13:00');
		});

		it('stops showing it as completed when the refetch brings the same due', async () => {
			onCompleted = () => {};
			hold = true; // so the clock moves on before the refetch, as it does over a network
			const { tap, row } = await start();

			tap('r');
			await tick(5010);
			await answer('r', 204);

			expect(listFetches).toBe(2);
			expect(row('r')).toEqual({
				phase: undefined,
				pending: false,
				struck: false,
				subtasks: 0,
				completed: undefined
			});
		});

		it('clears the flash timer on unmount', async () => {
			const { tap, row, unmount } = await start();
			const before = vi.getTimerCount();
			tap('r');
			await tick(5010);
			expect(row('r').completed?.next).toBeDefined();

			const flashing = vi.getTimerCount();
			await unmount();
			expect(vi.getTimerCount()).toBeLessThan(flashing);
			expect(vi.getTimerCount()).toBeLessThanOrEqual(before);
		});
	});
});
