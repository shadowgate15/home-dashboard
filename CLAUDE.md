## Product

This is a household Dashboard for one wall-mounted iPad (the Kiosk). It runs landscape, always on, as a home-screen web app locked with Guided Access. Read `GLOSSARY.md` before naming things. The ADRs in `docs/adr/` record the hosting, data-fetching and calendar decisions.

## Building for the Kiosk

- **Touch only.** Interactive targets are at least 44×44pt. Every affordance works by tap, and none depends on hover or a keyboard. Configuration lives in env vars, not on-screen forms.
- **One fixed viewport.** The Dashboard fits a landscape iPad viewport (about 1180×820) without scrolling. Panels sit in fixed grid slots.
- **Glanceable.** Use large type and high contrast, dark-first, with a Night mode variant for every Panel.
- **Long-running page.** The page stays open for days. Clean up every interval, listener and subscription. Rely on TanStack Query's polling and the Nightly reload rather than ad-hoc timers. The Clock's minute-boundary timer and the Nightly reload's timer (`src/lib/nightly-reload.ts`) are the only sanctioned unbounded ad-hoc timers. The Tasks Panel also has a bounded exception: its per-Task undo timers (5 s) and its "✓ Done · next …" flash (about 4 s). Each runs for a few seconds after a tap and is cleared on undo, on firing and on unmount. The Add sheet's idle timer (2 min) closes an abandoned sheet. It pauses while a save is in flight. Any touch or input restarts it, and it is cleared on close and on unmount.
- **Target browser is iOS Safari.** Check that a web API is supported in Safari before using it.

## Adding a Panel

Client-only Panels such as Clock are only a component. A Panel that shows fetched data is three pieces (ADR-0002):

1. `src/routes/api/<panel>/+server.ts`: fetches upstream, reads secrets via `src/env.ts`, keeps an in-memory TTL cache and returns JSON.
2. A `@tanstack/svelte-query` query with its own `refetchInterval`, whose `queryFn` calls `fetchPanel` (`src/lib/panels/fetchPanel.ts`).
3. A component that wraps its data in `src/lib/panels/PanelFrame.svelte`. The frame decides the Panel's state (loading, not set up, Unavailable, data or Stale) and draws all of them except the data, so a Panel never works out Stale or pads for the indicator itself. Put `data-clears-indicator` on the element whose content must sit below the indicator.

Secrets stay in server code. Add every new env var to `src/env.ts` and `.env.example`, since production reads them from the `dashboard-env` Kubernetes Secret. `pnpm build` validates env vars, so also give every required (non-optional) env var a placeholder value in the build-stage `RUN ... pnpm build` step of the `Dockerfile`, or the image build fails. Writes use `createMutation` with an optimistic update and rollback, except Add, which keeps its sheet open until Todoist confirms and then puts the returned Task into the cache.

## Before finishing

Run `pnpm lint`, `pnpm check` and `pnpm test:unit --run`. Also run `pnpm test:e2e` when routes or layout change.

## Agent skills

### Issue tracker

Issues are tracked in GitHub Issues (shadowgate15/home-dashboard), via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
