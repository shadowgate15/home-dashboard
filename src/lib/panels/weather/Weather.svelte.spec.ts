import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import WeatherHarness from './WeatherHarness.svelte';

type Body = {
	current: { temp: number; feelsLike: number; code: number; isDay: boolean };
	today: { high: number; low: number; precipChance: number };
};

const body = (current: Partial<Body['current']> = {}): Body => ({
	current: { temp: 62, feelsLike: 58, code: 2, isDay: true, ...current },
	today: { high: 69, low: 49, precipChance: 35 }
});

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
	return render(WeatherHarness, { client });
}

const ok = (data: Body) => Promise.resolve(Response.json(data));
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
});
