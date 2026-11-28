# Node version: keep the major in sync with .nvmrc (the source of truth).
FROM node:26-slim AS build
WORKDIR /app
# Corepack does not ship with Node 25+, so install pnpm with npm (match packageManager).
RUN npm install -g pnpm@10.30.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
# better-sqlite3 compiles from source on slim images, so add a toolchain for the install only.
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
RUN pnpm install --frozen-lockfile
COPY . .
# The build validates env vars, so it needs a placeholder DATABASE_URL.
RUN DATABASE_URL=local.db pnpm build

# Node version: keep the major in sync with .nvmrc (the source of truth).
FROM node:26-slim AS runtime
WORKDIR /app
RUN npm install -g pnpm@10.30.3
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN apt-get update && apt-get install -y --no-install-recommends python3 make g++ \
  && pnpm install --prod --frozen-lockfile \
  && apt-get purge -y --auto-remove python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build /app/build ./build
ENV PORT=3000
ENV DATABASE_URL=/data/dashboard.db
RUN mkdir -p /data && chown node:node /data
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "build"]
