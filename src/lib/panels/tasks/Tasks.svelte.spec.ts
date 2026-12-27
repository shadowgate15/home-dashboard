import { page, userEvent } from 'vitest/browser';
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
		expect(scroller.querySelector('li')!.getBoundingClientRect().top).toBeGreaterThanOrEqual(
			c.querySelector('[data-testid=stale-indicator]')!.getBoundingClientRect().bottom
		);
	});

	it('is Unavailable when the first fetch fails, then shows the list once a fetch succeeds', async () => {
		const { client, screen } = renderPanel(Promise.resolve(new Response('x', { status: 502 })));
		const addButton = page.getByRole('button', { name: 'Add Task', exact: true });

		await expect.element(page.getByTestId('stale-indicator')).toBeVisible();
		expect((await screen).container.textContent.trim()).toBe('');
		await expect.element(addButton).not.toBeInTheDocument();

		// The indicator stays up while the next fetch is in flight.
		let respond!: (res: Response) => void;
		fetchMock.mockReturnValue(new Promise((resolve) => (respond = resolve)));
		const refetched = client.invalidateQueries({ queryKey: ['tasks'] });
		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
		await new Promise((resolve) => setTimeout(resolve, 50));
		await expect.element(page.getByTestId('stale-indicator')).toBeVisible();

		respond(Response.json(tasksBody(2)));
		await refetched;

		await expect.element(page.getByText('Task number 0')).toBeVisible();
		await expect.element(addButton).toBeVisible();
		await expect.element(page.getByTestId('stale-indicator')).not.toBeInTheDocument();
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

	// Behind the ingress SvelteKit takes its own origin to be https, so its CSRF check answers 403
	// to a POST with a form content type or none at all.
	it('sends the completion as JSON, so the CSRF check lets it through', async () => {
		await mount();

		circle('Complete').click();
		await tick(5000);

		const [url, init] = completes()[0];
		const sent = new Request(new URL(url, location.href), init);
		expect(sent.headers.get('content-type')).toBe('application/json');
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

	it('says a failed completion failed until the Task is tapped again', async () => {
		completeStatus = 502;
		const { container } = await mount();
		vi.spyOn(console, 'error').mockImplementation(() => {});

		circle('Complete').click();
		await tick(5000);
		expect(container.textContent).not.toContain("Couldn't complete"); // still retrying
		await tick(5000); // retry delay
		await tick(60_000); // refetches don't clear it

		expect(row(container, 'Alpha').querySelector('[role=alert]')?.textContent).toBe(
			"Couldn't complete"
		);
		expect(row(container, 'Bravo').querySelector('[role=alert]')).toBeNull();

		completeStatus = 204;
		circle('Complete').click();
		await tick(10);
		expect(container.querySelector('[role=alert]')).toBeNull();
		await tick(5000);
		await tick(50);
		expect(container.textContent).not.toContain('Alpha');
	});

	it('forgets a failed completion once the Task leaves the list', async () => {
		completeStatus = 502;
		const { client, container } = await mount();
		vi.spyOn(console, 'error').mockImplementation(() => {});
		circle('Complete').click();
		await tick(5000);
		await tick(5000); // retry delay
		expect(container.querySelector('[role=alert]')).not.toBeNull();

		const all = server;
		server = [{ id: 'b', content: 'Bravo' }];
		await client.invalidateQueries({ queryKey: ['tasks'] });
		await tick(50);
		server = all; // reopened in Todoist
		await client.invalidateQueries({ queryKey: ['tasks'] });
		await tick(50);

		expect(container.textContent).toContain('Alpha');
		expect(container.querySelector('[role=alert]')).toBeNull();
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

describe('adding a Task', () => {
	const addButton = () => page.getByRole('button', { name: 'Add Task', exact: true });

	describe.each([
		['the list', Response.json(tasksBody(2)), 'Task number 0'],
		['All done', Response.json(tasksBody(0)), 'All done']
	])('in %s', (_state, body, shown) => {
		it('shows a full-width "+ Add Task" button at least 44pt tall, pinned below the list', async () => {
			const { screen } = renderPanel(Promise.resolve(body.clone()));

			await expect.element(page.getByText(shown, { exact: true })).toBeVisible();
			await expect.element(addButton()).toBeVisible();
			const box = addButton().element().getBoundingClientRect();
			const panel = (await screen).container.firstElementChild!.getBoundingClientRect();
			expect(box.height).toBeGreaterThanOrEqual(44);
			expect(box.width).toBeGreaterThan(panel.width * 0.85);
			expect(panel.bottom - box.bottom).toBeLessThan(30);
		});
	});

	it('keeps the button pinned below a long list that scrolls', async () => {
		const { screen } = renderPanel(Promise.resolve(Response.json(tasksBody(60))));

		await expect.element(addButton()).toBeVisible();
		const scroller = (await screen).container.querySelector('[data-scroll]') as HTMLElement;
		expect(scroller.contains(addButton().element())).toBe(false);
		expect(addButton().element().getBoundingClientRect().top).toBeGreaterThanOrEqual(
			scroller.getBoundingClientRect().bottom
		);
	});

	it('keeps the button while Stale', async () => {
		fetchMock.mockResolvedValueOnce(Response.json(tasksBody(2)));
		const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
		void render(TasksHarness, { client });
		await expect.element(addButton()).toBeVisible();

		fetchMock.mockResolvedValue(new Response('x', { status: 502 }));
		await client.invalidateQueries({ queryKey: ['tasks'] });

		await expect.element(page.getByTestId('stale-indicator')).toBeVisible();
		await expect.element(addButton()).toBeVisible();
	});

	it.each([
		['not set up', { configured: false }, 'Tasks not set up'],
		['token-rejected', { configured: true, problem: 'token-rejected' }, 'Todoist token rejected'],
		['project-missing', { configured: true, problem: 'project-missing' }, 'Tasks project not found']
	])('hides the button when %s', async (_state, body, message) => {
		renderPanel(Promise.resolve(Response.json(body)));

		await expect.element(page.getByText(message, { exact: true })).toBeVisible();
		await expect.element(addButton()).not.toBeInTheDocument();
	});

	describe('the Add sheet', () => {
		const sheet = () => page.getByRole('form', { name: 'Add Task' });
		const title = () => page.getByRole('textbox', { name: 'Task name' });
		const submit = () => page.getByRole('button', { name: 'Add', exact: true });

		async function open(props: Record<string, unknown> = {}) {
			const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
			const screen = render(TasksHarness, { client, ...props });
			await addButton().click();
			await expect.element(sheet()).toBeVisible();
			return { client, screen };
		}

		beforeEach(async () => {
			// The Kiosk's landscape viewport, so the chip rows wrap as they do on the wall.
			await page.viewport(1180, 820);
			fetchMock.mockImplementation(() => Promise.resolve(Response.json(tasksBody(1))));
		});

		it('opens near full width at the top of the screen, with the title field focused', async () => {
			await open();

			const box = sheet().element().getBoundingClientRect();
			expect(box.top).toBeGreaterThanOrEqual(0);
			expect(box.bottom).toBeLessThanOrEqual(420);
			expect(box.width).toBeGreaterThan(window.innerWidth * 0.9);
			const input = title().element() as HTMLInputElement;
			await vi.waitFor(() => expect(document.activeElement).toBe(input));
			expect(input.placeholder).toBe('What needs doing?');
			expect(input.enterKeyHint).toBe('go');
			expect(input.maxLength).toBe(2048);
		});

		it('dims the Dashboard behind the sheet', async () => {
			await open();

			const backdrop = document.querySelector('[data-add-backdrop]') as HTMLElement;
			const box = backdrop.getBoundingClientRect();
			expect(box.width).toBe(window.innerWidth);
			expect(box.height).toBe(window.innerHeight);
			expect(getComputedStyle(backdrop).backgroundColor).not.toBe('rgba(0, 0, 0, 0)');
		});

		it('disables Add while the title is blank or only spaces', async () => {
			await open();

			await expect.element(submit()).toBeDisabled();
			await title().fill('   ');
			await expect.element(submit()).toBeDisabled();
			await title().fill('Buy milk');
			await expect.element(submit()).toBeEnabled();
		});

		it('makes Cancel and Add at least 44×44pt', async () => {
			await open();
			await title().fill('Buy milk');

			for (const name of ['Cancel', 'Add']) {
				const box = page
					.getByRole('button', { name, exact: true })
					.element()
					.getBoundingClientRect();
				expect(box.width).toBeGreaterThanOrEqual(44);
				expect(box.height).toBeGreaterThanOrEqual(44);
			}
		});

		it('does nothing on a tap on the dimmed Dashboard', async () => {
			await open();
			await title().fill('Buy milk');

			await page.elementLocator(document.querySelector('[data-add-backdrop]')!).click({
				position: { x: 20, y: 600 }
			});

			await expect.element(sheet()).toBeVisible();
			await expect.element(title()).toHaveValue('Buy milk');
		});

		it('closes on Cancel and discards the draft, sending nothing', async () => {
			await open();
			await title().fill('Buy milk');

			await page.getByRole('button', { name: 'Cancel' }).click();

			await expect.element(sheet()).not.toBeInTheDocument();
			expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);
			await addButton().click();
			await expect.element(title()).toHaveValue('');
		});

		describe('when left idle', () => {
			const IDLE = 2 * 60 * 1000;
			let reply: (res: Response) => void;
			const tick = (ms: number) => vi.advanceTimersByTimeAsync(ms);
			const form = () => document.querySelector('form[aria-label="Add Task"]');
			const input = () =>
				document.querySelector('input[aria-label="Task name"]') as HTMLInputElement;
			/** What one keystroke does to the title field. */
			function key(text: string) {
				const el = input();
				el.dispatchEvent(new KeyboardEvent('keydown', { key: text, bubbles: true }));
				el.value += text;
				el.dispatchEvent(new InputEvent('input', { data: text, bubbles: true }));
			}
			const touch = (el: Element) =>
				el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));

			beforeEach(() => {
				fetchMock.mockImplementation((_url, init) =>
					init?.method === 'POST'
						? new Promise((resolve) => (reply = resolve))
						: Promise.resolve(Response.json(tasksBody(1)))
				);
			});
			afterEach(() => {
				vi.useRealTimers();
			});

			/** Opens the sheet under fake timers, returning the timer count just before it opened. */
			async function openIdle() {
				// No garbage-collection timers, so every timer left is one somebody forgot.
				const client = new QueryClient({
					defaultOptions: {
						queries: { retry: false, gcTime: Infinity },
						mutations: { gcTime: Infinity }
					}
				});
				const screen = render(TasksHarness, { client });
				await expect.element(page.getByText('Task number 0')).toBeVisible();
				vi.useFakeTimers();
				const before = vi.getTimerCount();
				(addButton().element() as HTMLElement).click();
				await tick(0);
				expect(form()).not.toBeNull();
				return { before, ...(await screen) };
			}

			it('closes after 2 minutes without a touch, discarding the draft', async () => {
				await openIdle();
				key('B');
				key('u');
				key('y');

				await tick(IDLE - 100);
				expect(form()).not.toBeNull();
				await tick(100);

				expect(form()).toBeNull();
				(addButton().element() as HTMLElement).click();
				await tick(0);
				expect(input().value).toBe('');
			});

			it('restarts the countdown on a keystroke', async () => {
				await openIdle();

				await tick(IDLE - 1000);
				key('B');
				await tick(IDLE - 1000);

				expect(form()).not.toBeNull();
				expect(input().value).toBe('B');
				await tick(1000);
				expect(form()).toBeNull();
			});

			it('restarts the countdown on a touch anywhere in the sheet', async () => {
				await openIdle();

				await tick(IDLE - 1000);
				touch(document.querySelector('[role="radio"]')!);
				await tick(IDLE - 1000);

				expect(form()).not.toBeNull();
				await tick(1000);
				expect(form()).toBeNull();
			});

			it('never closes while adding, and counts down afresh after a failure', async () => {
				await openIdle();
				key('B');
				await tick(0);
				(document.querySelector('button[type="submit"]') as HTMLButtonElement).click();
				await tick(0);
				expect(fetchMock.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true);

				await tick(3 * IDLE);
				expect(form()).not.toBeNull();

				reply(Response.json({ reason: 'upstream-error' }, { status: 502 }));
				await tick(0);
				expect(document.querySelector('[role="alert"]')).not.toBeNull();
				await tick(IDLE - 100);
				expect(form()).not.toBeNull();
				expect(input().value).toBe('B');
				await tick(100);
				expect(form()).toBeNull();
			});

			it('leaves no timer behind once closed', async () => {
				const { before } = await openIdle();
				expect(vi.getTimerCount()).toBe(before + 1);

				(
					[...document.querySelectorAll('button')].find(
						(b) => b.textContent?.trim() === 'Cancel'
					) as HTMLButtonElement
				).click();
				await tick(0);

				expect(form()).toBeNull();
				expect(vi.getTimerCount()).toBe(before);
			});

			it('leaves no timer behind once unmounted', async () => {
				const { unmount } = await openIdle();

				await unmount();

				expect(vi.getTimerCount()).toBe(0);
			});
		});

		describe('submitting', () => {
			const added = {
				id: 'new1',
				content: 'Buy milk',
				depth: 0,
				sectionId: null,
				parentId: null
			};
			let reply: (res: Response) => void;
			let lists: Promise<Response>[];
			const adds = () =>
				fetchMock.mock.calls.filter(
					([url, init]) => url === '/api/tasks' && init?.method === 'POST'
				);

			beforeEach(() => {
				lists = [Promise.resolve(Response.json(tasksBody(1)))];
				fetchMock.mockImplementation((_url, init) => {
					if (init?.method === 'POST') return new Promise((resolve) => (reply = resolve));
					// Every later read hangs, so anything shown came from the Add's own reply.
					return lists.shift() ?? new Promise(() => {});
				});
			});

			it('sends the trimmed title at p4 with no Section when Return is pressed', async () => {
				await open();
				await title().fill('  Buy milk  ');

				await userEvent.keyboard('{Enter}');

				await vi.waitFor(() => expect(adds()).toHaveLength(1));
				const [, init] = adds()[0];
				expect(init?.headers).toMatchObject({ 'Content-Type': 'application/json' });
				const { requestId, ...rest } = JSON.parse(init!.body as string) as Record<string, unknown>;
				expect(requestId).toMatch(
					/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
				);
				expect(rest).toEqual({ content: 'Buy milk', priority: 1, sectionId: null });
			});

			it('sends nothing when Return is pressed on a blank title', async () => {
				await open();

				await userEvent.keyboard('{Enter}');

				await expect.element(sheet()).toBeVisible();
				expect(adds()).toHaveLength(0);
			});

			it('reads "Adding…" and locks the title while waiting', async () => {
				await open();
				await title().fill('Buy milk');

				await submit().click();

				const adding = page.getByRole('button', { name: 'Adding…' });
				await expect.element(adding).toBeDisabled();
				await expect.element(title()).toBeDisabled();
				await expect.element(page.getByRole('button', { name: 'Cancel' })).toBeEnabled();
				await expect.element(sheet()).toBeVisible();
			});

			it('shows the new row before any refetch, closes the sheet and resets the form', async () => {
				const { client } = await open();
				await title().fill('Buy milk');
				await submit().click();
				await vi.waitFor(() => expect(adds()).toHaveLength(1));

				reply(Response.json(added, { status: 201 }));

				await expect.element(sheet()).not.toBeInTheDocument();
				await expect.element(page.getByText('Buy milk')).toBeVisible();
				await expect.element(page.getByText('Task number 0')).toBeVisible();
				const order = [...document.querySelectorAll('li')].map((li) => li.textContent?.trim());
				expect(order).toEqual(['Task number 0', 'Buy milk']);
				// …and asks for a fresh list, for Todoist's final order.
				await vi.waitFor(() =>
					expect(client.getQueryState(['tasks'])?.fetchStatus).toBe('fetching')
				);
				await addButton().click();
				await expect.element(title()).toHaveValue('');
			});

			it('keeps the sheet open with the draft and a generic message for a reply with no reason', async () => {
				await open();
				await title().fill('Buy milk');
				await submit().click();
				await vi.waitFor(() => expect(adds()).toHaveLength(1));

				reply(Response.json({ error: 'Could not add the Task' }, { status: 502 }));

				await expect.element(page.getByRole('alert')).toHaveTextContent("Couldn't add the Task");
				await expect.element(sheet()).toBeVisible();
				await expect.element(title()).toHaveValue('Buy milk');
				await expect.element(title()).toBeEnabled();
				await expect
					.element(page.getByRole('button', { name: 'Try again', exact: true }))
					.toBeEnabled();
				const rows = [...document.querySelectorAll('li')].map((li) => li.textContent?.trim());
				expect(rows).toEqual(['Task number 0']);
			});

			it('leaves a new draft open when an Add cancelled mid-flight later succeeds', async () => {
				await open();
				await title().fill('Buy milk');
				await submit().click();
				await vi.waitFor(() => expect(adds()).toHaveLength(1));
				const first = reply;

				await page.getByRole('button', { name: 'Cancel' }).click();
				await expect.element(sheet()).not.toBeInTheDocument();
				await addButton().click();
				await title().fill('Walk dog');
				first(Response.json(added, { status: 201 }));

				await expect.element(page.getByText('Buy milk')).toBeVisible();
				await expect.element(sheet()).toBeVisible();
				await expect.element(title()).toHaveValue('Walk dog');
			});

			describe('when the Add fails', () => {
				const tryAgain = () => page.getByRole('button', { name: 'Try again', exact: true });
				const cancel = () => page.getByRole('button', { name: 'Cancel', exact: true });
				const fail = (body: Record<string, unknown>) => reply(Response.json(body, { status: 502 }));
				const requestIds = () =>
					adds().map(
						([, init]) => (JSON.parse(init!.body as string) as { requestId: string }).requestId
					);

				async function failWith(body: Record<string, unknown>) {
					await open(PIN);
					await radio('Due date', 'Tomorrow').click();
					await radio('Priority', 'p2').click();
					await title().fill('Buy milk');
					await submit().click();
					await vi.waitFor(() => expect(adds()).toHaveLength(1));
					fail(body);
					await expect.element(page.getByRole('alert')).toBeVisible();
				}

				it.each([
					['upstream-unreachable', "Todoist isn't responding", true],
					['upstream-error', 'Todoist is having trouble', true],
					['rate-limited', 'Too many requests. Wait a moment.', true],
					['token-rejected', 'Todoist token rejected', false],
					['project-missing', 'Tasks project not found', false],
					['rejected', 'Todoist rejected this Task', true]
				])(
					'says why for %s, keeps the draft, and offers the right actions',
					async (reason, copy, retry) => {
						await failWith({ reason });

						await expect.element(page.getByRole('alert')).toHaveTextContent(copy);
						await expect.element(sheet()).toBeVisible();
						await expect.element(title()).toHaveValue('Buy milk');
						await expect.element(title()).toBeEnabled();
						await expect
							.element(radio('Due date', 'Tomorrow'))
							.toHaveAttribute('aria-checked', 'true');
						await expect.element(radio('Priority', 'p2')).toHaveAttribute('aria-checked', 'true');
						await expect.element(cancel()).toBeEnabled();
						if (retry) await expect.element(tryAgain()).toBeEnabled();
						else await expect.element(tryAgain()).not.toBeInTheDocument();
						await expect.element(submit()).not.toBeInTheDocument();
					}
				);

				it('resends the same requestId and draft on Try again, locked while it waits', async () => {
					await failWith({ reason: 'upstream-error' });

					await tryAgain().click();

					await vi.waitFor(() => expect(adds()).toHaveLength(2));
					await expect.element(page.getByRole('button', { name: 'Adding…' })).toBeDisabled();
					await expect.element(title()).toBeDisabled();
					await expect.element(cancel()).toBeEnabled();
					const [first, second] = adds().map(
						([, init]) => JSON.parse(init!.body as string) as Record<string, unknown>
					);
					expect(second).toEqual(first);
					reply(Response.json(added, { status: 201 }));
					await expect.element(sheet()).not.toBeInTheDocument();
				});

				it('gives a new draft a new requestId', async () => {
					await failWith({ reason: 'upstream-error' });
					await cancel().click();
					await addButton().click();
					await title().fill('Walk dog');

					await submit().click();

					await vi.waitFor(() => expect(adds()).toHaveLength(2));
					const [first, second] = requestIds();
					expect(second).not.toBe(first);
				});

				it('resets the Section and refetches the Sections for section-missing, then retries without it', async () => {
					const withSections = (sections: { id: string; name: string }[]) =>
						Promise.resolve(Response.json({ configured: true, sections, tasks: [] }));
					lists = [
						withSections([
							{ id: 's-chores', name: 'Chores' },
							{ id: 's-groceries', name: 'Groceries' }
						]),
						// Groceries was deleted in Todoist since the sheet opened.
						withSections([{ id: 's-chores', name: 'Chores' }])
					];
					await open();
					await radio('Section', 'Groceries').click();
					await title().fill('Buy milk');
					await submit().click();
					await vi.waitFor(() => expect(adds()).toHaveLength(1));

					fail({ reason: 'section-missing' });

					await expect
						.element(page.getByRole('alert'))
						.toHaveTextContent('That section no longer exists');
					await expect
						.element(radio('Section', 'No Section'))
						.toHaveAttribute('aria-checked', 'true');
					await expect.element(radio('Section', 'Groceries')).not.toBeInTheDocument();
					await expect.element(radio('Section', 'Chores')).toBeVisible();
					await expect.element(title()).toHaveValue('Buy milk');

					await tryAgain().click();

					await vi.waitFor(() => expect(adds()).toHaveLength(2));
					const [first, second] = adds().map(
						([, init]) => JSON.parse(init!.body as string) as Record<string, unknown>
					);
					expect(second).toEqual({ ...first, sectionId: null });
				});

				it("adds Todoist's own reason to a rejection", async () => {
					await failWith({ reason: 'rejected', message: 'Date is invalid' });

					await expect
						.element(page.getByRole('alert'))
						.toHaveTextContent('Todoist rejected this Task: Date is invalid');
				});

				it("says it can't reach the Dashboard server when the Host can't be reached", async () => {
					await open();
					await title().fill('Buy milk');
					fetchMock.mockImplementation((_url, init) =>
						init?.method === 'POST'
							? Promise.reject(new TypeError('Load failed'))
							: new Promise(() => {})
					);

					await submit().click();

					await expect
						.element(page.getByRole('alert'))
						.toHaveTextContent("Can't reach the Dashboard server");
					await expect.element(title()).toHaveValue('Buy milk');
					await expect.element(tryAgain()).toBeEnabled();
				});
			});

			/** Adds "Buy milk" and returns the body sent, without its requestId. */
			async function sent() {
				await title().fill('Buy milk');
				await submit().click();
				await vi.waitFor(() => expect(adds()).toHaveLength(1));
				const body = JSON.parse(adds()[0][1]!.body as string) as Record<string, unknown>;
				delete body.requestId;
				return body;
			}
			const radio = (group: string, name: string) =>
				page.getByRole('radiogroup', { name: group }).getByRole('radio', { name, exact: true });
			const dueShown = () => page.getByTestId('due-shown');

			describe('Due', () => {
				// Each `now` is mid-afternoon on the Kiosk, pinned to UTC.
				const WED = { ...PIN, now: new Date('2026-12-02T15:00:00Z') };
				const SAT = { ...PIN, now: new Date('2026-12-05T15:00:00Z') };
				const SUN = PIN; // Sunday 2026-11-29

				it.each([
					['Today', WED, '2026-12-02'],
					['Tomorrow', WED, '2026-12-03'],
					['This weekend', WED, '2026-12-05'],
					['This weekend', SAT, '2026-12-05'],
					['This weekend', SUN, '2026-11-29'],
					['Next week', WED, '2026-12-07'],
					['Next week', SAT, '2026-12-07'],
					['Next week', SUN, '2026-11-30'],
					['Tomorrow', { ...PIN, now: new Date('2026-12-31T15:00:00Z') }, '2027-01-01']
				])('sends %s from %o as its date', async (chip, pin, date) => {
					await open(pin);

					await radio('Due date', chip).click();

					await expect.element(radio('Due date', chip)).toHaveAttribute('aria-checked', 'true');
					expect((await sent()).dueDate).toBe(date);
				});

				it("resolves the date in the Kiosk's own zone", async () => {
					// 03:00 UTC on Thursday is still Wednesday evening in Chicago.
					await open({
						...PIN,
						now: new Date('2026-12-03T03:00:00Z'),
						timeZone: 'America/Chicago'
					});

					await radio('Due date', 'Today').click();

					expect((await sent()).dueDate).toBe('2026-12-02');
				});

				it('shows the chosen date', async () => {
					await open({ ...PIN, now: new Date('2026-12-02T15:00:00Z') });

					await radio('Due date', 'This weekend').click();

					await expect.element(dueShown()).toHaveTextContent('Sat, Dec 5');
				});

				it('sends a date chosen with Pick a date, and shows it on the chip', async () => {
					await open(PIN);

					await page.getByLabelText('Choose a date', { exact: true }).fill('2027-01-15');

					await expect.element(dueShown()).toHaveTextContent('Fri, Jan 15');
					await expect
						.element(radio('Due date', 'Fri, Jan 15'))
						.toHaveAttribute('aria-checked', 'true');
					await expect.element(radio('Due date', 'Today')).toHaveAttribute('aria-checked', 'false');
					expect((await sent()).dueDate).toBe('2027-01-15');
				});

				it('clears the chosen date, sending none', async () => {
					await open(PIN);
					await radio('Due date', 'Tomorrow').click();

					await page.getByRole('button', { name: 'Clear due date' }).click();

					await expect.element(dueShown()).toHaveTextContent('No date');
					await expect
						.element(radio('Due date', 'Tomorrow'))
						.toHaveAttribute('aria-checked', 'false');
					expect(await sent()).not.toHaveProperty('dueDate');
				});

				it('clears a picked date too', async () => {
					await open(PIN);
					await page.getByLabelText('Choose a date', { exact: true }).fill('2027-01-15');

					await page.getByRole('button', { name: 'Clear due date' }).click();

					await expect.element(radio('Due date', 'Pick a date')).toBeVisible();
					expect(await sent()).not.toHaveProperty('dueDate');
				});

				it('clears the date when its chip is tapped again', async () => {
					await open(PIN);
					await radio('Due date', 'Today').click();

					await radio('Due date', 'Today').click();

					expect(await sent()).not.toHaveProperty('dueDate');
				});

				it('defaults to no date, with nothing to clear', async () => {
					await open(PIN);

					await expect.element(dueShown()).toHaveTextContent('No date');
					await expect
						.element(page.getByRole('button', { name: 'Clear due date' }))
						.not.toBeInTheDocument();
					for (const chip of ['Today', 'Tomorrow', 'This weekend', 'Next week', 'Pick a date']) {
						await expect.element(radio('Due date', chip)).toHaveAttribute('aria-checked', 'false');
					}
				});
			});

			describe('Priority', () => {
				it('defaults to p4, sent as API priority 1', async () => {
					await open();

					await expect.element(radio('Priority', 'p4')).toHaveAttribute('aria-checked', 'true');
					expect((await sent()).priority).toBe(1);
				});

				it.each([
					['p1', 4],
					['p2', 3],
					['p3', 2],
					['p4', 1]
				])('sends %s as API priority %i', async (chip, priority) => {
					await open();

					await radio('Priority', chip).click();

					await expect.element(radio('Priority', chip)).toHaveAttribute('aria-checked', 'true');
					expect((await sent()).priority).toBe(priority);
				});

				it.each([
					['p1', 'border-p1'],
					['p2', 'border-p2'],
					['p3', 'border-p3'],
					['p4', 'border-muted']
				])("rings %s in the Panel's %s colour", async (chip, ring) => {
					await open();

					const el = radio('Priority', chip).element();
					const swatch = el.querySelector('[data-ring]') as HTMLElement;
					const probe = document.createElement('span');
					probe.className = ring;
					document.body.append(probe);
					expect(getComputedStyle(swatch).borderColor).toBe(getComputedStyle(probe).borderColor);
					probe.remove();
				});
			});

			describe('Section', () => {
				const sectioned = {
					configured: true,
					sections: [
						{ id: 's-chores', name: 'Chores' },
						// No open Tasks.
						{ id: 's-groceries', name: 'Groceries' }
					],
					tasks: [{ id: 'c1', content: 'Sweep', depth: 0, sectionId: 's-chores', parentId: null }]
				};
				beforeEach(() => {
					lists = [Promise.resolve(Response.json(sectioned))];
				});

				it('offers a chip for every Section, defaulting to none, sent as null', async () => {
					await open();

					const chips = page.getByRole('radiogroup', { name: 'Section' }).getByRole('radio');
					await expect.element(chips.nth(2)).toBeVisible();
					expect(chips.elements().map((c) => c.textContent?.trim())).toEqual([
						'No Section',
						'Chores',
						'Groceries'
					]);
					await expect
						.element(radio('Section', 'No Section'))
						.toHaveAttribute('aria-checked', 'true');
					expect((await sent()).sectionId).toBeNull();
				});

				it('files the Task into an empty Section, which then shows on the Panel', async () => {
					await open();

					await radio('Section', 'Groceries').click();
					expect((await sent()).sectionId).toBe('s-groceries');
					reply(Response.json({ ...added, sectionId: 's-groceries' }, { status: 201 }));

					await expect.element(sheet()).not.toBeInTheDocument();
					const header = page.getByText('Groceries', { exact: true });
					await expect.element(header).toBeVisible();
					const rows = [...document.querySelectorAll('li')].map((li) => li.textContent?.trim());
					expect(rows.slice(-2)).toEqual(['Groceries', 'Buy milk']);
				});

				it('scrolls the Section chips sideways when there are many', async () => {
					lists = [
						Promise.resolve(
							Response.json({
								configured: true,
								sections: Array.from({ length: 20 }, (_, i) => ({
									id: `s${i}`,
									name: `Section number ${i}`
								})),
								tasks: []
							})
						)
					];
					await open();

					const row = page.getByRole('radiogroup', { name: 'Section' }).element() as HTMLElement;
					expect(row.scrollWidth).toBeGreaterThan(row.clientWidth);
					expect(getComputedStyle(row).overflowX).toBe('auto');
					const box = sheet().element().getBoundingClientRect();
					expect(box.bottom).toBeLessThanOrEqual(420);
					expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(box.right);
				});
			});

			it('sends every choice together', async () => {
				lists = [
					Promise.resolve(
						Response.json({
							configured: true,
							sections: [{ id: 's-groceries', name: 'Groceries' }],
							tasks: []
						})
					)
				];
				await open(PIN);

				await radio('Due date', 'Tomorrow').click();
				await radio('Priority', 'p2').click();
				await radio('Section', 'Groceries').click();

				expect(await sent()).toEqual({
					content: 'Buy milk',
					dueDate: '2026-11-30',
					priority: 3,
					sectionId: 's-groceries'
				});
			});

			it('locks the chips while adding', async () => {
				await open(PIN);
				await sent();

				await expect.element(radio('Due date', 'Today')).toBeDisabled();
				await expect.element(page.getByLabelText('Choose a date', { exact: true })).toBeDisabled();
				await expect.element(radio('Priority', 'p1')).toBeDisabled();
				await expect.element(radio('Section', 'No Section')).toBeDisabled();
			});

			it.each([
				['a successful Add', () => Promise.resolve(reply(Response.json(added, { status: 201 })))],
				['Cancel', () => page.getByRole('button', { name: 'Cancel' }).click()]
			])('resets every choice after %s', async (_name, finish) => {
				lists = [
					Promise.resolve(
						Response.json({
							configured: true,
							sections: [{ id: 's-groceries', name: 'Groceries' }],
							tasks: []
						})
					)
				];
				await open(PIN);
				await radio('Due date', 'Tomorrow').click();
				await radio('Priority', 'p1').click();
				await radio('Section', 'Groceries').click();
				await sent();

				await finish();
				await expect.element(sheet()).not.toBeInTheDocument();
				await addButton().click();

				await expect.element(dueShown()).toHaveTextContent('No date');
				await expect.element(radio('Priority', 'p4')).toHaveAttribute('aria-checked', 'true');
				await expect
					.element(radio('Section', 'No Section'))
					.toHaveAttribute('aria-checked', 'true');
			});
		});

		it('makes every chip at least 44×44pt', async () => {
			fetchMock.mockImplementation(() =>
				Promise.resolve(
					Response.json({
						configured: true,
						sections: [{ id: 's-x', name: 'X' }],
						tasks: []
					})
				)
			);
			await open(PIN);
			await page
				.getByRole('radiogroup', { name: 'Due date' })
				.getByRole('radio', { name: 'Today' })
				.click();

			const targets = [
				...document.querySelectorAll('[role="radio"]'),
				document.querySelector('[aria-label="Clear due date"]')!
			];
			expect(targets.length).toBe(5 + 4 + 2 + 1);
			for (const el of targets) {
				const box = el.getBoundingClientRect();
				expect(box.width, el.textContent ?? '').toBeGreaterThanOrEqual(44);
				expect(box.height, el.textContent ?? '').toBeGreaterThanOrEqual(44);
			}
		});
	});
});
