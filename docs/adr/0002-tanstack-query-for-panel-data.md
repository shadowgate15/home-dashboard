# 2. TanStack Query for Panel data

Date: 2026-11-28
Status: Accepted
Amended: 2026-12-26 (Add is not optimistic)

## Context

The Kiosk stays open for days. Each Panel has its own refresh needs: weather every few minutes, tasks more often. Panels must survive failed upstream fetches and network drops without going blank. Tasks need an optimistic tap-to-complete. Hand-rolling this on top of SvelteKit `load` and `invalidate` timers would mean rebuilding retry, polling and mutation logic for every Panel.

## Decision

Use `@tanstack/svelte-query` (Svelte 5) on the client:

- **Server**: one SvelteKit `+server.ts` JSON endpoint per Panel at `/api/<panel>`. The endpoint holds secrets and keeps an in-memory TTL cache in front of the upstream API.
- **Client**: one query per Panel, each with its own `refetchInterval` and with `refetchOnReconnect` on.
- **Stale**: shown when the query has an error but still holds `data` from an earlier fetch. The last good data stays on screen.
- **Writes**: done with `createMutation`, using an optimistic update and rolling back on error. Add is the exception. It is not optimistic: its sheet stays open until Todoist confirms, and then the returned Task goes into the cache.
- **SSR**: the server renders the page shell, and Panels fetch on the client. Query data is not hydrated from SSR.
- A **Nightly reload** of the whole page complements the polling.

## Consequences

- Adding a Panel follows one pattern: an endpoint, a query and a component.
- No secrets reach the client. Upstream rate limits are protected by the server cache, not by the client's interval.
- Panels briefly show a loading state after each full reload. That is acceptable for a single always-on Kiosk.

## Amendments

- **2026-12-26**: Adding a Task (spec #61) is not optimistic. A Task that Todoist might still refuse should never appear on the Panel and then vanish, and the sheet has to stay open so a failed draft can be tried again. The sheet waits for Todoist's answer, then puts the returned Task into the cache, and a refetch follows for the final order.
