import { defineEnvVars } from '@sveltejs/kit/env';
import { parseSeasonalOverride } from '#lib/seasons/seasons.ts';

function coordinate(name: string, min: number, max: number) {
	return (value: string | undefined) => {
		const n = value?.trim() ? Number(value) : NaN;
		if (!Number.isFinite(n) || n < min || n > max) {
			throw new Error(`${name} must be a number from ${min} to ${max}`);
		}
		return n;
	};
}

export const variables = defineEnvVars({
	DATABASE_URL: { description: 'The database connection string.' },
	WEATHER_LATITUDE: {
		description: "The house's latitude in decimal degrees, -90 to 90.",
		schema: coordinate('WEATHER_LATITUDE', -90, 90)
	},
	WEATHER_LONGITUDE: {
		description: "The house's longitude in decimal degrees, -180 to 180.",
		schema: coordinate('WEATHER_LONGITUDE', -180, 180)
	},
	WEATHER_UNITS: {
		description: 'Weather units: "imperial" (default) or "metric".',
		schema: (value): 'imperial' | 'metric' => {
			if (value === undefined || value === '') return 'imperial';
			if (value === 'imperial' || value === 'metric') return value;
			throw new Error('WEATHER_UNITS must be "imperial" or "metric"');
		}
	},
	SEASONAL_THEME: {
		description:
			'Seasonal theme override: "auto" (default, follows the date), "off", or a theme name such as "christmas" to force it.',
		schema: parseSeasonalOverride
	}
});
