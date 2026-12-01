import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

	it('is fixed by load time, so a page still open the next morning is already due', () => {
		const deadline = nextReloadAt(local('2026-11-30T23:50:00'));

		expect(deadline).toEqual(local('2026-12-01T00:05:00'));
		expect(deadline < local('2026-12-01T07:00:00')).toBe(true);
	});

	// 00:05 is never a skipped or repeated hour, but the night it follows can be 23 or 25 hours long.
	describe('across daylight saving changes', () => {
		const HOUR = 3_600_000;
		const MINUTE = 60_000;

		beforeEach(() => {
			vi.stubEnv('TZ', 'America/New_York');
		});
		afterEach(() => {
			vi.unstubAllEnvs();
		});

		it('stays at 00:05 local when the clocks spring forward', () => {
			const loadedAt = local('2027-03-14T01:00:00');
			const deadline = nextReloadAt(loadedAt);

			expect(deadline).toEqual(local('2027-03-15T00:05:00'));
			expect(deadline.getTime() - loadedAt.getTime()).toBe(22 * HOUR + 5 * MINUTE);
		});

		it('stays at 00:05 local when the clocks fall back', () => {
			const loadedAt = local('2026-11-01T00:30:00');
			const deadline = nextReloadAt(loadedAt);

			expect(deadline).toEqual(local('2026-11-02T00:05:00'));
			expect(deadline.getTime() - loadedAt.getTime()).toBe(24 * HOUR + 35 * MINUTE);
		});
	});
});
