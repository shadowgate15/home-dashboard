<script lang="ts">
	import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
	import Calendar from './Calendar.svelte';

	let { client }: { client: QueryClient } = $props();
</script>

<QueryClientProvider {client}>
	<Calendar />
</QueryClientProvider>
