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
	},
	utc_offset_seconds: -6 * 3600,
	// Two days of local hours from 2026-11-28T00:00; hour i has temperature 40.4 + i.
	hourly: {
		time: Array.from({ length: 48 }, (_, i) => {
			const day = i < 24 ? '28' : '29';
			return `2026-11-${day}T${String(i % 24).padStart(2, '0')}:00`;
		}),
		temperature_2m: Array.from({ length: 48 }, (_, i) => 40.4 + i),
		weather_code: Array.from({ length: 48 }, (_, i) => i),
		is_day: Array.from({ length: 48 }, (_, i) => (i % 24 >= 7 && i % 24 < 17 ? 1 : 0)),
		precipitation_probability: Array.from({ length: 48 }, (_, i) => i * 2)
	}
});

const json = (body: unknown, status = 200) =>
	Promise.resolve(new Response(JSON.stringify(body), { status }));

const call = () => GET({} as Parameters<typeof GET>[0]);

let fetchMock: Mock<typeof fetch>;

beforeEach(() => {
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
	it('maps the Open-Meteo response to the Weather shape with rounded temperatures', async () => {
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

	it('returns 502 when the hourly forecast does not cover the next 4 hours', async () => {
		await vi.advanceTimersByTimeAsync(TTL * 6);
		const f = fixture();
		f.hourly.time = f.hourly.time.slice(0, 16);
		fetchMock.mockReturnValueOnce(json(f));

		expect((await call()).status).toBe(502);
	});

	it('rolls the 4 hours over midnight when the current hour is late in the day', async () => {
		await vi.advanceTimersByTimeAsync(TTL * 70);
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
});
