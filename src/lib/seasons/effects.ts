import type { Component } from 'svelte';
import type { EffectName, EffectProps } from './seasons.ts';
import Snow from './Snow.svelte';
import Fireworks from './Fireworks.svelte';

/** Effect components by a SeasonalTheme's `effect.type`. */
export const EFFECTS: Record<EffectName, Component<EffectProps>> = {
	snow: Snow,
	fireworks: Fireworks
};
