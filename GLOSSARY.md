# Glossary

**Dashboard**: The single full-screen view shown on the Kiosk. In v1 it is one fixed grid of Panels that never scrolls.

**Panel**: One self-contained tile on the Dashboard, such as Clock, Weather, Calendar or Tasks. A Panel that shows fetched data is made of three pieces: a server endpoint (`/api/<panel>`), a TanStack query, and a Svelte component. Panels that show no fetched data, such as Clock, are only a component. Use "Panel" rather than _widget_, _card_ or _tile_.

**Kiosk**: The mounted iPad that runs the Dashboard as a home-screen web app, locked with Guided Access. It is touch only: it has no hover and no hardware keyboard, and text entry uses the iPad's on-screen keyboard.

**Host**: The machine on the home LAN that runs the server, as a single-node k3s cluster. It is currently an Intel MacBook Pro.

**Household**: The shared audience of the Dashboard. There are no user accounts. Calendars are configured on the server, and their events are told apart by each Calendar's colour.

**Calendar**: One iCloud calendar shown on the Calendar Panel, with its own name and colour. It is a calendar, not a person: one person may have several Calendars, and a shared calendar is one Calendar. Use "Calendar Panel" for the Panel itself, and "Calendar" rather than _feed_ or _person_.

**Tasks Panel**: The Panel that lists the Household's open Tasks, in the order the Todoist app shows them, and lets anyone complete one or add a new one. Tasks are edited only in the Todoist app, never on the Kiosk.

**Task**: One open Todoist item in the Tasks project, shown as a row on the Tasks Panel. It may have subtasks. Use "Task" rather than _todo_ or _item_.

**Tasks project**: The single Todoist project the Tasks Panel reads. It is named "Dashboard" in Todoist, but call it the Tasks project so it is not confused with the Dashboard.

**Complete**: The Household's one action on an existing Task from the Kiosk. Completing a one-off Task finishes it together with its subtasks, and it leaves the Panel. Completing a recurring Task moves it to its next date, and it stays on the Panel. Use "complete" in code and docs, never _check off_, _close_ or _done_. The UI copy "All done" and "✓ Done · next …" is the exception.

**Add**: Putting a new Task into the Tasks project from the Kiosk, typed with the on-screen keyboard. Use "add" in code and docs, never _create_, _new_ or _todo_.

**Stale**: The state of a Panel whose latest fetch failed. The Panel keeps showing its last good data and adds a visible indicator. A Stale Panel never goes blank.

**Unavailable**: The state of a Panel whose first fetch failed, so it has no data to show. It shows the Stale indicator alone, with no "as of" time and no error text, until a fetch succeeds. It is not Stale, which needs earlier data. A Panel that isn't set up is not Unavailable either: its fetch worked, and it shows a message.

**Night mode**: A dimmed Dashboard theme that turns on during a configured overnight window.

**Seasonal theme**: A named set of palette, background, ambient effect and decorations that is active during a date window. Christmas and New Year's are defined. It is chosen from the Kiosk's local date, and the `SEASONAL_THEME` env var can force one or turn themes off.

**Nightly reload**: A scheduled full page reload on the Kiosk, at about 00:05 Kiosk-local time. It clears Safari's memory growth, picks up new deploys and applies date-driven changes such as a Seasonal theme. It reloads only after `/healthz` answers 200, and retries every 5 minutes until it does. If the iPad slept through 00:05, it reloads when the page is next visible.
