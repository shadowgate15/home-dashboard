<script lang="ts">
	import { trees, outline } from './christmas-trees.ts';
</script>

<!-- Decorative only. Fixed behind the Dashboard grid and never interactive. -->
<div class="christmas-bg" data-testid="season-background" aria-hidden="true">
	<svg viewBox="0 0 1200 260" preserveAspectRatio="xMidYMax slice">
		{#each trees as t (t.x)}
			<g transform="translate({t.x} 260)">
				<polygon points={outline(t.height)} fill="#03100a" />
				{#each t.lights as { dx, y, colour } (y)}
					<circle cx={dx} cy={-y} r="3.5" fill={colour} />
				{/each}
			</g>
		{/each}
	</svg>
</div>

<style>
	.christmas-bg {
		position: fixed;
		inset: 0;
		z-index: -1;
		pointer-events: none;
		overflow: hidden;
		background:
			radial-gradient(ellipse at 85% 0%, #1b2a4a 0%, transparent 55%),
			linear-gradient(to bottom, #060b18, #0a1526 55%, var(--color-canvas));
	}
	svg {
		position: absolute;
		left: 0;
		bottom: 0;
		width: 100%;
		height: 32%;
	}
</style>
