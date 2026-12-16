import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { variables } from '../../env';
import { SEASONAL_THEMES, resolveSeasonalTheme } from './seasons.ts';
import type { SeasonalOverride, SeasonalTheme } from './seasons.ts';

const layoutCss = readFileSync('src/routes/layout.css', 'utf8');
const on = (month: number, day: number) => new Date(2026, month - 1, day, 12);
const nameOn = (month: number, day: number, override: SeasonalOverride = 'auto') =>
	resolveSeasonalTheme(on(month, day), override)?.name;

const fixture = (name: string, from: string, to: string): SeasonalTheme => ({
	name,
	window: { from, to },
	palette: { '--color-canvas': '#000000' }
});

describe('resolveSeasonalTheme with auto', () => {
	it('is none on Nov 30', () => expect(nameOn(11, 30)).toBeUndefined());
	it('is christmas on Dec 1', () => expect(nameOn(12, 1)).toBe('christmas'));
	it('is christmas on Dec 26', () => expect(nameOn(12, 26)).toBe('christmas'));
	it('is new-year on Dec 27', () => expect(nameOn(12, 27)).toBe('new-year'));
	it('is new-year on Dec 31', () => expect(nameOn(12, 31)).toBe('new-year'));
	it('is new-year on Jan 1', () => expect(nameOn(1, 1)).toBe('new-year'));
	it('is none on Jan 2', () => expect(nameOn(1, 2)).toBeUndefined());

	it('matches a window that wraps the year', () => {
		const wrap = [fixture('newyear', '12-31', '01-01')];
		const name = (m: number, d: number) => resolveSeasonalTheme(on(m, d), 'auto', wrap)?.name;
		expect(name(12, 30)).toBeUndefined();
		expect(name(12, 31)).toBe('newyear');
		expect(name(1, 1)).toBe('newyear');
		expect(name(1, 2)).toBeUndefined();
	});

	it('lets the first matching theme win on overlap', () => {
		const themes = [fixture('a', '12-01', '12-20'), fixture('b', '12-10', '12-30')];
		expect(resolveSeasonalTheme(on(12, 15), 'auto', themes)?.name).toBe('a');
		expect(resolveSeasonalTheme(on(12, 25), 'auto', themes)?.name).toBe('b');
	});
});

describe('resolveSeasonalTheme overrides', () => {
	it('forces a named theme on any date', () => expect(nameOn(7, 4, 'christmas')).toBe('christmas'));
	it('gives none for off, even on Dec 10', () => expect(nameOn(12, 10, 'off')).toBeUndefined());
});

describe('SEASONAL_THEME env var', () => {
	const validate = (value: string | undefined) =>
		(
			variables.SEASONAL_THEME.schema as unknown as {
				'~standard': { validate(v: unknown): unknown };
			}
		)['~standard'].validate(value);
	it('treats unset and empty as auto', () => {
		expect(validate(undefined)).toEqual({ value: 'auto' });
		expect(validate('')).toEqual({ value: 'auto' });
	});
	it('accepts auto, off and defined theme names', () => {
		for (const v of ['auto', 'off', ...SEASONAL_THEMES.map((t) => t.name)]) {
			expect(validate(v)).toEqual({ value: v });
		}
	});
	it('rejects anything else', () => {
		expect(validate('easter')).toHaveProperty('issues');
		expect(validate('Christmas')).toHaveProperty('issues');
	});
});

describe('christmas definition', () => {
	it('runs Dec 1 to Dec 26', () => {
		const christmas = SEASONAL_THEMES.find((t) => t.name === 'christmas')!;
		expect(christmas.window).toEqual({ from: '12-01', to: '12-26' });
		expect(christmas.palette['--color-canvas']).toBe('#0b2117');
	});
});

describe('new-year definition', () => {
	it('runs Dec 27 to Jan 1', () => {
		const t = SEASONAL_THEMES.find((x) => x.name === 'new-year')!;
		expect(t.window).toEqual({ from: '12-27', to: '01-01' });
		expect(t.palette['--color-canvas']).toBe('#0a0f24');
	});
});

describe('layout.css token blocks', () => {
	const block = (name: string) =>
		layoutCss.match(new RegExp(`\\[data-season='${name}'\\]\\s*\\{([^}]*)\\}`))?.[1];

	for (const theme of SEASONAL_THEMES) {
		it(`mirror the ${theme.name} palette`, () => {
			const css = block(theme.name);
			expect(css).toBeDefined();
			for (const [key, value] of Object.entries(theme.palette)) {
				expect(css).toContain(`${key}: ${value};`);
			}
		});
	}
});
