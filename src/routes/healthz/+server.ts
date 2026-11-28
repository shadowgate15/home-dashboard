// Liveness and readiness probe target. It must never call upstream services.
export function GET(): Response {
	return new Response('ok', { headers: { 'cache-control': 'no-store' } });
}
