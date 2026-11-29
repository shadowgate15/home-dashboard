import '../../../routes/layout.css';
import { page } from 'vitest/browser';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { QueryClient } from '@tanstack/svelte-query';
import CalendarHarness from './CalendarHarness.svelte';

let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
	fetchMock = vi.fn();
	vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
	vi.unstubAllGlobals();
});

function renderPanel(
	response: Promise<Response>,
	props: { locale?: string; timeZone?: string } = {}
) {
	fetchMock.mockReturnValue(response);
	const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	return { client, screen: render(CalendarHarness, { client, ...props }) };
}

describe('Calendar Panel', () => {
	it('is a quiet surface with no text while loading', async () => {
		const { screen } = renderPanel(new Promise(() => {}));

		await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledWith('/api/calendar'));
		expect((await screen).container.textContent?.trim()).toBe('');
	});

	it('shows a muted "Calendar not set up" line, with no Stale icon, when not configured', async () => {
		const { screen } = renderPanel(Promise.resolve(Response.json({ configured: false })));

		await expect.element(page.getByText('Calendar not set up', { exact: true })).toBeVisible();
		expect((await screen).container.querySelector('svg')).toBeNull();
	});

	it('polls every 5 minutes under the calendar query key', async () => {
		const { client } = renderPanel(Promise.resolve(Response.json({ configured: false })));

		await vi.waitFor(() =>
			expect(client.getQueryCache().find({ queryKey: ['calendar'] })).toBeDefined()
		);
		const query = client.getQueryCache().find({ queryKey: ['calendar'] })!;
		const options = query.observers[0].options;
		expect(options.refetchInterval).toBe(5 * 60 * 1000);
	});
});

type Ev = { id: string; calendarId: string; title: string; start: string; end: string };

const info = (id: string, name: string, color: string) => ({ id, name, color, stale: false });
const ev = (id: string, title: string, start: string, end: string, calendarId = '0'): Ev => ({
	id,
	calendarId,
	title,
	start,
	end
});
const configured = (calendars: ReturnType<typeof info>[], events: Ev[]) =>
	Promise.resolve(
		Response.json({
			configured: true,
			calendars,
			events: events.map((e) => ({ ...e, allDay: false }))
		})
	);

