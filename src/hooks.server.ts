import type { ServerInit } from '@sveltejs/kit/hooks';
import { ICLOUD_APP_PASSWORD, ICLOUD_USERNAME } from '$app/env/private';
import { icloudAccount } from '#lib/server/calendar/account.ts';

// Fail at startup, not on the first Calendar request, when only one iCloud var is set.
export const init: ServerInit = () => {
	icloudAccount(ICLOUD_USERNAME, ICLOUD_APP_PASSWORD);
};
