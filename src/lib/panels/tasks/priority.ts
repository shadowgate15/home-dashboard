/** A priority as the Kiosk shows it: p1 is the most urgent, p4 the default. */
export type DisplayPriority = 1 | 2 | 3 | 4;
/** A priority as Todoist's API has it, reversed: 4 is p1, and 1 (the default) is p4. */
export type ApiPriority = 1 | 2 | 3 | 4;

export const toApiPriority = (p: DisplayPriority) => (5 - p) as ApiPriority;
export const toDisplayPriority = (api: ApiPriority) => (5 - api) as DisplayPriority;

/** The priority ring's colour; p4 is the muted default. */
export const PRIORITY_RING: Record<DisplayPriority, string> = {
	1: 'border-p1',
	2: 'border-p2',
	3: 'border-p3',
	4: 'border-muted'
};
