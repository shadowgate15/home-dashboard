import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { GET } from './+server';

vi.mock('$app/env/private', () => ({
	WEATHER_LATITUDE: 41.88,
	WEATHER_LONGITUDE: -87.63,
	WEATHER_UNITS: 'imperial'
}));

const TTL = 10 * 60 * 1000;

const fixture = (over: { code?: number; isDay?: number } = {}) => ({
	current: {
		temperature_2m: 61.6,
		apparent_temperature: 58.4,
		weather_code: over.code ?? 2,
		is_day: over.isDay ?? 1
	},
	daily: {
		temperature_2m_max: [68.5],
		temperature_2m_min: [49.2],
		precipitation_probability_max: [35]
	}
});

const json = (body: unknown, status = 200) =>
	Promise.resolve(new Response(JSON.stringify(body), { status }));

const call = () => GET({} as Parameters<typeof GET>[0]);

let fetchMock: Mock<typeof fetch>;

beforeEach(() => {
	vi.useFakeTimers();
	fetchMock = vi.fn<typeof fetch>();
	vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('GET /api/weather', () => {
	it('maps the Open-Meteo response to the Weather shape with rounded temperatures', async () => {
		fetchMock.mockReturnValueOnce(json(fixture()));

		const res = await call();

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			current: { temp: 62, feelsLike: 58, code: 2, isDay: true },
			today: { high: 69, low: 49, precipChance: 35 }
		});
	});

	it('asks upstream for the configured location and units with timezone=auto', async () => {
		fetchMock.mockReturnValueOnce(json(fixture()));
		await vi.advanceTimersByTimeAsync(TTL * 10);

		await call();

		const url = fetchMock.mock.calls[0][0] as URL;
		expect(url.origin).toBe('https://api.open-meteo.com');
		expect(url.searchParams.get('latitude')).toBe('41.88');
		expect(url.searchParams.get('longitude')).toBe('-87.63');
		expect(url.searchParams.get('timezone')).toBe('auto');
		expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
	});

	it('does not fetch again within 10 minutes, and does after', async () => {
		await vi.advanceTimersByTimeAsync(TTL * 20);
		fetchMock.mockImplementation(() => Promise.resolve(Response.json(fixture())));

		await call();
		await vi.advanceTimersByTimeAsync(TTL - 1);
		await call();
		expect(fetchMock).toHaveBeenCalledTimes(1);

		await vi.advanceTimersByTimeAsync(1);
		await call();
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it('returns 502 when upstream fails, even while an expired entry exists', async () => {
		await vi.advanceTimersByTimeAsync(TTL * 30);
		fetchMock.mockReturnValueOnce(json(fixture()));
		expect((await call()).status).toBe(200);

		await vi.advanceTimersByTimeAsync(TTL + 1);
		fetchMock.mockReturnValueOnce(json({}, 500));
		expect((await call()).status).toBe(502);
	});

	it('returns 502 when upstream returns unusable data, and does not cache it', async () => {
		await vi.advanceTimersByTimeAsync(TTL * 40);
		fetchMock.mockReturnValueOnce(json({ current: {} }));
		expect((await call()).status).toBe(502);

		fetchMock.mockReturnValueOnce(json(fixture()));
		expect((await call()).status).toBe(200);
	});

	it('returns 502 when the network request throws', async () => {
		await vi.advanceTimersByTimeAsync(TTL * 50);
		fetchMock.mockRejectedValueOnce(new TypeError('offline'));
		expect((await call()).status).toBe(502);
	});
});
