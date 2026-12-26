/**
 * Moves a node to <body>, so `position: fixed` escapes the Dashboard's stacking context and the
 * Tasks slot's @container (which would otherwise be its containing block). Removed on teardown.
 */
export const portal = (node: HTMLElement) => {
	document.body.appendChild(node);
	return () => node.remove();
};
