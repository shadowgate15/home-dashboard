<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import { flushSync } from 'svelte';
	import PanelFrame from '../PanelFrame.svelte';
	import AddSheet from './AddSheet.svelte';
	import { createCompletion, UNDO_MS } from './completion.svelte';
	import { dueLabel } from './dueLabel';
	import { createTasksQuery } from './query';
	import { PRIORITY_RING, toDisplayPriority } from './priority';
	import { taskList, type TaskDue, type TaskList } from './types';

	// All default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone, now }: { locale?: string; timeZone?: string; now?: Date } = $props();

	const query = createTasksQuery();

	const data = $derived(query.data);
	const list = $derived(taskList(data));

	const completion = createCompletion(query);
	const describeDue = (due: TaskDue) => dueLabel(due, now ?? new Date(), locale, timeZone);

	let adding = $state(false);
	// flushSync, so the title field exists and takes focus inside the tap's gesture.
	const openAdd = () => flushSync(() => (adding = true));

	const problemMessages = {
		'token-rejected': 'Todoist token rejected',
		'project-missing': 'Tasks project not found'
	};
	const setupMessage = $derived.by(() => {
		if (data?.configured === false) return 'Tasks not set up';
		if (data && 'problem' in data) return problemMessages[data.problem];
	});
</script>

<PanelFrame {query} data={list} message={setupMessage} {locale} {timeZone}>
	{#snippet children(list: TaskList)}
		{#if list.tasks.length === 0}
			<div class="flex min-h-0 flex-1 flex-col items-center justify-center gap-[2cqi] p-[4cqi]">
				<Check class="size-[16cqi] text-muted" aria-hidden="true" />
				<p class="text-[5cqi] text-muted">All done</p>
			</div>
		{:else}
			{@const sections = new Map(list.sections.map((s) => [s.id, s.name]))}
			<ul
				data-scroll
				class="flex min-h-0 flex-1 flex-col gap-[2cqi] overflow-y-auto overscroll-contain p-[3cqi]"
				data-clears-indicator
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
					{@const due = task.due && describeDue(task.due)}
					{@const { phase, pending, struck, subtasks, completed } = completion.row(task)}
					<li
						class="flex shrink-0 gap-[2cqi] text-[5.5cqi] leading-tight"
						style:margin-left="{task.depth * 1.25}rem"
					>
						<button
							type="button"
							class="flex size-11 shrink-0 items-center justify-center"
							aria-label={pending ? 'Undo' : 'Complete'}
							disabled={phase === 'sent'}
							onclick={() => completion.tap(task)}
						>
							<span
								data-priority-ring
								class="flex size-6 items-center justify-center rounded-full border-2 {PRIORITY_RING[
									toDisplayPriority(task.priority ?? 1)
								] ?? 'border-muted'} {pending ? 'bg-accent text-canvas' : ''}"
							>
								{#if pending}<Check class="size-4" aria-hidden="true" />{/if}
							</span>
						</button>
						<div class="min-w-0 flex-1 {struck ? 'opacity-50' : ''}">
							<div class="wrap-anywhere {struck ? 'line-through' : ''}">{task.content}</div>
							{#if task.description}
								<div class="truncate text-[0.75em] text-muted">{task.description}</div>
							{/if}
							{#if due || completed || task.labels?.length}
								<div class="flex flex-wrap gap-x-[2cqi] text-[0.75em]">
									{#if completed}
										<span class="text-accent">
											✓ Done{completed.next ? ` · next ${describeDue(completed.next).text}` : ''}
										</span>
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
							{#if pending}
								<p class="text-[3.5cqi] text-muted">
									{subtasks
										? `Tap ✓ to undo · also completes ${subtasks} ${subtasks === 1 ? 'subtask' : 'subtasks'}`
										: 'Tap ✓ to undo'}
								</p>
								<div class="h-1 w-full overflow-hidden rounded bg-muted/30" aria-hidden="true">
									<div class="drain h-full bg-accent" style:--undo-ms="{UNDO_MS}ms"></div>
								</div>
							{:else if phase === 'failed'}
								<p role="alert" class="text-[4.5cqi] font-semibold text-danger">
									Couldn't complete
								</p>
							{/if}
						</div>
					</li>
				{/each}
			</ul>
		{/if}
		<div class="shrink-0 p-[3cqi] pt-0">
			<button
				type="button"
				class="flex min-h-14 w-full items-center justify-center gap-2 rounded-xl border-2 border-muted/40 text-[5.5cqi] font-semibold text-text active:bg-muted/20"
				onclick={openAdd}
			>
				<Plus class="size-[6cqi]" aria-hidden="true" /> Add Task
			</button>
		</div>
	{/snippet}
</PanelFrame>

{#if adding}
	<AddSheet
		sections={list?.sections ?? []}
		{locale}
		{timeZone}
		{now}
		onclose={() => (adding = false)}
	/>
{/if}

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
