# 3. ICS feeds for calendars

Date: 2026-11-28
Status: Superseded by [ADR-0006](0006-icloud-calendars-via-caldav.md)

## Context

The Calendar Panel shows events from several Household members, whose calendars live on Google and iCloud. The options were:

- The Google Calendar API with OAuth
- CalDAV
- Each provider's ICS ("secret address" or shared link) feed

## Decision

- Read calendars as ICS feed URLs, one per person, each with a configured colour.
- Fetch and parse the feeds on the server.
- Treat them as read-only. Creating or editing events from the Kiosk is out of scope.

## Consequences

- No OAuth flow, token refresh, or per-provider SDK.
- ICS URLs are secrets, because anyone holding one can read the calendar. They live only in server env vars.
- Providers refresh ICS feeds slowly. Google can lag by hours, so new events may appear late.
- Writing events later would mean revisiting this decision in favour of an API or CalDAV.
