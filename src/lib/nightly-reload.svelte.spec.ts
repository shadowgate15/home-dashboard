import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { startNightlyReload } from './nightly-reload.ts';

const MINUTE = 60_000;

describe('startNightlyReload', () => {
	let reload: ReturnType<typeof vi.fn<() => void>>;
	let stop: (() => void) | undefined;

	const healthy = () => vi.fn(() => Promise.resolve(new Response('ok', { status: 200 })));

	function start(fetch: typeof globalThis.fetch) {
		stop = startNightlyReload({ reload, fetch });
	}

	beforeEach(() => {
		vi.useFakeTimers();
		vi.setSystemTime(new Date('2026-11-30T23:50:00'));
		reload = vi.fn();
	});
	afterEach(() => {
		stop?.();
		stop = undefined;
		vi.useRealTimers();
	});

	it('reloads at 00:05 once /healthz answers 200, and not before', async () => {
		const fetch = healthy();
		start(fetch);

		await vi.advanceTimersByTimeAsync(15 * MINUTE - 1);
		expect(reload).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(1);
		expect(fetch).toHaveBeenCalledWith('/healthz', expect.objectContaining({ cache: 'no-store' }));
		expect(reload).toHaveBeenCalledOnce();
	});

	it('keeps the page and retries every 5 minutes while /healthz fails', async () => {
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValueOnce(new Response('down', { status: 503 }))
			.mockRejectedValueOnce(new TypeError('Load failed'))
			.mockResolvedValue(new Response('ok', { status: 200 }));
		start(fetch);

		await vi.advanceTimersByTimeAsync(15 * MINUTE);
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(reload).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(5 * MINUTE);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(reload).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(5 * MINUTE - 1);
		expect(fetch).toHaveBeenCalledTimes(2);
		await vi.advanceTimersByTimeAsync(1);
		expect(fetch).toHaveBeenCalledTimes(3);
		expect(reload).toHaveBeenCalledOnce();
	});

	// iOS suspends timers while the screen sleeps, so the wall clock can pass 00:05 unseen.
	// setSystemTime moves the clock without firing timers, which is that suspension.
	it.each(['visibilitychange', 'pageshow'])(
		'reloads on %s when 00:05 passed while timers were suspended',
		async (event) => {
			start(healthy());

			vi.setSystemTime(new Date('2026-12-01T07:00:00'));
			const target = event === 'pageshow' ? window : document;
			target.dispatchEvent(new Event(event));
			await vi.advanceTimersByTimeAsync(0);

			expect(reload).toHaveBeenCalledOnce();
		}
	);

	it('treats a /healthz check that hangs for 10 s as a failure and retries', async () => {
		// Never answers on its own: it only rejects once the caller aborts it.
		const hang = (_: RequestInfo | URL, init?: RequestInit) =>
			new Promise<Response>((_, reject) =>
				init?.signal?.addEventListener('abort', () =>
					reject(new DOMException('Aborted', 'AbortError'))
				)
			);
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockImplementationOnce(hang)
			.mockResolvedValue(new Response('ok', { status: 200 }));
		start(fetch);

		await vi.advanceTimersByTimeAsync(15 * MINUTE + 10_000);
		expect(fetch).toHaveBeenCalledOnce();
		expect(reload).not.toHaveBeenCalled();

		await vi.advanceTimersByTimeAsync(5 * MINUTE);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(reload).toHaveBeenCalledOnce();
	});

	it('does nothing after cleanup, even with a check already in flight', async () => {
		let answer!: (res: Response) => void;
		const fetch = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
		start(fetch);

		await vi.advanceTimersByTimeAsync(15 * MINUTE);
		expect(fetch).toHaveBeenCalledOnce();
		stop?.();
		answer(new Response('ok', { status: 200 }));
		await vi.advanceTimersByTimeAsync(60 * MINUTE);
		document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(60 * MINUTE);

		expect(reload).not.toHaveBeenCalled();
		expect(fetch).toHaveBeenCalledOnce();
	});

	it('does not check when the page is hidden, only once it is visible again', async () => {
		const fetch = vi
			.fn<typeof globalThis.fetch>()
			.mockResolvedValueOnce(new Response('down', { status: 503 }))
			.mockResolvedValue(new Response('ok', { status: 200 }));
		const visibility = vi.spyOn(document, 'visibilityState', 'get');
		start(fetch);
		await vi.advanceTimersByTimeAsync(15 * MINUTE);
		expect(fetch).toHaveBeenCalledOnce();

		// The screen turning off fires visibilitychange too. It must not cut the 5-minute wait short.
		visibility.mockReturnValue('hidden');
		document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);
		expect(fetch).toHaveBeenCalledOnce();

		visibility.mockReturnValue('visible');
		document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);
		expect(fetch).toHaveBeenCalledTimes(2);
		expect(reload).toHaveBeenCalledOnce();
		visibility.mockRestore();
	});

	it('does not reload on wake before 00:05', async () => {
		start(healthy());

		vi.setSystemTime(new Date('2026-11-30T23:58:00'));
		document.dispatchEvent(new Event('visibilitychange'));
		await vi.advanceTimersByTimeAsync(0);

		expect(reload).not.toHaveBeenCalled();
	});
});
