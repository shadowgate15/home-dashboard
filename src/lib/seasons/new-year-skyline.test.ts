import { describe, expect, it } from 'vitest';
import { BAND_HEIGHT, VIEW_WIDTH, WINDOW_SIZE, buildings } from './new-year-skyline.ts';

describe('new-year skyline', () => {
	it('keeps every building inside the band and the view', () => {
		for (const b of buildings) {
			expect(b.height).toBeGreaterThan(0);
			expect(b.height).toBeLessThanOrEqual(BAND_HEIGHT);
			expect(b.x).toBeGreaterThanOrEqual(0);
			expect(b.x + b.width).toBeLessThanOrEqual(VIEW_WIDTH);
		}
	});

	it('keeps lit windows inside their building', () => {
		for (const b of buildings) {
			for (const w of b.windows) {
				expect(w.x).toBeGreaterThanOrEqual(0);
				expect(w.x + WINDOW_SIZE).toBeLessThanOrEqual(b.width);
				expect(w.y).toBeGreaterThanOrEqual(WINDOW_SIZE);
				expect(w.y).toBeLessThanOrEqual(b.height);
			}
		}
	});

	it('lights a few windows, not most', () => {
		const lit = buildings.reduce((n, b) => n + b.windows.length, 0);
		expect(lit).toBeGreaterThanOrEqual(5);
		expect(lit).toBeLessThanOrEqual(30);
	});
});
