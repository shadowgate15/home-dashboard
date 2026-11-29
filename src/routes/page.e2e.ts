import { expect, test } from '@playwright/test';

test.use({ viewport: { width: 1180, height: 820 } });

// Absolute instants, so the stub does not depend on the wall-clock hour.
const weather = {
	current: { temp: 62, feelsLike: 58, code: 2, isDay: true },
	today: { high: 69, low: 49, precipChance: 35 },
	hours: [15, 16, 17, 18].map((h) => ({
		time: new Date(2026, 10, 28, h).toISOString(),
		temp: 60 + h,
		code: 2,
		isDay: true,
		precipChance: h === 16 ? 40 : 0
	}))
};

// Every test stubs /api/weather, so CI never calls Open-Meteo.
test.beforeEach(async ({ page }) => {
	await page.route('**/api/weather', (route) => route.fulfill({ json: weather }));
});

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

// The widest likely time string in a 12h and a 24h locale.
for (const { locale, at, shown } of [
	{ locale: 'en-US', at: '2026-11-28T12:59:00', shown: '12:59 PM' },
	{ locale: 'en-GB', at: '2026-11-28T22:59:00', shown: '22:59' }
]) {
	test.describe(`in ${locale}`, () => {
		test.use({ locale });

		test('fills the Clock slot with the time without overflowing it', async ({ page }) => {
			await page.clock.setFixedTime(new Date(at));
			await page.goto('/');
			await page.evaluate(() => document.fonts.ready);

			const time = page.getByRole('region', { name: 'Clock' }).locator('time');
			await expect(time).toHaveText(shown);

			const { timeWidth, contentWidth, slotWidth } = await time.evaluate((el) => {
				const box = el.parentElement!;
				const style = getComputedStyle(box);
				return {
					timeWidth: el.scrollWidth,
					contentWidth:
						box.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
					slotWidth: el.closest('section')!.clientWidth
				};
			});
			expect(timeWidth).toBeLessThanOrEqual(contentWidth);
			expect(timeWidth).toBeGreaterThan(slotWidth * 0.85);
		});
	});
}

test('shows the current temperature and next 4 hours in the Weather region and still fits the viewport', async ({
	page
}) => {
	await page.goto('/');

	const region = page.getByRole('region', { name: 'Weather' });
	await expect(region).toContainText('62°');
	await expect(region.getByTestId('hour')).toHaveCount(4);
	await expect(region.getByTestId('hour').first()).toContainText('75°');
	await expect(region.getByTestId('hour-rain').nth(1)).toHaveText('40%');

	const overflow = await page.evaluate(() => ({
		x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		y: document.documentElement.scrollHeight - document.documentElement.clientHeight
	}));
	expect(overflow).toEqual({ x: 0, y: 0 });
});
