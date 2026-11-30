import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { descendantIds, restoreRows } from './tree';
import type { TasksResponse } from './types';

export const TASKS_REFETCH_MS = 30 * 1000;
export const TASKS_KEY = ['tasks'] as const;

export function createTasksQuery() {
	return createQuery<TasksResponse>(() => ({
		queryKey: TASKS_KEY,
		queryFn: async () => {
			const res = await fetch('/api/tasks');
			if (!res.ok) throw new Error(`Tasks responded ${res.status}`);
			return (await res.json()) as TasksResponse;
		},
		refetchInterval: TASKS_REFETCH_MS,
		refetchOnReconnect: true
	}));
}

/**
 * Completes a Task: removes it and its subtasks (as Todoist does), or keeps a recurring one
 * in place for the refetch to move to its next date. Removes it optimistically; on failure puts back
 * only this Task and its subtasks (no Stale), so another completion still in flight stays removed. */
export function createCompleteMutation() {
	const client = useQueryClient();
	return createMutation<void, Error, string, { previous: TasksResponse | undefined }>(() => ({
		retry: 1,
		mutationFn: async (id) => {
			const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/complete`, { method: 'POST' });
			if (!res.ok) throw new Error(`Complete responded ${res.status}`);
		},
		onMutate: async (id) => {
			await client.cancelQueries({ queryKey: TASKS_KEY });
			const previous = client.getQueryData<TasksResponse>(TASKS_KEY);
			client.setQueryData<TasksResponse>(TASKS_KEY, (old) => {
				if (!old?.configured || !('tasks' in old)) return old;
				if (old.tasks.find((t) => t.id === id)?.due?.recurring) return old;
				const gone = descendantIds(old.tasks, id).add(id);
				return { ...old, tasks: old.tasks.filter((t) => !gone.has(t.id)) };
			});
			return { previous };
		},
		onError: (_err, id, context) => {
			const previous = context?.previous;
			if (!previous?.configured || !('tasks' in previous)) return;
			const back = descendantIds(previous.tasks, id).add(id);
			client.setQueryData<TasksResponse>(TASKS_KEY, (current) => {
				if (!current?.configured || !('tasks' in current)) return previous;
				const known = new Set(current.sections.map((s) => s.id));
				return {
					...current,
					sections: [...current.sections, ...previous.sections.filter((s) => !known.has(s.id))],
					tasks: restoreRows(current.tasks, previous.tasks, back)
				};
			});
		},
		onSettled: () => {
			// Only the last pending completion refetches, so an early one can't resurrect the others.
			if (client.isMutating() === 1) void client.invalidateQueries({ queryKey: TASKS_KEY });
		}
	}));
}
