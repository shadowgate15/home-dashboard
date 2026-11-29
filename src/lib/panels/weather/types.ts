export type Weather = {
	current: { temp: number; feelsLike: number; code: number; isDay: boolean };
	today: { high: number; low: number; precipChance: number };
};
