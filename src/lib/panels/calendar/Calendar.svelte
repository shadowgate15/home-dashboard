<script lang="ts">
	import { textOn } from './contrast';
	import { groupByDay } from './days';
	import { createCalendarQuery } from './query';

	// Both default to the Kiosk's own; tests pass them to pin the output.
	let { locale, timeZone }: { locale?: string; timeZone?: string } = $props();

	const query = createCalendarQuery();
	const timeFormat = $derived(
		new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit', timeZone })
	);

	const data = $derived(query.data?.configured ? query.data : undefined);
	// Re-read on every render, so a refetch re-evaluates the days.
	const now = $derived.by(() => (query.dataUpdatedAt, new Date()));
	// Today drops events that have ended. "Now" is likewise re-evaluated per render; no timer.
	const days = $derived(
		data &&
			groupByDay(data.events, now, locale, timeZone).map((day, i) =>
				i === 0 ? { ...day, rows: day.rows.filter((r) => new Date(r.event.end) > now) } : day
			)
	);
	const isNow = (e: { start: string; end: string }) =>
		new Date(e.start) <= now && now < new Date(e.end);
	const colorOf = (calendarId: string) =>
		data?.calendars.find((c) => c.id === calendarId)?.color ?? '#808080';
	const range = (start: string, end: string) =>
		`${timeFormat.format(new Date(start))}–${timeFormat.format(new Date(end))}`;
</script>

{#if query.data?.configured === false}
	<div class="flex h-full items-center justify-center p-[4cqi]">
		<p class="text-[3.5cqi] text-muted">Calendar not set up</p>
	</div>
{:else if days}
	<div class="flex h-full flex-col gap-[1.5cqi] p-[2cqi]">
		{#each days as day, i (day.key)}
			<section class="flex min-h-0 flex-col overflow-hidden {i === 0 ? 'flex-[2]' : 'flex-1'}">
				<h2 class="shrink-0 pb-[0.5cqi] text-[2.6cqi] leading-tight font-medium text-muted">
					{day.heading}
				</h2>
				{#if day.chips.length === 0 && day.rows.length === 0}
					<p class="text-[2.4cqi] text-muted">Nothing scheduled</p>
				{:else}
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
				{/if}
			</section>
		{/each}
	</div>
{/if}
