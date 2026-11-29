import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CalendarResponse } from '#lib/panels/calendar/types.ts';
import type { RequestHandler } from './$types';

type FakeCalendar = {
	url: string;
	displayName: string;
	components: string[];
	calendarColor?: string;
};
type FakeObject = { url: string; data: string };

type ObjectArgs = {
	calendar: FakeCalendar;
	timeRange: { start: string; end: string };
	expand?: boolean;
	urlFilter: (url: string) => boolean;
};
const fetchCalendars = vi.fn<() => Promise<FakeCalendar[]>>();
const fetchCalendarObjects = vi.fn<(args: ObjectArgs) => Promise<FakeObject[]>>();
const fetchCalendarUserAddresses = vi.fn<() => Promise<string[]>>();
const createDAVClient = vi.fn();

let GET: RequestHandler;
type Configured = Extract<CalendarResponse, { configured: true }>;
const callJson = async () => (await call()).json() as Promise<Configured>;
const call = () => GET({} as Parameters<RequestHandler>[0]);

const TTL = 5 * 60 * 1000;

async function load(
	allowlist: { name: string; color?: string }[],
	env: { ICLOUD_USERNAME?: string; ICLOUD_APP_PASSWORD?: string } = {
		ICLOUD_USERNAME: 'me@example.com',
		ICLOUD_APP_PASSWORD: 'app-pass'
	}
) {
	vi.resetModules();
	vi.doMock('$app/env/private', () => env);
	vi.doMock('tsdav', () => ({ createDAVClient }));
	vi.doMock('#lib/server/calendar/allowlist.ts', () => ({ CALENDAR_ALLOWLIST: allowlist }));
	({ GET } = await import('./+server'));
}

const cal = (name: string, over: Partial<FakeCalendar> = {}): FakeCalendar => ({
	url: `https://caldav.example/${encodeURIComponent(name)}/`,
	displayName: name,
	components: ['VEVENT'],
	calendarColor: '#112233FF',
	...over
});

function ics(uid: string, summary: string, dtstart: string, dtend: string): FakeObject {
	return {
		url: `https://caldav.example/obj/${uid}.ics`,
		data: [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//test//EN',
			'BEGIN:VEVENT',
			`UID:${uid}`,
			`SUMMARY:${summary}`,
			`DTSTART:${dtstart}`,
			`DTEND:${dtend}`,
			'END:VEVENT',
			'END:VCALENDAR'
		].join('\r\n')
	};
}

function allDayIcs(uid: string, summary: string, start: string, end?: string): FakeObject {
	return {
		url: `https://caldav.example/obj/${uid}.ics`,
		data: [
			'BEGIN:VCALENDAR',
			'VERSION:2.0',
			'PRODID:-//test//EN',
			'BEGIN:VEVENT',
			`UID:${uid}`,
			`SUMMARY:${summary}`,
			`DTSTART;VALUE=DATE:${start}`,
			...(end ? [`DTEND;VALUE=DATE:${end}`] : []),
			'END:VEVENT',
			'END:VCALENDAR'
		].join('\r\n')
	};
}

const NY_TZ = [
	'BEGIN:VTIMEZONE',
	'TZID:America/New_York',
	'BEGIN:STANDARD',
	'DTSTART:19701101T020000',
	'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
	'TZOFFSETFROM:-0400',
	'TZOFFSETTO:-0500',
	'TZNAME:EST',
	'END:STANDARD',
	'BEGIN:DAYLIGHT',
	'DTSTART:19700308T020000',
	'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
	'TZOFFSETFROM:-0500',
	'TZOFFSETTO:-0400',
	'TZNAME:EDT',
	'END:DAYLIGHT',
	'END:VTIMEZONE'
];

/** A raw ICS object: VTIMEZONE plus the given VEVENT line groups. */
const object = (uid: string, ...vevents: string[][]): FakeObject => ({
	url: `https://caldav.example/obj/${uid}.ics`,
	data: [
		'BEGIN:VCALENDAR',
		'VERSION:2.0',
		'PRODID:-//test//EN',
		...NY_TZ,
		...vevents.flatMap((v) => ['BEGIN:VEVENT', ...v, 'END:VEVENT']),
		'END:VCALENDAR'
	].join('\r\n')
});

const withEvents = async (...objects: FakeObject[]) => {
	await load([{ name: 'Family' }]);
	fetchCalendars.mockResolvedValue([cal('Family')]);
	fetchCalendarObjects.mockResolvedValue(objects);
	return callJson();
};

