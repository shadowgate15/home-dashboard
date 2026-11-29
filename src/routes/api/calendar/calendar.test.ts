import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestHandler } from './$types';

vi.mock('$app/env/private', () => ({
	ICLOUD_USERNAME: undefined,
	ICLOUD_APP_PASSWORD: undefined
}));

let GET: RequestHandler;

beforeEach(async () => {
	vi.resetModules();
	({ GET } = await import('./+server'));
});

describe('GET /api/calendar', () => {
	it('returns 200 { configured: false } when no iCloud account is configured', async () => {
		const res = await GET({} as Parameters<RequestHandler>[0]);

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ configured: false });
	});
});
