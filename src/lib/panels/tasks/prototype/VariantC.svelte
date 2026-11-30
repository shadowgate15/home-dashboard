<script lang="ts" module>
	export const name = 'Compact · tap to open, then Done';
</script>

<script lang="ts">
	/* eslint-disable -- PROTOTYPE, throwaway */
	// PROTOTYPE — Variant C. One line per Task, no checkboxes: nothing completes from a stray
	// tap. Tap a row to open it (description, labels, subtasks, a big Done button). Opening
	// another row closes the first; an open row closes itself after 10s. Done closes the Task
	// at once and drops it into a "Done today" tray at the bottom, struck through, until the
	// Nightly reload. Undo in the tray uses /reopen — subtasks don't come back (spike finding),
	// and recurring Tasks can't be undone.
	import Repeat from '@lucide/svelte/icons/repeat';
	import ChevronDown from '@lucide/svelte/icons/chevron-down';
	import RefreshCwOff from '@lucide/svelte/icons/refresh-cw-off';
	import { onDestroy } from 'svelte';
	import {
		PRIORITY_COLOR,
		complete,
		dueLabel,
		reopen,
		rows,
		store,
		type Row,
		type Task
	} from './store.svelte';

	const all = $derived(rows());
	let open = $state<string>();
	let doneToday = $state<{ task: Task; note: string; lost: number }[]>([]);
	let trayOpen = $state(false);
	let closeTimer: ReturnType<typeof setTimeout> | undefined;

	const childrenOf = (id: string) => all.filter((r) => r.parentId === id);
	// Subtasks are hidden until their parent is open.
	const visible = $derived(
		all.filter((r) => {
			let p = r.parentId;
			while (p) {
				if (p !== open && !isAncestorOfOpen(p)) return false;
				p = all.find((x) => x.id === p)?.parentId;
			}
			return true;
		})
	);
	function isAncestorOfOpen(id: string): boolean {
		let p = all.find((x) => x.id === open)?.parentId;
		while (p) {
			if (p === id) return true;
			p = all.find((x) => x.id === p)?.parentId;
		}
		return false;
	}

	function toggle(id: string) {
		open = open === id ? undefined : id;
		clearTimeout(closeTimer);
		if (open) closeTimer = setTimeout(() => (open = undefined), 10_000);
	}

	function done(row: Row) {
		clearTimeout(closeTimer);
		open = undefined;
		const task = $state.snapshot(store.tasks.find((t) => t.id === row.id)!) as Task;
		complete(row.id);
		const after = store.tasks.find((t) => t.id === row.id);
		doneToday = [
			{
				task,
				note: after?.due ? `next ${dueLabel(after.due).text}` : '',
				lost: row.childCount
			},
			...doneToday
		];
	}

	function undo(i: number) {
		const entry = doneToday[i];
		reopen(entry.task);
		doneToday = doneToday.filter((_, j) => j !== i);
	}

	onDestroy(() => clearTimeout(closeTimer));
</script>

<div class="flex h-full flex-col">
	<header class="flex shrink-0 items-center gap-2 px-4 pt-3 pb-1">
		<h2 class="text-xl font-semibold">Tasks</h2>
		<span class="text-muted">{all.filter((r) => r.depth === 0).length}</span>
		{#if store.stale}
			<span class="ml-auto flex items-center gap-1 text-sm text-stale">
				<RefreshCwOff class="size-4" /> as of {new Date(Date.now() - 7 * 60_000).toLocaleTimeString(
					undefined,
					{ hour: 'numeric', minute: '2-digit' }
				)}
			</span>
		{/if}
	</header>

	<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2">
		{#each visible as row, i (row.id)}
			{#if row.depth === 0 && row.section && row.section !== visible[i - 1]?.section}
				<h3 class="px-2 pt-3 pb-0.5 text-xs font-semibold tracking-widest text-muted uppercase">
					{row.section}
				</h3>
			{/if}
			{@const due = row.due && dueLabel(row.due)}
			{@const isOpen = open === row.id}
			<div class="rounded-lg {isOpen ? 'my-1 bg-white/[0.08]' : ''}">
				<button
					class="flex min-h-11 w-full items-center gap-2 py-1.5 pr-2 text-left"
					style:padding-left="{0.5 + row.depth * 1.25}rem"
					onclick={() => toggle(row.id)}
				>
					<span
						class="h-5 w-1 shrink-0 rounded-full"
						style:background-color={PRIORITY_COLOR[row.priority] ?? 'transparent'}
					></span>
					<span class="min-w-0 flex-1 text-lg leading-snug {isOpen ? '' : 'truncate'}">
						{row.content}
					</span>
					{#if row.childCount && !isOpen}
						<span class="shrink-0 rounded-full bg-white/10 px-1.5 text-sm text-muted">
							{childrenOf(row.id).length}
						</span>
					{/if}
					{#if due}
						<span
							class="flex shrink-0 items-center gap-0.5 text-sm tabular-nums {due.overdue
								? 'text-danger'
								: 'text-muted'}"
						>
							{#if row.due?.recurring}<Repeat class="size-3.5" />{/if}{due.text}
						</span>
					{/if}
				</button>
				{#if isOpen}
					<div class="px-3 pb-3" style:padding-left="{1.25 + row.depth * 1.25}rem">
						{#if row.description}<p class="text-base text-muted">{row.description}</p>{/if}
						{#if row.labels.length}
							<p class="mt-1 text-sm text-muted">{row.labels.map((l) => '#' + l).join(' ')}</p>
						{/if}
						<button
							class="mt-3 min-h-14 w-full rounded-xl bg-accent text-lg font-semibold text-canvas"
							onclick={() => done(row)}
						>
							Done{row.childCount ? ` (and ${row.childCount} subtasks)` : ''}
						</button>
					</div>
				{/if}
			</div>
		{/each}
	</div>

	{#if doneToday.length}
		<footer class="shrink-0 border-t border-white/10 pb-14">
			<button
				class="flex min-h-11 w-full items-center gap-2 px-4 text-base text-muted"
				onclick={() => (trayOpen = !trayOpen)}
			>
				Done today · {doneToday.length}
				<ChevronDown class="ml-auto size-5 transition-transform {trayOpen ? 'rotate-180' : ''}" />
			</button>
			{#if trayOpen}
				<ul class="max-h-40 overflow-y-auto px-2">
					{#each doneToday as entry, i (entry.task.id + i)}
						<li class="flex min-h-11 items-center gap-2 px-2">
							<span class="min-w-0 flex-1 truncate text-muted line-through">
								{entry.task.content}
							</span>
							{#if entry.note}
								<span class="shrink-0 text-sm text-accent">{entry.note}</span>
							{:else}
								<button class="min-h-11 shrink-0 px-2 text-sm text-accent" onclick={() => undo(i)}>
									Undo{entry.lost ? ` (${entry.lost} subtasks lost)` : ''}
								</button>
							{/if}
						</li>
					{/each}
				</ul>
			{/if}
		</footer>
	{/if}
</div>
