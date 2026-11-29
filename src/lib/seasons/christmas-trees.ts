// Pine tree: x centre, height, and lights as [dx, y, colour] on a 100-wide tree.
const RED = '#d8323c';
const GOLD = '#f0c75e';
export type Light = [number, number, string];
export const trees: { x: number; h: number; lights: Light[] }[] = [
	{ x: 40, h: 150, lights: [] },
	{
		x: 150,
		h: 220,
		lights: [
			[-10, 120, RED],
			[14, 80, GOLD],
			[4, 160, GOLD]
		]
	},
	{ x: 260, h: 130, lights: [] },
	{ x: 380, h: 190, lights: [[8, 100, RED]] },
	{
		x: 500,
		h: 240,
		lights: [
			[-12, 140, GOLD],
			[10, 90, RED]
		]
	},
	{ x: 610, h: 140, lights: [] },
	{ x: 730, h: 200, lights: [[-6, 110, GOLD]] },
	{ x: 850, h: 150, lights: [] },
	{
		x: 960,
		h: 230,
		lights: [
			[12, 130, RED],
			[-10, 70, GOLD]
		]
	},
	{ x: 1080, h: 170, lights: [] },
	{ x: 1160, h: 210, lights: [[-8, 100, GOLD]] }
];

// A three-tier pine, apex at the origin's top, base on the y=0 line.
export const outline = (h: number) =>
	[
		[0, -h],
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
		.map(([x, y], i) => (i === 0 ? `0,${-h}` : `${x * h},${y * h}`))
		.join(' ');
