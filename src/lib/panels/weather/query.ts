import { createQuery } from '@tanstack/svelte-query';
import type { WeatherReport } from './types';

export const WEATHER_REFETCH_MS = 5 * 60 * 1000;

export function createWeatherQuery() {
	return createQuery<WeatherReport>(() => ({
		queryKey: ['weather'],
		queryFn: async () => {
			const res = await fetch('/api/weather');
			if (!res.ok) throw new Error(`Weather responded ${res.status}`);
			return (await res.json()) as WeatherReport;
		},
		refetchInterval: WEATHER_REFETCH_MS
	}));
}
