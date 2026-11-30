import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cached, cachedWithLastGood, invalidate } from './ttl-cache';

const TTL = 10 * 60 * 1000;
let n = 0;
const freshKey = () => `key-${n++}`;

beforeEach(() => {
	vi.useFakeTimers();
});
afterEach(() => {
	vi.useRealTimers();
});

describe('cached', () => {
	it('returns the cached value within the TTL without calling the loader again', async () => {
		const key = freshKey();
		const loader = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('second');

		expect(await cached(key, TTL, loader)).toBe('first');
		vi.advanceTimersByTime(TTL - 1);
		expect(await cached(key, TTL, loader)).toBe('first');
		expect(loader).toHaveBeenCalledTimes(1);
	});

	it('calls the loader again once the TTL has passed', async () => {
		const key = freshKey();
		const loader = vi.fn().mockResolvedValueOnce('first').mockResolvedValueOnce('second');

		await cached(key, TTL, loader);
		vi.advanceTimersByTime(TTL);
		expect(await cached(key, TTL, loader)).toBe('second');
		expect(loader).toHaveBeenCalledTimes(2);
	});

	it('propagates a loader error and caches nothing, so the next call retries', async () => {
		const key = freshKey();
		const loader = vi.fn().mockRejectedValueOnce(new Error('boom')).mockResolvedValueOnce('ok');

		await expect(cached(key, TTL, loader)).rejects.toThrow('boom');
		expect(await cached(key, TTL, loader)).toBe('ok');
		expect(loader).toHaveBeenCalledTimes(2);
	});

	it('never returns an expired value, even when the reload fails', async () => {
		const key = freshKey();
		const loader = vi.fn().mockResolvedValueOnce('old').mockRejectedValueOnce(new Error('down'));

		await cached(key, TTL, loader);
		vi.advanceTimersByTime(TTL + 1);
		await expect(cached(key, TTL, loader)).rejects.toThrow('down');
	});

	it('keeps separate keys apart', async () => {
		const a = freshKey();
		const b = freshKey();

		expect(await cached(a, TTL, () => Promise.resolve('A'))).toBe('A');
		expect(await cached(b, TTL, () => Promise.resolve('B'))).toBe('B');
	});
});

describe('invalidate', () => {
	it('makes the next read of that key reload, leaving other keys cached', async () => {
		const a = freshKey();
		const b = freshKey();
		const loadA = vi.fn().mockResolvedValueOnce('a1').mockResolvedValueOnce('a2');
		const loadB = vi.fn().mockResolvedValueOnce('b1').mockResolvedValueOnce('b2');
		await cached(a, TTL, loadA);
		await cached(b, TTL, loadB);

		invalidate(a);

		expect(await cached(a, TTL, loadA)).toBe('a2');
		expect(await cached(b, TTL, loadB)).toBe('b1');
		expect(loadB).toHaveBeenCalledTimes(1);
	});
	it('does not store a load that was in flight when the key was invalidated', async () => {
		const key = freshKey();
		let finish!: (v: string) => void;
		const slow = cached(key, TTL, () => new Promise<string>((r) => (finish = r)));
		invalidate(key);
		finish('old');
		expect(await slow).toBe('old');

		expect(await cached(key, TTL, () => Promise.resolve('fresh'))).toBe('fresh');
	});
});

describe('cachedWithLastGood', () => {
	beforeEach(() => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	it('after a failed refresh, serves the last good value as stale without retrying until the TTL passes', async () => {
		const key = freshKey();
		const loader = vi
			.fn()
			.mockResolvedValueOnce('old')
			.mockRejectedValueOnce(new Error('down'))
			.mockResolvedValueOnce('new');

		await cachedWithLastGood(key, TTL, loader);
		vi.advanceTimersByTime(TTL);
		expect(await cachedWithLastGood(key, TTL, loader)).toMatchObject({ value: 'old', stale: true });
		vi.advanceTimersByTime(TTL - 1);
		expect(await cachedWithLastGood(key, TTL, loader)).toMatchObject({ value: 'old', stale: true });
		expect(loader).toHaveBeenCalledTimes(2);

		vi.advanceTimersByTime(1);
		expect(await cachedWithLastGood(key, TTL, loader)).toMatchObject({
			value: 'new',
			stale: false
		});
		expect(loader).toHaveBeenCalledTimes(3);
	});

	it('with no good value, rethrows the failure without retrying until the TTL passes', async () => {
		const key = freshKey();
		const loader = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValueOnce('ok');

		await expect(cachedWithLastGood(key, TTL, loader)).rejects.toThrow('down');
		await expect(cachedWithLastGood(key, TTL, loader)).rejects.toThrow('down');
		expect(loader).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(TTL);
		expect(await cachedWithLastGood(key, TTL, loader)).toMatchObject({ value: 'ok', stale: false });
	});

	it('logs each failure once, not on every request it is served from', async () => {
		const key = freshKey();
		const loader = vi.fn().mockRejectedValue(new Error('down'));

		await expect(cachedWithLastGood(key, TTL, loader)).rejects.toThrow();
		await expect(cachedWithLastGood(key, TTL, loader)).rejects.toThrow();
		expect(console.error).toHaveBeenCalledTimes(1);
	});
});
