import type { Component } from 'svelte';
import type { BackgroundName } from './seasons.ts';
import ChristmasBackground from './ChristmasBackground.svelte';

/** Background components by the key in a SeasonalTheme's `background` slot. */
export const BACKGROUNDS: Record<BackgroundName, Component> = { christmas: ChristmasBackground };
