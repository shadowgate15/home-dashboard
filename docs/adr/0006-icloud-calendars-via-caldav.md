# 6. iCloud calendars via CalDAV

Date: 2026-11-29
Status: Accepted. Supersedes [ADR-0003](0003-ics-feeds-for-calendars.md).

## Context

ADR-0003 chose ICS feeds, one per person. That model does not fit how the Household's calendars actually work:

- The Household's calendars are almost all on iCloud. iCloud has no per-person feed. Each calendar publishes its own link, and only if its owner makes it a "Public Calendar".
- Some of the calendars the Household needs can't be published at all: the Family Sharing calendar, and calendars someone else shares with us.
- The Household tells events apart by calendar, not by person. Each iCloud calendar already has a colour, and that is the colour people recognise.

Reading those calendars needs CalDAV with an Apple ID and an app-specific password.

A spike against the real iCloud account (2026-11-29) showed that iCloud partly implements CalDAV `<expand>` (RFC 4791 §9.6.5). It returns the right set of instances, with EXDATEs honoured and overrides applied. However, it leaves DTSTART and DTEND in local `TZID` form instead of UTC, and it strips the VTIMEZONE they refer to. A parser then reads those times as floating, so a server running in UTC would show events hours off. Without `<expand>`, iCloud returns the RRULE masters with full VTIMEZONEs, and local expansion gives correct instances.

## Decision

- Read iCloud calendars over CalDAV with `tsdav`, from **one** iCloud account. `ICLOUD_USERNAME` and `ICLOUD_APP_PASSWORD` (an app-specific password) are optional env vars. `src/env.ts` requires both or neither. With neither set, the Calendar Panel shows that it isn't set up.
- Choose calendars with a checked-in allowlist of iCloud display names, in display order. Names match only calendars that hold events (VEVENT). This keeps Reminders lists out, some of which share names with event calendars. Each Calendar uses its CalDAV `calendar-color` unless the allowlist overrides it.
- Fetch with a time range and without `<expand>`. Expand recurrences on the server with `ical.js`, using the VTIMEZONEs that iCloud returns. Pass a permissive `urlFilter`, because tsdav's default drops object URLs without `.ics`.
- Stay read-only. Creating or editing events from the Kiosk is still out of scope.
- Keep each Calendar's last good events on the server. When one Calendar fails, the endpoint keeps serving that Calendar's last good events, marked stale, and the other Calendars stay fresh. This is a deliberate exception to the Weather endpoint's rule of never serving expired cache.

## Considered options

- **Public ICS links (ADR-0003).** Rejected, because they can't cover Family Sharing or shared-with-us calendars.
- **ICS where possible, CalDAV for the rest.** Rejected, because it means two code paths for one provider.
- **Server-side `<expand>`.** Rejected, because of iCloud's non-UTC output with the VTIMEZONE stripped, described above.

## Consequences

- The app-specific password is a secret that can read every calendar on the account, not only the allowlisted ones. It lives only in `dashboard-env`.
- Changes appear as fast as the server cache and client polling allow. There is no published-feed lag.
- Renaming a calendar in iCloud breaks its allowlist entry until the allowlist is updated.
- Google or other non-iCloud calendars would need ICS or their own CalDAV account added later. Neither is supported in v1.
- People are no longer part of the calendar model. Colour identifies a Calendar.
