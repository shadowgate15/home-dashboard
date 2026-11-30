<script lang="ts" module>
	export const name = 'Checklist · tap + 5s undo';
</script>

<script lang="ts">
	/* eslint-disable -- PROTOTYPE, throwaway */
	// PROTOTYPE — Variant A. Dense checklist, every field shown, sticky section headers,
	// indented subtasks. Tap the circle: the row (and its subtree) strikes through and a bar
	// drains for 5s. Tap again to undo. The close is only sent when the bar empties, so undo
	// never needs /reopen (which would lose subtasks).
	import Repeat from '@lucide/svelte/icons/repeat';
	import Check from '@lucide/svelte/icons/check';
	import { onDestroy } from 'svelte';
	import StaleIndicator, { STALE_TOP_PADDING } from '../../StaleIndicator.svelte';
	import { PRIORITY_COLOR, complete, dueLabel, rows, store } from './store.svelte';

	const UNDO_MS = 5000;
	const all = $derived(rows());
	let pending = $state<Record<string, number>>({}); // id → commit timestamp
	let justRecurred = $state<Record<string, string>>({}); // id → "next Thu"
	const timers = new Map<string, ReturnType<typeof setTimeout>>();

	const isPending = (id: string, parentId?: string): boolean =>
		id in pending ||
		(!!parentId && isPending(parentId, all.find((r) => r.id === parentId)?.parentId));

	function tap(id: string) {
		if (id in pending) {
			clearTimeout(timers.get(id));
			timers.delete(id);
			delete pending[id];
			return;
		}
		pending[id] = Date.now() + UNDO_MS;
		timers.set(
			id,
			setTimeout(() => {
				timers.delete(id);
				delete pending[id];
				const recurring = all.find((r) => r.id === id)?.due?.recurring;
				complete(id);
				if (recurring) {
					const t = store.tasks.find((x) => x.id === id);
					if (t?.due) justRecurred[id] = dueLabel(t.due).text;
					timers.set(
						id + ':flash',
						setTimeout(() => delete justRecurred[id], 4000)
					);
				}
			}, UNDO_MS)
		);
	}

	onDestroy(() => timers.forEach(clearTimeout));
</script>

<div class="@container h-full">
	<div class="relative flex h-full flex-col {store.stale ? STALE_TOP_PADDING : ''}">
		{#if store.stale}
			<StaleIndicator dataUpdatedAt={Date.now() - 7 * 60_000} />
		{/if}
		<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pb-16">
			{#each all as row, i (row.id)}
				{#if row.depth === 0 && row.section !== all[i - 1]?.section}
					<h2
						class="sticky top-0 z-10 bg-surface pt-3 pb-1 text-sm font-semibold tracking-wide text-muted uppercase"
					>
						{row.section}
					</h2>
				{/if}
				{@const done = isPending(row.id, row.parentId)}
				{@const due = row.due && dueLabel(row.due)}
				<div
					class="flex items-start gap-1 border-b border-white/5 py-1 transition-opacity {done
						? 'opacity-50'
						: ''}"
					style:padding-left="{row.depth * 1.25}rem"
				>
					<button
						class="grid size-11 shrink-0 place-items-center"
						aria-label={done ? 'Undo' : 'Complete'}
						onclick={() => tap(row.id)}
					>
						<span
							class="grid size-6 place-items-center rounded-full border-2"
							style:border-color={PRIORITY_COLOR[row.priority] ?? 'var(--color-muted)'}
							style:background-color={done
								? (PRIORITY_COLOR[row.priority] ?? 'var(--color-muted)')
								: ''}
						>
							{#if done}<Check class="size-4 text-canvas" strokeWidth={3} />{/if}
						</span>
					</button>
					<div class="min-w-0 flex-1 py-2">
						<p class="text-lg leading-snug {done ? 'line-through' : ''}">{row.content}</p>
						{#if row.description}
							<p class="truncate text-sm text-muted">{row.description}</p>
						{/if}
						{#if due || row.labels.length || justRecurred[row.id]}
							<p class="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm">
								{#if justRecurred[row.id]}
									<span class="text-accent">✓ Done · next {justRecurred[row.id]}</span>
								{:else if due}
									<span
										class="flex items-center gap-1 {due.overdue ? 'text-danger' : 'text-accent'}"
									>
										{#if row.due?.recurring}<Repeat class="size-3.5" />{/if}
										{due.text}
									</span>
								{/if}
								{#each row.labels as label (label)}
									<span class="text-muted">#{label}</span>
								{/each}
							</p>
						{/if}
						{#if row.id in pending}
							<div class="mt-1 h-1 overflow-hidden rounded bg-white/10">
								<div class="drain h-full bg-accent" style:animation-duration="{UNDO_MS}ms"></div>
							</div>
							<p class="mt-0.5 text-xs text-muted">
								Tap ✓ to undo{row.childCount ? ` · also closes ${row.childCount} subtasks` : ''}
							</p>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</div>
</div>

<style>
	.drain {
		animation-name: drain;
		animation-timing-function: linear;
		animation-fill-mode: forwards;
	}
	@keyframes drain {
		from {
			width: 100%;
		}
		to {
			width: 0;
		}
	}
</style>
