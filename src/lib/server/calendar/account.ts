export type IcloudAccount = { username: string; password: string };

/**
 * The Calendar Panel's iCloud account, or undefined when none is configured. The two env vars are
 * optional as a pair, so exactly one being set throws. Each env schema sees only its own value,
 * which is why the pair is checked here, where both validated values are visible.
 */
export function icloudAccount(
	username: string | undefined,
	password: string | undefined
): IcloudAccount | undefined {
	if (!username && !password) return undefined;
	if (!username || !password) {
		throw new Error(
			'ICLOUD_USERNAME and ICLOUD_APP_PASSWORD must both be set, or both be left unset'
		);
	}
	return { username, password };
}
