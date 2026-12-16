import { describe, expect, it } from 'vitest';
import { fireworkShells } from './firework-shells.ts';

// The Kiosk viewport is 820 px tall, so the top half ends at 410 px.
const HALF = 410;
// Sparks fade out at 1.15 × radius (the burst keyframes in Fireworks.svelte).
const reach = (s: { top: number; radius: number }) => (s.top / 100) * 820 + s.radius * 1.15;

const constant = (v: number) => () => v;
function seeded(seed: number) {
	return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

describe('fireworkShells', () => {
	it('makes one shell per count', () => {
		expect(fireworkShells({ count: 6, size: 1, speed: 1 })).toHaveLength(6);
	});

	for (const size of [1, 1.5]) {
		it(`keeps every burst in the top half at size ${size}`, () => {
			for (const random of [constant(0), constant(0.999), seeded(7), seeded(42)]) {
				for (const s of fireworkShells({ count: 50, size, speed: 1 }, random)) {
					expect(s.top).toBeGreaterThanOrEqual(0);
					expect(reach(s)).toBeLessThanOrEqual(HALF);
				}
			}
		});
	}

	it('cycles in roughly 4–8 s, scaled by speed', () => {
		for (const s of fireworkShells({ count: 50, size: 1, speed: 2 }, seeded(3))) {
			expect(s.cycle).toBeGreaterThanOrEqual(2);
			expect(s.cycle).toBeLessThanOrEqual(4);
		}
	});
});
