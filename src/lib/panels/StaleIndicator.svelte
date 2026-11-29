<script lang="ts" module>
	/** Top padding a Panel uses while Stale, so its content clears the indicator. */
	export const STALE_TOP_PADDING = 'pt-[10cqi]';
</script>

<script lang="ts">
	import RefreshCwOff from '@lucide/svelte/icons/refresh-cw-off';

	// dataUpdatedAt is the query's timestamp; omit it when the Panel has no data.
	// Pass the Panel's locale and timeZone so "as of" matches the Panel's own times.
	let {
		dataUpdatedAt,
		locale,
		timeZone
	}: { dataUpdatedAt?: number; locale?: string; timeZone?: string } = $props();

	const asOf = $derived(
		dataUpdatedAt
			? new Date(dataUpdatedAt).toLocaleTimeString(locale, {
					hour: 'numeric',
					minute: '2-digit',
					timeZone
				})
			: undefined
	);
</script>

<!-- Place inside a `relative` Panel container, padded by STALE_TOP_PADDING while shown. -->
<div
	data-testid="stale-indicator"
	class="absolute top-[2cqi] right-[3cqi] flex h-[8cqi] items-center gap-[1.5cqi] text-[5cqi] leading-none text-stale"
>
	{#if asOf}<span>as of {asOf}</span>{/if}
	<RefreshCwOff class="size-[6cqi]" aria-hidden="true" />
</div>
