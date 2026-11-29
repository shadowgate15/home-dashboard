import { json } from '@sveltejs/kit';
import { ICLOUD_APP_PASSWORD, ICLOUD_USERNAME } from '$app/env/private';
import type { CalendarResponse } from '#lib/panels/calendar/types.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = () => {
	// Env validation guarantees the two are set together.
	if (!ICLOUD_USERNAME || !ICLOUD_APP_PASSWORD) {
		return json({ configured: false } satisfies CalendarResponse);
	}
	// Later tickets fetch from iCloud here.
	return json({ configured: false } satisfies CalendarResponse);
};
