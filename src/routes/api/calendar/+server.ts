import { json } from '@sveltejs/kit';
import { createDAVClient, type DAVCalendar } from 'tsdav';
import { ICLOUD_APP_PASSWORD, ICLOUD_USERNAME } from '$app/env/private';
import { CALENDAR_ALLOWLIST } from '#lib/server/calendar/allowlist.ts';
import { parseTimedEvents } from '#lib/server/calendar/parse.ts';
import { cached } from '#lib/server/ttl-cache.ts';
import type { CalendarEvent, CalendarInfo, CalendarResponse } from '#lib/panels/calendar/types.ts';
import type { RequestHandler } from './$types';

const TTL_MS = 5 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const FALLBACK_COLOR = '#808080';

type Client = Awaited<ReturnType<typeof createDAVClient>>;

const client = () =>
	cached<Client>('calendar:client', TTL_MS, () =>
		createDAVClient({
			serverUrl: 'https://caldav.icloud.com',
			credentials: { username: ICLOUD_USERNAME!, password: ICLOUD_APP_PASSWORD! },
			authMethod: 'Basic',
			defaultAccountType: 'caldav'
		})
	);

// Only calendars that hold events, so a Reminders list sharing a name is ignored.
const eventCalendars = () =>
	cached<DAVCalendar[]>('calendar:list', TTL_MS, async () => {
		const all = await (await client()).fetchCalendars();
		return all.filter((c) => c.components?.includes('VEVENT'));
	});

/** iCloud reports `#RRGGBBAA`; the alpha is dropped. */
const toColor = (raw: unknown) =>
	typeof raw === 'string' && /^#[0-9a-f]{6}/i.test(raw) ? raw.slice(0, 7) : FALLBACK_COLOR;

function eventsFor(calendar: DAVCalendar, calendarId: string): Promise<CalendarEvent[]> {
	return cached(`calendar:events:${calendar.url}`, TTL_MS, async () => {
		const now = Date.now();
		const window = { start: new Date(now - DAY_MS), end: new Date(now + 4 * DAY_MS) };
		const objects = await (
			await client()
		).fetchCalendarObjects({
			calendar,
			timeRange: {
				start: window.start.toISOString(),
				end: window.end.toISOString()
			},
			// No <expand>: iCloud's expansion strips the VTIMEZONE. tsdav's default filter drops
			// URLs without ".ics".
			urlFilter: () => true
		});
		return objects.flatMap((o) =>
			typeof o.data === 'string'
				? parseTimedEvents(o.data, calendarId, window, ICLOUD_USERNAME!)
				: []
		);
	});
}

async function loadCalendars(): Promise<{ calendars: CalendarInfo[]; events: CalendarEvent[] }> {
	const available = await eventCalendars();
	const calendars: CalendarInfo[] = [];
	const events: CalendarEvent[] = [];

	for (const [i, entry] of CALENDAR_ALLOWLIST.entries()) {
		const id = String(i);
		const matches = available.filter((c) => c.displayName === entry.name);
		const info: CalendarInfo = {
			id,
			name: entry.name,
			color: entry.color ?? toColor(matches[0]?.calendarColor),
			stale: false
		};
		calendars.push(info);

		if (matches.length !== 1) {
			info.stale = true;
			console.error(
				matches.length === 0
					? `calendar: no event calendar named "${entry.name}"`
					: `calendar: ${matches.length} event calendars named "${entry.name}": ${matches
							.map((c) => c.url)
							.join(', ')}`
			);
			continue;
		}
		events.push(...(await eventsFor(matches[0], id)));
	}
	return { calendars, events };
}

export const GET: RequestHandler = async () => {
	// Env validation guarantees the two are set together.
	if (!ICLOUD_USERNAME || !ICLOUD_APP_PASSWORD) {
		return json({ configured: false } satisfies CalendarResponse);
	}
	try {
		return json({ configured: true, ...(await loadCalendars()) } satisfies CalendarResponse);
	} catch (err) {
		console.error('calendar: upstream failed', err);
		return json({ error: 'Calendar is unavailable' }, { status: 502 });
	}
};
