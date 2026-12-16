<script lang="ts">
	import { BAND_HEIGHT, VIEW_WIDTH, WINDOW_SIZE, buildings, stars } from './new-year-skyline.ts';
</script>

<!-- Decorative only and static. Fixed behind the Dashboard grid and never interactive. -->
<div class="new-year-bg" data-testid="season-background" aria-hidden="true">
	<svg class="stars" viewBox="0 0 {VIEW_WIDTH} 200" preserveAspectRatio="xMidYMin slice">
		{#each stars as s (s.x)}
			<circle cx={s.x} cy={s.y} r={s.r} fill="#f4ecd0" opacity="0.5" />
		{/each}
	</svg>
	<svg
		class="skyline"
		data-skyline
		viewBox="0 0 {VIEW_WIDTH} {BAND_HEIGHT}"
		preserveAspectRatio="xMidYMax slice"
	>
		{#each buildings as b (b.x)}
			<g transform="translate({b.x} {BAND_HEIGHT})">
				<rect y={-b.height} width={b.width} height={b.height} fill="#04061a" />
				{#each b.windows as win (win.y)}
					<rect x={win.x} y={-win.y} width={WINDOW_SIZE} height={WINDOW_SIZE} fill="#f0d48a" />
				{/each}
			</g>
		{/each}
	</svg>
</div>

<style>
	.new-year-bg {
		position: fixed;
		inset: 0;
		z-index: -1;
		pointer-events: none;
		overflow: hidden;
		background: linear-gradient(to bottom, #02040f, #0a1030 60%, var(--color-canvas));
	}
	svg {
		position: absolute;
		left: 0;
		width: 100%;
	}
	.stars {
		top: 0;
		height: 25%;
	}
	.skyline {
		bottom: 0;
		height: 32%;
	}
</style>
