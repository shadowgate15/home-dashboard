import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import Clock from './Clock.svelte';

const at = (iso: string) => vi.setSystemTime(new Date(iso));

describe('Clock', () => {
	beforeEach(() => {
		vi.useFakeTimers();
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('shows 12h time and the weekday and date in en-US', async () => {
		at('2026-11-28T15:07:20');
		await render(Clock, { locale: 'en-US' });

		await expect.element(page.getByText('3:07 PM')).toBeVisible();
		await expect.element(page.getByText('Saturday, November 28')).toBeVisible();
	});

	it('shows 24h time and the weekday and date in en-GB', async () => {
		at('2026-11-28T15:07:20');
		await render(Clock, { locale: 'en-GB' });

		await expect.element(page.getByText('15:07')).toBeVisible();
		await expect.element(page.getByText('Saturday 28 November')).toBeVisible();
	});

	it('changes exactly at the next minute boundary and not before', async () => {
		at('2026-11-28T15:07:20');
		await render(Clock, { locale: 'en-GB' });
		await expect.element(page.getByText('15:07')).toBeVisible();

		await vi.advanceTimersByTimeAsync(39_999);
		await expect.element(page.getByText('15:07')).toBeVisible();

		await vi.advanceTimersByTimeAsync(1);
		await expect.element(page.getByText('15:08')).toBeVisible();
	});

	it('rolls the date over at midnight', async () => {
		at('2026-11-28T23:59:30');
		await render(Clock, { locale: 'en-GB' });
		await expect.element(page.getByText('Saturday 28 November')).toBeVisible();

		await vi.advanceTimersByTimeAsync(30_000);
		await expect.element(page.getByText('0:00')).toBeVisible();
		await expect.element(page.getByText('Sunday 29 November')).toBeVisible();
	});

	it('catches up when the page becomes visible after a sleep', async () => {
		at('2026-11-28T15:07:20');
		await render(Clock, { locale: 'en-GB' });
		await expect.element(page.getByText('15:07')).toBeVisible();

		// Sleep: the clock jumps without timers firing.
		at('2026-11-28T18:42:10');
		document.dispatchEvent(new Event('visibilitychange'));

		await expect.element(page.getByText('18:42')).toBeVisible();
		await vi.advanceTimersByTimeAsync(50_000);
		await expect.element(page.getByText('18:43')).toBeVisible();
	});

	it('catches up on pageshow after a sleep', async () => {
		at('2026-11-28T15:07:20');
		await render(Clock, { locale: 'en-GB' });
		await expect.element(page.getByText('15:07')).toBeVisible();

		at('2026-11-29T06:30:00');
		window.dispatchEvent(new Event('pageshow'));

		await expect.element(page.getByText('6:30')).toBeVisible();
		await expect.element(page.getByText('Sunday 29 November')).toBeVisible();
	});

	it('leaves no pending timers after unmount', async () => {
		at('2026-11-28T15:07:20');
		const screen = await render(Clock, { locale: 'en-GB' });
		await expect.element(page.getByText('15:07')).toBeVisible();

		await screen.unmount();

		expect(vi.getTimerCount()).toBe(0);
	});
});
