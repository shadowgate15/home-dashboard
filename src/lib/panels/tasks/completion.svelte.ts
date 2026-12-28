import { createMutation, useQueryClient } from '@tanstack/svelte-query';
import { SvelteMap, SvelteSet } from 'svelte/reactivity';
import { TASKS_KEY } from './query';
import { descendantIds, hasPendingAncestor, restoreRows } from './tree';
import { taskList, type TaskDue, type TaskRow, type TasksResponse } from './types';

/** How long a tapped Task can still be un-completed before the request is sent. */
export const UNDO_MS = 5000;
/** How long a recurring Task's next due stays flashed. */
const FLASH_MS = 4000;

/**
 * Where a Task's completion stands:
 * - `undoable`: tapped, nothing sent yet; another tap undoes it.
 * - `sent`: the request is in flight and can't be undone.
 * - `failed`: rolled back. It stays, with no timer, until the Task is tapped again or leaves the
 *   list, so whoever next looks at the Kiosk sees it.
 */
export type CompletionPhase = 'undoable' | 'sent' | 'failed';

export type RowCompletion = {
	/** Undefined while the Task isn't being completed. */
	phase?: CompletionPhase;
	/** Whether the Task itself is being completed: undoable or sent. */
	pending: boolean;
	/** Whether the Task or one above it is being completed. */
	struck: boolean;
	/** How many subtasks this Task's own completion also completes; 0 when it has none under way. */
	subtasks: number;
	/** Set once a recurring Task is completed; `next` is its new due, once a refetch brings one. */
	completed?: { next?: TaskDue };
};

/** One comparable string per due, so a time-only move (same day) counts as moved. */
const dueKey = (due?: TaskDue) => due && (due.instant ?? `${due.date}T${due.time ?? ''}`);

/**
 * Owns completing Tasks, from the tap to the settled list: the undo window, the request, the
 * optimistic removal and its rollback, the refetch, and the flash of a recurring Task's next due.
 * Call it while a component initialises, with that component's Tasks query. Every timer is
 * cleared when the component unmounts.
 */
