type Entry = { value: unknown; expiresAt: number };

const entries = new Map<string, Entry>();

/**
 * In-memory TTL cache for Panel endpoints. Returns the cached value while it is
 * fresh, otherwise runs the loader and caches its result. A throwing loader
 * caches nothing and its error propagates; an expired value is never served.
 */
export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
	const hit = entries.get(key);
	if (hit && Date.now() < hit.expiresAt) return hit.value as T;

	entries.delete(key);
	const value = await loader();
	entries.set(key, { value, expiresAt: Date.now() + ttlMs });
	return value;
}

export type LastGood<T> = { value: T; stale: boolean; asOf: number };

const lastGoods = new Map<string, { value: unknown; asOf: number }>();

/**
 * TTL cache that, unlike `cached`, falls back to the last good value when the loader
 * throws. The result says whether it is stale and when the value was loaded (`asOf`,
 * epoch ms). With no good value yet, the loader's error propagates. Use only where
 * showing old data beats showing none; `cached` stays the default.
 */
export async function cachedWithLastGood<T>(
	key: string,
	ttlMs: number,
	loader: () => Promise<T>
): Promise<LastGood<T>> {
	const hit = lastGoods.get(key);
	if (hit && Date.now() < hit.asOf + ttlMs) {
		return { value: hit.value as T, stale: false, asOf: hit.asOf };
	}
	try {
		const value = await loader();
		const asOf = Date.now();
		lastGoods.set(key, { value, asOf });
		return { value, stale: false, asOf };
	} catch (err) {
		if (!hit) throw err;
		console.error(`ttl-cache: refresh of "${key}" failed, serving last good`, err);
		return { value: hit.value as T, stale: true, asOf: hit.asOf };
	}
}