beforeEach(() => {
	// Instants must be right whatever the server's own zone.
	process.env.TZ = 'UTC';
	vi.useFakeTimers();
	// Sunday 29 Nov 2026, 15:00 UTC.
	vi.setSystemTime(new Date('2026-11-29T15:00:00Z'));
	fetchCalendars.mockReset();
	fetchCalendarObjects.mockReset();
	createDAVClient.mockReset();
	fetchCalendarUserAddresses.mockReset();
	fetchCalendarUserAddresses.mockResolvedValue([]);
	createDAVClient.mockResolvedValue({
		fetchCalendars,
		fetchCalendarObjects,
		fetchCalendarUserAddresses
	});
	vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
	vi.useRealTimers();
	vi.restoreAllMocks();
});

describe('GET /api/calendar', () => {
	it('returns 200 { configured: false } when no iCloud account is configured', async () => {
		await load([], { ICLOUD_USERNAME: undefined, ICLOUD_APP_PASSWORD: undefined });
		const res = await call();

		expect(res.status).toBe(200);
		expect(await res.json()).toEqual({ configured: false });
		expect(createDAVClient).not.toHaveBeenCalled();
	});

	it('returns the allowlisted Calendars in allowlist order with their one-off timed events', async () => {
		await load([{ name: 'Family' }, { name: 'Work' }]);
		const family = cal('Family');
		const work = cal('Work', { calendarColor: '#AABBCCFF' });
		fetchCalendars.mockResolvedValue([work, cal('Other'), family]);
		fetchCalendarObjects.mockImplementation(({ calendar }) =>
			calendar.displayName === 'Family'
				? Promise.resolve([ics('f1', 'Dentist', '20261130T140000Z', '20261130T150000Z')])
				: Promise.resolve([ics('w1', 'Standup', '20261129T160000Z', '20261129T163000Z')])
		);

		const body = await callJson();

		expect(body.configured).toBe(true);
		expect(body.calendars.map((c: { name: string }) => c.name)).toEqual(['Family', 'Work']);
		expect(body.calendars[0]).toMatchObject({ name: 'Family', color: '#112233', stale: false });
		expect(body.calendars[1]).toMatchObject({ name: 'Work', color: '#AABBCC' });
		const familyId = body.calendars[0].id;
		expect(body.events).toEqual(
			expect.arrayContaining([
				expect.objectContaining({
					calendarId: familyId,
					title: 'Dentist',
					allDay: false,
					start: '2026-11-30T14:00:00.000Z',
					end: '2026-11-30T15:00:00.000Z'
				})
			])
		);
		expect(body.events).toHaveLength(2);
		expect(new Set(body.events.map((e: { id: string }) => e.id)).size).toBe(2);
		expect(createDAVClient).toHaveBeenCalledWith(
			expect.objectContaining({
				serverUrl: 'https://caldav.icloud.com',
				credentials: { username: 'me@example.com', password: 'app-pass' },
				authMethod: 'Basic'
			})
		);
	});

	it('fetches about -1 to +4 days around now, without expand, with a permissive urlFilter', async () => {
		await load([{ name: 'Family' }]);
		fetchCalendars.mockResolvedValue([cal('Family')]);
		fetchCalendarObjects.mockResolvedValue([]);

		await call();

		const args = fetchCalendarObjects.mock.calls[0][0];
		expect(args.expand).toBeFalsy();
		expect(args.urlFilter('https://caldav.example/obj/no-extension')).toBe(true);
		expect(new Date(args.timeRange.start).toISOString()).toBe('2026-11-28T15:00:00.000Z');
		expect(new Date(args.timeRange.end).toISOString()).toBe('2026-12-03T15:00:00.000Z');
	});

	it('ignores VTODO-only lists that share a name with an event Calendar', async () => {
		await load([{ name: 'Home' }]);
		fetchCalendars.mockResolvedValue([
			cal('Home', { components: ['VTODO'], url: 'https://caldav.example/reminders/' }),
			cal('Home', { url: 'https://caldav.example/events/' })
		]);
		fetchCalendarObjects.mockResolvedValue([]);

		const body = await callJson();

		expect(body.calendars).toHaveLength(1);
		expect(fetchCalendarObjects.mock.calls[0][0].calendar.url).toBe(
			'https://caldav.example/events/'
		);
	});

	it('uses the allowlist colour override over the CalDAV colour', async () => {
		await load([{ name: 'Family', color: '#FF8800' }]);
		fetchCalendars.mockResolvedValue([cal('Family')]);
		fetchCalendarObjects.mockResolvedValue([]);

		const body = await callJson();

		expect(body.calendars[0].color).toBe('#FF8800');
	});

	it('logs a missing name, and a duplicate name with its URLs, giving that Calendar no events', async () => {
		await load([{ name: 'Gone' }, { name: 'Twin' }, { name: 'Family' }]);
		fetchCalendars.mockResolvedValue([
			cal('Twin', { url: 'https://caldav.example/t1/' }),
			cal('Twin', { url: 'https://caldav.example/t2/' }),
			cal('Family')
		]);
		fetchCalendarObjects.mockResolvedValue([
			ics('f1', 'Dentist', '20261130T140000Z', '20261130T150000Z')
		]);

		const body = await callJson();

		expect(body.calendars.map((c: { name: string }) => c.name)).toEqual(['Gone', 'Twin', 'Family']);
		const logged = vi.mocked(console.error).mock.calls.flat().join(' ');
		expect(logged).toContain('Gone');
		expect(logged).toContain('Twin');
		expect(logged).toContain('https://caldav.example/t1/');
		expect(logged).toContain('https://caldav.example/t2/');
		expect(body.events).toHaveLength(1);
	});

	it('serves from cache within the TTL and refetches after it', async () => {
		await load([{ name: 'Family' }]);
		fetchCalendars.mockResolvedValue([cal('Family')]);
		fetchCalendarObjects.mockResolvedValue([]);

		await call();
		vi.advanceTimersByTime(TTL - 1000);
		await call();
		expect(fetchCalendars).toHaveBeenCalledTimes(1);
		expect(fetchCalendarObjects).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(2000);
		await call();
		expect(fetchCalendars).toHaveBeenCalledTimes(2);
		expect(fetchCalendarObjects).toHaveBeenCalledTimes(2);
	});

	it('returns all-day events as date-only start and exclusive end', async () => {
		await load([{ name: 'Family' }]);
		fetchCalendars.mockResolvedValue([cal('Family')]);
		fetchCalendarObjects.mockResolvedValue([
			allDayIcs('d1', 'Birthday', '20261130', '20261201'),
			allDayIcs('d2', 'Trip', '20261129', '20261202'),
			allDayIcs('d3', 'No end', '20261201')
		]);

		const body = await callJson();

		expect(body.events).toEqual([
			expect.objectContaining({
				title: 'Birthday',
				allDay: true,
				start: '2026-11-30',
				end: '2026-12-01'
			}),
			expect.objectContaining({
				title: 'Trip',
				allDay: true,
				start: '2026-11-29',
				end: '2026-12-02'
			}),
			expect.objectContaining({
				title: 'No end',
				allDay: true,
				start: '2026-12-01',
				end: '2026-12-02'
			})
		]);
	});

	describe('overnight events', () => {
		const overnight = (uid: string, day: string, next: string) =>
			object(uid, [
				`UID:${uid}`,
				'SUMMARY:Late shift',
				`DTSTART;TZID=America/New_York:${day}T220000`,
				`DTEND;TZID=America/New_York:${next}T010000`
			]);

		it('returns a 22:00 to 01:00 local event as the two instants across midnight', async () => {
			const body = await withEvents(overnight('late', '20261130', '20261201'));

			expect(body.events.map((e) => [e.start, e.end])).toEqual([
				['2026-12-01T03:00:00.000Z', '2026-12-01T06:00:00.000Z']
			]);
		});

		it('keeps one whose start is before the window and only its end inside', async () => {
			// Window starts 28 Nov 04:00Z (23:00 on the 27th in New York), mid-event.
			vi.setSystemTime(new Date('2026-11-29T04:00:00Z'));
			const body = await withEvents(overnight('late', '20261127', '20261128'));

			expect(body.events.map((e) => [e.start, e.end])).toEqual([
				['2026-11-28T03:00:00.000Z', '2026-11-28T06:00:00.000Z']
			]);
		});
	});

	describe('recurring events', () => {
		// Window is Sat 28 Nov 15:00Z to Thu 3 Dec 15:00Z; the server runs in UTC.
		const practice = [
			'UID:practice',
			'SUMMARY:Practice',
			'DTSTART;TZID=America/New_York:20261102T090000',
			'DTEND;TZID=America/New_York:20261102T100000',
			'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,TH'
		];

		it('expands a recurring all-day event into date-only occurrences', async () => {
			const body = await withEvents(
				object('chore', [
					'UID:chore',
					'SUMMARY:Bins',
					'DTSTART;VALUE=DATE:20261102',
					'DTEND;VALUE=DATE:20261103',
					'RRULE:FREQ=WEEKLY;BYDAY=MO,TU'
				])
			);

			expect(body.events.map((e) => [e.allDay, e.start, e.end])).toEqual([
				[true, '2026-11-30', '2026-12-01'],
				[true, '2026-12-01', '2026-12-02']
			]);
			expect(new Set(body.events.map((e) => e.id)).size).toBe(2);
		});

		it('expands a weekly event into in-window occurrences, honouring EXDATE, in the right instants', async () => {
			const body = await withEvents(
				object('practice', [...practice, 'EXDATE;TZID=America/New_York:20261202T090000'])
			);

			expect(body.events.map((e) => [e.title, e.start, e.end])).toEqual([
				['Practice', '2026-11-30T14:00:00.000Z', '2026-11-30T15:00:00.000Z'],
				['Practice', '2026-12-03T14:00:00.000Z', '2026-12-03T15:00:00.000Z']
			]);
			expect(new Set(body.events.map((e) => e.id)).size).toBe(2);
		});

		it('still expands a daily event whose first occurrence is ten years back', async () => {
			const body = await withEvents(
				object('old-daily', [
					'UID:old-daily',
					'SUMMARY:Walk the dog',
					'DTSTART;TZID=America/New_York:20161129T070000',
					'DTEND;TZID=America/New_York:20161129T073000',
					'RRULE:FREQ=DAILY'
				])
			);

			expect(body.events.map((e) => e.start)).toEqual([
				'2026-11-29T12:00:00.000Z',
				'2026-11-30T12:00:00.000Z',
				'2026-12-01T12:00:00.000Z',
				'2026-12-02T12:00:00.000Z',
				'2026-12-03T12:00:00.000Z'
			]);
		});

		it('applies a moved, retitled override by RECURRENCE-ID', async () => {
			const body = await withEvents(
				object('practice', practice, [
					'UID:practice',
					'SUMMARY:Practice (game day)',
					'RECURRENCE-ID;TZID=America/New_York:20261202T090000',
					'DTSTART;TZID=America/New_York:20261202T180000',
					'DTEND;TZID=America/New_York:20261202T193000'
				])
			);

			expect(body.events.map((e) => [e.title, e.start, e.end])).toEqual([
				['Practice', '2026-11-30T14:00:00.000Z', '2026-11-30T15:00:00.000Z'],
				['Practice (game day)', '2026-12-02T23:00:00.000Z', '2026-12-03T00:30:00.000Z'],
				['Practice', '2026-12-03T14:00:00.000Z', '2026-12-03T15:00:00.000Z']
			]);
		});
	});

	describe('attendance and titles', () => {
		const meeting = (uid: string, ...extra: string[]) => [
			`UID:${uid}`,
			'DTSTART:20261130T140000Z',
			'DTEND:20261130T150000Z',
			...extra
		];

		it('leaves out events the account owner declined and keeps tentative ones', async () => {
			const body = await withEvents(
				object(
					'a',
					meeting(
						'declined',
						'SUMMARY:Declined',
						'ATTENDEE;PARTSTAT=ACCEPTED:mailto:other@example.com',
						'ATTENDEE;PARTSTAT=DECLINED:mailto:Me@Example.com'
					)
				),
				object(
					'b',
					meeting(
						'tentative',
						'SUMMARY:Tentative',
						'ATTENDEE;PARTSTAT=TENTATIVE:mailto:me@example.com'
					)
				),
				object(
					'c',
					meeting(
						'others-declined',
						'SUMMARY:Other declined',
						'ATTENDEE;PARTSTAT=DECLINED:mailto:other@example.com'
					)
				)
			);

			expect(body.events.map((e) => e.title).sort()).toEqual(['Other declined', 'Tentative']);
		});

		it("also leaves out events declined under one of the owner's other invite addresses", async () => {
			fetchCalendarUserAddresses.mockResolvedValue([
				'mailto:Me.Alias@icloud.com',
				'/123/principal/'
			]);
			const body = await withEvents(
				object(
					'a',
					meeting(
						'declined-alias',
						'SUMMARY:Declined',
						'ATTENDEE;PARTSTAT=DECLINED:mailto:me.alias@icloud.com'
					)
				),
				object('b', meeting('kept', 'SUMMARY:Kept'))
			);

			expect(body.events.map((e) => e.title)).toEqual(['Kept']);
		});

		it('still drops events declined under the username when the address set fails', async () => {
			fetchCalendarUserAddresses.mockRejectedValue(new Error('propfind failed'));
			const body = await withEvents(
				object(
					'a',
					meeting(
						'declined',
						'SUMMARY:Declined',
						'ATTENDEE;PARTSTAT=DECLINED:mailto:me@example.com'
					)
				),
				object('b', meeting('kept', 'SUMMARY:Kept'))
			);

			expect(body.events.map((e) => e.title)).toEqual(['Kept']);
		});

		it('titles an event with no summary "(No title)"', async () => {
			const body = await withEvents(object('n', meeting('untitled')));

			expect(body.events.map((e) => e.title)).toEqual(['(No title)']);
		});
	});

	describe('Stale', () => {
		const setup = async () => {
			await load([{ name: 'Family' }, { name: 'Work' }]);
			fetchCalendars.mockResolvedValue([cal('Family'), cal('Work')]);
			fetchCalendarObjects.mockImplementation(({ calendar }) =>
				Promise.resolve(
					calendar.displayName === 'Family'
						? [ics('f1', 'Dentist', '20261130T140000Z', '20261130T150000Z')]
						: [ics('w1', 'Standup', '20261130T160000Z', '20261130T163000Z')]
				)
			);
		};

		it("serves a failed Calendar's last good events as stale with asOf while others stay fresh", async () => {
			await setup();
			await call();
			vi.advanceTimersByTime(TTL + 1000);
			fetchCalendarObjects.mockImplementation(({ calendar }) =>
				calendar.displayName === 'Family'
					? Promise.reject(new Error('boom'))
					: Promise.resolve([ics('w2', 'Retro', '20261130T170000Z', '20261130T173000Z')])
			);

			const body = await callJson();

			expect(body.calendars[0]).toMatchObject({
				name: 'Family',
				stale: true,
				asOf: '2026-11-29T15:00:00.000Z'
			});
			expect(body.calendars[1].stale).toBe(false);
			expect(body.calendars[1].asOf).toBeUndefined();
			expect(body.events.map((e) => e.title).sort()).toEqual(['Dentist', 'Retro']);
		});

		it('serves last good events when the Calendar list itself fails', async () => {
			await setup();
			await call();
			vi.advanceTimersByTime(TTL + 1000);
			fetchCalendars.mockRejectedValue(new Error('down'));

			const res = await call();
			const body = (await res.json()) as Configured;

			expect(res.status).toBe(200);
			expect(body.calendars.every((c) => c.stale)).toBe(true);
			expect(body.events).toHaveLength(2);
		});

		it('returns a never-loaded Calendar as stale with no events', async () => {
			await load([{ name: 'Gone' }, { name: 'Family' }]);
			fetchCalendars.mockResolvedValue([cal('Family')]);
			fetchCalendarObjects.mockResolvedValue([
				ics('f1', 'Dentist', '20261130T140000Z', '20261130T150000Z')
			]);

			const body = await callJson();

			expect(body.calendars[0]).toMatchObject({ name: 'Gone', stale: true });
			expect(body.calendars[0].asOf).toBeUndefined();
			expect(body.calendars[1].stale).toBe(false);
			expect(body.events).toHaveLength(1);
		});

		it('recovers: a Calendar that succeeds again is no longer stale', async () => {
			await setup();
			await call();
			vi.advanceTimersByTime(TTL + 1000);
			fetchCalendars.mockRejectedValueOnce(new Error('down'));
			expect((await callJson()).calendars[0].stale).toBe(true);
			vi.advanceTimersByTime(TTL);

			const body = await callJson();

			expect(body.calendars.every((c) => !c.stale)).toBe(true);
		});

		it('does not call iCloud again within the TTL after a failure, and logs it once', async () => {
			await load([{ name: 'Family' }]);
			fetchCalendars.mockRejectedValue(new Error('down'));

			await call();
			await call();
			vi.advanceTimersByTime(TTL - 1000);
			await call();

			expect(createDAVClient.mock.calls.length + fetchCalendars.mock.calls.length).toBe(2);
			expect(console.error).toHaveBeenCalledTimes(1);
		});

		it('returns 502 only when no allowlisted Calendar has any data', async () => {
			await load([{ name: 'Family' }, { name: 'Work' }]);
			fetchCalendars.mockRejectedValue(new Error('down'));

			const res = await call();

			expect(res.status).toBe(502);
			expect(await res.json()).toEqual({ error: 'Calendar is unavailable' });
		});
	});
});
