<!--
@component
Draws a Panel that shows fetched data. It decides the Panel's state from its query and draws
every state but the data itself:

- **loading**: a quiet surface.
- **not set up**: `message`, never with the indicator.
- **Unavailable** (the first fetch failed): the indicator alone, also while it fetches again.
- **Stale** (a later fetch failed, or one of `parts` is stale): the data plus the indicator,
  with "as of" the oldest known time among what is stale.

The Panel draws its data in the `children` snippet and puts `data-clears-indicator` on the
element whose content must sit below the indicator. The frame sets that element's top padding
while Stale. The snippet sits in a full-height flex column.
-->
<script lang="ts" generics="T">
	import type { Snippet } from 'svelte';
	import RefreshCwOff from '@lucide/svelte/icons/refresh-cw-off';

	let {
		query,
		data,
		message,
		messageClass = 'text-[5cqi]',
		parts = [],
		locale,
		timeZone,
		children
	}: {
		/** The Panel's query. */
		query: { isError: boolean; errorUpdateCount: number; dataUpdatedAt: number };
		/** What the Panel shows; undefined while there is nothing to show. */
		data?: T;
		/** Shown in place of the data when the Panel isn't set up. */
		message?: string;
		/** The message's text size. */
		messageClass?: string;
		/** Pieces of the data that can be stale on their own, with the ISO instant of their last good fetch. */
		parts?: { stale: boolean; asOf?: string }[];
		/** The Panel's own, so "as of" matches its other times. */
		locale?: string;
		timeZone?: string;
		children: Snippet<[T]>;
	} = $props();

	const hasData = $derived(data !== undefined);
	const staleParts = $derived(parts.filter((p) => p.stale));
	const isStale = $derived(hasData && (query.isError || staleParts.length > 0));
	// Not isError: with no data, TanStack Query clears the error on every refetch, which would
	// blink the indicator off until the retries run out.
	const isUnavailable = $derived(!hasData && query.errorUpdateCount > 0);

	const asOf = $derived.by(() => {
		if (!isStale) return;
		const times = staleParts.flatMap((p) => (p.asOf ? [Date.parse(p.asOf)] : []));
		if (query.isError) times.push(query.dataUpdatedAt);
		if (!times.length) return;
		return new Date(Math.min(...times)).toLocaleTimeString(locale, {
			hour: 'numeric',
			minute: '2-digit',
			timeZone
		});
	});
</script>

<div
	class="relative flex h-full flex-col {isStale ? '[&_[data-clears-indicator]]:pt-[10cqi]' : ''}"
>
	{#if message}
		<div class="flex flex-1 items-center justify-center p-[4cqi] text-center">
			<p class="{messageClass} text-muted">{message}</p>
		</div>
	{:else}
		{#if isStale || isUnavailable}
			<div
				data-testid="stale-indicator"
				class="absolute top-[2cqi] right-[3cqi] flex h-[8cqi] items-center gap-[1.5cqi] text-[5cqi] leading-none text-stale"
			>
				{#if asOf}<span>as of {asOf}</span>{/if}
				<RefreshCwOff class="size-[6cqi]" aria-hidden="true" />
			</div>
		{/if}
		{#if data !== undefined}
			{@render children(data)}
		{/if}
	{/if}
</div>
