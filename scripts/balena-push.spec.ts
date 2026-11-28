import { describe, expect, it } from 'vitest';
import {
	checkNodeVersion,
	parseArgs,
	releaseTagArgs,
	resolveFleet,
	shouldWarnBranch
} from './balena-push.ts';

describe('parseArgs', () => {
	it('returns no fleet for no arguments', () => {
		expect(parseArgs([])).toEqual({ skipChecks: false });
	});

	it('takes the fleet from a positional argument', () => {
		expect(parseArgs(['org/home'])).toEqual({ fleet: 'org/home', skipChecks: false });
	});

	it('accepts --skip-checks alone', () => {
		expect(parseArgs(['--skip-checks'])).toEqual({ skipChecks: true });
	});

	it('accepts --skip-checks before the fleet', () => {
		expect(parseArgs(['--skip-checks', 'org/home'])).toEqual({
			fleet: 'org/home',
			skipChecks: true
		});
	});

	it('accepts --skip-checks after the fleet', () => {
		expect(parseArgs(['org/home', '--skip-checks'])).toEqual({
			fleet: 'org/home',
			skipChecks: true
		});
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

describe('checkNodeVersion', () => {
	const dockerfile = 'FROM node:26-slim AS build\nRUN x\nFROM node:26-slim\n';

	it('passes when versions match', () => {
		expect(() => checkNodeVersion('26\n', dockerfile)).not.toThrow();
	});

	it('tolerates whitespace and a full version in .nvmrc', () => {
		expect(() => checkNodeVersion('  v26.1.0 \n\n', dockerfile)).not.toThrow();
	});

	it('throws naming both versions on mismatch', () => {
		expect(() => checkNodeVersion('24\n', dockerfile)).toThrow(/24.*26|26.*24/);
	});

	it('fails when any stage differs', () => {
		const multi = 'FROM node:26-slim AS build\nFROM node:24-slim\n';
		expect(() => checkNodeVersion('26', multi)).toThrow(/24/);
	});

	it('throws when the Dockerfile has no node slim FROM line', () => {
		expect(() => checkNodeVersion('26', 'FROM alpine:3\nRUN x\n')).toThrow(/FROM node/);
	});
});

describe('shouldWarnBranch', () => {
	it('does not warn for main', () => {
		expect(shouldWarnBranch('main')).toBe(false);
	});

	it('warns for another branch', () => {
		expect(shouldWarnBranch('ticket/8')).toBe(true);
	});
});
