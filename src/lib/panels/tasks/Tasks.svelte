<script lang="ts">
	import { dueLabel } from './dueLabel';
	import { createTasksQuery } from './query';

	// All default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone, now }: { locale?: string; timeZone?: string; now?: Date } = $props();

	// API priority 4 is p1. Anything else (1, or absent) is the muted default.
	const RING: Record<number, string> = { 4: 'border-p1', 3: 'border-p2', 2: 'border-p3' };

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
				{@const due = task.due && dueLabel(task.due, now ?? new Date(), locale, timeZone)}
				<li class="flex shrink-0 gap-[3cqi] text-[5.5cqi] leading-tight">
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