describe('Calendar Panel agenda', () => {
	beforeEach(() => {
		// Sun 29 Nov 2026, 09:00 in Chicago. Only Date is faked so the query still runs.
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-11-29T15:00:00Z'));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	it('shows three day headings for the Kiosk-local dates', async () => {
		renderPanel(configured([info('0', 'Family', '#112233')], []), {
			locale: 'en-US',
			timeZone: 'America/Chicago'
		});

		await expect.element(page.getByText('Today · Sun 29 Nov')).toBeVisible();
		await expect.element(page.getByText('Tomorrow · Mon 30 Nov')).toBeVisible();
		await expect.element(page.getByText('Tue 1 Dec', { exact: true })).toBeVisible();
	});

	it('follows the time zone when picking the days', async () => {
		renderPanel(configured([info('0', 'Family', '#112233')], []), {
			locale: 'en-US',
			timeZone: 'Pacific/Auckland'
		});

		await expect.element(page.getByText('Today · Mon 30 Nov')).toBeVisible();
		await expect.element(page.getByText('Tomorrow · Tue 1 Dec')).toBeVisible();
		await expect.element(page.getByText('Wed 2 Dec', { exact: true })).toBeVisible();
	});

	it('shows "Nothing scheduled" in every empty day', async () => {
		const { screen } = renderPanel(configured([info('0', 'Family', '#112233')], []), {
			locale: 'en-US',
			timeZone: 'America/Chicago'
		});

		await expect.element(page.getByText('Today · Sun 29 Nov')).toBeVisible();
		const text = (await screen).container.textContent ?? '';
		expect(text.split('Nothing scheduled')).toHaveLength(4);
	});

	it('puts each event under its local day, in a row with a start–end time and title', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[
					ev('a', 'Dentist', '2026-11-30T15:00:00.000Z', '2026-11-30T16:30:00.000Z'),
					ev('b', 'Standup', '2026-11-29T16:00:00.000Z', '2026-11-29T16:30:00.000Z')
				]
			),
			{ locale: 'en-US', timeZone: 'America/Chicago' }
		);

		await expect.element(page.getByText('Dentist')).toBeVisible();
		const dentist = page.getByText('Dentist').element().closest('li')!;
		expect(dentist.closest('section')!.textContent).toContain('Tomorrow · Mon 30 Nov');
		expect(dentist.textContent).toContain('9:00 AM–10:30 AM');
		const standup = page.getByText('Standup').element().closest('li')!;
		expect(standup.closest('section')!.textContent).toContain('Today · Sun 29 Nov');
	});

	it('formats times in the locale 24h format', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[ev('a', 'Dentist', '2026-11-29T21:00:00.000Z', '2026-11-29T22:30:00.000Z')]
			),
			{ locale: 'en-GB', timeZone: 'America/Chicago' }
		);

		await expect.element(page.getByText('Dentist')).toBeVisible();
		expect(page.getByText('Dentist').element().closest('li')!.textContent).toContain('15:00–16:30');
	});

	it('fills rows in the Calendar colour with the higher-contrast of black or white text', async () => {
		renderPanel(
			configured(
				[info('0', 'Dark', '#0E2A59'), info('1', 'Light', '#FFEE88')],
				[
					ev('a', 'Night thing', '2026-11-29T16:00:00.000Z', '2026-11-29T17:00:00.000Z', '0'),
					ev('b', 'Day thing', '2026-11-29T18:00:00.000Z', '2026-11-29T19:00:00.000Z', '1')
				]
			),
			{ locale: 'en-US', timeZone: 'America/Chicago' }
		);

		await expect.element(page.getByText('Night thing')).toBeVisible();
		const dark = getComputedStyle(page.getByText('Night thing').element().closest('li')!);
		expect(dark.backgroundColor).toBe('rgb(14, 42, 89)');
		expect(dark.color).toBe('rgb(255, 255, 255)');
		const light = getComputedStyle(page.getByText('Day thing').element().closest('li')!);
		expect(light.backgroundColor).toBe('rgb(255, 238, 136)');
		expect(light.color).toBe('rgb(0, 0, 0)');
	});
});

describe('Calendar Panel "Now" and finished events', () => {
	beforeEach(() => {
		// Sun 29 Nov 2026, 10:00 in Chicago. Only Date is faked so the query still runs.
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-11-29T16:00:00Z'));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	const props = { locale: 'en-US', timeZone: 'America/Chicago' };
	const rowOf = (title: string) => page.getByText(title).element().closest('li')!;

	it('rings the in-progress event in the accent and labels it "Now"', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[ev('a', 'Standup', '2026-11-29T15:30:00.000Z', '2026-11-29T16:30:00.000Z')]
			),
			props
		);

		await expect.element(page.getByText('Standup')).toBeVisible();
		const row = rowOf('Standup');
		expect(row.textContent).toContain('Now');
		const accent = getComputedStyle(document.documentElement)
			.getPropertyValue('--color-accent')
			.trim();
		const probe = document.createElement('div');
		probe.style.color = accent;
		document.body.append(probe);
		const accentRgb = getComputedStyle(probe).color;
		probe.remove();
		expect(getComputedStyle(row).boxShadow).toContain(accentRgb);
	});

	it('hides timed events that have already ended', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[
					ev('a', 'Breakfast', '2026-11-29T14:00:00.000Z', '2026-11-29T15:00:00.000Z'),
					ev('b', 'Later', '2026-11-29T20:00:00.000Z', '2026-11-29T21:00:00.000Z')
				]
			),
			props
		);

		await expect.element(page.getByText('Later')).toBeVisible();
		expect(page.getByText('Breakfast').query()).toBeNull();
	});

	it('shows a future event plainly, with no label or ring', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[ev('a', 'Later', '2026-11-29T20:00:00.000Z', '2026-11-29T21:00:00.000Z')]
			),
			props
		);

		await expect.element(page.getByText('Later')).toBeVisible();
		const row = rowOf('Later');
		expect(row.textContent).not.toContain('Now');
		expect(getComputedStyle(row).boxShadow).toBe('none');
	});

	it('does not hide an ended event on a later day', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[ev('a', 'Tomorrow thing', '2026-11-30T15:00:00.000Z', '2026-11-30T16:00:00.000Z')]
			),
			props
		);

		await expect.element(page.getByText('Tomorrow thing')).toBeVisible();
	});
});

