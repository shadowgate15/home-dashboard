# Home Dashboard

A household dashboard on a wall- or counter-mounted iPad. It shows information you can read at a glance (time, weather, the family calendar, and tasks) and handles a few tap interactions, such as checking off a task.

The iPad acts as a **Kiosk**. It runs the app as a full-screen home-screen web app, locked with Guided Access. The server runs on a balena-managed device on the home LAN. See [`GLOSSARY.md`](GLOSSARY.md) for project terms and [`docs/adr/`](docs/adr/) for the decisions behind the design.

## Features

v1 shows one fixed, non-scrolling grid of **Panels**:

| Panel    | Source                                | Interaction     |
| -------- | ------------------------------------- | --------------- |
| Clock    | Device time                           | —               |
| Weather  | [Open-Meteo](https://open-meteo.com/) | —               |
| Calendar | Read-only ICS feeds, one per person   | —               |
| Tasks    | Todoist (one project or filter)       | Tap to complete |

Always-on behaviour:

- Dark theme by default, with a scheduled **Night mode** that dims the screen overnight.
- Each Panel polls on its own interval. If a fetch fails, the Panel keeps its last good data on screen and shows a **Stale** indicator.
- The page does a full reload every night. This clears Safari's memory growth and picks up new deploys.

## Stack

- [SvelteKit](https://svelte.dev/docs/kit) with Svelte 5 runes, built with `adapter-node`
- [TanStack Query](https://tanstack.com/query) (`@tanstack/svelte-query`) for fetching and polling Panel data on the client
- Tailwind CSS 4
- SQLite via Drizzle. It is scaffolded for later features and not used in v1.
- Vitest for unit and component tests, Playwright for e2e tests

## Local development

Requires the Node version in [`.nvmrc`](.nvmrc) and pnpm.

```sh
pnpm install          # also installs the husky pre-commit hook
cp .env.example .env  # fill in values
pnpm dev
```

To work on the kiosk layout, open the app in a browser with the viewport set to the iPad's landscape size (for example 1180×820). To try it on the real iPad, run `pnpm dev --host` and open your machine's LAN IP.

Checks (CI runs the same ones):

```sh
pnpm lint
pnpm check
pnpm test:unit --run
pnpm test:e2e
```

### Git hooks

`pnpm install` sets up a [husky](https://typicode.github.io/husky/) pre-commit hook. It runs [lint-staged](https://github.com/lint-staged/lint-staged), which applies `eslint --fix` and `prettier --write` to staged files. To skip it, use `git commit --no-verify`.

## Configuration

All configuration comes from environment variables, which `src/env.ts` validates. [`.env.example`](.env.example) is the canonical list of variables:

- Local development reads them from `.env`.
- Production reads them from balenaCloud **device or fleet variables**.

Configuration covers:

- Location, used for weather
- One ICS URL and colour per calendar
- The Todoist API token and project or filter
- The Night mode schedule
- Polling intervals

Never commit secrets such as the Todoist token or the private ICS URLs.

## Deployment

The server runs on a [balenaCloud](https://www.balena.io/cloud) fleet and is reachable only on the home LAN.

- **Host**: an Intel MacBook Pro running balenaOS. Its device type is _Generic x86_64 (GPT)_, so the image is amd64.
- **Image**: a multi-stage Dockerfile based on the standard `node:<version>-slim` image, with no `balenalib` base. A `docker-compose.yml` at the repo root defines a `dashboard` service. The compose file is written so the device can run other containers alongside it.
- **Persistence**: a named volume mounted at `/data`. The future SQLite database will live at `/data/dashboard.db`.
- **Deploy**: `pnpm balena:push [fleet]` pushes the current commit with `balena push` and tags the release with the short commit sha and the branch. The fleet comes from the argument, or from the `BALENA_FLEET` shell variable when no argument is given. `BALENA_FLEET` is a deploy-time variable, not app config, so it is not in `.env.example`.
- **Pre-push checks**: before pushing, the script stops at the first failure of these steps and names it: `balena whoami` succeeds (the CLI is installed and you are logged in), `git status --porcelain` is empty, `.nvmrc` and the Dockerfile's `node:<v>-slim` lines have the same major version, then `pnpm lint`, `pnpm check` and `pnpm test:unit --run` pass. Pushing from a branch other than `main` only prints a warning. Pass `--skip-checks` (before or after the fleet) to skip the three pnpm checks.

### Host hardware notes

- Use wired Ethernet, through a USB or Thunderbolt adapter if needed. balenaOS often has no driver for the Broadcom Wi-Fi in Mac hardware, so Wi-Fi is unreliable or unsupported.
- The MacBook can run with the lid closed.
- Keeping it plugged in 24/7 can make the battery swell. Check it periodically, or remove the battery if the model allows it.

### Network

- Leave the balena **public device URL off**. The dashboard has no authentication, so the LAN boundary is its security model.
- Give the host a DHCP reservation so its IP stays fixed.
- For remote admin, use Tailscale or a VPN. Don't open a public port.

## iPad kiosk setup

1. Open `http://<host-ip>` in Safari.
2. Choose **Share → Add to Home Screen**, then launch the app from the home-screen icon so it runs full screen.
3. **Settings → Display & Brightness → Auto-Lock → Never**.
4. Turn on **Settings → Accessibility → Guided Access**. Then start it from the dashboard app by triple-clicking the side or Home button.
5. Mount the iPad in landscape and keep it on power.

## Roadmap

Planned work:

- [x] Dockerfile, `docker-compose.yml`, and the first `balena push`
- [x] Switch from `adapter-auto` to `adapter-node`
- [ ] Build the v1 Panels: Clock, Weather, Calendar, Tasks

Later ideas:

- Photo slideshow or screensaver
- Home Assistant controls
- Transit and commute times
- Household notes and messages board
- Multiple views or swipeable pages
- An admin UI with configuration stored in the database
- Adding Todoist tasks from the iPad
