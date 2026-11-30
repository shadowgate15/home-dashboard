<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import StaleIndicator, { STALE_TOP_PADDING } from '../StaleIndicator.svelte';
	import { onDestroy } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { dueLabel } from './dueLabel';
	import { createTasksQuery, createCompleteMutation, descendantIds, UNDO_MS } from './query';

	// How long "✓ Done · next …" replaces a recurring Task's due label.
	const FLASH_MS = 4000;

	// All default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone, now }: { locale?: string; timeZone?: string; now?: Date } = $props();

	// API priority 4 is p1. Anything else (1, or absent) is the muted default.
	const RING: Record<number, string> = { 4: 'border-p1', 3: 'border-p2', 2: 'border-p3' };

	const query = createTasksQuery();

	const data = $derived(query.data);
	const problem = $derived(data?.configured && 'problem' in data ? data.problem : undefined);
	const list = $derived(data?.configured && 'tasks' in data ? data : undefined);
	// Stale: the query errored while earlier data exists. Setup problems are never Stale.
	const isStale = $derived(query.isError && !!list);

	const complete = createCompleteMutation();

	// Pending Tasks are client state keyed by id (taskId -> commit time), so a refetch
	// mid-window keeps them struck. `sent` marks those whose window ended and whose
	// mutation is in flight: they can no longer be undone.
	let pending = $state<Record<string, number>>({});
	let sent = $state<Record<string, true>>({});
	// Recurring Tasks whose completion succeeded and that await the refetch carrying their next
	// date: taskId -> the due date and fetch time they were sent with. `flash` holds the label
	// shown once that date has moved. If the refetch brings no new date (e.g. Todoist lagged),
	// the marker is dropped and the normal due label returns, so nothing sticks.
	let awaiting = $state<Record<string, { date?: string; at: number }>>({});
	let flash = $state<Record<string, string>>({});
	const timers = new SvelteMap<string, ReturnType<typeof setTimeout>>();

	function cancel(id: string) {
		clearTimeout(timers.get(id));
		timers.delete(id);
		delete pending[id];
	}

	function tap(id: string, recurring: boolean, date?: string) {
		if (sent[id]) return;
		if (id in pending) return cancel(id); // undo: nothing is sent
		pending[id] = Date.now() + UNDO_MS;
		timers.set(
			id,
			setTimeout(() => {
				timers.delete(id);
				sent[id] = true;
				complete.mutate(id, {
					onSuccess: () => {
						if (recurring) awaiting[id] = { date, at: query.dataUpdatedAt };
					},
					onSettled: () => {
						delete sent[id];
						delete pending[id];
					}
				});
			}, UNDO_MS)
		);
	}

	// A pending Task that vanishes from a refetch was completed or deleted elsewhere: send nothing.
	$effect(() => {
		if (!list) return;
		const ids = new Set(list.tasks.map((t) => t.id));
		for (const id of Object.keys(pending)) if (!ids.has(id) && !sent[id]) cancel(id);
	});

	// The refetch after a recurring completion: flash the next date if it moved, then clear.
	$effect(() => {
		if (!list) return;
		for (const [id, a] of Object.entries(awaiting)) {
			if (query.dataUpdatedAt === a.at) continue;
			delete awaiting[id];
			const next = list.tasks.find((t) => t.id === id)?.due;
			if (!next || next.date === a.date) continue;
			flash[id] = dueLabel(next, now ?? new Date(), locale, timeZone).text;
			timers.set(
				`flash:${id}`,
				setTimeout(() => {
					timers.delete(`flash:${id}`);
					delete flash[id];
				}, FLASH_MS)
			);
		}
	});

	onDestroy(() => timers.forEach(clearTimeout));

	const messages = {
		'token-rejected': 'Todoist token rejected',
		'project-missing': 'Tasks project not found'
	};
</script>

<div class="relative h-full">
	{#if isStale}
		<StaleIndicator dataUpdatedAt={query.dataUpdatedAt} {locale} {timeZone} />
	{/if}
	{#if data?.configured === false}
		<div class="flex h-full items-center justify-center p-[4cqi]">
			<p class="text-[5cqi] text-muted">Tasks not set up</p>
		</div>
	{:else if problem}
		<div class="flex h-full items-center justify-center p-[4cqi] text-center">
			<p class="text-[5cqi] text-muted">{messages[problem]}</p>
		</div>
	{:else if list && list.tasks.length === 0}
		<div class="flex h-full flex-col items-center justify-center gap-[2cqi] p-[4cqi]">
			<Check class="size-[16cqi] text-muted" aria-hidden="true" />
			<p class="text-[5cqi] text-muted">All done</p>
		</div>
	{:else if list}
		{@const byId = new Map(list.tasks.map((t) => [t.id, t]))}
		{@const sections = new Map(list.sections.map((s) => [s.id, s.name]))}
		<ul
			data-scroll
			class="flex h-full flex-col gap-[2cqi] overflow-y-auto overscroll-contain p-[3cqi] {isStale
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
				{@const struck = (() => {
					for (
						let t: typeof task | undefined = task;
						t;
						t = t.parentId ? byId.get(t.parentId) : undefined
					)
						if (t.id in pending) return true;
					return false;
				})()}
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
						onclick={() => tap(task.id, !!task.due?.recurring, task.due?.date)}
					>
						<span
							data-priority-ring
							class="flex size-6 items-center justify-center rounded-full border-2 {(task.priority &&
								RING[task.priority]) ||
								'border-muted'} {isPending ? 'bg-accent text-canvas' : ''}"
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
								<div class="drain h-full bg-accent"></div>
							</div>
						{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.drain {
		animation: drain 5000ms linear forwards;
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
