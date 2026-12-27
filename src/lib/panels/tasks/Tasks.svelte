<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import StaleIndicator, { STALE_TOP_PADDING } from '../StaleIndicator.svelte';
	import { flushSync, onDestroy } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import AddSheet from './AddSheet.svelte';
	import { dueLabel } from './dueLabel';
	import { createTasksQuery, createCompleteMutation } from './query';
	import { PRIORITY_RING, toDisplayPriority } from './priority';
	import { descendantIds, hasPendingAncestor } from './tree';
	import type { TaskDue, TaskRow } from './types';

	// How long a tapped Task can still be un-completed before the request is sent.
	const UNDO_MS = 5000;
	// How long "✓ Done · next …" replaces a recurring Task's due label.
	const FLASH_MS = 4000;

	// All default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone, now }: { locale?: string; timeZone?: string; now?: Date } = $props();

	const query = createTasksQuery();

	const data = $derived(query.data);
	const problem = $derived(data?.configured && 'problem' in data ? data.problem : undefined);
	const list = $derived(data?.configured && 'tasks' in data ? data : undefined);
	// Stale: the query errored while earlier data exists. Setup problems are never Stale.
	const isStale = $derived(query.isError && !!list);

	const complete = createCompleteMutation();

	let adding = $state(false);
	// flushSync, so the title field exists and takes focus inside the tap's gesture.
	const openAdd = () => flushSync(() => (adding = true));

	// Pending Tasks are client state keyed by id, so a refetch mid-window keeps them struck.
	// `sent` marks those whose window ended and whose mutation is in flight: they can no
	// longer be undone.
	let pending = $state<Record<string, true>>({});
	let sent = $state<Record<string, true>>({});
	// Recurring Tasks whose completion succeeded and that await the refetch carrying their next
	// due: taskId -> the due they were sent with and the fetch time. `flash` holds the label
	// shown once that due has moved. If the refetch brings no new due (e.g. Todoist lagged),
	// the marker is dropped and the normal due label returns, so nothing sticks.
	let awaiting = $state<Record<string, { due?: string; at: number }>>({});
	let flash = $state<Record<string, string>>({});
	// Tasks whose completion failed and was rolled back. The message stays, with no timer, until
	// the Task is tapped again or leaves the list, so whoever next looks at the Kiosk sees it.
	let failed = $state<Record<string, true>>({});
	const timers = new SvelteMap<string, ReturnType<typeof setTimeout>>();

	/** One comparable string per due, so a time-only move (same day) counts as moved. */
	const dueKey = (due?: TaskDue) => due && (due.instant ?? `${due.date}T${due.time ?? ''}`);

	function cancel(id: string) {
		clearTimeout(timers.get(id));
		timers.delete(id);
		delete pending[id];
	}

	function toggleComplete(task: TaskRow) {
		const { id } = task;
		if (sent[id]) return;
		if (id in pending) return cancel(id); // undo: nothing is sent
		delete failed[id];
		pending[id] = true;
		timers.set(
			id,
			setTimeout(() => {
				timers.delete(id);
				sent[id] = true;
				// The per-call promise, not mutate() callbacks: TanStack runs those only for the
				// latest mutate(), so an overlapping earlier completion would never clean up.
				complete
					.mutateAsync(id)
					.then(() => {
						if (task.due?.recurring)
							awaiting[id] = { due: dueKey(task.due), at: query.dataUpdatedAt };
					})
					.catch(() => {
						failed[id] = true; // the mutation's onError has rolled the Task back
					})
					.finally(() => {
						delete sent[id];
						delete pending[id];
					});
			}, UNDO_MS)
		);
	}

	// A pending Task that vanishes from a refetch was completed or deleted elsewhere: send nothing.
	$effect(() => {
		if (!list) return;
		const ids = new Set(list.tasks.map((t) => t.id));
		for (const id of Object.keys(pending)) if (!ids.has(id) && !sent[id]) cancel(id);
		for (const id of Object.keys(failed)) if (!ids.has(id)) delete failed[id];
	});

	// The refetch after a recurring completion: flash the next due if it moved, then clear.
	$effect(() => {
		if (!list) return;
		for (const [id, awaited] of Object.entries(awaiting)) {
			if (query.dataUpdatedAt === awaited.at) continue;
			delete awaiting[id];
			const next = list.tasks.find((t) => t.id === id)?.due;
			if (!next || dueKey(next) === awaited.due) continue;
			flash[id] = dueLabel(next, now ?? new Date(), locale, timeZone).text;
			const key = `flash:${id}`;
			clearTimeout(timers.get(key));
			timers.set(
				key,
				setTimeout(() => {
					timers.delete(key);
					delete flash[id];
				}, FLASH_MS)
			);
		}
	});

	onDestroy(() => timers.forEach(clearTimeout));

	const problemMessages = {
		'token-rejected': 'Todoist token rejected',
		'project-missing': 'Tasks project not found'
	};
</script>

