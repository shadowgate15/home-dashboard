<script lang="ts" module>
	export const name = 'Cards · press and hold';
</script>

<script lang="ts">
	// PROTOTYPE — Variant B. One big card per top-level Task, glanceable minimum only
	// (content + due; no labels, no description). Priority is the left stripe. Subtasks sit
	// inside the parent card. Hold ~0.7s to complete: a fill sweeps across, releasing early
	// cancels and hints "Hold to complete". No undo — the hold is the guard.
	import Repeat from '@lucide/svelte/icons/repeat';
	import RefreshCwOff from '@lucide/svelte/icons/refresh-cw-off';
	import { onDestroy } from 'svelte';
	import { PRIORITY_COLOR, complete, dueLabel, rows, store, type Row } from './store.svelte';

	const HOLD_MS = 700;
	const all = $derived(rows());
	const cards = $derived(
		all.filter((r) => r.depth === 0).map((r) => ({ card: r, subs: subtreeOf(r.id) }))
	);
	function subtreeOf(id: string): Row[] {
		return all.filter((r) => r.parentId === id).flatMap((r) => [r, ...subtreeOf(r.id)]);
	}

	let holding = $state<string>();
	let hint = $state<string>();
	let flash = $state<Record<string, string>>({}); // id → message shown briefly after completing
	let timer: ReturnType<typeof setTimeout> | undefined;
	let hintTimer: ReturnType<typeof setTimeout> | undefined;
	let started = 0;

	function down(e: PointerEvent, row: Row) {
		e.stopPropagation();
		holding = row.id;
		started = Date.now();
		timer = setTimeout(() => {
			holding = undefined;
			const recurring = !!row.due?.recurring;
			flash[row.id] = recurring ? '' : '✓ Done';
			setTimeout(() => {
				complete(row.id);
				const t = store.tasks.find((x) => x.id === row.id);
				if (recurring && t?.due) {
					flash[row.id] = `✓ Done · next ${dueLabel(t.due).text}`;
					setTimeout(() => delete flash[row.id], 2500);
				} else delete flash[row.id];
			}, 900);
		}, HOLD_MS);
	}
	function up() {
		if (!holding) return;
		clearTimeout(timer);
		if (Date.now() - started < HOLD_MS) {
			hint = holding;
			clearTimeout(hintTimer);
			hintTimer = setTimeout(() => (hint = undefined), 1500);
		}
		holding = undefined;
	}

	onDestroy(() => {
		clearTimeout(timer);
		clearTimeout(hintTimer);
	});
</script>

{#snippet holdable(row: Row, big: boolean)}
	{@const due = row.due && dueLabel(row.due)}
	<div
		role="button"
		tabindex="-1"
		class="hold relative flex min-h-11 items-center gap-x-3 gap-y-1 overflow-hidden {big
			? 'flex-wrap '
			: ''}{big ? 'px-4 py-3' : 'py-2 pr-4'}"
		style:padding-left={big ? undefined : `${1 + row.depth * 1}rem`}
		onpointerdown={(e) => down(e, row)}
		onpointerup={up}
		onpointerleave={up}
		onpointercancel={up}
		oncontextmenu={(e) => e.preventDefault()}
	>
		<div
			class="absolute inset-y-0 left-0 bg-accent/30 {holding === row.id ? 'w-full' : 'w-0'}"
			style:transition={holding === row.id ? `width ${HOLD_MS}ms linear` : 'none'}
		></div>
		{#if flash[row.id] !== undefined}
			<p class="relative text-xl font-semibold text-accent">
				{flash[row.id] || '✓'}
			</p>
		{:else}
			<p class="relative min-w-0 flex-1 {big ? 'basis-full text-2xl leading-tight' : 'text-lg'}">
				{#if !big}<span class="text-muted">◦ </span>{/if}{row.content}
			</p>
			{#if hint === row.id}
				<span class="relative shrink-0 rounded-full bg-white/15 px-2 py-1 text-sm">
					Hold to complete
				</span>
			{:else if due}
				<span
					class="relative flex shrink-0 items-center gap-1 rounded-full px-2 py-1 font-medium {big
						? 'text-base'
						: 'text-sm'} {due.overdue ? 'bg-danger/25 text-danger' : 'bg-white/10'}"
				>
					{#if row.due?.recurring}<Repeat class="size-4" />{/if}
					{due.text}
				</span>
			{/if}
		{/if}
	</div>
{/snippet}

<div class="flex h-full flex-col">
	<div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2 pb-16">
		{#each cards as { card, subs }, i (card.id)}
			{#if card.section !== cards[i - 1]?.card.section}
				<div class="flex items-center gap-2 px-1 pt-3 pb-2 text-base text-muted">
					<span>{card.section}</span>
					<span class="h-px flex-1 bg-white/15"></span>
				</div>
			{/if}
			<div
				class="mb-2 overflow-hidden rounded-xl border-l-[6px] bg-white/[0.06]"
				style:border-left-color={PRIORITY_COLOR[card.priority] ?? 'transparent'}
			>
				{@render holdable(card, true)}
				{#if subs.length}
					<div class="border-t border-white/10 pb-1">
						{#each subs as sub (sub.id)}
							{@render holdable(sub, false)}
						{/each}
					</div>
				{/if}
			</div>
		{/each}
	</div>
	{#if store.stale}
		<div class="flex shrink-0 items-center gap-2 bg-stale/20 px-4 py-2 text-base text-stale">
			<RefreshCwOff class="size-5" />
			Can’t reach Todoist · as of {new Date(Date.now() - 7 * 60_000).toLocaleTimeString(undefined, {
				hour: 'numeric',
				minute: '2-digit'
			})}
		</div>
	{/if}
</div>

<style>
	.hold {
		-webkit-touch-callout: none;
		user-select: none;
		-webkit-user-select: none;
		touch-action: pan-y;
	}
</style>
