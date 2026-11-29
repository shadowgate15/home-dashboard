<script lang="ts">
	import Clock from '#lib/panels/clock/Clock.svelte';
</script>

<main class="grid h-dvh grid-cols-[1fr_2fr_1fr] grid-rows-2 gap-4 bg-canvas p-4 text-text">
	<section
		aria-label="Clock"
		class="[container-type:inline-size] col-start-1 row-start-1 rounded-2xl bg-surface"
	>
		<Clock />
	</section>
	<section aria-label="Weather" class="col-start-1 row-start-2 rounded-2xl bg-surface"></section>
	<section
		aria-label="Calendar"
		class="col-start-2 row-span-2 row-start-1 rounded-2xl bg-surface"
	></section>
	<section
		aria-label="Tasks"
		class="col-start-3 row-span-2 row-start-1 rounded-2xl bg-surface"
	></section>
</main>