describe('Calendar Panel Stale', () => {
	const opts = { locale: 'en-US', timeZone: 'America/Chicago' };
	const stale = (c: Element) => c.querySelector('[data-testid="stale-indicator"]');
	const asOfText = (c: Element) => stale(c)!.textContent.replace(/\s+/g, ' ').trim();
	const refetch = (client: QueryClient) => client.refetchQueries({ queryKey: ['calendar'] });
	const failure = () => Promise.resolve(new Response('nope', { status: 502 }));
	const staleInfo = (id: string, asOf?: string) => ({
		...info(id, `Cal ${id}`, '#112233'),
		stale: true,
		asOf
	});

	beforeEach(() => {
		// 09:00 in Chicago. Only Date is faked so the query still runs.
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-11-29T15:00:00Z'));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	const dentist = ev('a', 'Dentist', '2026-11-29T16:00:00.000Z', '2026-11-29T17:00:00.000Z');

	it('keeps the events and shows "as of" when a refetch errors while holding data', async () => {
		const { client, screen } = renderPanel(
			configured([info('0', 'Family', '#112233')], [dentist]),
			opts
		);
		const container = (await screen).container;
		await expect.element(page.getByText('Dentist')).toBeVisible();
		expect(stale(container)).toBeNull();

		fetchMock.mockReturnValue(failure());
		await refetch(client);

		await vi.waitFor(() => expect(stale(container)).not.toBeNull());
		await expect.element(page.getByText('Dentist')).toBeVisible();
		expect(asOfText(container)).toBe('as of 9:00 AM');
		expect(stale(container)!.querySelector('svg.lucide-refresh-cw-off')).not.toBeNull();
	});

	it('is Stale when a Calendar is stale, with the oldest "as of" among stale Calendars', async () => {
		const { screen } = renderPanel(
			configured(
				[
					info('0', 'Fresh', '#112233'),
					staleInfo('1', '2026-11-29T14:30:00.000Z'),
					staleInfo('2', '2026-11-29T14:05:00.000Z')
				],
				[dentist]
			),
			opts
		);
		const container = (await screen).container;

		await vi.waitFor(() => expect(stale(container)).not.toBeNull());
		await expect.element(page.getByText('Dentist')).toBeVisible();
		expect(asOfText(container)).toBe('as of 8:05 AM');
	});

	it('shows only the icon for a stale Calendar that never loaded', async () => {
		const { screen } = renderPanel(
			configured([info('0', 'Fresh', '#112233'), staleInfo('1')], [dentist]),
			opts
		);
		const container = (await screen).container;

		await vi.waitFor(() => expect(stale(container)).not.toBeNull());
		expect(asOfText(container)).toBe('');
		expect(stale(container)!.querySelector('svg.lucide-refresh-cw-off')).not.toBeNull();
	});

	it('shows only the Stale icon on a quiet surface when the first fetch fails', async () => {
		const { screen } = renderPanel(failure(), opts);
		const container = (await screen).container;

		await vi.waitFor(() => expect(stale(container)).not.toBeNull());
		expect(stale(container)!.querySelector('svg.lucide-refresh-cw-off')).not.toBeNull();
		expect(container.textContent?.trim()).toBe('');
	});

	it('drops the indicator once the Calendars succeed again', async () => {
		const { client, screen } = renderPanel(
			configured([staleInfo('0', '2026-11-29T14:05:00.000Z')], [dentist]),
			opts
		);
		const container = (await screen).container;
		await vi.waitFor(() => expect(stale(container)).not.toBeNull());

		fetchMock.mockReturnValue(configured([info('0', 'Family', '#112233')], [dentist]));
		await refetch(client);

		await vi.waitFor(() => expect(stale(container)).toBeNull());
		await expect.element(page.getByText('Dentist')).toBeVisible();
	});
});

describe('Calendar Panel scrolling days', () => {
	beforeEach(() => {
		vi.useFakeTimers({ toFake: ['Date'] });
		vi.setSystemTime(new Date('2026-11-29T15:00:00Z'));
	});
	afterEach(() => {
		vi.useRealTimers();
	});

	// Twelve events on Today (Chicago), all later than the faked "now".
	const busy = Array.from({ length: 12 }, (_, i) =>
		ev(
			`e${i}`,
			`Busy ${i}`,
			new Date(Date.UTC(2026, 10, 29, 16 + i)).toISOString(),
			new Date(Date.UTC(2026, 10, 29, 16 + i, 50)).toISOString()
		)
	);
	const opts = { locale: 'en-US', timeZone: 'America/Chicago' };

	const today = (screen: Awaited<ReturnType<typeof renderPanel>['screen']>) =>
		screen.container.querySelector('section')!;

	it('shows a "+N more" indicator on an overflowing day and none on a short day', async () => {
		const { screen } = renderPanel(configured([info('0', 'Family', '#112233')], busy), opts);

		await expect.element(page.getByText('Today · Sun 29 Nov')).toBeVisible();
		const sections = (await screen).container.querySelectorAll('section');
		await vi.waitFor(() => expect(sections[0].textContent).toMatch(/\+\d+ more/));
		const n = Number(sections[0].textContent.match(/\+(\d+) more/)![1]);
		expect(n).toBeGreaterThan(0);
		expect(n).toBeLessThan(busy.length);
		expect(sections[1].textContent).not.toContain('more');
		expect(sections[2].textContent).not.toContain('more');
	});

	it('hides the indicator once the end of the day is scrolled into view', async () => {
		const { screen } = renderPanel(configured([info('0', 'Family', '#112233')], busy), opts);

		await expect.element(page.getByText('Today · Sun 29 Nov')).toBeVisible();
		const section = today(await screen);
		await vi.waitFor(() => expect(section.textContent).toMatch(/\+\d+ more/));
		const scroller = section.querySelector<HTMLElement>('[data-scroll]')!;
		scroller.scrollTop = scroller.scrollHeight;
		await vi.waitFor(() => expect(section.textContent).not.toContain('more'));
	});

	it('scrolls every day back to the top after a successful refetch', async () => {
		const { screen, client } = renderPanel(
			configured([info('0', 'Family', '#112233')], busy),
			opts
		);

		await expect.element(page.getByText('Today · Sun 29 Nov')).toBeVisible();
		const section = today(await screen);
		await vi.waitFor(() => expect(section.textContent).toMatch(/\+\d+ more/));
		const scroller = section.querySelector<HTMLElement>('[data-scroll]')!;
		scroller.scrollTop = scroller.scrollHeight;
		await vi.waitFor(() => expect(scroller.scrollTop).toBeGreaterThan(0));

		fetchMock.mockReturnValue(configured([info('0', 'Family', '#112233')], busy));
		await client.refetchQueries({ queryKey: ['calendar'] });

		await vi.waitFor(() => expect(scroller.scrollTop).toBe(0));
	});
});