export function createCompletion(query: {
	readonly data: TasksResponse | undefined;
	readonly dataUpdatedAt: number;
}) {
	const client = useQueryClient();
	const list = $derived(taskList(query.data));
	const byId = $derived(new SvelteMap(list?.tasks.map((t) => [t.id, t])));

	// Client state keyed by id, so a refetch mid-window keeps a Task's phase.
	const phases = $state<Record<string, CompletionPhase>>({});
	const pending = $derived(
		Object.fromEntries(Object.entries(phases).filter(([, phase]) => phase !== 'failed'))
	);
	// Recurring Tasks whose completion succeeded and that await the refetch carrying their next
	// due: the due they were sent with and the fetch time. `flash` holds the next due once it has
	// moved. If the refetch brings no new due (e.g. Todoist lagged), the marker is dropped, so
	// nothing sticks.
	const awaiting = $state<Record<string, { due?: string; at: number }>>({});
	const flash = $state<Record<string, TaskDue>>({});
	const undoTimers = new SvelteMap<string, ReturnType<typeof setTimeout>>();
	const flashTimers = new SvelteMap<string, ReturnType<typeof setTimeout>>();

	let inFlight = 0;

	// All the lifecycle's callbacks are here, not on mutate(): TanStack runs those only for the
	// latest call, so an overlapping earlier completion would never clean up.
	const mutation = createMutation<void, Error, TaskRow, { previous: TasksResponse | undefined }>(
		() => ({
			retry: 1,
			mutationFn: async ({ id }) => {
				const res = await fetch(`/api/tasks/${encodeURIComponent(id)}/complete`, {
					method: 'POST',
					// Without it SvelteKit's CSRF check treats the bodyless POST as a form and, behind the
					// ingress, answers 403.
					headers: { 'Content-Type': 'application/json' }
				});
				if (!res.ok) throw new Error(`Complete responded ${res.status}`);
			},
			// Removes the Task and its subtasks (as Todoist does), or keeps a recurring one in place for
			// the refetch to move to its next date.
			onMutate: async ({ id }) => {
				await client.cancelQueries({ queryKey: TASKS_KEY });
				const previous = client.getQueryData<TasksResponse>(TASKS_KEY);
				client.setQueryData<TasksResponse>(TASKS_KEY, (old) => {
					const current = taskList(old);
					if (!current) return old;
					if (current.tasks.find((t) => t.id === id)?.due?.recurring) return old;
					const gone = descendantIds(current.tasks, id).add(id);
					return { ...current, tasks: current.tasks.filter((t) => !gone.has(t.id)) };
				});
				return { previous };
			},
			onSuccess: (_data, { id, due }) => {
				delete phases[id];
				if (due?.recurring) awaiting[id] = { due: dueKey(due), at: query.dataUpdatedAt };
			},
			// Puts back only this Task and its subtasks, so another completion in flight stays removed.
			onError: (_err, { id }, context) => {
				const previous = taskList(context?.previous);
				if (previous) {
					const back = descendantIds(previous.tasks, id).add(id);
					client.setQueryData<TasksResponse>(TASKS_KEY, (old) => {
						const current = taskList(old);
						if (!current) return previous;
						const known = new SvelteSet(current.sections.map((s) => s.id));
						return {
							...current,
							sections: [...current.sections, ...previous.sections.filter((s) => !known.has(s.id))],
							tasks: restoreRows(current.tasks, previous.tasks, back)
						};
					});
				}
				phases[id] = 'failed';
			},
			onSettled: () => {
				// Only the last completion in flight refetches, so an early one can't resurrect the
				// others. An Add in flight doesn't count: if it fails, it leaves the list as it is.
				if (--inFlight === 0) void client.invalidateQueries({ queryKey: TASKS_KEY });
			}
		})
	);

	function undo(id: string) {
		clearTimeout(undoTimers.get(id));
		undoTimers.delete(id);
		delete phases[id];
	}

	// A Task that leaves the list mid-window was completed or deleted elsewhere: send nothing. One
	// that failed is forgotten. A sent one has left because of its own optimistic removal.
	$effect(() => {
		if (!list) return;
		for (const [id, phase] of Object.entries(phases))
			if (phase !== 'sent' && !byId.has(id)) undo(id);
	});

	// The refetch after a recurring completion: flash the next due if it moved, then clear.
	$effect(() => {
		if (!list) return;
		for (const [id, awaited] of Object.entries(awaiting)) {
			if (query.dataUpdatedAt === awaited.at) continue;
			delete awaiting[id];
			const next = byId.get(id)?.due;
			if (!next || dueKey(next) === awaited.due) continue;
			flash[id] = next;
			clearTimeout(flashTimers.get(id));
			flashTimers.set(
				id,
				setTimeout(() => {
					flashTimers.delete(id);
					delete flash[id];
				}, FLASH_MS)
			);
		}
	});

	$effect(() => () => {
		undoTimers.forEach(clearTimeout);
		flashTimers.forEach(clearTimeout);
	});

	return {
		/** A tap on the Task's circle: starts completing it, or undoes that before it is sent. */
		tap(task: TaskRow) {
			const { id } = task;
			if (phases[id] === 'sent') return;
			if (phases[id] === 'undoable') return undo(id);
			phases[id] = 'undoable';
			undoTimers.set(
				id,
				setTimeout(() => {
					undoTimers.delete(id);
					phases[id] = 'sent';
					inFlight++;
					mutation.mutate(task);
				}, UNDO_MS)
			);
		},
		/** What the Task's row shows of its completion. Reactive. */
		row(task: TaskRow): RowCompletion {
			const { id } = task;
			return {
				phase: phases[id],
				pending: id in pending,
				struck: hasPendingAncestor(byId, task, pending),
				subtasks: id in pending ? descendantIds(list?.tasks ?? [], id).size : 0,
				completed: id in flash ? { next: flash[id] } : id in awaiting ? {} : undefined
			};
		}
	};
}
