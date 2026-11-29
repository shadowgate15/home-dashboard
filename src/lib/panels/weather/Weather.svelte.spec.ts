import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import WeatherHarness from './WeatherHarness.svelte';
import type { WeatherReport } from './types';

// Local-time hours, so labels don't depend on the machine's timezone.
const hourAt = (h: number, over: Partial<WeatherReport['hours'][number]> = {}) => ({
	time: new Date(2026, 10, 28, h).toISOString(),
	temp: 60 + h,
	code: 2,
	isDay: true,
	precipChance: 0,
	...over
});

const body = (current: Partial<WeatherReport['current']> = {}): WeatherReport => ({
	current: { temp: 62, feelsLike: 58, code: 2, isDay: true, ...current },
	today: { high: 69, low: 49, precipChance: 35 },
	hours: [15, 16, 17, 18].map((h) => hourAt(h))
});

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	fetchMock = vi.fn();
	vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

function renderPanel(response: Promise<Response>, locale?: string, timeZone?: string) {
	fetchMock.mockReturnValue(response);
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return render(WeatherHarness, { client, locale, timeZone });
}

const ok = (data: WeatherReport) => Promise.resolve(Response.json(data));
const text = (value: string) => page.getByText(value, { exact: true });

describe('Weather Panel', () => {
	it('is a quiet surface with no text while loading', async () => {
		const screen = renderPanel(new Promise(() => {}));

		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/weather'));
		expect((await screen).container.textContent?.trim()).toBe('');
	});

	it('shows the temperature, label, feels-like, high/low and chance of rain', async () => {
		await renderPanel(ok(body()));

		await expect.element(text('62°')).toBeVisible();
		await expect.element(text('Partly cloudy · Feels 58°')).toBeVisible();
		await expect.element(text('H 69°')).toBeVisible();
		await expect.element(text('L 49°')).toBeVisible();
		await expect.element(text('35%')).toBeVisible();
	});

	for (const { code, isDay, label, icon } of [
		{ code: 0, isDay: true, label: 'Clear', icon: 'lucide-sun' },
		{ code: 0, isDay: false, label: 'Clear', icon: 'lucide-moon' },
		{ code: 2, isDay: true, label: 'Partly cloudy', icon: 'lucide-cloud-sun' },
		{ code: 2, isDay: false, label: 'Partly cloudy', icon: 'lucide-cloud-moon' },
		{ code: 3, isDay: false, label: 'Overcast', icon: 'lucide-cloud' },
		{ code: 61, isDay: true, label: 'Light rain', icon: 'lucide-cloud-rain' },
		{ code: 73, isDay: true, label: 'Snow', icon: 'lucide-snowflake' },
		{ code: 95, isDay: true, label: 'Thunderstorm', icon: 'lucide-cloud-lightning' },
		{ code: 1234, isDay: true, label: 'Unknown', icon: 'lucide-cloud' }
	]) {
		it(`shows "${label}" with ${icon} for code ${code} ${isDay ? 'by day' : 'at night'}`, async () => {
			const screen = await renderPanel(ok(body({ code, isDay })));

			await expect.element(text(`${label} · Feels 58°`)).toBeVisible();
			expect(screen.container.querySelector(`svg.${icon}`)).not.toBeNull();
		});
	}

	describe('hourly strip', () => {
		const strip = (container: HTMLElement) =>
			Array.from(container.querySelectorAll<HTMLElement>('[data-testid="hour"]'));
		const norm = (t: string | null) => (t ?? '').replace(/\s+/g, ' ').trim();

		it('shows 4 columns with hour labels, icons and rounded temperatures', async () => {
			const screen = await renderPanel(ok(body()), 'en-US');

			await expect.poll(() => strip(screen.container).length).toBe(4);
			const [first, , third] = strip(screen.container);
			expect(norm(first.textContent)).toContain('3 PM');
			expect(norm(first.textContent)).toContain('75°');
			expect(first.querySelector('svg.lucide-cloud-sun')).not.toBeNull();
			expect(norm(third.textContent)).toContain('5 PM');
		});

		it('uses the night icon for a night hour', async () => {
			const b = body();
			b.hours[0] = hourAt(15, { code: 0, isDay: false });
			const screen = await renderPanel(ok(b), 'en-US');

			await expect.poll(() => strip(screen.container).length).toBe(4);
			expect(strip(screen.container)[0].querySelector('svg.lucide-moon')).not.toBeNull();
		});

		for (const { locale, labels } of [
			{ locale: 'en-US', labels: ['3 PM', '4 PM', '5 PM', '6 PM'] },
			{ locale: 'en-GB', labels: ['15', '16', '17', '18'] }
		]) {
			it(`formats hour labels for ${locale}`, async () => {
				const screen = await renderPanel(ok(body()), locale);

				await expect.poll(() => strip(screen.container).length).toBe(4);
				const shown = strip(screen.container).map((el) =>
					norm(el.querySelector('time')!.textContent)
				);
				expect(shown).toEqual(labels);
			});
		}

		for (const { timeZone, labels } of [
			{ timeZone: 'America/New_York', labels: ['3 PM', '4 PM', '5 PM', '6 PM'] },
			{ timeZone: 'Europe/London', labels: ['8 PM', '9 PM', '10 PM', '11 PM'] }
		]) {
			it(`labels the same instants as their hours in ${timeZone}`, async () => {
				const b = body();
				b.hours = [20, 21, 22, 23].map((h) => ({
					...hourAt(0),
					time: new Date(Date.UTC(2026, 10, 28, h)).toISOString()
				}));
				const screen = await renderPanel(ok(b), 'en-US', timeZone);

				await expect.poll(() => strip(screen.container).length).toBe(4);
				const shown = strip(screen.container).map((el) =>
					norm(el.querySelector('time')!.textContent)
				);
				expect(shown).toEqual(labels);
			});
		}

		it('shows the chance of rain at 20% or more and hides it below', async () => {
			const b = body();
			b.hours = [
				hourAt(15, { precipChance: 19 }),
				hourAt(16, { precipChance: 20 }),
				hourAt(17, { precipChance: 80 }),
				hourAt(18, { precipChance: 0 })
			];
			const screen = await renderPanel(ok(b), 'en-US');

			await expect.poll(() => strip(screen.container).length).toBe(4);
			const rain = strip(screen.container).map(
				(el) => el.querySelector('[data-testid="hour-rain"]')?.textContent?.trim() ?? ''
			);
			expect(rain).toEqual(['', '20%', '80%', '']);
		});
	});

	describe('Stale', () => {
		const failure = () => Promise.resolve(new Response('nope', { status: 500 }));
		const stale = (container: Element) =>
			container.querySelector('[data-testid="stale-indicator"]');
		const refetch = (client: QueryClient) => client.refetchQueries({ queryKey: ['weather'] });

		async function loaded(locale?: string) {
			fetchMock.mockReturnValue(ok(body()));
			const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
			const screen = await render(WeatherHarness, { client, locale });
			await expect.element(text('62°')).toBeVisible();
			return { client, container: screen.container };
		}

		it('keeps the forecast and shows the indicator with "as of" time after a failed refetch', async () => {
			const { client, container } = await loaded();
			expect(stale(container)).toBeNull();

			fetchMock.mockReturnValue(failure());
			await refetch(client);

			await expect.element(text('62°')).toBeVisible();
			await vi.waitFor(() => expect(stale(container)).not.toBeNull());
			expect(stale(container)!.textContent).toMatch(/as of \d{1,2}:\d{2}/);
			expect(stale(container)!.querySelector('svg.lucide-refresh-cw-off')).not.toBeNull();
		});

		// Pin the clock to a single-digit hour (local time) so the result doesn't depend on
		// when the suite runs. Only Date is faked, so TanStack Query and waitFor still tick.
		for (const { locale, asOf } of [
			{ locale: 'en-US', asOf: 'as of 9:05 AM' },
			{ locale: 'en-GB', asOf: 'as of 9:05' }
		]) {
			it(`formats the "as of" time for ${locale}`, async () => {
				vi.useFakeTimers({ toFake: ['Date'] });
				vi.setSystemTime(new Date(2026, 10, 28, 9, 5));
				try {
					const { client, container } = await loaded(locale);

					fetchMock.mockReturnValue(failure());
					await refetch(client);

					await vi.waitFor(() => expect(stale(container)).not.toBeNull());
					expect(stale(container)!.textContent.replace(/\s+/g, ' ').trim()).toBe(asOf);
				} finally {
					vi.useRealTimers();
				}
			});
		}

		it('shifts the top block below the indicator only while Stale', async () => {
			const { client, container } = await loaded();
			const row = container.querySelector('svg.lucide-cloud-sun')!.parentElement!;
			const normalTop = row.getBoundingClientRect().top;

			fetchMock.mockReturnValue(failure());
			await refetch(client);
			await vi.waitFor(() => expect(stale(container)).not.toBeNull());
			const indicatorBottom = stale(container)!.getBoundingClientRect().bottom;
			expect(row.getBoundingClientRect().top).toBeGreaterThanOrEqual(indicatorBottom);

			fetchMock.mockReturnValue(ok(body()));
			await refetch(client);
			await vi.waitFor(() => expect(stale(container)).toBeNull());
			expect(row.getBoundingClientRect().top).toBe(normalTop);
		});

		it('shows only the icon, with no caption or error text, when the first fetch fails', async () => {
			const screen = await renderPanel(failure());

			await vi.waitFor(() => expect(stale(screen.container)).not.toBeNull());
			expect(stale(screen.container)!.querySelector('svg.lucide-refresh-cw-off')).not.toBeNull();
			expect(screen.container.textContent?.trim()).toBe('');
		});

		it('removes the indicator when a later refetch succeeds', async () => {
			const { client, container } = await loaded();
			fetchMock.mockReturnValue(failure());
			await refetch(client);
			await vi.waitFor(() => expect(stale(container)).not.toBeNull());

			fetchMock.mockReturnValue(ok(body({ temp: 64 })));
			await refetch(client);

			await expect.element(text('64°')).toBeVisible();
			expect(stale(container)).toBeNull();
		});
	});
});
