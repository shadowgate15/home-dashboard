# Todoist API facts for the Tasks Panel

Research for issue #39 (child of map #38, "Map: Tasks Panel (Todoist)"). Gathered 2026-11-30.

**Primary sources**

- **[OAS]** The Todoist OpenAPI spec, <https://developer.todoist.com/openapi.json> (info.version `1`). The rendered docs at <https://developer.todoist.com/api/v1/> are generated from it, and section anchors below refer to them.
- **[PROBE]** Unauthenticated `curl` requests against `api.todoist.com` on 2026-11-30.
- **[ML]** The Todoist API mailing list (official Doist Google Group), <https://groups.google.com/a/doist.com/g/todoist-api>.
- **[NPM]** The npm registry metadata (`npm view`) on 2026-11-30.
- **[SDK]** The SDK source at <https://github.com/todoist/todoist-sdk-typescript> (`main` branch, 2026-11-30).

Anything marked **Unverified** could not be confirmed from a primary source.

---

## 1. Which API is current

- **Todoist API v1 is the only live API.** It "unifies the Sync API v9 and the REST API v2" ([OAS] tag *Migrating from v9*). Base URL: `https://api.todoist.com/api/v1/`.
- **REST v2 and Sync v9 are shut down.**
  - The v1 launch was announced 2025-04-04 [ML](https://groups.google.com/a/doist.com/g/todoist-api/c/LKz0K5TRQ9Q).
  - The "Final Shutdown of Sync API v9 and REST API v2" post (2025-12-03) scheduled brownouts on 2026-01-07, 2026-01-21 and 2026-02-04, then a **final shutdown on 2026-02-10** [ML](https://groups.google.com/a/doist.com/g/todoist-api/c/brwENjfT_tk).
  - Confirmed live [PROBE]: `GET https://api.todoist.com/rest/v2/tasks` and `https://api.todoist.com/sync/v9/sync` both return **HTTP 410** with the body "This endpoint is deprecated… rely on the new API endpoints, available under /api/v1/ prefixes."
  - `developer.todoist.com/rest/v2` and `/sync/v9` now redirect to the v1 docs.
- Other v1 changes that affect us ([OAS] *Migrating from v9*):
  - IDs are opaque non-numeric strings. Old numeric IDs are rejected.
  - Endpoints must be lowercase.
  - Errors are JSON: `{error, error_code, error_extra: {event_id, retry_after}, error_tag, http_code}`. `retry_after` "is not limited to 429 responses".
  - Task URLs have the form `https://app.todoist.com/app/task/<id>`.

## 2. Endpoints for the Tasks Panel

### List open Tasks: `GET /api/v1/tasks` ([OAS] `paths./api/v1/tasks.get`)

- The spec describes it as "Get all active tasks for the user. All provided parameters are used to narrow down the list of tasks." It returns open Tasks only.
- Query parameters: `project_id`, `section_id`, `parent_id`, `label`, `ids` (comma-separated), `cursor`, `limit`.
- Subtasks: `parent_id` only *narrows* to the children of one Task. A `project_id` query returns subtasks as flat rows with `parent_id` set. **Unverified:** that every nesting level comes back from the `project_id` query. The description implies it but does not say so.
- The response is `PaginatedList_ItemSyncView_`, shaped `{ results: Task[], next_cursor: string | null }`.
- Task fields that matter here (schema `ItemSyncView`):
  - `id`, `content`, `description`, `project_id`, `section_id`, `parent_id`.
  - `child_order` ("Position of the task among sibling tasks").
  - `order_key` ("Fractional-indexing order key: tasks sort by comparing keys lexicographically among siblings sharing the same project, section and parent task. May be `null` for tasks not yet migrated.").
  - `is_collapsed`, `checked`, `is_deleted`, `due` (object with `date`, `is_recurring`, `string`, `lang`, …, or `null`), `deadline`, `priority` (1–4), `labels`, `responsible_uid`, `updated_at`, `completed_count`.
- Alternative: `GET /api/v1/tasks/filter?query=#Dashboard` takes a Todoist filter string and paginates the same way.

### Pagination ([OAS] tag *Pagination*)

- Pagination is cursor-based. `limit` defaults to **50**, with a **max of 200**. A larger value gets a 400 `INVALID_ARGUMENT_VALUE`.
- Keep requesting until `next_cursor` is `null`.
- Cursors are user-specific and tied to the request parameters. The docs say "Don't store cursors long-term".
- The docs warn that concurrent edits during pagination "can cause items to appear twice or be skipped" and advise deduplicating by id.
- For one household project, `limit=200` should return everything in one request.

### Manual order is not documented as the response order

- The list endpoint does **not** document a sort order, so the server must sort.
- `order_key` is the newer canonical field. The bulk `item_reorder` command (which writes `child_order`) is deprecated: "Reorder tasks by setting the `order_key` property via `item_update` instead" ([OAS] *Sync › Tasks › Reorder*).
- Sections carry the same pair (`section_order` and `order_key`, "sort by comparing keys lexicographically within a project"; schema `SectionSyncView`), from `GET /api/v1/sections?project_id=…`.
- A faithful "manual order" sort:
  1. Tasks with no section first.
  2. Then sections in `order_key` order, falling back to `section_order`.
  3. Within each scope, siblings by `order_key`, falling back to `child_order` when `order_key` is `null`.
  4. Subtasks nested under their parent.
- **Unverified:** that `child_order` is still kept consistent with `order_key` after reorders in the apps. Prefer `order_key` and confirm with a spike against the real "Dashboard" project.
- **Unverified:** that the Todoist apps put unsectioned Tasks before sections. That matches the app UI as commonly seen, but it is not stated in the API docs.

### Complete a Task: `POST /api/v1/tasks/{task_id}/close` ([OAS] `paths./api/v1/tasks/{task_id}/close.post`)

- The spec says "The command performs in the same way as our official clients: Regular tasks are marked complete and moved to history, along with their subtasks. Tasks with recurring due dates will be scheduled to their next occurrence."
- Response: **`204` with no body**. Errors: 400, 401, 403, 404.
- The undo endpoint is `POST /api/v1/tasks/{task_id}/reopen`.
- Sync equivalent: the `item_close` command, which returns `sync_status: {"<uuid>": "ok"}` ([OAS] *Sync › Tasks › Close task*).

## 3. Closing a recurring Task

- Closing a recurring Task **does not complete it**. It stays open, and its `due` moves to the next occurrence ([OAS] REST `close` description above, and Sync `item_close`: "recurring tasks are scheduled to their next occurrence").
- The REST response is still an empty `204`, so it carries no new due date. To show the new date, re-read the Task with `GET /api/v1/tasks/{id}` or let the next poll pick it up.
- Each close increments `completed_count` "including recurring occurrences".
- By default, subtasks keep their state when the parent recurs. The explicit Sync command `item_update_date_complete` takes `reset_subtasks` ([OAS] *Sync › Tasks › Complete a recurring task*).
- **Consequence for the optimistic update:** removing a Task from the list on tap is wrong when `due.is_recurring` is true. The Task comes back on the next poll with a later date. The optimistic update should advance or mark the Task instead of removing it, or the Panel should refetch right after the mutation settles.

## 4. Auth

- Every request sends `Authorization: Bearer <token>`. You can get a **personal API token** from Settings › Integrations ([OAS] tag *Authorization*). A personal token is enough for a single-household server and needs no OAuth app.
- **A token sees what its user sees.** `GET /tasks` returns "all active tasks for **the user**". The Sync docs describe shared projects as projects shared with "collaborators" ([OAS] *Sync › Sharing*).
  - So the token's account must own or collaborate on the "Dashboard" project.
  - This matches the map's note that the connected account could not see "Dashboard": that account is not a collaborator.
  - **Unverified:** an explicit sentence of the form "a collaborator's token can read and close Tasks in a shared project". It follows from the user-scoped model and the collaborator `role` field (for example `READ_WRITE`), but is not stated in those words.
- A personal token has no scopes and grants full account access. The docs also say a personal token is treated like `data:read_write` for backups ([OAS] `/api/v1/backups`).
- **What OAuth changes:**
  - You must register an app in the App Management Console with redirect URLs.
  - Scopes become available: `data:read` and `data:read_write`.
  - Newly created apps get **expiring access tokens (`expires_in: 3600`) with a `refresh_token`** by default ([OAS] *Authorization › OAuth*).
  - That would add token-refresh state to the server. OAuth is required only for webhooks (see §6) or for acting on behalf of other users. None of that applies here.

## 5. Rate limits and incremental reads

- **Documented limits** ([OAS] tag *Request limits*):
  - For each user: **1000 partial (incremental) sync requests per 15 minutes** and **100 full sync requests per 15 minutes**.
  - Up to 100 commands per `/sync` request, counted as one request.
  - 1 MiB maximum POST body, 15 s processing timeout.
- **Rate limits for REST-style endpoints like `GET /api/v1/tasks`: Unverified.** The v1 docs state no number for them. Several v1 endpoints list `429 Rate limit exceeded` and `503 Rate limiter temporarily unavailable` responses. Error bodies include `error_extra.retry_after` in seconds, and an unauthenticated probe returned a `retry-after: 4` header [PROBE].
  - Treat any 429 as Stale and honour `retry_after`.
  - The old REST v2 docs' "1000 requests per 15 minutes per user" figure could not be re-checked, because those docs are gone.
- **Polling budget:** one Panel poll is one `GET /tasks?project_id=…&limit=200`, plus `GET /sections?project_id=…` if sections are shown.
  - At a 60 s interval that is 15–30 requests per 15 min. At 30 s it is 30–60. Either is far below any limit above.
  - The server's TTL cache (ADR-0002) also collapses multiple Kiosk clients into one upstream call.
- **No ETag / `If-None-Match`.** The spec never mentions them [OAS], and there is no `ETag` header on the probe responses [PROBE].
- **Incremental reads exist only through `/sync`** ([OAS] *Sync › Overview › Incremental sync*):
  - Send `sync_token='*'` first for a full sync, then pass back the returned `sync_token` to get only changed resources.
  - You can limit what comes back with `resource_types` (for example `["items","sections"]`).
  - `/sync` is POST-only in v1. Its objects keep the legacy names (`items`, `notes`).
  - **Unverified:** whether `/sync` can be scoped to a single project. It returns the whole account, so the server would filter by `project_id` itself.
- For one small project, plain polling of `GET /tasks` is simpler than holding a `sync_token`. `/sync` would only pay off with many projects or a tight interval.

## 6. Webhooks

- They need a public HTTPS URL. The docs say "Todoist only allows webhook urls that have HTTPS enabled and no ports specified in the url" ([OAS] tag *Webhooks*). Todoist's servers POST to that URL, so it must be reachable from the internet.
- They also need an OAuth app. Webhooks are "configured at the App Management Console", fire only for users who completed that app's OAuth flow, and "don't fire by default for the user that has created the Todoist app".
- Todoist itself says to treat webhooks as hints: deliveries "could arrive delayed, out of order, or … fail to arrive at all; webhooks should be used only as notifications and not as primary Todoist data sources". Failed deliveries are retried after 15 min, at most 3 times.
- **Conclusion:** a LAN-only k3s host (ADR-0001) cannot receive them without a public tunnel and an OAuth app. **Polling is the only option**, and that matches ADR-0002.

## 7. Official JS/TS SDK

- **`@doist/todoist-api-typescript` is deprecated.** npm says: "Package renamed to @doist/todoist-sdk" (final version 7.10.0) [NPM].
- **`@doist/todoist-sdk` is also deprecated.** npm says: "Moved to @todoist/sdk" (final version 17.0.1) [NPM].
- **The current package is `@todoist/sdk`**, latest **24.1.4** published 2026-11-25. It is MIT-licensed and comes from repo `todoist/todoist-sdk-typescript`, which is not archived and was last pushed 2026-11-30 [NPM][SDK]. The docs' introduction links to it as the official TypeScript SDK [OAS].
  - **It targets API v1.** `src/consts/endpoints.ts`: "The API version is not configurable … `API_VERSION = 'v1'`", base `https://api.todoist.com/api/v1/` [SDK].
  - **It runs in Node.** It is an ESM-only package (`"type": "module"`, a single ESM export) that depends on `undici`.
  - **Node version:** npm `engines` says **`node >=24`** [NPM], while the README says "Requires Node 20.18.1+" [SDK]. Our Dockerfile uses `node:26-slim`, which satisfies both.
  - Relevant methods [SDK `src/clients/task-client.ts`]:
    - `getTasks({ projectId, sectionId, parentId, label, ids, cursor, limit })` returns `{ results, nextCursor }`. Paging is still the caller's job.
    - `closeTask(id)` returns `Promise<boolean>`, true on success. It returns no Task, which matches the 204.
    - `reopenTask(id)`.
  - Its built-in retry (`fetch-with-retry.ts`) retries only **network errors**, 3 times with 0 ms then 500 ms delays. It does **not** back off on 429.
- **Trade-off:** we need two calls (list and close). A plain `fetch` against two documented endpoints avoids a fast-moving dependency (24 major versions, renamed twice in about a year). The SDK adds typed objects and zod validation. Either works server-side. The package history is the risk to weigh.

---

## Open questions for a spike (all Unverified)

1. Does `GET /api/v1/tasks?project_id=<Dashboard>` return subtasks at every depth, and does its natural order already match the app's manual order?
2. Is `order_key` populated for the Dashboard project's Tasks and sections, or `null` (meaning "not yet migrated")?
3. What are the actual numeric rate limits on non-sync v1 endpoints?
4. Can the token account's collaborator role close Tasks it does not own in the shared project? It is expected to with `READ_WRITE`.
