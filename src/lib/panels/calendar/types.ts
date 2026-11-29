// Provider-neutral shape of /api/calendar. Later tickets add all-day events and extend CalendarInfo.
export type CalendarInfo = {
	id: string;
	name: string;
	/** `#RRGGBB`. */
	color: string;
	stale: boolean;
	/** ISO instant of the Calendar's last good fetch; present when `stale`. */
	asOf?: string;
};

type EventBase = {
	/** Unique per occurrence. */
	id: string;
	calendarId: string;
	title: string;
};

export type TimedEvent = EventBase & {
	allDay: false;
	/** ISO instants. */
	start: string;
	end: string;
};

export type AllDayEvent = EventBase & {
	allDay: true;
	/** `YYYY-MM-DD` dates; `end` is exclusive. */
	start: string;
	end: string;
};

export type CalendarEvent = TimedEvent | AllDayEvent;

export type CalendarResponse =
	{ configured: false } | { configured: true; calendars: CalendarInfo[]; events: CalendarEvent[] };
