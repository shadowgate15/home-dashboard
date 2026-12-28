<script lang="ts">
	import Droplets from '@lucide/svelte/icons/droplets';
	import PanelFrame from '../PanelFrame.svelte';
	import { describeCondition } from './conditions';
	import { createWeatherQuery } from './query';
	import type { WeatherReport } from './types';

	// Both default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone }: { locale?: string; timeZone?: string } = $props();

	const RAIN_SHOWN_AT = 20;

	const query = createWeatherQuery();
	const hourFormat = $derived(new Intl.DateTimeFormat(locale, { hour: 'numeric', timeZone }));
</script>

<PanelFrame {query} data={query.data} {locale} {timeZone}>
	{#snippet children(data: WeatherReport)}
		{@const condition = describeCondition(data.current.code, data.current.isDay)}
		{@const Icon = condition.icon}
		<div
			class="flex h-full flex-col px-[4cqi] pt-[4cqi] pb-[3cqi] text-center"
			data-clears-indicator
		>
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
			<div class="mt-auto border-t border-muted/30 pt-[3cqi]">
				<ul class="grid grid-cols-4 gap-[2cqi]">
					{#each data.hours as hour (hour.time)}
						{@const HourIcon = describeCondition(hour.code, hour.isDay).icon}
						<li data-testid="hour" class="flex flex-col items-center gap-[1cqi]">
							<time datetime={hour.time} class="text-[6cqi] leading-tight text-muted">
								{hourFormat.format(new Date(hour.time))}
							</time>
							<HourIcon class="size-[9cqi] text-accent" strokeWidth={1.5} aria-hidden="true" />
							<span class="text-[8cqi] leading-none text-text tabular-nums">{hour.temp}°</span>
							<span
								data-testid="hour-rain"
								class="h-[6cqi] text-[6cqi] leading-none text-accent tabular-nums"
							>
								{hour.precipChance >= RAIN_SHOWN_AT ? `${hour.precipChance}%` : ''}
							</span>
						</li>
					{/each}
				</ul>
			</div>
		</div>
	{/snippet}
</PanelFrame>
