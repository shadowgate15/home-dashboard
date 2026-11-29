<script lang="ts">
	let { locale }: { locale?: string } = $props();

	// null until the page mounts on the client, so the server never renders a time.
	let now = $state<Date | null>(null);

	const time = $derived(
		now && new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }).format(now)
	);
	const date = $derived(
		now &&
			new Intl.DateTimeFormat(locale, { weekday: 'long', month: 'long', day: 'numeric' }).format(
				now
			)
	);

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

<div class="flex h-full flex-col items-center justify-center">
	<time class="text-[18cqi] leading-none font-light text-text tabular-nums">{time}</time>
	<p class="mt-[2cqi] text-[6cqi] leading-tight font-normal text-muted">{date}</p>
</div>
