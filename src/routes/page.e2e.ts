import { expect, test, type Page } from '@playwright/test';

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

/** The page itself never scrolls, in either direction. */
async function expectNoPageOverflow(page: Page) {
	const overflow = await page.evaluate(() => ({
		x: document.documentElement.scrollWidth - document.documentElement.clientWidth,
		y: document.documentElement.scrollHeight - document.documentElement.clientHeight
	}));
	expect(overflow).toEqual({ x: 0, y: 0 });
}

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

	await expectNoPageOverflow(page);
});

test('shows "Calendar not set up" in the Calendar region without scrolling', async ({ page }) => {
	// No iCloud account is configured in e2e, so the real endpoint answers { configured: false }.
	await page.goto('/');

	await expect(page.getByRole('region', { name: 'Calendar' })).toContainText('Calendar not set up');

	await expectNoPageOverflow(page);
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

	await expectNoPageOverflow(page);
});

test.describe('Seasonal theme', () => {
	const themeColor = (page: import('@playwright/test').Page) =>
		page.locator('meta[name="theme-color"]').getAttribute('content');

	/** Clock Panel text against the themed surface composited over the canvas (WCAG ratio). */
	const clockContrastRatio = (page: Page) =>
		page.evaluate(() => {
			const lum = ([r, g, b]: number[]) => {
				const f = (c: number) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
				return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
			};
			const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
			const section = document.querySelector('section[aria-label="Clock"]')!;
			const [sr, sg, sb, sa = 1] = parse(getComputedStyle(section).backgroundColor);
			const [cr, cg, cb] = parse(getComputedStyle(document.body).backgroundColor);
			const bg = [sr, sg, sb].map((v, i) => v * sa + [cr, cg, cb][i] * (1 - sa));
			const fg = parse(getComputedStyle(section.querySelector('time')!).color);
			const [hi, lo] = [lum(fg), lum(bg)].sort((a, b) => b - a);
			return (hi + 0.05) / (lo + 0.05);
		});

	test('shows the Christmas theme on Dec 10', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 10, 12));
		await page.goto('/');

		await expect(page.locator('html')).toHaveAttribute('data-season', 'christmas');
		expect(await themeColor(page)).toBe('#0b2117');

		await expectNoPageOverflow(page);

		expect(await clockContrastRatio(page)).toBeGreaterThanOrEqual(7);
	});

	test('shows the New Year theme on Dec 30', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 30, 12));
		await page.goto('/');

		await expect(page.locator('html')).toHaveAttribute('data-season', 'new-year');
		expect(await themeColor(page)).toBe('#0a0f24');

		await expectNoPageOverflow(page);

		expect(await clockContrastRatio(page)).toBeGreaterThanOrEqual(7);
	});

	test('draws the Christmas background behind the Panels on Dec 10', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 10, 12));
		await page.goto('/');

		const bg = page.getByTestId('season-background');
		await expect(bg).toBeAttached();
		const box = await bg.evaluate((el) => {
			const s = getComputedStyle(el);
			const r = el.getBoundingClientRect();
			return {
				position: s.position,
				pointerEvents: s.pointerEvents,
				w: r.width,
				h: r.height,
				trees: el.querySelectorAll('svg').length
			};
		});
		expect(box).toMatchObject({ position: 'fixed', pointerEvents: 'none', w: 1180, h: 820 });
		expect(box.trees).toBeGreaterThan(0);

		// The Panels are the topmost thing at their centre, so the background sits behind them.
		const clock = page.getByRole('region', { name: 'Clock' });
		await expect(clock).toBeVisible();
		expect(
			await clock.evaluate((el) => {
				const r = el.getBoundingClientRect();
				const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
				return el.contains(top);
			})
		).toBe(true);
		await expectNoPageOverflow(page);
	});

	test('draws the New Year skyline behind the Panels on Dec 30', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 30, 12));
		await page.goto('/');

		const bg = page.getByTestId('season-background');
		await expect(bg).toBeAttached();
		const box = await bg.evaluate((el) => {
			const s = getComputedStyle(el);
			const r = el.getBoundingClientRect();
			return {
				position: s.position,
				pointerEvents: s.pointerEvents,
				w: r.width,
				h: r.height,
				skylines: el.querySelectorAll('[data-skyline]').length,
				litWindows: el.querySelectorAll('[data-skyline] rect[fill="#f0d48a"]').length
			};
		});
		expect(box).toMatchObject({ position: 'fixed', pointerEvents: 'none', w: 1180, h: 820 });
		expect(box.skylines).toBe(1);
		expect(box.litWindows).toBeGreaterThan(0);

		const clock = page.getByRole('region', { name: 'Clock' });
		await expect(clock).toBeVisible();
		expect(
			await clock.evaluate((el) => {
				const r = el.getBoundingClientRect();
				const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
				return el.contains(top);
			})
		).toBe(true);
		await expectNoPageOverflow(page);
	});

	test('shows falling snow behind the Panels on Dec 10', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 10, 12));
		await page.goto('/');

		await expect(page.locator('[data-flake]')).toHaveCount(40);
		const layer = await page.locator('[data-snow]').evaluate((el) => {
			const s = getComputedStyle(el);
			const main = getComputedStyle(document.querySelector('main')!);
			return {
				position: s.position,
				pointerEvents: s.pointerEvents,
				snowZ: Number(s.zIndex),
				mainZ: Number(main.zIndex)
			};
		});
		expect(layer.position).toBe('fixed');
		expect(layer.pointerEvents).toBe('none');
		expect(layer.snowZ).toBeLessThan(layer.mainZ);

		await expectNoPageOverflow(page);
	});

	test('pauses the snow under Reduce Motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.clock.setFixedTime(new Date(2026, 11, 10, 12));
		await page.goto('/');

		await expect(page.locator('[data-flake]').first()).toHaveCSS('animation-play-state', 'paused');
	});

	test('pauses the snow while effects are paused', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 10, 12));
		await page.goto('/');

		const flake = page.locator('[data-flake]').first();
		await expect(flake).toHaveCSS('animation-play-state', 'running');
		await page.evaluate(() => (document.documentElement.dataset.effectsPaused = ''));
		await expect(flake).toHaveCSS('animation-play-state', 'paused');
	});

	test('shows fireworks behind the Panels on Dec 30', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 30, 12));
		await page.goto('/');

		await expect(page.locator('[data-shell]')).toHaveCount(6);
		const layer = await page.locator('[data-fireworks]').evaluate((el) => {
			const s = getComputedStyle(el);
			const main = getComputedStyle(document.querySelector('main')!);
			return {
				position: s.position,
				pointerEvents: s.pointerEvents,
				z: Number(s.zIndex),
				mainZ: Number(main.zIndex),
				ariaHidden: el.getAttribute('aria-hidden')
			};
		});
		expect(layer.position).toBe('fixed');
		expect(layer.pointerEvents).toBe('none');
		expect(layer.ariaHidden).toBe('true');
		expect(layer.z).toBeLessThan(layer.mainZ);

		await expectNoPageOverflow(page);
	});

	test('hides the fireworks under Reduce Motion', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await page.clock.setFixedTime(new Date(2026, 11, 30, 12));
		await page.goto('/');

		// toBeHidden() also passes before the layer mounts, so wait for it to exist first.
		await expect(page.locator('html')).toHaveAttribute('data-season', 'new-year');
		await expect(page.locator('[data-shell]')).toHaveCount(6);
		await expect(page.locator('[data-fireworks]')).toBeHidden();
	});

	test('hides the fireworks while effects are paused', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 11, 30, 12));
		await page.goto('/');

		await expect(page.locator('[data-fireworks]')).toBeVisible();
		await page.evaluate(() => (document.documentElement.dataset.effectsPaused = ''));
		await expect(page.locator('[data-fireworks]')).toBeHidden();
	});

	test('shows the base look on Nov 28', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
		await page.goto('/');

		// Every check below is an absence that already holds before mount, so wait for the client.
		await expect(page.getByRole('region', { name: 'Clock' }).locator('time')).not.toBeEmpty();

		await expect(page.locator('html')).not.toHaveAttribute('data-season', /.*/);
		expect(await themeColor(page)).toBe('#0c0c0c');
		await expect(page.getByTestId('season-background')).toHaveCount(0);
		await expect(page.locator('[data-flake]')).toHaveCount(0);
		await expect(page.locator('[data-fireworks]')).toHaveCount(0);
	});

	test('shows the base look on Jan 2', async ({ page }) => {
		await page.clock.setFixedTime(new Date(2027, 0, 2, 12));
		await page.goto('/');

		// Every check below is an absence that already holds before mount, so wait for the client.
		await expect(page.getByRole('region', { name: 'Clock' }).locator('time')).not.toBeEmpty();

		await expect(page.locator('html')).not.toHaveAttribute('data-season', /.*/);
		expect(await themeColor(page)).toBe('#0c0c0c');
		await expect(page.getByTestId('season-background')).toHaveCount(0);
		await expect(page.locator('[data-fireworks]')).toHaveCount(0);
	});
});

