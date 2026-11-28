# 1. Self-host on a balena device on the home LAN

Date: 2026-11-28
Status: Accepted

## Context

The Dashboard needs a server process. The server holds secrets (the Todoist token and private ICS URLs), caches upstream data, and will later use SQLite. The Kiosk is a single iPad in the home. A balenaCloud-managed device, an Intel MacBook Pro of device type Generic x86_64, is already available.

## Decision

- Build SvelteKit with `adapter-node` and run it as a container on the balenaCloud fleet. Deploy with `balena push`.
- Use a multi-stage image based on the standard `node:<.nvmrc>-slim` image. Don't use `balenalib` base images, because the app needs no hardware access.
- Write the `docker-compose.yml` so other services can be added to the device later. It defines one `dashboard` service and a named volume mounted at `/data`.
- Production config comes from balenaCloud device or fleet variables. Local development uses `.env`. Both are validated by `src/env.ts`.
- Serve on the LAN only. The balena public device URL stays off, and the Kiosk reaches the Host at a fixed IP from a DHCP reservation. Remote admin goes over Tailscale or a VPN.
- The Dashboard has no authentication. The network boundary is the security model.

## Consequences

- No hosting cost, and Household data stays in the home.
- Exposing the app beyond the LAN would require adding authentication first.
- Mac hardware under balenaOS needs wired Ethernet, because Wi-Fi drivers are unreliable.
- The image is amd64. Native modules such as `better-sqlite3` build without cross-compiling.
