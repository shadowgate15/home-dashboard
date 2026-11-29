<script lang="ts">
	import { createCalendarQuery } from './query';

	const query = createCalendarQuery();
</script>

<div class="flex h-full items-center justify-center p-[4cqi]">
	{#if query.data?.configured === false}
		<p class="text-[3.5cqi] text-muted">Calendar not set up</p>
	{/if}
</div>
