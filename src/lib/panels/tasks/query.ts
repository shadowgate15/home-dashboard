import { createMutation, createQuery, useQueryClient } from '@tanstack/svelte-query';
import { fetchPanel } from '../fetchPanel';
import { insertAdded } from './tree';
import {
	ADD_FAILURE_REASONS,
	taskList,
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
		queryFn: () => fetchPanel<TasksResponse>('tasks'),
		refetchInterval: TASKS_REFETCH_MS,
		refetchOnReconnect: true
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
			client.setQueryData<TasksResponse>(TASKS_KEY, (old) => {
				const list = taskList(old);
				return list ? { ...list, tasks: insertAdded(list.tasks, row, list.sections) } : old;
			});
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