<div class="relative flex h-full flex-col">
	{#if isStale}
		<StaleIndicator dataUpdatedAt={query.dataUpdatedAt} {locale} {timeZone} />
	{/if}
	{#if data?.configured === false}
		<div class="flex flex-1 items-center justify-center p-[4cqi]">
			<p class="text-[5cqi] text-muted">Tasks not set up</p>
		</div>
	{:else if problem}
		<div class="flex flex-1 items-center justify-center p-[4cqi] text-center">
			<p class="text-[5cqi] text-muted">{problemMessages[problem]}</p>
		</div>
	{:else if list && list.tasks.length === 0}
		<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2cqi] p-[4cqi]">
			<Check class="size-[16cqi] text-muted" aria-hidden="true" />
			<p class="text-[5cqi] text-muted">All done</p>
		</div>
	{:else if list}
		{@const byId = new Map(list.tasks.map((t) => [t.id, t]))}
		{@const sections = new Map(list.sections.map((s) => [s.id, s.name]))}
		<ul
			data-scroll
			class="flex min-h-0 flex-1 flex-col gap-[2cqi] overflow-y-auto overscroll-contain p-[3cqi] {isStale
				? STALE_TOP_PADDING
				: ''}"
		>
			{#each list.tasks as task, i (task.id)}
				{#if task.sectionId && sections.has(task.sectionId) && list.tasks[i - 1]?.sectionId !== task.sectionId}
					<li
						data-section-header
						class="sticky top-[-3cqi] z-10 -mx-[3cqi] shrink-0 bg-surface px-[3cqi] py-[1cqi] text-[3cqi] font-semibold tracking-wider text-muted uppercase"
					>
						{sections.get(task.sectionId)}
					</li>
				{/if}
				{@const due = task.due && dueLabel(task.due, now ?? new Date(), locale, timeZone)}
				{@const isPending = task.id in pending}
				{@const struck = hasPendingAncestor(byId, task, pending)}
				{@const subtasks = isPending ? descendantIds(list.tasks, task.id).size : 0}
				<li
					class="flex shrink-0 gap-[2cqi] text-[5.5cqi] leading-tight"
					style:margin-left="{task.depth * 1.25}rem"
				>
					<button
						type="button"
						class="flex size-11 shrink-0 items-center justify-center"
						aria-label={isPending ? 'Undo' : 'Complete'}
						disabled={sent[task.id]}
						onclick={() => toggleComplete(task)}
					>
						<span
							data-priority-ring
							class="flex size-6 items-center justify-center rounded-full border-2 {PRIORITY_RING[
								toDisplayPriority(task.priority ?? 1)
							] ?? 'border-muted'} {isPending ? 'bg-accent text-canvas' : ''}"
						>
							{#if isPending}<Check class="size-4" aria-hidden="true" />{/if}
						</span>
					</button>
					<div class="min-w-0 flex-1 {struck ? 'opacity-50' : ''}">
						<div class="wrap-anywhere {struck ? 'line-through' : ''}">{task.content}</div>
						{#if task.description}
							<div class="truncate text-[0.75em] text-muted">{task.description}</div>
						{/if}
						{#if due || task.id in flash || task.id in awaiting || task.labels?.length}
							<div class="flex flex-wrap gap-x-[2cqi] text-[0.75em]">
								{#if task.id in flash}
									<span class="text-accent">✓ Done · next {flash[task.id]}</span>
								{:else if task.id in awaiting}
									<span class="text-accent">✓ Done</span>
								{:else if due}
									<span class="flex gap-[0.4em] {due.overdue ? 'text-danger' : 'text-accent'}">
										{#if task.due?.recurring}<span aria-label="Repeats">↻</span>{/if}
										<span>{due.text}</span>
									</span>
								{/if}
								{#each task.labels ?? [] as label (label)}
									<span class="text-muted">#{label}</span>
								{/each}
							</div>
						{/if}
						{#if isPending}
							<p class="text-[3.5cqi] text-muted">
								{subtasks
									? `Tap ✓ to undo · also completes ${subtasks} ${subtasks === 1 ? 'subtask' : 'subtasks'}`
									: 'Tap ✓ to undo'}
							</p>
							<div class="h-1 w-full overflow-hidden rounded bg-muted/30" aria-hidden="true">
								<div class="drain h-full bg-accent" style:--undo-ms="{UNDO_MS}ms"></div>
							</div>
						{:else if task.id in failed}
							<p role="alert" class="text-[4.5cqi] font-semibold text-danger">Couldn't complete</p>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
	{#if list}
		<div class="shrink-0 p-[3cqi] pt-0">
			<button
				type="button"
				class="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-muted/40 text-[5.5cqi] font-semibold text-text active:bg-muted/20"
				onclick={openAdd}
			>
				<Plus class="size-[6cqi]" aria-hidden="true" /> Add Task
			</button>
		</div>
	{/if}
	{#if adding}
		<AddSheet
			sections={list?.sections ?? []}
			{locale}
			{timeZone}
			{now}
			onclose={() => (adding = false)}
		/>
	{/if}
</div>

<style>
	.drain {
		animation: drain var(--undo-ms) linear forwards;
		transform-origin: left;
	}
	@keyframes drain {
		from {
			transform: scaleX(1);
		}
		to {
			transform: scaleX(0);
		}
	}
</style>
