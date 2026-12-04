# 0031 — Live screens: a waiting payload request woken by Postgres NOTIFY

Status: accepted (2026-12-04;
[#789](https://github.com/netrics-so/netrics/issues/789), milestone 13.2).

Extends ADR 0007 (device read model), ADR 0011 (device credentials) and
ADR 0015 section 7 (payload versions and ETags).

## Context

A paired screen (the Apple TV, iPad and iPhone app, the browser kiosk)
polls `GET /v1/device/dashboard` every `refreshAfterSec` (60 s) with
`If-None-Match`, and the API keeps a computed payload for up to 30 s
(`payload-cache.ts`). A Studio save, a reassignment or a finished sync
therefore reaches the screen after up to a minute and a half. The owner
wants a change on the screen within a few seconds.

Constraints:

- Released TV builds must keep working, unchanged.
- The API runs as several replicas behind proxies: Caddy for self-hosters,
  the hosted service's platform proxy, and the web app's same-origin `/v1`
  proxy for the browser kiosk. Idle connections are cut after about 30 to
  60 s on some of them.
- A screen must never hold a database pool connection while nothing
  happens; the pool is sized for requests (postgres.js default 10).
- Tenant isolation stays as it is: every payload is built in the device's
  workspace transaction (RLS and explicit `workspace_id` predicates), with
  the device's own credentials.
- Changes come from every process: the API (Studio, devices, settings),
  the worker (syncs, dataset generations) and migrations.

## Decision

**A long poll on the existing endpoint.** The device adds `?wait=<seconds>`
to its usual conditional request. When the `If-None-Match` names the
current version, the API holds the request for up to `wait` seconds (at
most 25, `DEVICE_DASHBOARD_MAX_WAIT_SECONDS`), rebuilds the payload when its
workspace changes, and answers 200 as soon as the version differs, else
304 when the wait ends. The wait counts from the request's arrival, so a
slow build never stretches the answer past it, and a change with less
than a second of the wait left ends the hold with 304 instead of a
rebuild (the next request, at once, builds it); a rebuild that runs past
the wait is left to the next request too, and the held one answers 304 in
time. Each device holds one wait per API process: a request about to wait
ends the one before, by the order requests arrived in (an older request
never ends a newer one, and one that does not wait ends none), so stale
requests of one device never each rebuild on every change; an ended
request answers at once, also during a rebuild, and without
`netrics-wait`, so two clients of one device fall back to plain polling
instead of evicting each other. A request whose ETag is not
current is answered at once, as before. The device asks again at once (at
most every 2 s). A client that goes away (watched from the request's
start) ends its wait; the web app's `/v1` proxy passes the browser's
cancellation on to the API, and the kiosk ends its requests when it stops
or unpairs.

**Opt-in, confirmed by a header.** A granted wait is confirmed by the
response header `netrics-wait: <seconds>`. Without it (a server before
this change ignores the unknown parameter; a server whose change feed is
down grants none) the device keeps polling every `refreshAfterSec`. A
request without `wait`, or with `wait=0`, behaves exactly as before: old
builds see no difference. No new endpoint, no `DEVICE_API_VERSION` bump,
no payload schema change.

**The wait never exceeds one refresh.** The device asks for at most
`refreshAfterSec`, so the screens' offline rule (no confirmed answer for
two refreshes, #739) keeps its meaning, and at most 25 s, below the idle
timeouts of common proxies. The device's request timeout grows by the
wait.

**A proxy that cuts sooner does not make screens look offline.** When a
request that asked for a wait fails the way a proxy ends an idle one (a
timeout, a dropped connection, 502 or 504), the device asks again at once
without the wait. That holds from the first request on: with a cached
current ETag the server holds it before any answer said the screen is
live. If the plain request works the device polls plainly for 10 minutes
before it asks for live updates again; if it fails too, the API is away:
the screen is offline as before, and requests go without a wait until one
is answered.

**One dashboard request at a time (apps).** Pull to refresh (iPhone, iPad)
and the return to the foreground end a held request under way, and the
same step asks again at once without a wait, then sends its heartbeat; a
refresh asked while the step refreshes its token or reads the server info
is answered by that step, without a wait. So is a return to the foreground
during that refresh or check, and the retry after a 401 goes through the
same dispatch, so a refresh or a return can end its wait as well. Ending
the run loop ends a held request with it, without a retry. The kiosk ends
only its dashboard requests on stop and unpair, never the token refresh the
unpair's revocation needs. Its token rotation is not tied to the loops: a
rotation under way completes and stores its new pair before it resolves,
as long as storage still holds the pair it rotated, also after the client
was stopped (component teardown), and unpair waits for it and revokes with
the newest pair. A storage that refuses the new pair while still holding
the old one, or cannot be read at that moment, leaves the new pair in
memory; a full storage first gives up the cached payload to make room. A
later rotation stores its pair over the last one of the pairing that was
stored, so a reload finds a working pair. Unpair revokes nothing of an
unrelated pairing it finds in storage meanwhile, and leaves that pairing
there; it forgets only its own, checked when it removes it. A
pairing the browser refused to store lives in memory, and so do its
rotated pairs. A pairing found in storage that replaced the one rotated is
adopted, never wiped. A kiosk that remounts joins the rotation under way.

**Repeated rotations are safe on the server** (#992, ADR 0011 amended).
Two tabs, or a closing tab and the next one, may still present the same
refresh token. Within the 5-minute retry window the server answers the
repeat with a sibling pair and keeps the earlier one valid, so whichever
pair the shared storage keeps works; the first sibling rotated ends the
others. The compare-and-set on storage is a read and a write, not atomic
across tabs, so the stored pair and the one in memory can be two siblings.
A pair in storage that this client did not put there is therefore used only
once the server confirms it: a fresh one is adopted when its access token
is accepted (`GET /v1/device/me`), a due one is rotated in place of the
pair in memory, and one the server refuses (a sibling that a rotation
ended) is never adopted; the client's own new pair is stored over it.
Only a definitive answer (200 or 401) leads to an adoption or a rotation:
when the server cannot tell (offline, a timeout, 429, 5xx) before a
rotation, nothing is rotated, the screen keeps its pair and cached payload
and asks again after a backoff; after a rotation, the new pair goes on in
memory. A client that rotated the
stored pair goes on with that line, so it never presents it again, also
when storage refuses the new pair.

**One kiosk tab per browser** (owner decision 2026-12-04). A second
`/kiosk` tab of the same browser does not run: it says that the screen is
already open in another tab and offers "Use this tab", after which the
other tab says the same and stops. Only the tab that owns the kiosk runs
loops, token rotations and dashboard requests, so tabs do not poll and
rotate side by side. Ownership is a record in localStorage
that the owner renews every 2 s; other tabs hear of a takeover through the
`storage` event and a BroadcastChannel, a record not renewed for 10 s (a
frozen tab) may be claimed, a tab that stops removes its record (also one
not yet confirmed, so a React Strict Mode remount runs), and a claim is
confirmed after 300 ms so two tabs opened at once do not both run; both
are told the outcome. A full storage gives up the cached payload for the
record, so tabs do not all run (the payload is handed to the screen that
starts in that tab, so it still shows offline); "Use this tab" does nothing while another
tab's record can be read but not replaced. This works on plain HTTP origins too, where
Web Locks are not available, so no Web Lock is used.

A takeover runs the new tab at once and stops the old one (#992). A token
rotation the old tab had under way still completes and stores its pair if
storage holds the pair it rotated; the new tab may present the same token
meanwhile, which the server's sibling rule makes safe. The handoff of
#990, in which the new tab waited for the old one's rotation or 17 s, is
gone.

**Postgres LISTEN/NOTIFY as the change feed.** Migration 0100 adds
`AFTER` row triggers that `pg_notify('netrics_screens', workspace_id)` on
what a payload is built from:

- dashboards, their slides, widgets, layouts and tiles (every Studio save),
  themes, images, goals, projects, connections;
- the data definitions widgets read through: data models and their
  releases, preparations and their versions, the workspace's data policy,
  custom API definitions and their versions;
- devices, only when their assignment, settings, scope, name or revocation
  change (never the heartbeat and last-seen columns every poll writes);
- the workspace row (time zone, currency, screen language, deletion);
- data: a sync's end on `connection_state` (last success, auth state and
  reason, failures, poll interval, read history; not the scheduler's
  planning columns), a stream's covered day and next expected time in
  `connection_freshness` (not each check's time), new dataset generations,
  a review hidden or shown;
- what a sync writes after it recorded its success: resource names (tile
  labels; not each discovery's time) and a custom API's item image
  mappings (not each sighting);
- a backfill job of a connection queued, or leaving the active states
  (a source shows "backfilling"), not the worker's claims and retries.

Bulk data tables (observations, records, pages) carry no trigger: a sync
writes them and then records its end. Tables the payload build writes
itself (query snapshots, prepared generations) carry none either, so a
build never wakes its own waiters. NOTIFY is delivered on commit to every
listener, whatever process wrote, and identical notifications of one
transaction are folded into one. Installation-level tables (metric
definitions, connectors, exchange rates) name no workspace; their changes
arrive with the next request after the memo expires, as with plain polls.

**One LISTEN connection per API process**, outside the request pool
(`screen-changes.ts`), reconnected with backoff. Each replica listens, so
each learns of every change. A waiting request holds no pool connection:
it waits on an in-process promise and takes a pool connection only to
build the payload, as any poll does. Changes of one workspace within 200
ms wake its waiters once.

**A notification is a hint.** It carries only a workspace id. The woken
request rebuilds the payload in the device's workspace transaction under
its own credentials and answers only when the version changed; a revoked
device gets 401. A lost notification (the connection dropped) costs a late
answer, never a wrong one: on every reconnect everything counts as
changed, and while the listener is down no wait is granted. A forged
notification can only cause a rebuild.

**The memos follow changes.** Each workspace's change count is part of the
payload memo's key and of the device item image memo's key, so a notified
change is never answered from a payload, or an image permission, computed
before it; with several screens on one dashboard the memo still computes
it once per change. The count is read before the build's transaction
takes its snapshot and is used both for the key and for the wait that
follows: a change committed during the build then answers the wait at
once instead of being keyed as seen.

**Screens say so.** While waits are granted, the header shows "live
updates" ("Live-Aktualisierung") where it counted down to the next poll.

## Alternatives

- **Server-sent events or WebSockets:** a second transport on every client,
  proxy configuration for self-hosters (Caddy buffering, idle timeouts),
  and a stream the old builds cannot use. The long poll needs none of it
  and reuses the endpoint, ETags and credentials.
- **A cheap "changed since version X" endpoint** next to the payload: two
  requests per change instead of one, and a second contract to keep.
- **In-process events** (an emitter fired by the API's own writes): misses
  the worker's syncs and every other replica.
- **App-level `pg_notify` calls** at each write: easy to miss a write
  path, and any future one; triggers cover every writer, including old API
  versions during a rollout.
- **Polling the database for a change counter:** a query per waiting
  screen per second, the cost the feature should not add.

## Consequences

- Each API process holds one more database connection (the listener).
  Self-hosters with a tight `max_connections` count one per API replica.
- Screens send a request about every 25 s instead of every 60 s. Each
  starts with a build, usually from the memo, and most are held and end in 304. The device request limit (#829) allows this by far.
- Shutting down ends waiting requests at once (304), so a deploy is not
  held up by them.
- New tables a payload reads need a trigger in a migration. Without one,
  their changes still arrive, as with plain polls: with the workspace's
  next notified change, or with the next request after the memo expired
  (within about a minute).
