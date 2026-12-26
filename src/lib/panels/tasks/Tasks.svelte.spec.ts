import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import '../../../routes/layout.css';
import TasksHarness from './TasksHarness.svelte';

let fetchMock: Mock<(url: string, init?: RequestInit) => Promise<Response>>;

beforeEach(() => {
	fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>();
	vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

function renderPanel(response: Promise<Response>, props: Record<string, unknown> = {}) {
	fetchMock.mockReturnValue(response);
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return { client, screen: render(TasksHarness, { client, ...props }) };
}

// Sunday 2026-11-29, 15:00 in UTC; the Panel is pinned to en-US and UTC.
const PIN = { now: new Date('2026-11-29T15:00:00Z'), locale: 'en-US', timeZone: 'UTC' };

const one = (extra: Record<string, unknown>) =>
	Promise.resolve(
		Response.json({
			configured: true,
			sections: [],
			tasks: [{ id: 'a', content: 'Water plants', ...extra }]
		})
	);
const due = (date: string, time?: string, recurring = false) => ({
	due: { date, ...(time && { time }), recurring }
});

const tasksBody = (n: number) => ({
	configured: true,
	sections: [],
	tasks: Array.from({ length: n }, (_, i) => ({
		id: `t${i}`,
		content: `Task number ${i}`,
		depth: 0,
		sectionId: null,
		parentId: null
	}))
});

describe('Tasks Panel', () => {
	it('is a quiet surface with no text while loading', async () => {
		const { screen } = renderPanel(new Promise(() => {}));

		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/tasks'));
		expect((await screen).container.textContent?.trim()).toBe('');
	});

	it('shows a muted "Tasks not set up" line, with no Stale icon, when not configured', async () => {
		const { screen } = renderPanel(Promise.resolve(Response.json({ configured: false })));

		await expect.element(page.getByText('Tasks not set up', { exact: true })).toBeVisible();
		expect((await screen).container.querySelector('svg')).toBeNull();
	});

	it('lists the content of each Task', async () => {
		renderPanel(Promise.resolve(Response.json(tasksBody(3))));

		await expect.element(page.getByText('Task number 0')).toBeVisible();
		await expect.element(page.getByText('Task number 1')).toBeVisible();
		await expect.element(page.getByText('Task number 2')).toBeVisible();
	});

	it('wraps a long Task onto several lines instead of overflowing', async () => {
		const long = 'word '.repeat(60).trim();
		renderPanel(
			Promise.resolve(
				Response.json({
					configured: true,
					sections: [],
					tasks: [{ id: 'a', content: long, depth: 0, sectionId: null, parentId: null }]
				})
			)
		);

		await expect.element(page.getByRole('listitem')).toBeVisible();
		const row = page.getByRole('listitem').element() as HTMLElement;
		await vi.waitFor(() => expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth));
		expect(row.getBoundingClientRect().height).toBeGreaterThan(60);
	});

	it('polls every 30 s under the tasks query key, and on reconnect', async () => {
		const { client } = renderPanel(Promise.resolve(Response.json({ configured: false })));

		await vi.waitFor(() =>
			expect(client.getQueryCache().find({ queryKey: ['tasks'] })).toBeDefined()
		);
		const options = client.getQueryCache().find({ queryKey: ['tasks'] })!.observers[0].options;
		expect(options.refetchInterval).toBe(30 * 1000);
		expect(options.refetchOnReconnect).toBe(true);
	});

	it('scrolls a long list inside the Panel', async () => {
		const { screen } = renderPanel(Promise.resolve(Response.json(tasksBody(60))));

		await expect.element(page.getByText('Task number 0')).toBeVisible();
		const scroller = (await screen).container.querySelector('[data-scroll]') as HTMLElement;
		expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
		expect(getComputedStyle(scroller).overflowY).toMatch(/auto|scroll/);
		expect(document.documentElement.scrollHeight).toBeLessThanOrEqual(window.innerHeight);
	});

	describe('sections and subtasks', () => {
		const row = (id: string, depth: number, sectionId: string | null) => ({
			id,
			content: `Row ${id}`,
			depth,
			sectionId,
			parentId: null
		});
		const body = {
			configured: true,
			sections: [
				{ id: 's1', name: 'Kitchen' },
				{ id: 's2', name: 'Garage' }
			],
			tasks: [
				row('loose', 0, null),
				row('a', 0, 's1'),
				row('a1', 1, 's1'),
				row('a2', 2, 's1'),
				row('b', 0, 's2')
			]
		};

		it('renders a header per Section, none for Tasks outside any Section', async () => {
			const { screen } = renderPanel(Promise.resolve(Response.json(body)));

			await expect.element(page.getByText('Kitchen')).toBeVisible();
			await expect.element(page.getByText('Garage')).toBeVisible();
			expect((await screen).container.querySelectorAll('[data-section-header]').length).toBe(2);
			const text = (await screen).container.textContent;
			expect(text.indexOf('Row loose')).toBeLessThan(text.indexOf('Kitchen'));
			expect(text.indexOf('Row a2')).toBeLessThan(text.indexOf('Garage'));
		});

		it('draws no header for a Section with no open Tasks', async () => {
			const { screen } = renderPanel(
				Promise.resolve(
					Response.json({
						...body,
						sections: [
							{ id: 's0', name: 'Groceries' },
							...body.sections,
							{ id: 's3', name: 'Attic' }
						]
					})
				)
			);

			await expect.element(page.getByText('Kitchen')).toBeVisible();
			const container = (await screen).container;
			expect(container.querySelectorAll('[data-section-header]').length).toBe(2);
			expect(container.textContent).not.toContain('Groceries');
			expect(container.textContent).not.toContain('Attic');
		});

		it('shows All done, with no header, when every Section is empty', async () => {
			const { screen } = renderPanel(Promise.resolve(Response.json({ ...body, tasks: [] })));

			await expect.element(page.getByText('All done', { exact: true })).toBeVisible();
			expect((await screen).container.textContent).not.toContain('Kitchen');
		});

		it('styles headers sticky, uppercase and muted', async () => {
			renderPanel(Promise.resolve(Response.json(body)));

			await expect.element(page.getByText('Kitchen')).toBeVisible();
			const header = page.getByText('Kitchen').element() as HTMLElement;
			const style = getComputedStyle(header);
			expect(style.position).toBe('sticky');
			expect(style.textTransform).toBe('uppercase');
		});

		it('indents subtasks about 1.25rem per level', async () => {
			renderPanel(Promise.resolve(Response.json(body)));

			await expect.element(page.getByText('Row a2')).toBeVisible();
			const left = (id: string) =>
				(page.getByText(`Row ${id}`).element().closest('li') as HTMLElement).getBoundingClientRect()
					.left;
			const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
			const base = left('a');
			expect(left('a1') - base).toBeCloseTo(1.25 * rem, 0);
			expect(left('a2') - base).toBeCloseTo(2.5 * rem, 0);
		});
	});

	describe.each([
		['token-rejected', 'Todoist token rejected'],
		['project-missing', 'Tasks project not found']
	])('problem %s', (problem, message) => {
		it('shows a muted message with no Stale icon', async () => {
			const { screen } = renderPanel(Promise.resolve(Response.json({ configured: true, problem })));

			await expect.element(page.getByText(message, { exact: true })).toBeVisible();
			const c = (await screen).container;
			expect(c.querySelector('[data-testid=stale-indicator]')).toBeNull();
			expect(c.querySelector('svg')).toBeNull();
		});

		it('replaces an earlier list', async () => {
			fetchMock.mockResolvedValueOnce(Response.json(tasksBody(2)));
			const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
			const screen = render(TasksHarness, { client });
			await expect.element(page.getByText('Task number 0')).toBeVisible();

			fetchMock.mockResolvedValue(Response.json({ configured: true, problem }));
			await client.invalidateQueries({ queryKey: ['tasks'] });

			await expect.element(page.getByText(message, { exact: true })).toBeVisible();
			const c = (await screen).container;
			expect(c.textContent).not.toContain('Task number 0');
			expect(c.querySelector('[data-testid=stale-indicator]')).toBeNull();
		});
	});

	it('turns Stale, keeping the last good list, when a later fetch fails', async () => {
		fetchMock.mockResolvedValueOnce(Response.json(tasksBody(2)));
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		const screen = render(TasksHarness, { client });
		await expect.element(page.getByText('Task number 0')).toBeVisible();

		fetchMock.mockResolvedValue(new Response('x', { status: 502 }));
		await client.invalidateQueries({ queryKey: ['tasks'] });

		await expect.element(page.getByTestId('stale-indicator')).toBeVisible();
		await expect.element(page.getByText('Task number 0')).toBeVisible();
		const c = (await screen).container;
		const scroller = c.querySelector('[data-scroll]') as HTMLElement;
		expect(scroller.contains(c.querySelector('[data-testid=stale-indicator]'))).toBe(false);
	});

	it('shows a muted "All done" above a check glyph when there are no open Tasks', async () => {
		const { screen } = renderPanel(Promise.resolve(Response.json(tasksBody(0))));

		await expect.element(page.getByText('All done', { exact: true })).toBeVisible();
		const c = (await screen).container;
		expect(c.querySelector('svg')).not.toBeNull();
		expect(c.querySelector('[data-testid=stale-indicator]')).toBeNull();
	});

	it('shows All done plus the Stale indicator when an empty list later fails to refresh', async () => {
		fetchMock.mockResolvedValueOnce(Response.json(tasksBody(0)));
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		void render(TasksHarness, { client });
		await expect.element(page.getByText('All done', { exact: true })).toBeVisible();

		fetchMock.mockResolvedValue(new Response('x', { status: 502 }));
		await client.invalidateQueries({ queryKey: ['tasks'] });

		await expect.element(page.getByTestId('stale-indicator')).toBeVisible();
		await expect.element(page.getByText('All done', { exact: true })).toBeVisible();
	});

	describe('Task row details', () => {
		it('shows the description on one truncated, muted line', async () => {
			const long = 'very long description '.repeat(40);
			renderPanel(one({ description: long }), PIN);

			await expect.element(page.getByText(/^very long description/)).toBeVisible();
			const el = page.getByText(/^very long description/).element() as HTMLElement;
			await vi.waitFor(() => expect(el.scrollWidth).toBeGreaterThan(el.clientWidth));
			const style = getComputedStyle(el);
			expect(style.textOverflow).toBe('ellipsis');
			expect(style.whiteSpace).toBe('nowrap');
			expect(el.getBoundingClientRect().height).toBeLessThan(40);
			expect(el.className).toContain('text-muted');
		});

		it.each([
			['2026-11-29', '19:00', 'Today 7 PM'],
			['2026-11-29', '19:30', 'Today 7:30 PM'],
			['2026-11-30', undefined, 'Tomorrow'],
			['2026-11-28', undefined, 'Yesterday'],
			['2026-12-01', undefined, 'Tue'],
			['2026-12-05', undefined, 'Sat'],
			['2026-12-06', undefined, 'Dec 6'],
			['2026-12-12', undefined, 'Dec 12'],
			['2026-11-20', undefined, 'Nov 20']
		])('labels a due of %s %s as "%s"', async (date, time, label) => {
			renderPanel(one(due(date, time)), PIN);

			await expect.element(page.getByText(label, { exact: true })).toBeVisible();
		});

		// Noon on Mon 2026-11-30 in Chicago (UTC−6).
		const CHICAGO = {
			now: new Date('2026-11-30T18:00:00Z'),
			locale: 'en-US',
			timeZone: 'America/Chicago'
		};
		const instant = (iso: string) => ({
			due: { date: iso.slice(0, 10), time: iso.slice(11, 16), instant: iso, recurring: false }
		});

		it('places a fixed-timezone due in the Kiosk time zone', async () => {
			renderPanel(one(instant('2026-12-01T03:00:00Z')), CHICAGO);

			await expect.element(page.getByText('Today 9 PM', { exact: true })).toBeVisible();
		});

		it('judges a fixed-timezone due overdue by its local date', async () => {
			renderPanel(one(instant('2026-11-30T03:00:00Z')), CHICAGO);

			await expect.element(page.getByText('Yesterday 9 PM', { exact: true })).toBeVisible();
			expect(page.getByText('Yesterday 9 PM').element().parentElement!.className).toMatch(
				/text-danger/
			);
		});

		it('colours an overdue due as danger and any other as accent', async () => {
			renderPanel(
				Promise.resolve(
					Response.json({
						configured: true,
						sections: [],
						tasks: [
							{ id: 'a', content: 'A', ...due('2026-11-28') },
							{ id: 'b', content: 'B', ...due('2026-11-29') }
						]
					})
				),
				PIN
			);

			await expect.element(page.getByText('Yesterday')).toBeVisible();
			const colour = (text: string) => page.getByText(text).element().parentElement!.className;
			expect(colour('Yesterday')).toMatch(/text-danger/);
			expect(colour('Today')).toMatch(/text-accent/);
		});

		it('precedes the due with ↻ only on a recurring Task', async () => {
			renderPanel(
				Promise.resolve(
					Response.json({
						configured: true,
						sections: [],
						tasks: [
							{ id: 'a', content: 'A', ...due('2026-11-30', undefined, true) },
							{ id: 'b', content: 'B', ...due('2026-12-12') }
						]
					})
				),
				PIN
			);

			await expect.element(page.getByText('Tomorrow')).toBeVisible();
			const rows = page.getByRole('listitem');
			expect(rows.nth(0).element().textContent).toContain('↻');
			expect(rows.nth(1).element().textContent).not.toContain('↻');
		});

		it('shows each label as muted #label text', async () => {
			renderPanel(one({ labels: ['home', 'urgent'] }), PIN);

			await expect.element(page.getByText('#home')).toHaveClass(/text-muted/);
			await expect.element(page.getByText('#urgent')).toHaveClass(/text-muted/);
		});

		it.each([
			[4, '--color-p1'],
			[3, '--color-p2'],
			[2, '--color-p3'],
			[1, '--color-muted'],
			[undefined, '--color-muted']
		])('rings the circle for API priority %s with %s', async (priority, token) => {
			renderPanel(one(priority ? { priority } : {}), PIN);

			await expect.element(page.getByText('Water plants')).toBeVisible();
			const ring = document.querySelector('[data-priority-ring]') as HTMLElement;
			const probe = document.createElement('i');
			probe.style.color = `var(${token})`;
			document.body.append(probe);
			const expected = getComputedStyle(probe).color;
			probe.remove();
			expect(expected).not.toBe('');
			expect(getComputedStyle(ring).borderTopColor).toBe(expected);
		});

		it('defines distinct p1–p3 tokens for Night mode to redefine', () => {
			const root = getComputedStyle(document.documentElement);
			const values = ['--color-p1', '--color-p2', '--color-p3'].map((t) =>
				root.getPropertyValue(t).trim()
			);
			expect(values.every(Boolean)).toBe(true);
			expect(new Set(values).size).toBe(3);
		});
	});
});

describe('completing a Task', () => {
	type Row = { id: string; content: string; [key: string]: unknown };
	let server: Row[];
	let completeStatus: number;
	const completes = () => fetchMock.mock.calls.filter(([, init]) => init?.method === 'POST');
	const lists = () => fetchMock.mock.calls.filter(([url, init]) => url === '/api/tasks' && !init);

	beforeEach(() => {
		completeStatus = 204;
		server = [
			{ id: 'a', content: 'Alpha' },
			{ id: 'b', content: 'Bravo' }
		];
		fetchMock.mockImplementation((url: string, init?: RequestInit) => {
			if (init?.method === 'POST') {
				if (completeStatus === 204)
					server = server.filter((r) => `/api/tasks/${r.id}/complete` !== url);
				return Promise.resolve(new Response(null, { status: completeStatus }));
			}
			return Promise.resolve(Response.json({ configured: true, sections: [], tasks: server }));
		});
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	async function mount(props: Record<string, unknown> = {}) {
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		const screen = render(TasksHarness, { client, ...props });
		await expect.element(page.getByRole('button', { name: 'Complete' }).first()).toBeVisible();
		vi.useFakeTimers();
		const { container, unmount } = await screen;
		return { client, container, unmount };
	}
	const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
	const circle = (name: string) =>
		page.getByRole('button', { name }).first().element() as HTMLElement;
	const row = (container: HTMLElement, text: string) =>
		[...container.querySelectorAll('li')].find((li) => li.textContent?.includes(text))!;

	it('makes the circle a button of at least 44×44 named Complete', async () => {
		await mount();

		const box = circle('Complete').getBoundingClientRect();
		expect(box.width).toBeGreaterThanOrEqual(44);
		expect(box.height).toBeGreaterThanOrEqual(44);
	});

	it('strikes the row on tap and sends nothing; tapping again restores it, still sending nothing', async () => {
		const { container } = await mount();

		circle('Complete').click();
		await tick(10);
		expect(row(container, 'Alpha').querySelector('.line-through')).not.toBeNull();
		expect(row(container, 'Alpha').textContent).toContain('Tap ✓ to undo');
		expect(row(container, 'Alpha').querySelector('.drain')).not.toBeNull();

		circle('Undo').click();
		await tick(10);
		expect(row(container, 'Alpha').querySelector('.line-through')).toBeNull();
		await tick(10_000);
		expect(completes()).toHaveLength(0);
	});

	it('sends exactly one request after 5 s and removes the Task', async () => {
		const { container } = await mount();

		circle('Complete').click();
		await tick(4999);
		expect(completes()).toHaveLength(0);
		await tick(1);
		await tick(50);

		expect(completes()).toHaveLength(1);
		expect(completes()[0][0]).toBe('/api/tasks/a/complete');
		expect(container.textContent).not.toContain('Alpha');
		expect(container.textContent).toContain('Bravo');
	});

	it('keeps the row struck through a refetch mid-window', async () => {
		const { client, container } = await mount();

		circle('Complete').click();
		await tick(2000);
		await client.invalidateQueries({ queryKey: ['tasks'] });
		await tick(50);

		expect(lists().length).toBeGreaterThan(1);
		expect(row(container, 'Alpha').querySelector('.line-through')).not.toBeNull();
	});

	it('sends nothing when the pending Task vanishes from a refetch', async () => {
		const { client, container } = await mount();

		circle('Complete').click();
		await tick(2000);
		server = [{ id: 'b', content: 'Bravo' }];
		await client.invalidateQueries({ queryKey: ['tasks'] });
		await tick(50);
		await tick(10_000);

		expect(container.textContent).not.toContain('Alpha');
		expect(completes()).toHaveLength(0);
	});

	it('refetches once, after the last of several overlapping completions settles', async () => {
		await mount();
		const gates: (() => void)[] = [];
		fetchMock.mockImplementation((url: string, init?: RequestInit) => {
			if (init?.method !== 'POST') {
				return Promise.resolve(Response.json({ configured: true, sections: [], tasks: server }));
			}
			return new Promise((resolve) =>
				gates.push(() => {
					server = server.filter((r) => `/api/tasks/${r.id}/complete` !== url);
					resolve(new Response(null, { status: 204 }));
				})
			);
		});
		const before = lists().length;

		circle('Complete').click();
		await tick(1000);
		circle('Complete').click(); // Alpha is now Undo, so this is Bravo
		await tick(5000);
		expect(gates).toHaveLength(2);

		gates[0]();
		await tick(100);
		expect(lists().length - before).toBe(0);
		gates[1]();
		await tick(100);

		expect(lists().length - before).toBe(1);
	});

	/** Holds every POST until the test answers it; answer(url, status) releases the oldest for url. */
	function gatePosts(
		onSuccess: (url: string) => void = (url) => {
			server = server.filter((r) => `/api/tasks/${r.id}/complete` !== url);
		}
	) {
		const held: { url: string; resolve: (status: number) => void }[] = [];
		fetchMock.mockImplementation((url: string, init?: RequestInit) => {
			if (init?.method !== 'POST') {
				return Promise.resolve(Response.json({ configured: true, sections: [], tasks: server }));
			}
			return new Promise((resolve) =>
				held.push({
					url,
					resolve: (status) => {
						if (status === 204) onSuccess(url);
						resolve(new Response(null, { status }));
					}
				})
			);
		});
		return {
			count: (id: string) => held.filter((h) => h.url === `/api/tasks/${id}/complete`).length,
			answer: (id: string, status: number) => {
				const i = held.findIndex((h) => h.url === `/api/tasks/${id}/complete`);
				held.splice(i, 1)[0].resolve(status);
			}
		};
	}

	it('restores the first of two overlapping completions, unstruck and tappable, when it fails', async () => {
		const { container } = await mount();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const posts = gatePosts();

		circle('Complete').click(); // Alpha
		await tick(1000);
		circle('Complete').click(); // Bravo
		await tick(5000);
		posts.answer('a', 502);
		await tick(5000); // retry delay
		expect(posts.count('a')).toBe(1);
		posts.answer('a', 502);
		await tick(100);
		posts.answer('b', 204);
		await tick(100);

		expect(container.textContent).toContain('Alpha');
		expect(container.textContent).not.toContain('Bravo');
		expect(row(container, 'Alpha').querySelector('.line-through')).toBeNull();
		expect(circle('Complete').hasAttribute('disabled')).toBe(false);
	});

	it('does not bring back another in-flight completion when one fails', async () => {
		const { container } = await mount();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const posts = gatePosts();

		circle('Complete').click(); // Alpha
		await tick(1000);
		circle('Complete').click(); // Bravo
		await tick(5000);
		expect(container.textContent).not.toContain('Bravo');
		posts.answer('a', 502);
		await tick(5000); // retry delay
		expect(posts.count('a')).toBe(1);
		posts.answer('a', 502);
		await tick(100);

		expect(container.textContent).toContain('Alpha');
		expect(container.textContent).not.toContain('Bravo');
	});

	it('restores the row with no Stale when completing fails twice', async () => {
		completeStatus = 502;
		const { container } = await mount();
		vi.spyOn(console, 'error').mockImplementation(() => {});

		circle('Complete').click();
		await tick(5000);
		await tick(5000); // retry delay

		expect(completes()).toHaveLength(2);
		expect(container.textContent).toContain('Alpha');
		expect(row(container, 'Alpha').querySelector('.line-through')).toBeNull();
		expect(container.querySelector('[data-testid=stale-indicator]')).toBeNull();
	});

	it('still completes while the Panel is Stale', async () => {
		const { client } = await mount();
		fetchMock.mockImplementation((url: string, init?: RequestInit) =>
			init?.method === 'POST'
				? Promise.resolve(new Response(null, { status: 204 }))
				: Promise.resolve(new Response('x', { status: 502 }))
		);
		await client.invalidateQueries({ queryKey: ['tasks'] });
		await tick(50);

		circle('Complete').click();
		await tick(5000);
		await tick(50);

		expect(completes()).toHaveLength(1);
	});

	it('keeps the last Task visible through its window, then shows All done', async () => {
		server = [{ id: 'a', content: 'Alpha' }];
		const { container } = await mount();

		circle('Complete').click();
		await tick(4000);
		expect(container.textContent).toContain('Alpha');
		expect(container.textContent).not.toContain('All done');
		await tick(1000);
		await tick(50);

		expect(container.textContent).toContain('All done');
	});

	it('sends nothing when unmounted mid-window', async () => {
		const { unmount } = await mount();
		circle('Complete').click();
		await tick(2000);

		await unmount();
		await tick(10_000);

		expect(completes()).toHaveLength(0);
	});

	describe('parent Tasks', () => {
		const family: Row[] = [
			{ id: 'p', content: 'Parent job', depth: 0, parentId: null },
			{ id: 'c1', content: 'Child one', depth: 1, parentId: 'p' },
			{ id: 'g1', content: 'Grandchild', depth: 2, parentId: 'c1' },
			{ id: 'c2', content: 'Child two', depth: 1, parentId: 'p' },
			{ id: 'o', content: 'Other job', depth: 0, parentId: null }
		];
		beforeEach(() => {
			server = family;
			fetchMock.mockImplementation((url: string, init?: RequestInit) => {
				if (init?.method === 'POST') {
					server = server.filter((r) => !['p', 'c1', 'g1', 'c2'].includes(r.id));
					return Promise.resolve(new Response(null, { status: 204 }));
				}
				return Promise.resolve(Response.json({ configured: true, sections: [], tasks: server }));
			});
		});
		const struck = (container: HTMLElement, text: string) =>
			row(container, text).querySelector('.line-through') !== null;

		it('strikes the whole subtree and says how many subtasks it also completes', async () => {
			const { container } = await mount();
			(page.getByRole('button', { name: 'Complete' }).first().element() as HTMLElement).click();
			await tick(10);

			for (const t of ['Parent job', 'Child one', 'Grandchild', 'Child two'])
				expect(struck(container, t)).toBe(true);
			expect(struck(container, 'Other job')).toBe(false);
			expect(row(container, 'Parent job').textContent).toContain(
				'Tap ✓ to undo · also completes 3 subtasks'
			);
		});

		it('unstrikes the subtree on undo', async () => {
			const { container } = await mount();
			circle('Complete').click();
			await tick(10);
			circle('Undo').click();
			await tick(10);

			expect(struck(container, 'Grandchild')).toBe(false);
		});

		it('removes the parent and all its subtasks when the window ends', async () => {
			const { container } = await mount();
			circle('Complete').click();
			await tick(5000);
			await tick(50);

			expect(completes()).toHaveLength(1);
			for (const t of ['Parent job', 'Child one', 'Grandchild', 'Child two'])
				expect(container.textContent).not.toContain(t);
			expect(container.textContent).toContain('Other job');
		});
	});

	describe('recurring Tasks', () => {
		const recurring = (date: string): Row => ({
			id: 'r',
			content: 'Water plants',
			depth: 0,
			parentId: null,
			due: { date, recurring: true }
		});
		beforeEach(() => {
			server = [recurring('2026-11-29')];
			fetchMock.mockImplementation((url: string, init?: RequestInit) => {
				if (init?.method === 'POST') {
					server = [recurring('2026-12-06')];
					return Promise.resolve(new Response(null, { status: 204 }));
				}
				return Promise.resolve(Response.json({ configured: true, sections: [], tasks: server }));
			});
		});

		it('stays after completion, flashes "✓ Done · next …", then shows its new due label', async () => {
			const { container } = await mount(PIN);
			circle('Complete').click();
			await tick(5000);
			await tick(50);

			expect(completes()).toHaveLength(1);
			expect(container.textContent).toContain('Water plants');
			expect(container.textContent).toContain('✓ Done · next Dec 6');
			expect(row(container, 'Water plants').querySelector('.line-through')).toBeNull();

			await tick(4000);
			expect(container.textContent).not.toContain('Done');
			expect(container.textContent).toContain('Dec 6');
		});

		it('flashes a recurring Task completed first of two overlapping completions', async () => {
			server = [recurring('2026-11-29'), { id: 'b', content: 'Bravo', depth: 0, parentId: null }];
			const { container } = await mount(PIN);
			const posts = gatePosts((url) => {
				server = url.includes('/r/')
					? server.map((t) => (t.id === 'r' ? recurring('2026-12-06') : t))
					: server.filter((t) => t.id !== 'b');
			});

			circle('Complete').click(); // Water plants
			await tick(1000);
			circle('Complete').click(); // Bravo
			await tick(5000);
			posts.answer('r', 204);
			await tick(100);
			posts.answer('b', 204);
			await tick(100);

			expect(container.textContent).toContain('✓ Done · next Dec 6');
			expect(row(container, 'Water plants').querySelector('.line-through')).toBeNull();
		});

		it('flashes when only the time moves on the same day', async () => {
			const at = (time: string): Row => ({
				...recurring('2026-11-29'),
				due: { date: '2026-11-29', time, recurring: true }
			});
			server = [at('09:00')];
			fetchMock.mockImplementation((url: string, init?: RequestInit) => {
				if (init?.method === 'POST') {
					server = [at('13:00')];
					return Promise.resolve(new Response(null, { status: 204 }));
				}
				return Promise.resolve(Response.json({ configured: true, sections: [], tasks: server }));
			});
			const { container } = await mount(PIN);
			circle('Complete').click();
			await tick(5000);
			await tick(50);

			expect(container.textContent).toContain('✓ Done · next Today 1 PM');
		});

		it('never shows All done for a recurring last Task', async () => {
			const { container } = await mount(PIN);
			circle('Complete').click();
			for (const ms of [2500, 2500, 50, 2000, 2000]) {
				await tick(ms);
				expect(container.textContent).not.toContain('All done');
			}
		});

		it('clears the flash timer on unmount', async () => {
			const { container, unmount } = await mount(PIN);
			circle('Complete').click();
			await tick(5050);
			expect(container.textContent).toContain('✓ Done');

			const before = vi.getTimerCount();
			await unmount();
			expect(vi.getTimerCount()).toBeLessThan(before);
		});
	});
});
