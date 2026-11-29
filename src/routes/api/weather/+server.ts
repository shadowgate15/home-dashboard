import { json } from '@sveltejs/kit';
import { WEATHER_LATITUDE, WEATHER_LONGITUDE, WEATHER_UNITS } from '$app/env/private';
import { cached } from '#lib/server/ttl-cache.ts';
import type { Weather } from '#lib/panels/weather/types.ts';
import type { RequestHandler } from './$types';

const TTL_MS = 10 * 60 * 1000;

type OpenMeteo = {
	current: {
		temperature_2m: number;
		apparent_temperature: number;
		weather_code: number;
		is_day: number;
	};
	daily: {
		temperature_2m_max: number[];
		temperature_2m_min: number[];
		precipitation_probability_max: (number | null)[];
	};
	utc_offset_seconds: number;
	hourly: {
		time: string[];
		temperature_2m: number[];
		weather_code: number[];
		is_day: number[];
		precipitation_probability: (number | null)[];
	};
};

const HOUR_MS = 60 * 60 * 1000;
const HOURS_SHOWN = 4;

// Open-Meteo's hourly `time` is local (timezone=auto) with no offset, so shift it by
// utc_offset_seconds to get the instant; the client then formats it in its own zone.
function toHours(raw: OpenMeteo, now: number): Weather['hours'] {
	const { hourly, utc_offset_seconds: offset } = raw;
	const instants = hourly.time.map((t) => Date.parse(`${t}:00Z`) - offset * 1000);
	const start = instants.findIndex((at) => at <= now && now < at + HOUR_MS);
	if (start < 0 || start + HOURS_SHOWN > instants.length) {
		throw new Error('Open-Meteo hourly forecast does not cover the next hours');
	}
	return Array.from({ length: HOURS_SHOWN }, (_, k) => {
		const i = start + k;
		const values = [hourly.temperature_2m[i], hourly.weather_code[i], hourly.is_day[i]];
		if (!values.every((n) => typeof n === 'number' && Number.isFinite(n))) {
			throw new Error('Open-Meteo returned unusable data');
		}
		return {
			time: new Date(instants[i]).toISOString(),
			temp: Math.round(hourly.temperature_2m[i]),
			code: hourly.weather_code[i],
			isDay: hourly.is_day[i] === 1,
			precipChance: Math.round(hourly.precipitation_probability[i] ?? 0)
		};
	});
}

function toWeather(raw: OpenMeteo): Weather {
	const { current, daily } = raw;
	const numbers = [
		current.temperature_2m,
		current.apparent_temperature,
		current.weather_code,
		current.is_day,
		daily.temperature_2m_max[0],
		daily.temperature_2m_min[0]
	];
	if (!numbers.every((n) => typeof n === 'number' && Number.isFinite(n))) {
		throw new Error('Open-Meteo returned unusable data');
	}
	return {
		current: {
			temp: Math.round(current.temperature_2m),
			feelsLike: Math.round(current.apparent_temperature),
			code: current.weather_code,
			isDay: current.is_day === 1
		},
		today: {
			high: Math.round(daily.temperature_2m_max[0]),
			low: Math.round(daily.temperature_2m_min[0]),
			precipChance: Math.round(daily.precipitation_probability_max[0] ?? 0)
		},
		hours: toHours(raw, Date.now())
	};
}

async function load(): Promise<Weather> {
	const url = new URL('https://api.open-meteo.com/v1/forecast');
	url.searchParams.set('latitude', String(WEATHER_LATITUDE));
	url.searchParams.set('longitude', String(WEATHER_LONGITUDE));
	url.searchParams.set('current', 'temperature_2m,apparent_temperature,weather_code,is_day');
	url.searchParams.set(
		'daily',
		'temperature_2m_max,temperature_2m_min,precipitation_probability_max'
	);
	url.searchParams.set(
		'hourly',
		'temperature_2m,weather_code,is_day,precipitation_probability'
	);
	url.searchParams.set('forecast_days', '2');
	url.searchParams.set('timezone', 'auto');
	url.searchParams.set('temperature_unit', WEATHER_UNITS === 'metric' ? 'celsius' : 'fahrenheit');

	const res = await fetch(url);
	if (!res.ok) throw new Error(`Open-Meteo responded ${res.status}`);
	return toWeather((await res.json()) as OpenMeteo);
}

export const GET: RequestHandler = async () => {
	try {
		return json(await cached('weather', TTL_MS, load));
	} catch (err) {
		console.error('weather: upstream failed', err);
		return json({ error: 'Weather is unavailable' }, { status: 502 });
	}
};
