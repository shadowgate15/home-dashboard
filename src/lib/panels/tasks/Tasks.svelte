<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import StaleIndicator, { STALE_TOP_PADDING } from '../StaleIndicator.svelte';
	import { createTasksQuery } from './query';

	// Both default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone }: { locale?: string; timeZone?: string } = $props();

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
				<li
					class="shrink-0 text-[5.5cqi] leading-tight wrap-anywhere"
					style:margin-left="{task.depth * 1.25}rem"
				>
					{task.content}
				</li>
			{/each}
		</ul>
	{/if}
</div>
