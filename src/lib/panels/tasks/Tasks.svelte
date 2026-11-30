<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import StaleIndicator, { STALE_TOP_PADDING } from '../StaleIndicator.svelte';
	import { onDestroy } from 'svelte';
	import { SvelteMap } from 'svelte/reactivity';
	import { createTasksQuery, createCompleteMutation, UNDO_MS } from './query';

	// Both default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone }: { locale?: string; timeZone?: string } = $props();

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
	const timers = new SvelteMap<string, ReturnType<typeof setTimeout>>();

	function cancel(id: string) {
		clearTimeout(timers.get(id));
		timers.delete(id);
		delete pending[id];
	}

	function tap(id: string) {
		if (sent[id]) return;
		if (id in pending) return cancel(id); // undo: nothing is sent
		pending[id] = Date.now() + UNDO_MS;
		timers.set(
			id,
			setTimeout(() => {
				timers.delete(id);
				sent[id] = true;
				complete.mutate(id, {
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
				{@const isPending = task.id in pending}
				<li
					class="flex shrink-0 items-center gap-[2cqi] text-[5.5cqi] leading-tight"
					style:margin-left="{task.depth * 1.25}rem"
				>
					<button
						type="button"
						class="flex size-11 shrink-0 items-center justify-center"
						aria-label={isPending ? 'Undo' : 'Complete'}
						disabled={sent[task.id]}
						onclick={() => tap(task.id)}
					>
						<span
							class="flex size-6 items-center justify-center rounded-full border-2 border-muted {isPending
								? 'bg-accent text-canvas'
								: ''}"
						>
							{#if isPending}<Check class="size-4" aria-hidden="true" />{/if}
						</span>
					</button>
					<div class="min-w-0 flex-1 {isPending ? 'opacity-50' : ''}">
						<p class="wrap-anywhere {isPending ? 'line-through' : ''}">{task.content}</p>
						{#if isPending}
							<p class="text-[3.5cqi] text-muted">Tap ✓ to undo</p>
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
