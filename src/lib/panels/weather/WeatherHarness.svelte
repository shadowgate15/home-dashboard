<script lang="ts">
	import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
	import Weather from './Weather.svelte';

	let { client, locale, timeZone }: { client: QueryClient; locale?: string; timeZone?: string } =
		$props();
</script>

<QueryClientProvider {client}>
	<Weather {locale} {timeZone} />
</QueryClientProvider>
