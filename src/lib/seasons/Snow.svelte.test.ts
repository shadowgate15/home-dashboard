import { describe, expect, it } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Snow from './Snow.svelte';

const flakes = () => document.querySelectorAll('[data-flake]');

describe('Snow', () => {
	it('renders 40 flakes by default', async () => {
		await render(Snow);
		expect(flakes()).toHaveLength(40);
	});

	it('renders the requested number of flakes', async () => {
		await render(Snow, { count: 7 });
		expect(flakes()).toHaveLength(7);
	});

	it('is a fixed, click-through layer', async () => {
		await render(Snow);
		const layer = document.querySelector('[data-snow]')!;
		const style = getComputedStyle(layer);
		expect(style.position).toBe('fixed');
		expect(style.pointerEvents).toBe('none');
	});

	it('gives each flake its own random fall parameters', async () => {
		await render(Snow);
		const durations = new Set(
			[...flakes()].map((f) => (f as HTMLElement).style.getPropertyValue('--fall'))
		);
		expect(durations.size).toBeGreaterThan(1);
	});

	it('pauses animation when the root pause-effects attribute is set', async () => {
		await render(Snow);
		const flake = document.querySelector('[data-flake]') as HTMLElement;
		expect(getComputedStyle(flake).animationPlayState).toBe('running');
		document.documentElement.dataset.effectsPaused = '';
		try {
			expect(getComputedStyle(flake).animationPlayState).toBe('paused');
		} finally {
			delete document.documentElement.dataset.effectsPaused;
		}
	});
});
