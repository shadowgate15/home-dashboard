import type { EffectProps } from './seasons.ts';

// Mostly gold and white, a little rose and ice blue. Kept here, not in the theme palette.
const COLORS = ['#f0d48a', '#f0d48a', '#ffffff', '#ffffff', '#f4a6b8', '#a9d8ff'];
// The Kiosk viewport height in px. Bursts must stay above its midline.
const KIOSK_HEIGHT = 820;
// Sparks travel to the radius and fade out at this multiple of it (the burst keyframes).
export const FADE_REACH = 1.15;

export type FireworkShell = {
	/** Centre, as % of the viewport. */
	left: number;
	top: number;
	/** Spark travel in px. */
	radius: number;
	color: string;
	/** Seconds. The delay is negative so the shells start staggered. */
	cycle: number;
	delay: number;
};

/** Shells for the Fireworks effect, with every burst kept in the top half of the Kiosk viewport. */
export function fireworkShells(
	{ count = 6, size = 1, speed = 1 }: EffectProps,
	random: () => number = Math.random
): FireworkShell[] {
	const rand = (min: number, max: number) => min + random() * (max - min);
	return Array.from({ length: count }, (_, i) => {
		const cycle = rand(4, 8) / speed;
		const radius = rand(60, 110) * size;
		// Lower the centre's ceiling so the faded-out sparks still end above the midline.
		const maxTop = ((KIOSK_HEIGHT / 2 - radius * FADE_REACH) / KIOSK_HEIGHT) * 100;
		return {
			left: rand(10, 90),
			top: Math.max(0, Math.min(rand(8, 30), maxTop)),
			radius,
			color: COLORS[Math.floor(rand(0, COLORS.length))],
			cycle,
			delay: -(i / count) * cycle
		};
	});
}
