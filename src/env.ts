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

// Optional as a pair: each schema sees only its own value, so it reads its partner from the
// environment and rejects exactly one being set.
function icloudCredential(name: string, partner: string) {
	return (value: string | undefined) => {
		const set = (v: string | undefined) => !!v?.trim();
		if (set(value) !== set(process.env[partner])) {
			throw new Error(`${name} and ${partner} must both be set, or both be left unset`);
		}
		return set(value) ? value : undefined;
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
	},
	ICLOUD_USERNAME: {
		description:
			'Apple ID for the Calendar Panel (iCloud over CalDAV). Optional, but set together with ICLOUD_APP_PASSWORD.',
		schema: icloudCredential('ICLOUD_USERNAME', 'ICLOUD_APP_PASSWORD')
	},
	ICLOUD_APP_PASSWORD: {
		description:
			'App-specific password for that Apple ID (not the real password). Optional, but set together with ICLOUD_USERNAME.',
		schema: icloudCredential('ICLOUD_APP_PASSWORD', 'ICLOUD_USERNAME')
	}
});
