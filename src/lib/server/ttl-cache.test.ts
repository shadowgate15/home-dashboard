import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cached } from './ttl-cache';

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
