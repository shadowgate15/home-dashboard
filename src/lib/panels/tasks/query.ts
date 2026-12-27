import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { descendantIds, insertAdded, restoreRows } from './tree';
import {
	ADD_FAILURE_REASONS,
	type AddFailure,
	type AddTaskRequest,
	type TaskRow,
	type TasksResponse
} from './types';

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
			const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/complete`, {
				method: 'POST',
				// Without it SvelteKit's CSRF check treats the bodyless POST as a form and, behind the
				// ingress, answers 403.
				headers: { 'Content-Type': 'application/json' }
			});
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

const ADD_FAILURES = new Set<string>(ADD_FAILURE_REASONS);

/** Why an Add failed, as the Kiosk tells it: the Host's reasons and two of its own. */
export type AddErrorReason = AddFailure['reason'] | 'host-unreachable' | 'unknown';

/**
 * Why an Add failed: the Host's reason, 'host-unreachable' when the Kiosk's own fetch threw,
 * or 'unknown' for a reply that carries no reason.
 */
export class AddError extends Error {
	constructor(
		readonly reason: AddErrorReason,
		/** Only for 'rejected': Todoist's own error text. */
		readonly detail?: string
	) {
		super(`Add failed: ${reason}`);
	}
}

/**
 * Adds a Task. Not optimistic: the Task is shown only once Todoist confirms it. The returned
 * row then goes into the Tasks list where Todoist puts it, and the list is refetched for the
 * final order. A failure changes nothing in the cache; section-missing refetches it. Retries
 * are manual only, and resend the same requestId.
 */
export function createAddMutation() {
	const client = useQueryClient();
	return createMutation<TaskRow, AddError, AddTaskRequest>(() => ({
		mutationFn: async (add) => {
			let res: Response;
			try {
				res = await fetch('/api/tasks', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify(add)
				});
			} catch {
				throw new AddError('host-unreachable');
			}
			if (res.status === 201) return (await res.json()) as TaskRow;
			const body = (await res.json().catch(() => undefined)) as Partial<AddFailure> | undefined;
			const reason = body?.reason && ADD_FAILURES.has(body.reason) ? body.reason : 'unknown';
			throw new AddError(reason, typeof body?.message === 'string' ? body.message : undefined);
		},
		onSuccess: async (row) => {
			await client.cancelQueries({ queryKey: TASKS_KEY });
			client.setQueryData<TasksResponse>(TASKS_KEY, (old) =>
				old?.configured && 'tasks' in old
					? { ...old, tasks: insertAdded(old.tasks, row, old.sections) }
					: old
			);
			void client.invalidateQueries({ queryKey: TASKS_KEY });
		},
		onError: (err) => {
			// The chosen Section was deleted in Todoist: refetch, so the sheet offers only live ones.
			if (err.reason === 'section-missing') void client.invalidateQueries({ queryKey: TASKS_KEY });
		}
	}));
}

/**
 * A random v4 UUID for an Add's `requestId`. `crypto.randomUUID` needs a secure context, which
 * the Kiosk's plain-HTTP LAN page isn't, but `crypto.getRandomValues` works everywhere.
 */
export function draftRequestId(): string {
	const b = crypto.getRandomValues(new Uint8Array(16));
	b[6] = (b[6] & 0x0f) | 0x40;
	b[8] = (b[8] & 0x3f) | 0x80;
	const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
	return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
