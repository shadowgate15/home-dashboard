import { afterEach, describe, expect, it, vi } from 'vitest';
import { variables } from './env';

type Schema = { '~standard': { validate(v: unknown): { value?: unknown; issues?: unknown } } };
const validate = (name: 'ICLOUD_USERNAME' | 'ICLOUD_APP_PASSWORD', value: string | undefined) =>
	(variables[name].schema as unknown as Schema)['~standard'].validate(value);

afterEach(() => vi.unstubAllEnvs());

describe('iCloud account env vars', () => {
	it('accept neither being set', () => {
		vi.stubEnv('ICLOUD_USERNAME', undefined);
		vi.stubEnv('ICLOUD_APP_PASSWORD', undefined);
		expect(validate('ICLOUD_USERNAME', undefined)).toEqual({ value: undefined });
		expect(validate('ICLOUD_APP_PASSWORD', undefined)).toEqual({ value: undefined });
	});

	it('treat empty strings as unset', () => {
		vi.stubEnv('ICLOUD_USERNAME', '');
		vi.stubEnv('ICLOUD_APP_PASSWORD', '');
		expect(validate('ICLOUD_USERNAME', '')).toEqual({ value: undefined });
		expect(validate('ICLOUD_APP_PASSWORD', '')).toEqual({ value: undefined });
	});

	it('accept both being set', () => {
		vi.stubEnv('ICLOUD_USERNAME', 'me@icloud.com');
		vi.stubEnv('ICLOUD_APP_PASSWORD', 'abcd-efgh-ijkl-mnop');
		expect(validate('ICLOUD_USERNAME', 'me@icloud.com')).toEqual({ value: 'me@icloud.com' });
		expect(validate('ICLOUD_APP_PASSWORD', 'abcd-efgh-ijkl-mnop')).toEqual({
			value: 'abcd-efgh-ijkl-mnop'
		});
	});

	it('reject only the username being set', () => {
		vi.stubEnv('ICLOUD_USERNAME', 'me@icloud.com');
		vi.stubEnv('ICLOUD_APP_PASSWORD', undefined);
		expect(validate('ICLOUD_USERNAME', 'me@icloud.com')).toHaveProperty('issues');
		expect(validate('ICLOUD_APP_PASSWORD', undefined)).toHaveProperty('issues');
	});

	it('reject only the app password being set', () => {
		vi.stubEnv('ICLOUD_USERNAME', undefined);
		vi.stubEnv('ICLOUD_APP_PASSWORD', 'abcd-efgh-ijkl-mnop');
		expect(validate('ICLOUD_USERNAME', undefined)).toHaveProperty('issues');
		expect(validate('ICLOUD_APP_PASSWORD', 'abcd-efgh-ijkl-mnop')).toHaveProperty('issues');
	});
});
