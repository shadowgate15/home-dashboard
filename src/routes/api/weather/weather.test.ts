import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { RequestHandler } from './$types';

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
	},
	utc_offset_seconds: -6 * 3600,
	// Two days of hours from local midnight on 2026-11-28 (UTC-6), as unix seconds
	// (timeformat=unixtime); hour i has temperature 40.4 + i.
	hourly: {
		time: Array.from({ length: 48 }, (_, i) => Date.UTC(2026, 10, 28, 6 + i) / 1000),
		temperature_2m: Array.from({ length: 48 }, (_, i) => 40.4 + i),
		weather_code: Array.from({ length: 48 }, (_, i) => i),
		is_day: Array.from({ length: 48 }, (_, i) => (i % 24 >= 7 && i % 24 < 17 ? 1 : 0)),
		precipitation_probability: Array.from({ length: 48 }, (_, i) => i * 2)
	}
});

const json = (body: unknown, status = 200) =>
	Promise.resolve(new Response(JSON.stringify(body), { status }));

let GET: RequestHandler;
const call = () => GET({} as Parameters<RequestHandler>[0]);

let fetchMock: Mock<typeof fetch>;

beforeEach(async () => {
	// A fresh module per test, so no test sees another's cached response.
	vi.resetModules();
	({ GET } = await import('./+server'));
	vi.useFakeTimers();
	// 15:30 in the fixture's local time (UTC-6).
	vi.setSystemTime(new Date('2026-11-28T21:30:00Z'));
	fetchMock = vi.fn<typeof fetch>();
	vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

describe('GET /api/weather', () => {
	it('maps the Open-Meteo response to the WeatherReport shape with rounded temperatures', async () => {
		fetchMock.mockReturnValueOnce(json(fixture()));

		const res = await call();

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({
			current: { temp: 62, feelsLike: 58, code: 2, isDay: true },
			today: { high: 69, low: 49, precipChance: 35 },
			hours: [15, 16, 17, 18].map((h) => ({
				time: new Date(Date.UTC(2026, 10, 28, h + 6)).toISOString(),
				temp: Math.round(40.4 + h),
				code: h,
				isDay: h < 17,
				precipChance: h * 2
			}))
		});
	});

	it('asks upstream for the configured location and units with timezone=auto and unix times', async () => {
		fetchMock.mockReturnValueOnce(json(fixture()));

		await call();

		const url = fetchMock.mock.calls[0][0] as URL;
		expect(url.origin).toBe('https://api.open-meteo.com');
		expect(url.searchParams.get('latitude')).toBe('41.88');
		expect(url.searchParams.get('longitude')).toBe('-87.63');
		expect(url.searchParams.get('timezone')).toBe('auto');
		expect(url.searchParams.get('timeformat')).toBe('unixtime');
		expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
	});

	it('does not fetch again within 10 minutes, and does after', async () => {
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
		fetchMock.mockReturnValueOnce(json(fixture()));
		expect((await call()).status).toBe(200);

		await vi.advanceTimersByTimeAsync(TTL + 1);
		fetchMock.mockReturnValueOnce(json({}, 500));
		expect((await call()).status).toBe(502);
	});

	it('returns 502 when upstream returns unusable data, and does not cache it', async () => {
		fetchMock.mockReturnValueOnce(json({ current: {} }));
		expect((await call()).status).toBe(502);

		fetchMock.mockReturnValueOnce(json(fixture()));
		expect((await call()).status).toBe(200);
	});

	it('returns 502 when the network request throws', async () => {
		fetchMock.mockRejectedValueOnce(new TypeError('offline'));
		expect((await call()).status).toBe(502);
	});

	it('returns 502 when the hourly forecast does not cover the next 4 hours', async () => {
		const f = fixture();
		f.hourly.time = f.hourly.time.slice(0, 16);
		fetchMock.mockReturnValueOnce(json(f));

		expect((await call()).status).toBe(502);
	});

	it('rolls the 4 hours over midnight when the current hour is late in the day', async () => {
		vi.setSystemTime(new Date('2026-11-29T04:10:00Z')); // 22:10 local on the 28th
		fetchMock.mockReturnValueOnce(json(fixture()));

		const { hours } = (await (await call()).json()) as { hours: { time: string }[] };

		expect(hours.map((h) => h.time)).toEqual([
			'2026-11-29T04:00:00.000Z',
			'2026-11-29T05:00:00.000Z',
			'2026-11-29T06:00:00.000Z',
			'2026-11-29T07:00:00.000Z'
		]);
	});

	it('returns 4 consecutive real hours across a daylight-saving change', async () => {
		// Chicago falls back at 2026-11-01T07:00Z (02:00 CDT becomes 01:00 CST). The response
		// reports the offset in force after the change, which is wrong for the earlier hours.
		vi.setSystemTime(new Date('2026-11-01T05:40:00Z')); // 00:40 CDT
		const f = fixture();
		f.utc_offset_seconds = -6 * 3600;
		f.hourly.time = Array.from({ length: 48 }, (_, i) => Date.UTC(2026, 10, 1, 5 + i) / 1000);
		fetchMock.mockReturnValueOnce(json(f));

		const { hours } = (await (await call()).json()) as { hours: { time: string }[] };

		expect(hours.map((h) => h.time)).toEqual([
			'2026-11-01T05:00:00.000Z',
			'2026-11-01T06:00:00.000Z',
			'2026-11-01T07:00:00.000Z',
			'2026-11-01T08:00:00.000Z'
		]);
	});
});
