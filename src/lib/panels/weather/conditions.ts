import type { Component } from 'svelte';
import Cloud from '@lucide/svelte/icons/cloud';
import CloudDrizzle from '@lucide/svelte/icons/cloud-drizzle';
import CloudFog from '@lucide/svelte/icons/cloud-fog';
import CloudLightning from '@lucide/svelte/icons/cloud-lightning';
import CloudMoon from '@lucide/svelte/icons/cloud-moon';
import CloudRain from '@lucide/svelte/icons/cloud-rain';
import CloudSun from '@lucide/svelte/icons/cloud-sun';
import Moon from '@lucide/svelte/icons/moon';
import Snowflake from '@lucide/svelte/icons/snowflake';
import Sun from '@lucide/svelte/icons/sun';

export type Condition = { label: string; icon: Component };

type Entry = { label: string; day: Component; night?: Component };

const entry = (label: string, day: Component, night?: Component): Entry => ({
	label,
	day,
	night
});

// WMO weather interpretation codes, as returned by Open-Meteo.
const WMO: Record<number, Entry> = {
	0: entry('Clear', Sun, Moon),
	1: entry('Mostly clear', Sun, Moon),
	2: entry('Partly cloudy', CloudSun, CloudMoon),
	3: entry('Overcast', Cloud),
	45: entry('Fog', CloudFog),
	48: entry('Freezing fog', CloudFog),
	51: entry('Light drizzle', CloudDrizzle),
	53: entry('Drizzle', CloudDrizzle),
	55: entry('Heavy drizzle', CloudDrizzle),
	56: entry('Freezing drizzle', CloudDrizzle),
	57: entry('Freezing drizzle', CloudDrizzle),
	61: entry('Light rain', CloudRain),
	63: entry('Rain', CloudRain),
	65: entry('Heavy rain', CloudRain),
	66: entry('Freezing rain', CloudRain),
	67: entry('Freezing rain', CloudRain),
	71: entry('Light snow', Snowflake),
	73: entry('Snow', Snowflake),
	75: entry('Heavy snow', Snowflake),
	77: entry('Snow grains', Snowflake),
	80: entry('Light showers', CloudRain),
	81: entry('Showers', CloudRain),
	82: entry('Heavy showers', CloudRain),
	85: entry('Snow showers', Snowflake),
	86: entry('Heavy snow showers', Snowflake),
	95: entry('Thunderstorm', CloudLightning),
	96: entry('Thunderstorm, hail', CloudLightning),
	99: entry('Thunderstorm, hail', CloudLightning)
};

const UNKNOWN: Entry = entry('Unknown', Cloud);

export function describeCondition(code: number, isDay: boolean): Condition {
	const { label, day, night } = WMO[code] ?? UNKNOWN;
	return { label, icon: isDay ? day : (night ?? day) };
}
