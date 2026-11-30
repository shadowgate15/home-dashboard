<script lang="ts">
	// The real stylesheet, so layout (and so overflow) is what the Kiosk sees.
	import '../../../routes/layout.css';
	import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
	import Tasks from './Tasks.svelte';

	let { client }: { client: QueryClient } = $props();
</script>

<QueryClientProvider {client}>
	<div style="height: 640px; width: 400px; container-type: inline-size">
		<Tasks />
	</div>
</QueryClientProvider>
