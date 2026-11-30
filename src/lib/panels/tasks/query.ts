import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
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

/** How long a tapped Task can still be un-completed before the request is sent. */
export const UNDO_MS = 5000;

/** Completes a Task: removes it optimistically, restores it on failure (no Stale). */
export function createCompleteMutation() {
	const client = useQueryClient();
	return createMutation<void, Error, string, { previous: TasksResponse | undefined }>(() => ({
		retry: 1,
		mutationFn: async (id) => {
			const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/complete`, { method: 'POST' });
			if (!res.ok) throw new Error(`Complete responded ${res.status}`);
		},
		onMutate: async (id) => {
			await client.cancelQueries({ queryKey: ['tasks'] });
			const previous = client.getQueryData<TasksResponse>(['tasks']);
			client.setQueryData<TasksResponse>(['tasks'], (old) =>
				old?.configured && 'tasks' in old
					? { ...old, tasks: old.tasks.filter((t) => t.id !== id) }
					: old
			);
			return { previous };
		},
		onError: (_err, _id, context) => {
			client.setQueryData(['tasks'], context?.previous);
		},
		onSettled: () => {
			// Only the last pending completion refetches, so an early one can't resurrect the others.
			if (client.isMutating() === 1) void client.invalidateQueries({ queryKey: ['tasks'] });
		}
	}));
}
