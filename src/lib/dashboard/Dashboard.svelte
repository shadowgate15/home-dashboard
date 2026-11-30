<script lang="ts">
	import Calendar from '#lib/panels/calendar/Calendar.svelte';
	import Clock from '#lib/panels/clock/Clock.svelte';
	import Tasks from '#lib/panels/tasks/Tasks.svelte';
	import Weather from '#lib/panels/weather/Weather.svelte';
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
		class="@container col-start-3 row-span-2 row-start-1 min-h-0 overflow-hidden rounded-2xl bg-surface"
	>
		<Tasks />
	</section>
</main>
