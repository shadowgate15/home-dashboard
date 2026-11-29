import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1180, height: 820 } });

test('shows the Dashboard without scrolling', async ({ page }) => {
	await page.goto('/');

	await expect(page).toHaveTitle('Dashboard');
	for (const name of ['Clock', 'Weather', 'Calendar', 'Tasks']) {
		await expect(page.getByRole('region', { name })).toBeVisible();
	}

	const overflow = await page.evaluate(() => ({
		x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		y: document.documentElement.scrollHeight - document.documentElement.clientHeight
	}));
	expect(overflow).toEqual({ x: 0, y: 0 });
});

test('shows a time in the Clock once the page has loaded', async ({ page }) => {
	await page.goto('/');

	await expect(page.getByRole('region', { name: 'Clock' }).locator('time')).toHaveText(
		/\d{1,2}:\d{2}/
	);
});
