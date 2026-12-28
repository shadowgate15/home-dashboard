import { page } from 'vitest/browser';
import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import PanelFrameHarness from './PanelFrameHarness.svelte';

const FETCHED = Date.parse('2026-11-29T15:00:00Z'); // 9:00 AM in Chicago
const PIN = { locale: 'en-US', timeZone: 'America/Chicago' };

const loading = { isError: false, errorUpdateCount: 0, dataUpdatedAt: 0 };
const firstFetchFailed = { isError: true, errorUpdateCount: 1, dataUpdatedAt: 0 };
// With no data, TanStack Query clears the error when it fetches again.
const fetchingAgain = { isError: false, errorUpdateCount: 1, dataUpdatedAt: 0 };
const fresh = { isError: false, errorUpdateCount: 0, dataUpdatedAt: FETCHED };
const recovered = { ...fresh, errorUpdateCount: 1 };
const laterFetchFailed = { isError: true, errorUpdateCount: 1, dataUpdatedAt: FETCHED };

const indicator = () => page.getByTestId('stale-indicator');
const content = () => page.getByTestId('content');
const indicatorText = () => indicator().element().textContent.replace(/\s+/g, ' ').trim();
const topPadding = () => parseFloat(getComputedStyle(content().element()).paddingTop);

describe('PanelFrame', () => {
	it('is a quiet surface while loading', async () => {
		const { container } = await render(PanelFrameHarness, { query: loading, data: undefined });

		expect(container.textContent.trim()).toBe('');
		expect(container.querySelector('svg')).toBeNull();
	});

	it('shows the data alone, with its own padding, when the fetch succeeded', async () => {
		await render(PanelFrameHarness, { query: fresh, data: 'Forecast' });

		await expect.element(content()).toHaveTextContent('Forecast');
		await expect.element(indicator()).not.toBeInTheDocument();
		expect(topPadding()).toBeCloseTo(12, 0);
	});

	describe('Unavailable', () => {
		it('shows the icon alone, with no "as of" and no error text', async () => {
			const { container } = await render(PanelFrameHarness, {
				query: firstFetchFailed,
				data: undefined
			});

			await expect.element(indicator()).toBeVisible();
			expect(container.querySelector('svg.lucide-refresh-cw-off')).not.toBeNull();
			expect(container.textContent.trim()).toBe('');
		});

		it('keeps the icon up while fetching again', async () => {
			await render(PanelFrameHarness, { query: fetchingAgain, data: undefined });

			await expect.element(indicator()).toBeVisible();
			expect(indicatorText()).toBe('');
		});

		it('gives way to the data once a fetch succeeds', async () => {
			const screen = await render(PanelFrameHarness, { query: firstFetchFailed, data: undefined });
			await screen.rerender({ query: recovered, data: 'Forecast' });

			await expect.element(content()).toHaveTextContent('Forecast');
			await expect.element(indicator()).not.toBeInTheDocument();
		});
	});

	describe('Stale', () => {
		it('keeps the data and says when it was fetched, after a later fetch fails', async () => {
			const { container } = await render(PanelFrameHarness, {
				query: laterFetchFailed,
				data: 'Forecast',
				...PIN
			});

			await expect.element(content()).toHaveTextContent('Forecast');
			expect(indicatorText()).toBe('as of 9:00 AM');
			expect(container.querySelector('svg.lucide-refresh-cw-off')).not.toBeNull();
		});

		it.each([
			['en-US', 'America/Chicago', 'as of 9:00 AM'],
			['en-GB', 'Europe/London', 'as of 15:00']
		])('formats "as of" for %s in %s', async (locale, timeZone, asOf) => {
			await render(PanelFrameHarness, {
				query: laterFetchFailed,
				data: 'Forecast',
				locale,
				timeZone
			});

			expect(indicatorText()).toBe(asOf);
		});

		it('moves the marked content below the indicator, and back once fresh', async () => {
			const screen = await render(PanelFrameHarness, { query: laterFetchFailed, data: 'Forecast' });

			const { top } = content().element().getBoundingClientRect();
			const { bottom } = indicator().element().getBoundingClientRect();
			expect(top + topPadding()).toBeGreaterThanOrEqual(bottom);

			await screen.rerender({ query: recovered });
			await expect.element(indicator()).not.toBeInTheDocument();
			expect(topPadding()).toBeCloseTo(12, 0);
		});
	});

	describe('with parts', () => {
		const freshPart = { stale: false };
		const at = (asOf: string) => ({ stale: true, asOf });

		it('is not Stale while every part is fresh', async () => {
			await render(PanelFrameHarness, { query: fresh, data: 'Agenda', parts: [freshPart] });

			await expect.element(content()).toBeVisible();
			await expect.element(indicator()).not.toBeInTheDocument();
		});

		it('is Stale with no query error, as of the oldest stale part', async () => {
			await render(PanelFrameHarness, {
				query: fresh,
				data: 'Agenda',
				parts: [freshPart, at('2026-11-29T14:30:00Z'), at('2026-11-29T14:05:00Z')],
				...PIN
			});

			await expect.element(content()).toBeVisible();
			expect(indicatorText()).toBe('as of 8:05 AM');
		});

		it('drops the indicator once every part is fresh again', async () => {
			const screen = await render(PanelFrameHarness, {
				query: fresh,
				data: 'Agenda',
				parts: [at('2026-11-29T14:05:00Z')]
			});
			await expect.element(indicator()).toBeVisible();

			await screen.rerender({ parts: [freshPart] });

			await expect.element(indicator()).not.toBeInTheDocument();
			await expect.element(content()).toBeVisible();
		});

		it('ignores a stale part with no known time when another time is known', async () => {
			await render(PanelFrameHarness, {
				query: fresh,
				data: 'Agenda',
				parts: [{ stale: true }, at('2026-11-29T14:05:00Z')],
				...PIN
			});

			expect(indicatorText()).toBe('as of 8:05 AM');
		});

		it('shows the icon alone when no stale time is known', async () => {
			await render(PanelFrameHarness, { query: fresh, data: 'Agenda', parts: [{ stale: true }] });

			await expect.element(indicator()).toBeVisible();
			expect(indicatorText()).toBe('');
		});

		it.each([
			['the stale part', '2026-11-29T14:05:00Z', 'as of 8:05 AM'],
			['the last fetch', '2026-11-29T15:30:00Z', 'as of 9:00 AM']
		])('is as of %s when that is older and a fetch failed too', async (_older, asOf, shown) => {
			await render(PanelFrameHarness, {
				query: laterFetchFailed,
				data: 'Agenda',
				parts: [at(asOf)],
				...PIN
			});

			expect(indicatorText()).toBe(shown);
		});
	});

	it.each([
		['the last fetch succeeded', fresh],
		['a later fetch failed', laterFetchFailed]
	])('shows a setup message with no indicator when %s', async (_when, query) => {
		await render(PanelFrameHarness, { query, data: undefined, message: 'Tasks not set up' });

		await expect.element(page.getByText('Tasks not set up', { exact: true })).toBeVisible();
		await expect.element(indicator()).not.toBeInTheDocument();
	});
});
