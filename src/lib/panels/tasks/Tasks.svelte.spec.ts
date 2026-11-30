import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import '../../../routes/layout.css';
import TasksHarness from './TasksHarness.svelte';

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	fetchMock = vi.fn();
	vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

function renderPanel(response: Promise<Response>) {
	fetchMock.mockReturnValue(response);
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return { client, screen: render(TasksHarness, { client }) };
}

const tasksBody = (n: number) => ({
	configured: true,
	sections: [],
	tasks: Array.from({ length: n }, (_, i) => ({ id: `t${i}`, content: `Task number ${i}` }))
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
				Response.json({ configured: true, sections: [], tasks: [{ id: 'a', content: long }] })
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
});
