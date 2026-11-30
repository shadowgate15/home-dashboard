<script lang="ts">
	/* eslint-disable -- PROTOTYPE, throwaway */
	// PROTOTYPE — throwaway. Wayfinder ticket "Task row and tap-to-complete behaviour" (#40).
	// Three variants of the Tasks Panel, switchable via ?variant=A|B|C, in the Dashboard's
	// real Tasks slot. Stub data only (store.svelte.ts); nothing talks to Todoist.
	import { page } from '$app/state';
	import PrototypeSwitcher from '#lib/prototype/PrototypeSwitcher.svelte';
	import VariantA, { name as nameA } from './VariantA.svelte';
	import VariantB, { name as nameB } from './VariantB.svelte';
	import VariantC, { name as nameC } from './VariantC.svelte';
	import { reset, store } from './store.svelte';

	const variants = [
		{ key: 'A', name: nameA },
		{ key: 'B', name: nameB },
		{ key: 'C', name: nameC }
	];
	const variant = $derived(page.url.searchParams.get('variant') ?? 'A');
	// Reset the stub data on switch so every variant starts from the same Tasks.
	$effect(() => {
		void variant;
		reset();
	});
	$effect(() => {
		const root = document.documentElement;
		if (store.night) root.dataset.night = '';
		else delete root.dataset.night;
		return () => delete root.dataset.night;
	});
</script>

{#key variant}
	{#if variant === 'B'}<VariantB />{:else if variant === 'C'}<VariantC />{:else}<VariantA />{/if}
{/key}

<PrototypeSwitcher {variants} current={variant}>
	{#snippet extra()}
		<span class="mx-1 h-6 w-px bg-black/30"></span>
		<button
			class="min-h-11 rounded-full px-3 {store.night ? 'bg-black text-yellow-200' : ''}"
			onclick={() => (store.night = !store.night)}
		>
			Night
		</button>
		<button
			class="min-h-11 rounded-full px-3 {store.stale ? 'bg-black text-yellow-200' : ''}"
			onclick={() => (store.stale = !store.stale)}
		>
			Stale
		</button>
		<button class="min-h-11 rounded-full px-3" onclick={reset}>Reset</button>
		<span class="max-w-72 truncate px-2 font-mono text-xs font-normal" title={store.log.join('\n')}>
			{store.log[0] ?? 'no API calls yet'}
		</span>
	{/snippet}
</PrototypeSwitcher>

<style>
	:global(:root) {
		--color-p1: #ee5396;
		--color-p2: #ff9f43;
		--color-p3: #78a9ff;
	}
	/* Night mode guess: same hues, much lower luminance; nothing brighter than ~60% grey. */
	:global(:root[data-night]) {
		--color-canvas: #000;
		--color-surface: #101010;
		--color-text: #8d9096;
		--color-muted: #55585c;
		--color-accent: #3f5f91;
		--color-stale: #6a548f;
		--color-danger: #8c3159;
		--color-p1: #8c3159;
		--color-p2: #8f5a26;
		--color-p3: #3f5f91;
	}
</style>
