import type { Component } from 'svelte';
import type { SeasonalTheme } from './seasons.ts';
import Snow from './Snow.svelte';
import Fireworks from './Fireworks.svelte';

type EffectProps = { count?: number; size?: number; speed?: number };

/** Effect components by a SeasonalTheme's `effect.type`. */
export const EFFECTS: Record<
	NonNullable<SeasonalTheme['effect']>['type'],
	Component<EffectProps>
> = { snow: Snow, fireworks: Fireworks };
