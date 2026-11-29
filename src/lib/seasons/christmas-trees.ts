// Pine trees: x centre, height, and lights offset dx from the centre at height y.
const RED = '#d8323c';
const GOLD = '#f0c75e';
export type Light = { dx: number; y: number; colour: string };
export const trees: { x: number; height: number; lights: Light[] }[] = [
	{ x: 40, height: 150, lights: [] },
	{
		x: 150,
		height: 220,
		lights: [
			{ dx: -10, y: 120, colour: RED },
			{ dx: 14, y: 80, colour: GOLD },
			{ dx: 4, y: 160, colour: GOLD }
		]
	},
	{ x: 260, height: 130, lights: [] },
	{ x: 380, height: 190, lights: [{ dx: 8, y: 100, colour: RED }] },
	{
		x: 500,
		height: 240,
		lights: [
			{ dx: -12, y: 140, colour: GOLD },
			{ dx: 10, y: 90, colour: RED }
		]
	},
	{ x: 610, height: 140, lights: [] },
	{ x: 730, height: 200, lights: [{ dx: -6, y: 110, colour: GOLD }] },
	{ x: 850, height: 150, lights: [] },
	{
		x: 960,
		height: 230,
		lights: [
			{ dx: 12, y: 130, colour: RED },
			{ dx: -10, y: 70, colour: GOLD }
		]
	},
	{ x: 1080, height: 170, lights: [] },
	{ x: 1160, height: 210, lights: [{ dx: -8, y: 100, colour: GOLD }] }
];

// A three-tier pine as fractions of its height, apex at the top, base on the y=0 line.
export const outline = (height: number) =>
	[
		[0, -1],
		[-0.3, -0.45],
		[-0.15, -0.45],
		[-0.4, -0.1],
		[-0.25, -0.1],
		[-0.5, 0],
		[0.5, 0],
		[0.25, -0.1],
		[0.4, -0.1],
		[0.15, -0.45],
		[0.3, -0.45]
	]
		.map(([x, y]) => `${x * height},${y * height}`)
		.join(' ');
