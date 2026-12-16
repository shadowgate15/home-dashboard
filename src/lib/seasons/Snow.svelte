<script lang="ts">
	import { untrack } from 'svelte';
	import type { EffectProps } from './seasons.ts';

	let { count = 40, size = 1, speed = 1 }: EffectProps = $props();

	const rand = (min: number, max: number) => min + Math.random() * (max - min);

	// Generated once at mount. The animation is CSS only, so there is no JS loop or timer.
	const flakes = untrack(() =>
		Array.from({ length: count }, () => {
			const fall = rand(10, 22) / speed;
			return {
				left: rand(0, 100),
				size: rand(3, 8) * size,
				fall,
				delay: -rand(0, fall),
				drift: rand(-60, 60),
				sway: rand(2, 4),
				opacity: rand(0.5, 0.9)
			};
		})
	);
</script>

<div data-snow aria-hidden="true" class="snow">
	{#each flakes as f, i (i)}
		<span
			data-flake
			class="flake"
			style:left="{f.left}%"
			style:width="{f.size}px"
			style:height="{f.size}px"
			style:opacity={f.opacity}
			style:--fall="{f.fall}s"
			style:--delay="{f.delay}s"
			style:--drift="{f.drift}px"
			style:--sway="{f.sway}s"
		>
			<i></i>
		</span>
	{/each}
</div>

<style>
	.snow {
		position: fixed;
		inset: 0;
		z-index: 0;
		overflow: hidden;
		pointer-events: none;
	}
	.flake {
		position: absolute;
		top: 0;
		animation: fall var(--fall) linear var(--delay) infinite;
		will-change: transform;
	}
	.flake i {
		display: block;
		width: 100%;
		height: 100%;
		border-radius: 50%;
		background: #fff;
		animation: sway var(--sway) ease-in-out infinite alternate;
	}
	:global(:root[data-effects-paused]) .flake,
	:global(:root[data-effects-paused]) .flake i {
		animation-play-state: paused;
	}
	@media (prefers-reduced-motion: reduce) {
		.flake,
		.flake i {
			animation-play-state: paused;
		}
	}
	@keyframes fall {
		from {
			transform: translate3d(0, -20px, 0);
		}
		to {
			transform: translate3d(var(--drift), calc(100dvh + 20px), 0);
		}
	}
	@keyframes sway {
		from {
			transform: translateX(-6px);
		}
		to {
			transform: translateX(6px);
		}
	}
</style>
