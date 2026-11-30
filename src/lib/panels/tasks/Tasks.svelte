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
		<ul data-scroll class="flex h-full flex-col gap-[2cqi] overflow-y-auto p-[3cqi]">
			{#each query.data.tasks as task (task.id)}
				<li class="shrink-0 text-[5.5cqi] leading-tight wrap-anywhere">{task.content}</li>
			{/each}
		</ul>
	{/if}
</div>
