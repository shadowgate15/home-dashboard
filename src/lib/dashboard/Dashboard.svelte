<script lang="ts">
	import Calendar from '#lib/panels/calendar/Calendar.svelte';
	import Clock from '#lib/panels/clock/Clock.svelte';
	import Weather from '#lib/panels/weather/Weather.svelte';
	// PROTOTYPE — Tasks Panel variants (wayfinder #40); dev builds only.
	import { dev } from '$app/env';
	import TasksPrototype from '#lib/panels/tasks/prototype/TasksPrototype.svelte';
</script>

<main class="relative z-10 grid h-dvh grid-cols-[1fr_2fr_1fr] grid-rows-2 gap-4 p-4">
	<section aria-label="Clock" class="@container col-start-1 row-start-1 rounded-2xl bg-surface">
		<Clock />
	</section>
	<section aria-label="Weather" class="@container col-start-1 row-start-2 rounded-2xl bg-surface">
		<Weather />
	</section>
	<section
		aria-label="Calendar"
		class="@container col-start-2 row-span-2 row-start-1 rounded-2xl bg-surface"
	>
		<Calendar />
	</section>
	<section
		aria-label="Tasks"
		class="col-start-3 row-span-2 row-start-1 min-h-0 overflow-hidden rounded-2xl bg-surface"
	>
		{#if dev}<TasksPrototype />{/if}
	</section>
</main>
