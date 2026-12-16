/** Keys into BACKGROUNDS in backgrounds.ts. */
export type BackgroundName = 'christmas' | 'new-year';

/** Keys into EFFECTS in effects.ts. */
export type EffectName = 'snow' | 'fireworks';

/** Props every ambient effect component takes. Each effect sets its own defaults. */
export type EffectProps = { count?: number; size?: number; speed?: number };

export type SeasonalTheme = {
	name: string;
	/** Inclusive, 'MM-DD'. May wrap the year (e.g. 12-31 to 01-01). */
	window: { from: string; to: string };
	/**
	 * Semantic token overrides. layout.css applies them under [data-season='<name>'].
	 * `--color-canvas` is also the <meta name="theme-color">, so it must be a plain hex.
	 */
	palette: { '--color-canvas': string } & Record<string, string>;
	/** Background key into backgrounds.ts, kept apart because env.ts imports this file outside the Svelte plugin. */
	background?: BackgroundName;
	/** Ambient effect. Snow count, size and speed default to 40, 1 and 1; fireworks to 6, 1 and 1. */
	effect?: { type: EffectName } & EffectProps;
};

export const SEASONAL_THEMES = [
	{
		name: 'christmas',
		window: { from: '12-01', to: '12-26' },
		palette: {
			'--color-canvas': '#0b2117',
			'--color-surface': 'rgb(28 46 36 / 0.85)',
			'--color-accent': '#e8c15a'
		},
		background: 'christmas',
		effect: { type: 'snow', count: 40, size: 1, speed: 1 }
	},
	{
		name: 'new-year',
		window: { from: '12-27', to: '01-01' },
		palette: {
			'--color-canvas': '#0a0f24',
			'--color-surface': 'rgb(20 28 60 / 0.85)',
			'--color-accent': '#f0d48a'
		},
		background: 'new-year',
		effect: { type: 'fireworks', count: 6, size: 1, speed: 1 }
	}
] as const satisfies readonly SeasonalTheme[];

export type ThemeName = (typeof SEASONAL_THEMES)[number]['name'];

/** The SEASONAL_THEME env var: follow the date, never theme, or force one theme. */
export type SeasonalOverride = 'auto' | 'off' | ThemeName;

const isThemeName = (value: string): value is ThemeName =>
	SEASONAL_THEMES.some((t) => t.name === value);

const monthDay = (d: Date) =>
	`${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function inWindow({ from, to }: SeasonalTheme['window'], md: string) {
	return from <= to ? md >= from && md <= to : md >= from || md <= to;
}

/** The active theme for a local date and override ('auto', 'off' or a theme name), or undefined. */
export function resolveSeasonalTheme(
	localDate: Date,
	override: SeasonalOverride,
	themes: readonly SeasonalTheme[] = SEASONAL_THEMES
): SeasonalTheme | undefined {
	if (override === 'off') return undefined;
	if (override !== 'auto') return themes.find((t) => t.name === override);
	const md = monthDay(localDate);
	return themes.find((t) => inWindow(t.window, md));
}

export function parseSeasonalOverride(value: string | undefined): SeasonalOverride {
	if (value === undefined || value === '') return 'auto';
	if (value === 'auto' || value === 'off' || isThemeName(value)) return value;
	throw new Error(
		`SEASONAL_THEME must be "auto", "off" or one of: ${SEASONAL_THEMES.map((t) => t.name).join(', ')}`
	);
}
