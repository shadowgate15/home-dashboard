<script lang="ts">
	import { createTasksQuery } from './query';

	const query = createTasksQuery();
</script>

<div class="h-full">
	{#if query.data?.configured === false}
		<div class="flex h-full items-center justify-center p-[4cqi]">
			<p class="text-[5cqi] text-muted">Tasks not set up</p>
		</div>
	{:else if query.data}
		{@const sections = new Map(query.data.sections.map((s) => [s.id, s.name]))}
		<ul data-scroll class="flex h-full flex-col gap-[2cqi] overflow-y-auto p-[3cqi]">
			{#each query.data.tasks as task, i (task.id)}
				{#if task.sectionId && sections.has(task.sectionId) && query.data.tasks[i - 1]?.sectionId !== task.sectionId}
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
