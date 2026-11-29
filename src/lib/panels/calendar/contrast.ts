function channel(c: number): number {
	const s = c / 255;
	return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
	const n = parseInt(hex.slice(1, 7), 16);
	return (
		0.2126 * channel((n >> 16) & 255) + 0.7152 * channel((n >> 8) & 255) + 0.0722 * channel(n & 255)
	);
}

/** Black or white, whichever has the higher WCAG contrast against the `#RRGGBB` fill. */
export function textOn(fill: string): '#000000' | '#ffffff' {
	const l = luminance(fill);
	// Contrast with white is 1.05 / (l + 0.05); with black, (l + 0.05) / 0.05.
	return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? '#ffffff' : '#000000';
}
