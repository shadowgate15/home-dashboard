<script lang="ts">
	/* eslint-disable -- PROTOTYPE, throwaway */
	// PROTOTYPE — throwaway floating bar that cycles ?variant= on the current route.
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';

	let {
		variants,
		current,
		extra
	}: { variants: { key: string; name: string }[]; current: string; extra?: Snippet } = $props();

	const index = $derived(
		Math.max(
			0,
			variants.findIndex((v) => v.key === current)
		)
	);
	const label = $derived(variants[index]);

	function go(step: number) {
		const next = variants[(index + step + variants.length) % variants.length];
		const url = new URL(page.url.href);
		url.searchParams.set('variant', next.key);
		goto(url, { replace: true, reset: false });
	}

	function onkeydown(e: KeyboardEvent) {
		const t = e.target as HTMLElement | null;
		if (t?.closest('input, textarea, [contenteditable]')) return;
		if (e.key === 'ArrowLeft') go(-1);
		if (e.key === 'ArrowRight') go(1);
	}
</script>

<svelte:window {onkeydown} />

<div
	class="fixed bottom-3 left-1/2 z-50 flex -translate-x-1/2 items-center gap-1 rounded-full border-2 border-yellow-300 bg-yellow-200 px-2 py-1 text-sm font-semibold text-black shadow-2xl"
>
	<button class="min-h-11 min-w-11 rounded-full hover:bg-yellow-300" onclick={() => go(-1)}>
		←
	</button>
	<span class="px-2 whitespace-nowrap">{label.key} ({label.name})</span>
	<button class="min-h-11 min-w-11 rounded-full hover:bg-yellow-300" onclick={() => go(1)}>
		→
	</button>
	{@render extra?.()}
</div>
