<script lang="ts">
	import RefreshCwOff from '@lucide/svelte/icons/refresh-cw-off';

	// dataUpdatedAt is the query's timestamp; omit it when the Panel has no data.
	let { dataUpdatedAt }: { dataUpdatedAt?: number } = $props();

	const asOf = $derived(
		dataUpdatedAt
			? new Date(dataUpdatedAt).toLocaleTimeString(undefined, {
					hour: 'numeric',
					minute: '2-digit'
				})
			: undefined
	);
</script>

<!-- Place inside a `relative` Panel container. Occupies the top 10cqi of the Panel. -->
<div
	data-testid="stale-indicator"
	class="absolute top-[2cqi] right-[3cqi] flex h-[8cqi] items-center gap-[1.5cqi] text-[5cqi] leading-none text-stale"
>
	{#if asOf}<span>as of {asOf}</span>{/if}
	<RefreshCwOff class="size-[6cqi]" aria-hidden="true" />
</div>
