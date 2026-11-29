import { describe, expect, it } from 'vitest';
import { icloudAccount } from './account';

describe('icloudAccount', () => {
	it('is undefined when neither is set', () => {
		expect(icloudAccount(undefined, undefined)).toBeUndefined();
	});

	it('returns the pair when both are set', () => {
		expect(icloudAccount('me@icloud.com', 'abcd-efgh-ijkl-mnop')).toEqual({
			username: 'me@icloud.com',
			password: 'abcd-efgh-ijkl-mnop'
		});
	});

	it('throws when only the username is set', () => {
		expect(() => icloudAccount('me@icloud.com', undefined)).toThrow(
			'ICLOUD_USERNAME and ICLOUD_APP_PASSWORD must both be set, or both be left unset'
		);
	});

	it('throws when only the app password is set', () => {
		expect(() => icloudAccount(undefined, 'abcd-efgh-ijkl-mnop')).toThrow(/both be set/);
	});
});
