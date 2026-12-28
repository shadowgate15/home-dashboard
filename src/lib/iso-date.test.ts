import { describe, expect, it } from 'vitest';
import { dayToIsoDate, isoDateToDay, localDay, localIsoDate } from './iso-date.ts';

const CHICAGO = 'America/Chicago';

// Day numbers worked out with Python's datetime.
const DAYS: [string, number][] = [
	['1970-01-01', 0],
	['2026-02-28', 20512],
	['2026-03-01', 20513],
	['2026-12-31', 20818],
	['2027-01-01', 20819],
	['2028-02-29', 21243]
];

describe('isoDateToDay', () => {
	it.each(DAYS)('counts %s as day %i, across month and year ends', (date, day) => {
		expect(isoDateToDay(date)).toBe(day);
	});

	it.each(['2026-02-30', '2027-02-29', '2026-04-31', '2026-13-01', '2026-00-10', '2026-01-00'])(
		'is undefined for the impossible date %s',
		(date) => {
			expect(isoDateToDay(date)).toBeUndefined();
		}
	);

	it.each(['', '2026-1-5', '2026-12-05T19:00:00', 'tomorrow'])(
		'is undefined for %j, which is not a YYYY-MM-DD',
		(value) => {
			expect(isoDateToDay(value)).toBeUndefined();
		}
	);
});

describe('dayToIsoDate', () => {
	it.each(DAYS)('writes %s for day %i', (date, day) => {
		expect(dayToIsoDate(day)).toBe(date);
	});
});

describe.each([
	['behind UTC, still on the day before', '2026-12-01T05:59:59Z', CHICAGO, '2026-11-30', 20787],
	['behind UTC, from local midnight', '2026-12-01T06:00:00Z', CHICAGO, '2026-12-01', 20788],
	[
		'ahead of UTC, already on the next year',
		'2026-12-31T15:00:00Z',
		'Asia/Tokyo',
		'2027-01-01',
		20819
	],
	['behind UTC, still in the old year', '2027-01-01T05:59:59Z', CHICAGO, '2026-12-31', 20818],
	// Clocks go forward on 2026-03-08, a 23-hour day in Chicago.
	['at the start of the spring DST day', '2026-03-08T06:00:00Z', CHICAGO, '2026-03-08', 20520],
	['at the end of the spring DST day', '2026-03-09T04:59:59Z', CHICAGO, '2026-03-08', 20520],
	['just after the spring DST day', '2026-03-09T05:00:00Z', CHICAGO, '2026-03-09', 20521],
	// Clocks go back on 2026-11-01, a 25-hour day in Chicago.
	['at the start of the autumn DST day', '2026-11-01T05:00:00Z', CHICAGO, '2026-11-01', 20758],
	['at the end of the autumn DST day', '2026-11-02T05:59:59Z', CHICAGO, '2026-11-01', 20758],
	['just after the autumn DST day', '2026-11-02T06:00:00Z', CHICAGO, '2026-11-02', 20759]
])('the local date %s', (_, instant, timeZone, date, day) => {
	it(`is ${date}`, () => {
		expect(localIsoDate(new Date(instant), timeZone)).toBe(date);
	});

	it(`is day ${day}`, () => {
		expect(localDay(new Date(instant), timeZone)).toBe(day);
	});
});
