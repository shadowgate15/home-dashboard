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
