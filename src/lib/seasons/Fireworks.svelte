<script lang="ts">
	import { untrack } from 'svelte';
	import type { EffectProps } from './seasons.ts';
	import { fireworkShells } from './firework-shells.ts';

	let { count = 6, size = 1, speed = 1 }: EffectProps = $props();

	const ANGLES = Array.from({ length: 12 }, (_, p) => (360 / 12) * p);

	// Generated once at mount. The animation is CSS only, so there is no JS loop or timer.
	const shells = untrack(() => fireworkShells({ count, size, speed }));
</script>

<div data-fireworks aria-hidden="true" class="fireworks">
	{#each shells as s, i (i)}
		<span
			data-shell
			class="shell"
			style:left="{s.left}%"
			style:top="{s.top}%"
			style:--radius="{s.radius}px"
			style:--color={s.color}
			style:--cycle="{s.cycle}s"
			style:--delay="{s.delay}s"
		>
			{#each ANGLES as angle (angle)}
				<i style:--angle="{angle}deg"></i>
			{/each}
		</span>
	{/each}
</div>

<style>
	.fireworks {
		position: fixed;
		inset: 0;
		z-index: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.shell {
		position: absolute;
		width: 0;
		height: 0;
	}
	.shell i {
		position: absolute;
		left: -2px;
		top: -2px;
		width: 4px;
		height: 4px;
		border-radius: 50%;
		background: var(--color);
		box-shadow: 0 0 6px var(--color);
		opacity: 0;
		animation: burst var(--cycle) ease-out var(--delay) infinite;
	}
	:global(:root[data-effects-paused]) .fireworks {
		display: none;
	}
	@media (prefers-reduced-motion: reduce) {
		.fireworks {
			display: none;
		}
	}
	/* Bursts during the first quarter of the cycle, then stays dark until the next one.
	   The final 1.15 × radius must match FADE_REACH in firework-shells.ts. */
	@keyframes burst {
		0% {
			opacity: 1;
			transform: rotate(var(--angle)) translateX(0);
		}
		20% {
			opacity: 0.9;
			transform: rotate(var(--angle)) translateX(var(--radius));
		}
		28%,
		100% {
			opacity: 0;
			transform: rotate(var(--angle)) translateX(calc(var(--radius) * 1.15));
		}
	}
</style>
