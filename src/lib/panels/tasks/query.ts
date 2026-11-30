import { createQuery } from '@tanstack/svelte-query';
import type { TasksResponse } from './types';

export const TASKS_REFETCH_MS = 30 * 1000;

export function createTasksQuery() {
	return createQuery<TasksResponse>(() => ({
		queryKey: ['tasks'],
		queryFn: async () => {
			const res = await fetch('/api/tasks');
			if (!res.ok) throw new Error(`Tasks responded ${res.status}`);
			return (await res.json()) as TasksResponse;
		},
		refetchInterval: TASKS_REFETCH_MS,
		refetchOnReconnect: true
	}));
}
