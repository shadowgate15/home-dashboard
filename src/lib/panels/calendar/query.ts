import { createQuery } from '@tanstack/svelte-query';
import type { CalendarResponse } from './types';

export const CALENDAR_REFETCH_MS = 5 * 60 * 1000;

export function createCalendarQuery() {
	return createQuery<CalendarResponse>(() => ({
		queryKey: ['calendar'],
		queryFn: async () => {
			const res = await fetch('/api/calendar');
			if (!res.ok) throw new Error(`Calendar responded ${res.status}`);
			return (await res.json()) as CalendarResponse;
		},
		refetchInterval: CALENDAR_REFETCH_MS
	}));
}
