<script lang="ts">
	// Runs the completion lifecycle inside a component, as it needs, but draws nothing.
	import { setQueryClientContext, type QueryClient } from '@tanstack/svelte-query';
	import { untrack } from 'svelte';
	import { createCompletion } from './completion.svelte';
	import { createAddMutation, createTasksQuery } from './query';

	let { client }: { client: QueryClient } = $props();

	setQueryClientContext(untrack(() => client)); // it never changes

	export const query = createTasksQuery();
	export const completion = createCompletion(query);
	export const add = createAddMutation();
</script>
