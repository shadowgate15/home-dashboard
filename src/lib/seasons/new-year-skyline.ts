// City skyline: building x (left edge), width and height, and lit windows.
// Window x is from the building's left edge; y is the window's bottom edge, up from the ground.
export const VIEW_WIDTH = 1200;
export const BAND_HEIGHT = 260;
/** Every lit window is a square this many units wide. */
export const WINDOW_SIZE = 8;
export type LitWindow = { x: number; y: number };
export type Building = { x: number; width: number; height: number; windows: LitWindow[] };

const litWindow = (x: number, y: number): LitWindow => ({ x, y });

export const buildings: Building[] = [
	{ x: 0, width: 90, height: 120, windows: [litWindow(20, 80)] },
	{ x: 90, width: 70, height: 190, windows: [litWindow(15, 140), litWindow(40, 90)] },
	{ x: 160, width: 110, height: 100, windows: [] },
	{
		x: 270,
		width: 80,
		height: 230,
		windows: [litWindow(30, 200), litWindow(50, 120), litWindow(14, 60)]
	},
	{ x: 350, width: 100, height: 140, windows: [] },
	{ x: 450, width: 90, height: 170, windows: [litWindow(60, 130)] },
	{ x: 540, width: 70, height: 255, windows: [litWindow(20, 220), litWindow(40, 150)] },
	{ x: 610, width: 120, height: 110, windows: [litWindow(50, 70)] },
	{ x: 730, width: 80, height: 200, windows: [] },
	{ x: 810, width: 100, height: 150, windows: [litWindow(25, 110), litWindow(65, 60)] },
	{ x: 910, width: 70, height: 240, windows: [litWindow(30, 190)] },
	{ x: 980, width: 110, height: 120, windows: [] },
	{ x: 1090, width: 110, height: 180, windows: [litWindow(30, 150), litWindow(70, 90)] }
];

export const stars: { x: number; y: number; r: number }[] = [
	[60, 30],
	[140, 90],
	[230, 40],
	[310, 120],
	[400, 60],
	[480, 20],
	[560, 100],
	[650, 45],
	[720, 130],
	[800, 30],
	[880, 80],
	[960, 25],
	[1040, 110],
	[1120, 50],
	[180, 160],
	[600, 170]
].map(([x, y], i) => ({ x, y, r: i % 3 === 0 ? 1.6 : 1 }));
