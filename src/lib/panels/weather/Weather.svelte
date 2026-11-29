<script lang="ts">
	import Droplets from '@lucide/svelte/icons/droplets';
	import StaleIndicator from '../StaleIndicator.svelte';
	import { describeCondition } from './conditions';
	import { createWeatherQuery } from './query';

	const query = createWeatherQuery();

	const data = $derived(query.data);
	const isStale = $derived(query.isError && !!data);
	const condition = $derived(data && describeCondition(data.current.code, data.current.isDay));
</script>

<div class="relative h-full px-[4cqi] text-center {isStale ? 'pt-[10cqi]' : 'pt-[4cqi]'}">
	{#if query.isError}
		<StaleIndicator dataUpdatedAt={data ? query.dataUpdatedAt : undefined} />
	{/if}
	{#if data && condition}
		{@const Icon = condition.icon}
		<div class="flex items-center justify-center gap-[3cqi]">
			<Icon class="size-[18cqi] text-accent" strokeWidth={1.5} aria-hidden="true" />
			<span class="text-[24cqi] leading-none font-light text-text tabular-nums">
				{data.current.temp}°
			</span>
		</div>
		<p class="mt-[2cqi] text-[7cqi] leading-tight text-muted">
			{condition.label} · Feels {data.current.feelsLike}°
		</p>
		<p
			class="mt-[1.5cqi] flex items-center justify-center gap-[3cqi] text-[7cqi] leading-tight text-text"
		>
			<span>H {data.today.high}°</span>
			<span>L {data.today.low}°</span>
			<span class="flex items-center gap-[1cqi]">
				<Droplets class="size-[7cqi]" aria-hidden="true" />
				<span>{data.today.precipChance}%</span>
			</span>
		</p>
	{/if}
</div>
