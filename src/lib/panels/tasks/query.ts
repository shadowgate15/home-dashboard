import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import type { TaskRow, TasksResponse } from './types';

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

/** The ids of every Task nested under `id`, at any depth. */
export function descendantIds(tasks: TaskRow[], id: string): Set<string> {
	const found = new Set<string>();
	let grew = true;
	while (grew) {
		grew = false;
		for (const t of tasks)
			if (t.parentId && (t.parentId === id || found.has(t.parentId)) && !found.has(t.id)) {
				found.add(t.id);
				grew = true;
			}
	}
	return found;
}

/**
 * Completes a Task: removes it and its subtasks (as Todoist does), or keeps a recurring one
 * in place for the refetch to move to its next date. Restores it optimistically, restores it on failure (no Stale). */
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
			client.setQueryData<TasksResponse>(['tasks'], (old) => {
				if (!old?.configured || !('tasks' in old)) return old;
				if (old.tasks.find((t) => t.id === id)?.due?.recurring) return old;
				const gone = descendantIds(old.tasks, id).add(id);
				return { ...old, tasks: old.tasks.filter((t) => !gone.has(t.id)) };
			});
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
