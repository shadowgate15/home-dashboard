<script lang="ts">
	import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
	import Weather from './Weather.svelte';

	let { client, locale }: { client: QueryClient; locale?: string } = $props();
</script>

<QueryClientProvider {client}>
	<Weather {locale} />
</QueryClientProvider>
