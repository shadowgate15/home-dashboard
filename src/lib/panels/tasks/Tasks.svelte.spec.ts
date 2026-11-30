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
});
