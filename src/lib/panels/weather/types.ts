export type WeatherReport = {
	current: { temp: number; feelsLike: number; code: number; isDay: boolean };
	today: { high: number; low: number; precipChance: number };
	hours: { time: string; temp: number; code: number; isDay: boolean; precipChance: number }[]; // 4 entries
};
