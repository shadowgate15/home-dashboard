<script lang="ts">
	import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
	import Calendar from './Calendar.svelte';

	let { client, locale, timeZone }: { client: QueryClient; locale?: string; timeZone?: string } =
		$props();
</script>

<QueryClientProvider {client}>
	<Calendar {locale} {timeZone} />
</QueryClientProvider>
