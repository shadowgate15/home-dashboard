import type { Component } from 'svelte';
import ChristmasBackground from './ChristmasBackground.svelte';

/** Background components by the key in a SeasonalTheme's `background` slot. */
export const BACKGROUNDS: Record<string, Component> = { christmas: ChristmasBackground };
