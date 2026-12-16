# 5. Seasonal themes via a root attribute

Date: 2026-11-29
Status: Accepted

## Context

The Dashboard should look festive at set times of year (Christmas first) without anyone touching the Kiosk. The Kiosk has no keyboard, stays open for days, and its iPad clock, not the server's, defines "today". Night mode will also dim the Dashboard, so the two must compose.

## Decision

- **Root attribute.** The active Seasonal theme is applied as `data-season="<name>"` on `<html>`. A rule for that attribute in `layout.css` redefines the semantic tokens (`--color-canvas`, `--color-surface`, `--color-accent`). Components keep using the tokens and know nothing about themes. With no theme, there is no attribute and the Dashboard is unchanged.
- **Server passes only the override.** The root layout's server load returns the `SEASONAL_THEME` value (`auto`, `off` or a theme name). The client resolves the active theme with a pure function of the Kiosk's local date. The server never decides by date, since its clock and time zone may differ from the iPad's. The Nightly reload picks up a date change.
- **Night mode dims on top.** Night mode dims whatever palette is active and pauses ambient effects. There are no per-theme night palettes. Effects expose a pause hook (a root attribute or class) for Night mode to set, and honour `prefers-reduced-motion`.

## Consequences

- A new theme is a definition in `src/lib/seasons/seasons.ts` plus a token block in `layout.css`. A unit test guards the two staying in sync. A theme with a background also needs its own background component and an entry in `src/lib/seasons/backgrounds.ts`. That map lives apart from `seasons.ts` because `env.ts` imports `seasons.ts` outside the Svelte plugin, so `seasons.ts` can't import components. A theme with an ambient effect also needs its effect component and an entry in `src/lib/seasons/effects.ts`, which lives apart from `seasons.ts` for the same reason.
- The theme is chosen after mount, so the first paint shows the base look briefly.
- Night mode needs no knowledge of individual themes.

## Pause hook

Effects pause while `<html>` has the `data-effects-paused` attribute. Night mode sets it. Snow also pauses under `prefers-reduced-motion: reduce`. An effect may hide itself while paused when a frozen frame would look broken: fireworks hide under both the attribute and Reduce Motion, while snow freezes in place.
