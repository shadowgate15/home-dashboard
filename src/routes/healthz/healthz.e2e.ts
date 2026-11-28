import { expect, test } from '@playwright/test';

test('health check answers 200 ok', async ({ request }) => {
	const response = await request.get('/healthz');
	expect(response.status()).toBe(200);
	expect(await response.text()).toBe('ok');
});
