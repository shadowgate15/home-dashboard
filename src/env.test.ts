import { afterEach, describe, expect, it, vi } from 'vitest';
import { variables } from './env';

type Schema = { '~standard': { validate(v: unknown): { value?: unknown; issues?: unknown } } };
const validate = (name: 'ICLOUD_USERNAME' | 'ICLOUD_APP_PASSWORD', value: string | undefined) =>
	(variables[name].schema as unknown as Schema)['~standard'].validate(value);

afterEach(() => vi.unstubAllEnvs());

describe('iCloud account env vars', () => {
	it('treat unset and empty strings as unset', () => {
		expect(validate('ICLOUD_USERNAME', undefined)).toEqual({ value: undefined });
		expect(validate('ICLOUD_APP_PASSWORD', '')).toEqual({ value: undefined });
	});

	// SvelteKit validates against the env Vite loaded from `.env`, which never reaches
	// process.env, so a schema must not look there for its partner.
	it('accept a value whatever process.env holds', () => {
		vi.stubEnv('ICLOUD_USERNAME', undefined);
		vi.stubEnv('ICLOUD_APP_PASSWORD', undefined);
		expect(validate('ICLOUD_USERNAME', 'me@icloud.com')).toEqual({ value: 'me@icloud.com' });
		expect(validate('ICLOUD_APP_PASSWORD', 'abcd-efgh-ijkl-mnop')).toEqual({
			value: 'abcd-efgh-ijkl-mnop'
		});
	});
});
