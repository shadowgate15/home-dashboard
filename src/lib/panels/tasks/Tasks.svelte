<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import StaleIndicator, { STALE_TOP_PADDING } from '../StaleIndicator.svelte';
	import { dueLabel } from './dueLabel';
	import { createTasksQuery } from './query';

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
				{@const due = task.due && dueLabel(task.due, now ?? new Date(), locale, timeZone)}
				<li
					class="flex shrink-0 gap-[3cqi] text-[5.5cqi] leading-tight"
					style:margin-left="{task.depth * 1.25}rem"
				>
					<span
						data-priority-ring
						class="mt-[0.3em] size-[1em] shrink-0 rounded-full border-2 {(task.priority &&
							RING[task.priority]) ||
							'border-muted'}"
					></span>
					<div class="min-w-0 flex-1">
						<div class="wrap-anywhere">{task.content}</div>
						{#if task.description}
							<div class="truncate text-[0.75em] text-muted">{task.description}</div>
						{/if}
						{#if due || task.labels?.length}
							<div class="flex flex-wrap gap-x-[2cqi] text-[0.75em]">
								{#if due}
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
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>
