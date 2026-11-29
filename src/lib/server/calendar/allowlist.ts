export type AllowlistEntry = {
	/** The calendar's display name in iCloud, matched exactly against calendars that hold events. */
	name: string;
	/** `#RRGGBB`. Overrides the colour iCloud reports. */
	color?: string;
};

/** The Calendars shown on the Calendar Panel, in display order. */
export const CALENDAR_ALLOWLIST: AllowlistEntry[] = [
	{ name: 'Cool Couples' },
	{ name: 'Taylor' },
	{ name: "Taylor & Kristin's Plans" },
	{ name: 'T+K' },
	{ name: 'US Holidays' }
];
