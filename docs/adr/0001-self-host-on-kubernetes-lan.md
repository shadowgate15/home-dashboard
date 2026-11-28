# 1. Self-host on the home k3s cluster, LAN only

Date: 2026-11-28
Status: Accepted

## Context

The Dashboard needs a server process. The server holds secrets (the Todoist token and private ICS URLs), caches upstream data, and will later use SQLite. The Kiosk is a single iPad in the home. The Host, an Intel MacBook Pro (amd64), already runs single-node k3s with its defaults: Traefik ingress, ServiceLB and the local-path storage class. There is no GitOps tooling on the cluster.

An earlier version of this ADR assumed the Host ran balenaOS. It never did, so the decision is rewritten here rather than superseded.

## Decision

- Build SvelteKit with `adapter-node` into a multi-stage image based on the standard `node:<.nvmrc>-slim` image.
- CI builds the amd64 image on every green push to `main` and pushes it to private GHCR as `ghcr.io/shadowgate15/home-dashboard:<commit sha>`, and moves `:latest` to it. Deploys always pin the sha, never `:latest`. Feature branches publish no image.
- Kustomize manifests live in `deploy/k8s/`, in the `home-dashboard` namespace. There's one Deployment, `dashboard`, with one replica and the `Recreate` strategy, so two pods never write SQLite at once. A ReadWriteOnce local-path PVC is mounted at `/data`. The pod runs as uid 1000 with `fsGroup: 1000`.
- Deploys run locally, never from GitHub, so cluster credentials stay on the LAN. `pnpm k8s:deploy [sha]` deploys `HEAD`, or an older sha as a rollback. It refuses unless the commit is on `origin/main`, CI succeeded for it, and its image exists in GHCR. It also refuses a dirty working tree when deploying `HEAD`. It pins the image to the sha, applies the manifests with an explicit `KUBE_CONTEXT`, and waits for the rollout.
- Production config is a `dashboard-env` Secret, and pulling from GHCR uses a `ghcr-pull` Secret. `pnpm k8s:secrets` creates both from a gitignored `.env.production`, and nothing secret is committed. `src/env.ts` validates the config in every environment.
- Liveness and readiness probes call `/healthz`, which never touches upstream services.
- Serve on the LAN only, through a Traefik Ingress with no host rule, at the root of the Host's fixed IP: `http://192.168.1.50/`. The home gateway (an AT&T BGW320) can't serve local DNS names, so there is no hostname. Remote admin goes over Tailscale or a VPN.
- The Dashboard has no authentication. The network boundary is the security model.

## Consequences

- No hosting cost, and Household data stays in the home.
- Exposing the app beyond the LAN would require adding authentication first.
- The Kiosk's URL is the Host's IP, so the IP must stay fixed. If it changes, the Kiosk has to be re-pointed and its home-screen app re-added.
- The Dashboard owns `/` on the Host's Traefik. A second web service on the cluster needs its own host or path, and a hostname then needs a local DNS server, since the gateway can't provide one.
- Every deploy has a few seconds of downtime, because `Recreate` stops the old pod first. The Kiosk's Stale state covers it.
- local-path keeps `/data` on the Host's disk under `/var/lib/rancher/k3s/storage`, with no backups. Revisit this once SQLite holds data the Household would miss.
- The image is amd64 and built natively in CI. Native modules such as `better-sqlite3` build without cross-compiling.
- Moving to automatic deploys later, over Tailscale from GitHub or through GitOps, needs no manifest changes.
