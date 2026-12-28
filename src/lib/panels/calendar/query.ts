import { createQuery } from '@tanstack/svelte-query';
import { fetchPanel } from '../fetchPanel';
import type { CalendarResponse } from './types';

export const CALENDAR_REFETCH_MS = 5 * 60 * 1000;

export function createCalendarQuery() {
	return createQuery<CalendarResponse>(() => ({
		queryKey: ['calendar'],
		queryFn: () => fetchPanel<CalendarResponse>('calendar'),
		refetchInterval: CALENDAR_REFETCH_MS
	}));
}
