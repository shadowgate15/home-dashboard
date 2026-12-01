# Home Dashboard

A household dashboard on a wall- or counter-mounted iPad. It shows information you can read at a glance (time, weather, the family calendar, and tasks) and handles a few tap interactions, such as checking off a task.

The iPad acts as a **Kiosk**. It runs the app as a full-screen home-screen web app, locked with Guided Access. The server runs on a k3s cluster on the home LAN. See [`GLOSSARY.md`](GLOSSARY.md) for project terms and [`docs/adr/`](docs/adr/) for the decisions behind the design.

## Features

v1 shows one fixed grid of **Panels**. The page itself never scrolls:

| Panel    | Source                                | Interaction     |
| -------- | ------------------------------------- | --------------- |
| Clock    | Device time                           | —               |
| Weather  | [Open-Meteo](https://open-meteo.com/) | —               |
| Calendar | iCloud over CalDAV, read-only         | Scroll each day |
| Tasks    | Todoist (one project or filter)       | Tap to complete |

Always-on behaviour:

- Dark theme by default, with a scheduled **Night mode** that dims the screen overnight.
- Each Panel polls on its own interval. If a fetch fails, the Panel keeps its last good data on screen and shows a **Stale** indicator.
- The page does a full reload at about 00:05 every night. This clears Safari's memory growth, picks up new deploys and applies date-driven changes such as a Seasonal theme. It reloads only once `/healthz` answers 200, retrying every 5 minutes, so a down server never leaves the iPad on Safari's error page. If the iPad slept through 00:05, it reloads as soon as the page is visible again.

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
- Production reads them from the `dashboard-env` Kubernetes Secret, which `pnpm k8s:secrets` creates from `.env.production`.

Configuration covers:

- Location, used for weather
- An optional iCloud account for the Calendar Panel (`ICLOUD_USERNAME` and an app-specific `ICLOUD_APP_PASSWORD`, set together or not at all). Without it the Panel shows "Calendar not set up".
- The Todoist API token and project or filter
- The Night mode schedule
- Polling intervals

Never commit secrets such as the Todoist token or the iCloud app-specific password.

## Deployment

The server runs on a single-node [k3s](https://k3s.io) cluster and is reachable only on the home LAN. [ADR-0001](docs/adr/0001-self-host-on-kubernetes-lan.md) records why.

- **Host**: an Intel MacBook Pro running k3s with its defaults (Traefik, ServiceLB, local-path). The image is amd64.
- **Image**: a multi-stage Dockerfile based on the standard `node:<version>-slim` image. On every green push to `main`, CI pushes it to `ghcr.io/shadowgate15/home-dashboard:<commit sha>`.
- **Manifests**: Kustomize in [`deploy/k8s/`](deploy/k8s/), in the `home-dashboard` namespace. They define one `dashboard` Deployment (one replica, `Recreate`), a Service, a Traefik Ingress serving `/` on the Host's IP, and a local-path PVC mounted at `/data`. The future SQLite database will live at `/data/dashboard.db`.
- **Health**: liveness and readiness probes call `/healthz`.

### Deploy-time variables

These are for deploying, not app config, so they are not in `.env.example` or `src/env.ts`.

- `KUBE_CONTEXT` (shell): the kube context of the Host cluster. Both scripts pass it to every `kubectl` call and stop if it is unset.
- `GHCR_USER` and `GHCR_TOKEN` (in `.env.production`): a GitHub user and a token with `read:packages`, used to create the image pull secret.

Deploying also needs `kubectl`, and `gh` logged in with the `read:packages` scope (`gh auth refresh -s read:packages`).

### Secrets

Put the production values of every `.env.example` variable, plus `GHCR_USER` and `GHCR_TOKEN`, in a gitignored `.env.production`. Then run:

```sh
KUBE_CONTEXT=<context> pnpm k8s:secrets
```

This creates or updates the namespace, the `dashboard-env` Secret (the app variables) and the `ghcr-pull` Secret. Run it again whenever a value changes, then redeploy so the pod picks it up.

### Deploying

```sh
KUBE_CONTEXT=<context> pnpm k8s:deploy        # deploy HEAD
KUBE_CONTEXT=<context> pnpm k8s:deploy <sha>  # deploy or roll back to an older commit
```

The script stops at the first failed check and names it:

1. When deploying `HEAD`, the working tree is clean.
2. The commit is on `origin/main`.
3. The `CI` workflow succeeded for that commit on `main`. Lint, type checks, tests and the `.nvmrc`/Dockerfile Node version check all run there.
4. The image tag exists in GHCR.

It then renders `deploy/k8s`, pins the image to the commit sha, applies the result and waits for the rollout to finish.

### Host hardware notes

- Prefer wired Ethernet, through a USB or Thunderbolt adapter if needed. Linux drivers for the Broadcom Wi-Fi in Mac hardware are often unreliable.
- The MacBook can run with the lid closed.
- Keeping it plugged in 24/7 can make the battery swell. Check it periodically, or remove the battery if the model allows it.

### Network

- The dashboard has no authentication, so the LAN boundary is its security model. Never expose the Ingress publicly.
- Keep the Host's IP fixed at `192.168.1.50`, because the Kiosk opens that IP directly. The AT&T gateway can't serve local DNS names, so there is no hostname.
- For remote admin, use Tailscale or a VPN. Don't open a public port.

## iPad kiosk setup

1. Open `http://192.168.1.50/` in Safari.
2. Choose **Share → Add to Home Screen**, then launch the app from the home-screen icon so it runs full screen.
3. **Settings → Display & Brightness → Auto-Lock → Never**.
4. Turn on **Settings → Accessibility → Guided Access**. Then start it from the dashboard app by triple-clicking the side or Home button.
5. Mount the iPad in landscape and keep it on power.

## Roadmap

Planned work:

- [x] Dockerfile and image
- [x] Kubernetes manifests and the first `pnpm k8s:deploy`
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
