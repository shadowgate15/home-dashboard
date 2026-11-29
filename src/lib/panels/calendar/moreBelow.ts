import type { Action } from 'svelte/action';

type Params = { items: unknown; onChange: (hidden: number) => void };

/**
 * Reports how many of a scroll container's children sit (at least partly) below its visible
 * area. Watched with an IntersectionObserver rooted on the container, never a scroll listener.
 */
export const moreBelow: Action<HTMLElement, Params> = (node, params) => {
	let current = params;
	let observer: IntersectionObserver | undefined;
	const visible = new Map<Element, boolean>();

	const report = () => {
		let hidden = 0;
		for (const [el, whole] of visible) {
			if (!whole && (el as HTMLElement).offsetTop >= node.scrollTop) hidden++;
		}
		current.onChange(hidden);
	};

	const watch = () => {
		observer?.disconnect();
		visible.clear();
		observer = new IntersectionObserver(
			(entries) => {
				for (const e of entries) visible.set(e.target, e.intersectionRatio >= 0.99);
				report();
			},
			{ root: node, threshold: [0, 0.99, 1] }
		);
		for (const child of node.querySelectorAll('li')) observer.observe(child);
	};

	watch();
	return {
		update(next) {
			const changed = next.items !== current.items;
			current = next;
			if (changed) watch();
		},
		destroy() {
			observer?.disconnect();
		}
	};
};
