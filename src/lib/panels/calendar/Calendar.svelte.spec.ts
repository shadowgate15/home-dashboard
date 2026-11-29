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

type Ev = {
	id: string;
	calendarId: string;
	title: string;
	start: string;
	end: string;
	allDay?: boolean;
};

const info = (id: string, name: string, color: string) => ({ id, name, color, stale: false });
const ev = (
	id: string,
	title: string,
	start: string,
	end: string,
	calendarId = '0',
	allDay = false
): Ev => ({ id, calendarId, title, start, end, allDay });
const configured = (calendars: ReturnType<typeof info>[], events: Ev[]) =>
	Promise.resolve(
		Response.json({
			configured: true,
			calendars,
			events: events.map((e) => ({ allDay: false, ...e }))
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

	const chip = (title: string) => page.getByText(title).element().closest('li')!;
	const allDay = (id: string, title: string, start: string, end: string, calendarId = '0') =>
		ev(id, title, start, end, calendarId, true);

	it('shows all-day events as filled chips above the timed rows, in the day they fall on', async () => {
		renderPanel(
			configured(
				[info('0', 'Dark', '#0E2A59')],
				[
					ev('t', 'Standup', '2026-11-29T16:00:00.000Z', '2026-11-29T16:30:00.000Z'),
					allDay('a', 'Birthday', '2026-11-29', '2026-11-30')
				]
			),
			{ locale: 'en-US', timeZone: 'America/Chicago' }
		);

		await expect.element(page.getByText('Birthday')).toBeVisible();
		const birthday = chip('Birthday');
		const standup = chip('Standup');
		expect(birthday.closest('section')!.textContent).toContain('Today · Sun 29 Nov');
		expect(
			birthday.compareDocumentPosition(standup) & Node.DOCUMENT_POSITION_FOLLOWING
		).toBeTruthy();
		const style = getComputedStyle(birthday);
		expect(style.backgroundColor).toBe('rgb(14, 42, 89)');
		expect(style.color).toBe('rgb(255, 255, 255)');
		expect(birthday.textContent).not.toMatch(/AM|PM|Day \d/);
	});

	it('shows a multi-day all-day event on each covered day as "Day n/m"', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[allDay('a', 'Trip', '2026-11-28', '2026-12-01')]
			),
			{ locale: 'en-US', timeZone: 'America/Chicago' }
		);

		await expect.element(page.getByText('Day 2/3')).toBeVisible();
		const chips = page
			.getByText('Trip')
			.elements()
			.map((e) => e.closest('li')!);
		expect(chips).toHaveLength(2);
		expect(chips[0].textContent).toContain('Day 2/3');
		expect(chips[0].closest('section')!.textContent).toContain('Today');
		expect(chips[1].textContent).toContain('Day 3/3');
		expect(chips[1].closest('section')!.textContent).toContain('Tomorrow');
	});

	it('shows a timed event on each local day it overlaps, "until <end>" after the first', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[ev('a', 'Party', '2026-11-30T03:00:00.000Z', '2026-11-30T07:00:00.000Z')]
			),
			{ locale: 'en-US', timeZone: 'America/Chicago' }
		);

		await expect.element(page.getByText('until 1:00 AM')).toBeVisible();
		const rows = page
			.getByText('Party')
			.elements()
			.map((e) => e.closest('li')!);
		expect(rows).toHaveLength(2);
		expect(rows[0].closest('section')!.textContent).toContain('Today');
		expect(rows[0].textContent).toContain('9:00 PM–1:00 AM');
		expect(rows[1].closest('section')!.textContent).toContain('Tomorrow');
		expect(rows[1].textContent).toContain('until 1:00 AM');
	});

	it('follows the time zone for overnight events', async () => {
		renderPanel(
			configured(
				[info('0', 'Family', '#112233')],
				[ev('a', 'Party', '2026-11-30T03:00:00.000Z', '2026-11-30T07:00:00.000Z')]
			),
			{ locale: 'en-US', timeZone: 'Europe/London' }
		);

		// London: 03:00–07:00 is entirely on Mon 30, so no "until".
		await expect.element(page.getByText('Party')).toBeVisible();
		expect(page.getByText('Party').elements()).toHaveLength(1);
		expect(page.getByText('Party').element().closest('li')!.textContent).not.toContain('until');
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
