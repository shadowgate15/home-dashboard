import { describe, expect, it } from 'vitest';
import { nextReloadAt } from './nightly-reload.ts';

const local = (iso: string) => new Date(iso);

describe('nextReloadAt', () => {
	it('is 00:05 the next night for a page loaded during the day', () => {
		expect(nextReloadAt(local('2026-11-30T15:07:00'))).toEqual(local('2026-12-01T00:05:00'));
	});

	it('is 00:05 the same night for a page loaded just after midnight', () => {
		expect(nextReloadAt(local('2026-12-01T00:02:00'))).toEqual(local('2026-12-01T00:05:00'));
	});

	it('is the following night for a page loaded at exactly 00:05, so a reload never loops', () => {
		expect(nextReloadAt(local('2026-12-01T00:05:00'))).toEqual(local('2026-12-02T00:05:00'));
	});

	it('crosses month and year boundaries', () => {
		expect(nextReloadAt(local('2026-12-31T23:00:00'))).toEqual(local('2027-01-01T00:05:00'));
	});
});
