<script lang="ts">
	import { createClockFormat } from './format';

	let { locale }: { locale?: string } = $props();

	// null until the page mounts on the client, so the server never renders a time.
	let now = $state<Date | null>(null);

	const format = $derived(createClockFormat(locale));
	const time = $derived(now && format.time(now));
	const date = $derived(now && format.date(now));

	// The Clock's timer is the one sanctioned ad-hoc timer: it has no endpoint or query.
	$effect(() => {
		let timer: ReturnType<typeof setTimeout> | undefined;

		function sync() {
			clearTimeout(timer);
			const current = new Date();
			now = current;
			timer = setTimeout(sync, 60_000 - (current.getTime() % 60_000));
		}
		function onVisibilityChange() {
			if (document.visibilityState === 'visible') sync();
		}

		sync();
		document.addEventListener('visibilitychange', onVisibilityChange);
		window.addEventListener('pageshow', sync);

		return () => {
			clearTimeout(timer);
			document.removeEventListener('visibilitychange', onVisibilityChange);
			window.removeEventListener('pageshow', sync);
		};
	});
</script>

<div class="flex h-full flex-col items-center justify-center px-[4cqi] text-center">
	<!-- Sized so the widest time ("12:59 PM" or "22:59") fills the slot's width. -->
	<time
		class={[
			'leading-none font-light whitespace-nowrap text-text tabular-nums',
			format.hasDayPeriod ? 'text-[26cqi]' : 'text-[33cqi]'
		]}
	>
		{#each time ?? [] as part, i (i)}
			{#if part.dayPeriod}<span class="text-[0.4em]">{part.text}</span>{:else}{part.text}{/if}
		{/each}
	</time>
	<p class="mt-[3cqi] text-[8.5cqi] leading-tight font-normal text-muted">{date}</p>
</div>
