<script lang="ts">
	import StaleIndicator, { STALE_TOP_PADDING } from '../StaleIndicator.svelte';
	import { FALLBACK_COLOR } from './constants';
	import { textOn } from './contrast';
	import { groupByDay } from './days';
	import { moreBelow } from './moreBelow';
	import { createCalendarQuery } from './query';

	// Both default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone }: { locale?: string; timeZone?: string } = $props();

	const query = createCalendarQuery();
	const timeFormat = $derived(
		new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone })
	);

	let root = $state<HTMLElement>();
	const hidden = $state<number[]>([0, 0, 0]);

	// A successful refetch (even with identical data) sends every day back to the top.
	$effect(() => {
		void query.dataUpdatedAt;
		root?.querySelectorAll('[data-scroll]').forEach((el) => el.scrollTo({ top: 0 }));
	});

	const data = $derived(query.data?.configured ? query.data : undefined);
	// Re-evaluated on each refetch (≤5 min lag), not by a timer.
	const now = $derived.by(() => (query.dataUpdatedAt, new Date()));
	// Today drops events that have ended, as of `now`.
	const days = $derived(
		data &&
			groupByDay(data.events, now, locale, timeZone).map((day, i) =>
				i === 0 ? { ...day, rows: day.rows.filter((r) => new Date(r.event.end) > now) } : day
			)
	);
	const isNow = (e: { start: string; end: string }) =>
		new Date(e.start) <= now && now < new Date(e.end);
	const colorOf = (calendarId: string) =>
		data?.calendars.find((c) => c.id === calendarId)?.color ?? FALLBACK_COLOR;
	// Stale: the query errored (with or without earlier data), or any Calendar is stale.
	const isStale = $derived(query.isError || (data?.calendars.some((c) => c.stale) ?? false));
	// The oldest time we know of among what is stale; undefined means show the icon alone.
	const staleSince = $derived.by(() => {
		const times = (data?.calendars ?? []).flatMap((c) =>
			c.stale && c.asOf ? [Date.parse(c.asOf)] : []
		);
		if (query.isError && data) times.push(query.dataUpdatedAt);
		return times.length ? Math.min(...times) : undefined;
	});
	const range = (start: string, end: string) =>
		`${timeFormat.format(new Date(start))}–${timeFormat.format(new Date(end))}`;
</script>

<div class="relative h-full {isStale && query.data?.configured !== false ? STALE_TOP_PADDING : ''}">
	{#if isStale && query.data?.configured !== false}
		<StaleIndicator dataUpdatedAt={staleSince} {locale} {timeZone} />
	{/if}
	{#if query.data?.configured === false}
		<div class="flex h-full items-center justify-center p-[4cqi]">
			<p class="text-[3.5cqi] text-muted">Calendar not set up</p>
		</div>
	{:else if days}
		<div bind:this={root} class="flex h-full flex-col gap-[1.5cqi] p-[2cqi]">
			{#each days as day, i (day.key)}
				<section class="flex min-h-0 flex-col overflow-hidden {i === 0 ? 'flex-[2]' : 'flex-1'}">
					<h2 class="shrink-0 pb-[0.5cqi] text-[2.6cqi] leading-tight font-medium text-muted">
						{day.heading}
					</h2>
					{#if day.chips.length === 0 && day.rows.length === 0}
						<p class="text-[2.4cqi] text-muted">Nothing scheduled</p>
					{:else}
						<div class="relative min-h-0 flex-1">
							<div
								data-scroll
								class="h-full overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]"
								use:moreBelow={{ items: day, onChange: (n) => (hidden[i] = n) }}
							>
								<ul class="flex flex-col gap-[0.8cqi]">
									{#each day.chips as { event, label } (event.id)}
										{@const fill = colorOf(event.calendarId)}
										<li
											class="flex min-h-11 shrink-0 items-center gap-[2cqi] rounded-lg px-[2cqi] text-[2.6cqi]"
											style:background-color={fill}
											style:color={textOn(fill)}
										>
											<span class="truncate">{event.title}</span>
											{#if label}<span class="shrink-0 tabular-nums">{label}</span>{/if}
										</li>
									{/each}
									{#each day.rows as { event, continued } (`${event.id}@${day.key}`)}
										{@const fill = colorOf(event.calendarId)}
										{@const current = i === 0 && isNow(event)}
										<li
											class="flex min-h-11 shrink-0 items-center gap-[2cqi] rounded-lg px-[2cqi] text-[2.6cqi] {current
												? 'ring-4 ring-accent'
												: ''}"
											style:background-color={fill}
											style:color={textOn(fill)}
										>
											<span class="shrink-0 tabular-nums">
												{continued
													? `until ${timeFormat.format(new Date(event.end))}`
													: range(event.start, event.end)}
											</span>
											<span class="truncate">{event.title}</span>
											{#if current}
												<span class="ml-auto shrink-0 font-semibold">Now</span>
											{/if}
										</li>
									{/each}
								</ul>
							</div>
							{#if hidden[i] > 0}
								<div
									class="pointer-events-none absolute inset-x-0 bottom-0 flex h-[6cqi] items-end justify-center bg-gradient-to-t from-surface to-transparent text-[2.2cqi] text-muted"
								>
									<span>+{hidden[i]} more ⌄</span>
								</div>
							{/if}
						</div>
					{/if}
				</section>
			{/each}
			<footer class="shrink-0">
				<ul class="flex flex-wrap gap-[1cqi]">
					{#each data?.calendars ?? [] as calendar (calendar.id)}
						<li
							class="min-h-11 rounded-full px-[2cqi] py-[0.5cqi] text-[2.2cqi] leading-tight"
							style:background-color={calendar.color}
							style:color={textOn(calendar.color)}
						>
							{calendar.name}
						</li>
					{/each}
				</ul>
			</footer>
		</div>
	{/if}
</div>
