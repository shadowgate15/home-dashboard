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
};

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
		}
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
	url.searchParams.set('forecast_days', '1');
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
