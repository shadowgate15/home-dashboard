import { describe, expect, it } from 'vitest';
import { parseArgs, releaseTagArgs, resolveFleet } from './balena-push.ts';

describe('parseArgs', () => {
	it('returns no fleet for no arguments', () => {
		expect(parseArgs([])).toEqual({});
	});

	it('takes the fleet from a positional argument', () => {
		expect(parseArgs(['org/home'])).toEqual({ fleet: 'org/home' });
	});

	it('rejects unknown flags', () => {
		expect(() => parseArgs(['--bogus'])).toThrow(/--bogus/);
	});
});

describe('resolveFleet', () => {
	it('uses the argument', () => {
		expect(resolveFleet('org/arg', {})).toBe('org/arg');
	});

	it('falls back to BALENA_FLEET', () => {
		expect(resolveFleet(undefined, { BALENA_FLEET: 'org/env' })).toBe('org/env');
	});

	it('prefers the argument over BALENA_FLEET', () => {
		expect(resolveFleet('org/arg', { BALENA_FLEET: 'org/env' })).toBe('org/arg');
	});

	it('throws a usage error when neither is set', () => {
		expect(() => resolveFleet(undefined, {})).toThrow(/usage/i);
	});
});

describe('releaseTagArgs', () => {
	it('returns the exact release tag arguments', () => {
		expect(releaseTagArgs('abc1234', 'main')).toEqual([
			'--release-tag',
			'commit',
			'abc1234',
			'branch',
			'main'
		]);
	});
});