test('keeps the page still when a busy day scrolls inside the Calendar Panel', async ({ page }) => {
	// Fixed at noon: finished events are hidden, so late in the real day none would be left.
	await page.clock.setFixedTime(new Date(2026, 10, 28, 12));
	const base = new Date(2026, 10, 28, 23);
	const events = Array.from({ length: 15 }, (_, i) => ({
		id: `e${i}`,
		calendarId: '0',
		title: `Busy ${i}`,
		allDay: false,
		start: new Date(base.getTime() + i * 60_000).toISOString(),
		end: new Date(base.getTime() + (i + 1) * 60_000).toISOString()
	}));
	await page.route('**/api/calendar', (route) =>
		route.fulfill({
			json: {
				configured: true,
				calendars: [{ id: '0', name: 'Family', color: '#336699', stale: false }],
				events
			}
		})
	);
	await page.goto('/');

	const region = page.getByRole('region', { name: 'Calendar' });
	await expect(region).toContainText(/\+\d+ more/);
	const scroller = region.locator('[data-scroll]').first();
	expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);

	await expectNoPageOverflow(page);
});

test('shows a long list of Tasks that scrolls inside the Tasks region', async ({ page }) => {
	const tasks = Array.from({ length: 60 }, (_, i) => ({ id: `t${i}`, content: `Chore ${i}` }));
	await page.route('**/api/tasks', (route) =>
		route.fulfill({ json: { configured: true, sections: [], tasks } })
	);
	await page.goto('/');

	const region = page.getByRole('region', { name: 'Tasks' });
	await expect(region).toContainText('Chore 0');
	const scroller = region.locator('[data-scroll]');
	expect(await scroller.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
	await scroller.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
	await expect(region).toContainText('Chore 59');

	await expectNoPageOverflow(page);
});

test('opens the Add sheet from "+ Add Task", with every row, inside the top of the viewport without scrolling', async ({
	page
}) => {
	await page.route('**/api/tasks', (route) =>
		route.fulfill({
			json: {
				configured: true,
				// Enough Sections that their chips must scroll sideways.
				sections: Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: `Section ${i}` })),
				tasks: [{ id: 't1', content: 'Chore' }]
			}
		})
	);
	await page.goto('/');

	const button = page
		.getByRole('region', { name: 'Tasks' })
		.getByRole('button', { name: 'Add Task', exact: true });
	await expect(button).toBeVisible();
	await expectNoPageOverflow(page);

	await button.click();

	const sheet = page.getByRole('form', { name: 'Add Task' });
	await expect(sheet).toBeVisible();
	await expect(page.getByRole('textbox', { name: 'Task name' })).toBeFocused();
	await page.getByRole('radio', { name: 'Today' }).click();
	const box = (await sheet.boundingBox())!;
	expect(box.y).toBeGreaterThanOrEqual(0);
	expect(box.y + box.height).toBeLessThanOrEqual(420);
	for (const row of ['Due date', 'Priority', 'Section']) {
		const group = sheet.getByRole('radiogroup', { name: row });
		await expect(group).toBeVisible();
		const r = (await group.boundingBox())!;
		expect(r.x).toBeGreaterThanOrEqual(box.x);
		expect(r.x + r.width).toBeLessThanOrEqual(box.x + box.width);
		expect(r.y + r.height).toBeLessThanOrEqual(box.y + box.height);
	}
	for (const name of ['Cancel', 'Add']) {
		const b = (await sheet.getByRole('button', { name, exact: true }).boundingBox())!;
		expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height);
	}
	await expectNoPageOverflow(page);
});
