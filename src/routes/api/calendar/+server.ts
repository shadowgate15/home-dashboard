import { json } from '@sveltejs/kit';
import { createDAVClient, type DAVCalendar } from 'tsdav';
import { ICLOUD_APP_PASSWORD, ICLOUD_USERNAME } from '$app/env/private';
import { CALENDAR_ALLOWLIST } from '#lib/server/calendar/allowlist.ts';
import { parseTimedEvents } from '#lib/server/calendar/parse.ts';
import { cached, cachedWithLastGood } from '#lib/server/ttl-cache.ts';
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

type Loaded = { color: string; events: CalendarEvent[] };

/** One allowlisted Calendar's colour and events. Throws unless exactly one event Calendar matches. */
async function loadCalendar(entry: { name: string; color?: string }, id: string): Promise<Loaded> {
	const matches = (await eventCalendars()).filter((c) => c.displayName === entry.name);
	if (matches.length !== 1) {
		const reason =
			matches.length === 0
				? `calendar: no event calendar named "${entry.name}"`
				: `calendar: ${matches.length} event calendars named "${entry.name}": ${matches
						.map((c) => c.url)
						.join(', ')}`;
		console.error(reason);
		throw new Error(reason);
	}
	const [calendar] = matches;
	const now = Date.now();
	const window = { start: new Date(now - DAY_MS), end: new Date(now + 4 * DAY_MS) };
	const objects = await (
		await client()
	).fetchCalendarObjects({
		calendar,
		timeRange: { start: window.start.toISOString(), end: window.end.toISOString() },
		// No <expand>: iCloud's expansion strips the VTIMEZONE. tsdav's default filter drops
		// URLs without ".ics".
		urlFilter: () => true
	});
	return {
		color: entry.color ?? toColor(calendar.calendarColor),
		events: objects.flatMap((o) =>
			typeof o.data === 'string' ? parseTimedEvents(o.data, id, window, ICLOUD_USERNAME!) : []
		)
	};
}

/** Each Calendar keeps its own last good events (ADR-0006's deliberate exception). */
async function loadCalendars(): Promise<{
	calendars: CalendarInfo[];
	events: CalendarEvent[];
	hasData: boolean;
}> {
	const calendars: CalendarInfo[] = [];
	const events: CalendarEvent[] = [];
	let hasData = false;

	for (const [i, entry] of CALENDAR_ALLOWLIST.entries()) {
		const id = String(i);
		try {
			const result = await cachedWithLastGood(`calendar:events:${entry.name}`, TTL_MS, () =>
				loadCalendar(entry, id)
			);
			hasData = true;
			calendars.push({
				id,
				name: entry.name,
				color: result.value.color,
				stale: result.stale,
				...(result.stale && { asOf: new Date(result.asOf).toISOString() })
			});
			events.push(...result.value.events);
		} catch (err) {
			console.error(`calendar: "${entry.name}" has never loaded`, err);
			calendars.push({ id, name: entry.name, color: entry.color ?? FALLBACK_COLOR, stale: true });
		}
	}
	return { calendars, events, hasData };
}

export const GET: RequestHandler = async () => {
	// Env validation guarantees the two are set together.
	if (!ICLOUD_USERNAME || !ICLOUD_APP_PASSWORD) {
		return json({ configured: false } satisfies CalendarResponse);
	}
	const { calendars, events, hasData } = await loadCalendars();
	if (CALENDAR_ALLOWLIST.length > 0 && !hasData) {
		return json({ error: 'Calendar is unavailable' }, { status: 502 });
	}
	return json({ configured: true, calendars, events } satisfies CalendarResponse);
};
