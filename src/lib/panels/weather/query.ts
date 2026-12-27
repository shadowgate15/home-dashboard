import { createQuery } from '@tanstack/svelte-query';
import { fetchPanel } from '../fetchPanel';
import type { WeatherReport } from './types';

export const WEATHER_REFETCH_MS = 5 * 60 * 1000;

export function createWeatherQuery() {
	return createQuery<WeatherReport>(() => ({
		queryKey: ['weather'],
		queryFn: () => fetchPanel<WeatherReport>('weather'),
		refetchInterval: WEATHER_REFETCH_MS
	}));
}
