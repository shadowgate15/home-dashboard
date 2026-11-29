<script lang="ts">
	// The real stylesheet, so layout (and so overflow) is what the Kiosk sees.
	import '../../../routes/layout.css';
	import { QueryClientProvider, type QueryClient } from '@tanstack/svelte-query';
	import Calendar from './Calendar.svelte';

	let { client, locale, timeZone }: { client: QueryClient; locale?: string; timeZone?: string } =
		$props();
</script>

<QueryClientProvider {client}>
	<div style="height: 640px; width: 800px; container-type: inline-size">
		<Calendar {locale} {timeZone} />
	</div>
</QueryClientProvider>
