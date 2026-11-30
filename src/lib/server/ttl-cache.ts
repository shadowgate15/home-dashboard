type Entry = { value: unknown; expiresAt: number };

const entries = new Map<string, Entry>();
// Bumped by `invalidate`, so a load already in flight can't store a pre-invalidation value.
const generations = new Map<string, number>();

/**
 * In-memory TTL cache for Panel endpoints. Returns the cached value while it is
 * fresh, otherwise runs the loader and caches its result, unless
 * the key was invalidated while the loader ran. A throwing loader
 * caches nothing and its error propagates; an expired value is never served.
 */
export async function cached<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
	const hit = entries.get(key);
	if (hit && Date.now() < hit.expiresAt) return hit.value as T;

	entries.delete(key);
	const generation = generations.get(key) ?? 0;
	const value = await loader();
	if ((generations.get(key) ?? 0) === generation) {
		entries.set(key, { value, expiresAt: Date.now() + ttlMs });
	}
	return value;
}

/** Drops a `cached` entry so the next read reloads. Other keys are untouched. */
export function invalidate(key: string) {
	entries.delete(key);
	generations.set(key, (generations.get(key) ?? 0) + 1);
}

export type LastGood<T> = { value: T; stale: boolean; asOf: number };

const lastGoods = new Map<string, { value: unknown; asOf: number }>();
const failures = new Map<string, { error: unknown; at: number }>();

/**
 * TTL cache that, unlike `cached`, falls back to the last good value when the loader
 * throws. The result says whether it is stale and when the value was loaded (`asOf`,
 * epoch ms). With no good value yet, the loader's error propagates. A failure is also
 * cached for the TTL, so a failing upstream is called at most once per TTL, and it is
 * logged once, here. Use only where showing old data beats showing none; `cached`
 * stays the default.
 */
export async function cachedWithLastGood<T>(
	key: string,
	ttlMs: number,
	loader: () => Promise<T>
): Promise<LastGood<T>> {
	const hit = lastGoods.get(key);
	const failure = failures.get(key);
	const now = Date.now();
	if (hit && now < hit.asOf + ttlMs) {
		return { value: hit.value as T, stale: false, asOf: hit.asOf };
	}
	if (failure && now < failure.at + ttlMs) return lastGoodOr(hit, failure.error);

	try {
		const value = await loader();
		const asOf = Date.now();
		lastGoods.set(key, { value, asOf });
		failures.delete(key);
		return { value, stale: false, asOf };
	} catch (error) {
		failures.set(key, { error, at: Date.now() });
		console.error(
			`ttl-cache: load of "${key}" failed, ${hit ? 'serving last good' : 'no good value yet'}`,
			error
		);
		return lastGoodOr(hit, error);
	}
}

function lastGoodOr<T>(
	hit: { value: unknown; asOf: number } | undefined,
	error: unknown
): LastGood<T> {
	if (!hit) throw error;
	return { value: hit.value as T, stale: true, asOf: hit.asOf };
}
