/** Fetches a Panel's endpoint, `/api/<panel>`. Throws unless it answers 2xx, so the query errors. */
export async function fetchPanel<T>(panel: string): Promise<T> {
	const res = await fetch(`/api/${panel}`);
	if (!res.ok) throw new Error(`/api/${panel} responded ${res.status}`);
	return (await res.json()) as T;
}
