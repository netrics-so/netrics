# Custom API connector

Reads a JSON HTTP API that netrics has no bundled connector for, from a
**custom API definition** a workspace member writes: environments (named
base URLs), the login method, connection variables, and one stream per
request pattern, each with pagination, record selection, typed fields and an
optional time window. Every stream becomes a typed source dataset (dataset
contract v1, [ADR 0026](../decisions/0026-dataset-contract-v1.md)) like the
datasets of bundled connectors. Design: [ADR 0027](../decisions/0027-custom-api-connector.md).

> Status: milestone 13. Definitions, their versions and connections with
> every login method (none, API key, bearer token, HTTP basic, OAuth client
> credentials and OAuth authorization code) work through the API and the
> builder, and the images of image streams are copied after each sync. The
> latest items widget follows.

## Builder

Sources → Custom API → **Build** opens a guided editor in six steps:
Basics (name, environments, project), Login, Request (path, query, headers,
connection values, `{{…}}` values inserted from a menu), Response (the
redacted answer as a tree: click the list that holds the records, tick the
fields, check the suggested types, see the mapped rows), Paging and time
window (tested with up to five pages), Schedule and review. **Save and
connect** saves the definition and turns the builder's draft into its first
connection. The draft is created when the Login step is first opened, and
its id stays in the address (`?draft=`), so a reload keeps the test login.
Secrets are sent once; the builder only ever shows that one is saved. A
change of the base URL's host, the environment or the login method says
that the saved login is deleted, and the Login step asks for it again.
**Connect existing** (or `/custom-apis`) connects a saved definition again,
with its own environment, values and credentials.

**Save draft** keeps unfinished work of a new custom API on the server,
from any step, with only a name: the list marks it **Draft**, and opening
it continues on the step it was saved on with every step's input
(`/custom-apis/new?resume=<id>`). A draft has no version, so nothing can
connect to it, no picker offers it and no sync runs for it; it counts
against the definition limit and is deleted, not archived. It never keeps
a secret: the login and secret values are entered again when it is
continued. A draft is refused (`400 custom_api_definition_draft_secret`,
each issue at its field) when it holds a secret variable's value, a login
header (`Authorization`, `Proxy-Authorization`, `Cookie`) among the
request's headers or the login method's own, or an address with a user
name or password, also one typed without `https://`. A draft's login that
leaves settings out (a hand-written OAuth login without scopes) opens with
the defaults the Login step starts with; one it cannot read is reported as
unreadable and never saved over. **Save and connect** finishes it with the full validation and
makes it version 1. API: `POST …/custom-api/definitions/drafts`,
`GET`/`PUT`/`DELETE …/definitions/:id/draft`, `POST
…/definitions/:id/draft/finish` (`connections:create`; reading
`connections:view`); the list shows drafts with `?includeDrafts=true`
(`status: "draft"`, `currentVersion: 0`).

## Definitions and connections

A definition holds no secrets. Every change saves a new version; a
connection pins one version and one of the definition's environments, and
holds:

- the values of the definition's connection variables (`variables`), stored
  as the connection's configuration;
- the values of its secret variables (`secretVariables`), which only the
  definition's auth headers may use;
- the credentials of its login method: `apiKey`, `token`, or `username` and
  `password`.

Secret variables and credentials are stored encrypted with the connection
and never returned. They are bound to the environment's host: changing a
connection's environment (`PATCH …/connections/:id` with
`customApiEnvironmentId`) needs every secret again: the login method's
credentials (unless it is none) and every secret variable
(`secretVariables`). Nothing stored moves to another environment's host.

Create a connection with
`POST /v1/workspaces/:workspaceId/custom-api/definitions/:definitionId/connections`
(`connections:create`). netrics checks the credentials with one request
before it stores anything, then queues the connection's backfill. The
generic connection routes refuse `custom-api` with
`custom_api_requires_definition`.

## Streams a connection syncs

Every stream of a definition is a dataset the connection may turn off: on
the connection's page, **Synced streams** lists the streams with a switch each
(at least one stays on). A sync then sends no request for a stream turned
off and goes on with the next one, also when a run that had begun is
resumed. Stored rows of a dataset turned off stay readable; preparations, models
and widgets that use it say it is not synced. Turning it on again reads
its history once more with a backfill. A new stream of a later definition version is on.
Images of an image stream turned off are not copied either, and the
credential check asks the first stream that is on (with every stream off it
sends nothing and says so). A run whose streams
change while it is under way starts over, so it never reports a stream it
did not read. Updating the connection to a new definition version keeps the
streams turned off that the version still has; a version all of whose
streams would be off is refused (`custom_api_update_every_stream_off`),
before a new login is checked: turn one on first. Turning streams off waits
for an update that is moving the connection's version and is checked
against the version it moved to.

## Drafts and test requests (builder)

The builder keeps the secrets it needs before a definition is saved on a
**draft connection** (`POST /v1/workspaces/:workspaceId/custom-api/drafts`,
`connections:create`): a custom-api connection with status `draft` that is
never synced, never listed and deleted 24 hours after it was last used. At
most 10 drafts are open per workspace.

- `PUT …/drafts/:draftId` stores the unsaved definition (one stream), the
  environment, the connection values and, optionally, the secrets. Answers
  name the stored secrets, never their values. Secrets are bound to the hosts
  they were entered for (the environment host with its port, and the token
  endpoints of OAuth): when the definition moves to another host or another
  login method, stored secrets are deleted and have to be entered again.
  Otherwise secrets sent later are merged into the stored ones (only the
  names sent change, `null` removes one), and secrets the definition no
  longer declares are forgotten. The set is checked when the draft is
  tested or promoted.
- `POST …/drafts/:draftId/test` runs the stream against the draft's secrets:
  at most 5 pages, 1,000 records and 60 seconds. The answer holds the first
  response as a tree (at most 256 KiB, 50 items per list, 200 keys per
  object, 2,000 characters per text, 32 levels), the lists that may hold the
  records, suggested fields from the first 100 records, up to 100 mapped
  rows (512 KiB together) and a log per page. The whole answer stays within
  1 MiB; `truncated` says when anything was cut. Only the first page's body
  is kept while the test runs. Every secret value (raw, URL-encoded in
  either case, form-encoded or JSON-escaped) reads `[redacted]` in all of
  it, and values are redacted before they are shortened.
  Nothing from the test is stored. At most 30 test requests run per
  workspace and minute (`429 custom_api_test_rate_limited` with
  `Retry-After`); a definition whose host changed after the secrets were
  entered answers `409 custom_api_credentials_host_changed` without any
  request.
- `POST …/drafts/:draftId/promote` turns the draft into a connection of a
  saved definition version, keeping its secrets when that version sends them
  to the same hosts. An OAuth draft keeps its grant; an authorization-code
  draft must have signed in first (`400 custom_api_secret_missing`).

Known limits of the test preview: it hides a request body the API echoes
back, within limits. An API that echoes the sent body as text has it read
`[redacted]` when the body is at least four characters long, and one that
echoes it as JSON has the matching object or array replaced, keys in any
order. Only a whole non-empty JSON object or array is matched as JSON: a
scalar body (such as `12345`) echoed as a value, or part of a body (for
example only the GraphQL `variables`), shows as it is. Credentials are
redacted from the preview either way.

## Versions, updates, export and import

- **History.** `GET …/definitions/:id/versions?before=` lists versions
  newest first, 20 per page, with author, time and `sameAs`: an earlier
  version with the same content, compared at today's schema version (a
  version stored at an older schema version is upgraded first, as a
  restore compares it). Only the 100 versions before the page's oldest
  entry are compared, so `null` does not prove the content is new: an
  identical version further back is not named. `GET …/versions/:version`
  reads one. Viewers may read both.
- **Restore.** `POST …/versions/:version/restore { baseVersion }` saves the
  old document as a new version (versions are immutable), through the same
  save path: validation, dataset versions, limits, the stale check (409
  `custom_api_definition_stale`). Restoring the current content answers 409
  `custom_api_version_unchanged`; a stored version that today's rules
  reject answers its issues. Connections keep their version.
- **Stored versions stay readable.** A version that a later, stricter rule
  rejects (for example a reserved secret variable name) still reads in the
  definition, history and export (`readStoredCustomApiDefinition`: upgrade,
  then the shape without cross-field rules); saving, restoring and
  importing it answer the issues.
- **Connection updates.** A connection pins a version; a newer one is
  offered (`connection.customApi.updateAvailable`), never applied by
  itself. `GET /connections/:id/custom-api-update` answers the plan: the
  changes per stream, the blockers (an environment that is gone, a new
  connection value) and whether the login carries over. `POST` applies it
  with `basis` (the pinned version id) and `toVersionId`; a stale basis
  answers 409 `custom_api_update_stale` with the fresh plan, an unresolved
  blocker 400 `custom_api_update_blocked`. Data of removed streams and
  fields stays. The refresh interval changes only when the definition's
  changed.
  `GET …/custom-api/definitions/:definitionId/connections` lists a
  definition's connections as the connection list shows each (state
  included: health, setup pending, last success, rate limit), with the
  pinned version and environment and `updateAvailable` (#1161).
- **The login and other hosts.** Secrets and tokens are bound to the hosts
  they were entered for. An update to a version that sends them to other
  hosts (environment host with port, token or revoke host), or that uses
  another login method, drops them: an OAuth grant is deleted and its
  refresh token revoked at the hosts it came from (best effort), the
  connection is `auth_failed` with `customApi.loginMissing`. The apply may
  carry the new login for the methods without OAuth (`secrets`); custom
  OAuth enters the client again on the connection page (PATCH
  `credentials: { clientId, clientSecret }`), then signs in. Same hosts and
  method: everything carries over.
- **Export.** `GET …/definitions/:id/export?version=` downloads
  `{ format: "netrics.custom-api-definition", schemaVersion, exportedAt,
definition }` as `<name>.netrics-api.json` (`cache-control: no-store`):
  the document only, no login, connection value, connection or workspace
  id.
- **Import.** `POST …/definitions/import { file, name?, projectId }`
  (at most 512 KiB, `connections:create`) runs the save's upgrade and
  validation (strict: unknown keys such as `credentials` are refused) and
  creates a new definition at version 1; a name in use gets " (2)",
  " (3)"…. `custom_api_import_invalid` lists up to 20 issues without
  values (key names from the file cut to 64 characters and escaped);
  `custom_api_import_newer` refuses files of a newer schema.
- **`__proto__` keys.** A request body (save, import, draft, test) with a
  `__proto__` key anywhere is refused by the HTTP layer before validation,
  with a plain `400 { "error": "invalid_request" }`. A document that
  reaches validation another way gets the issue `Reserved key` at that
  key's path; the key is never dropped silently or stored.

## OAuth

Custom APIs use the user's own OAuth app: netrics cannot register apps for
APIs it does not know. Register one at your provider with the redirect URI
from `GET /v1/workspaces/:workspaceId/custom-api/oauth`
(`<WEB_ORIGIN>/oauth/custom/callback`). The client ID and secret are stored
in the connection's (or draft's) encrypted credentials, never returned, and
sent only to the definition's token and revoke URLs, in the form body or as
HTTP basic (`clientAuth`). Details: ADR 0027, section 6.

- **Client credentials**: creating a connection requests a token first; a
  refused client ID or secret is refused and nothing is stored. Tokens are
  requested again when they expire; when the token endpoint refuses the
  client later, the connection needs new credentials (`auth_failed`): send
  them with `PATCH /connections/:id` `{ credentials: { clientId,
clientSecret } }`.
- **Authorization code**: creating a connection stores the client and waits
  for the sign-in (setup pending, not synced). Start it with
  `POST /v1/workspaces/:workspaceId/oauth/authorizations`
  `{ connectorId: "custom-api", connectionId }` (a draft's id works too);
  the browser returns to the connection, or for a draft to the builder with
  `?draft=<id>`. PKCE (S256) is on unless the definition turns it off. The
  first sign-in starts the connection's backfill; later ones renew the
  grant. Access tokens are refreshed with the stored refresh token; a
  refused refresh asks for a new sign-in.
- **Changing the client** of an authorization-code connection: a new
  secret for the same client ID keeps the sign-in; a new client ID asks for
  a new sign-in (the old grant is revoked).
- **Hosts**: the client and tokens are only sent to the hosts they were
  entered for. When the definition's API, token or revoke host changes,
  enter the client again.
- **Deleting** a connection or draft revokes the refresh token at the
  definition's revoke URL (best effort). Without a revoke URL the answer
  points at the provider so you can remove access there. Expired drafts are
  revoked before they are deleted.

## What is supported

- **Login**: none; API key in a header or query parameter; bearer token
  (header name and prefix configurable, default `Authorization: Bearer`);
  HTTP basic; OAuth client credentials and authorization code (see OAuth).
  A `401` or `403` marks the connection "needs attention" with a
  message that says what to do. A `429` with `Retry-After` waits until then; a
  `429` without it is retried with the usual backoff.
- **Pagination**: none; page number; offset and limit; cursor from a body
  path; next URL from a body path or the `Link` header. A next URL must stay
  on the API host. A stream ends on an empty page, a page shorter than the
  page size, a missing or repeated cursor, a missing next URL, or a next
  URL back to a page it has already read (compared without secrets and with
  sorted parameters).
- **Records**: a dotted path (`data`, `meta.items`, `items[0].rows`) to a
  list or a single object.
- **Fields**: every dataset type. A value that does not fit its field's type
  becomes empty in a nullable field and skips the record otherwise; the run
  goes on, and its log counts skipped records and emptied values per field.
- **Windows**: date or timestamp windows with a step, a lookback for
  incremental runs and a backfill depth, in the definition's time zone.
- **Methods**: GET, and POST with a fixed JSON body (definition schema
  version 2, see below).

## POST and GraphQL (ADR 0030)

A stream may send `method: "POST"` with a `body` (schema version 2;
version 1 definitions upgrade by their version number alone, and an absent
method is GET). The body is sent as `application/json; charset=utf-8`:

- **`{ "kind": "graphql", "query", "variables" }`**: the query must parse
  as exactly one `query` operation: a mutation, a subscription, a second
  operation or a fragment definition is refused. The query is sent as
  written; placeholders go into `variables` (a JSON object). The stream may
  not set the URL parameters `query`, `operationName`, `variables` or
  `extensions` (nor may its login or pagination), and every request is
  checked for them before it leaves. A response with a non-empty `errors`
  array fails the run with `graphql_errors`, naming the stream, the HTTP
  status and the number of errors, never the errors' text.
- **`{ "kind": "json", "value", "readOnlyConfirmed": true }`**: any JSON
  value. netrics cannot verify that such a request only reads data: the
  definition's author confirms it, the version stores the confirmation,
  and the connection page shows the method and body to everyone who can
  see the connection. A builder test of an unsaved JSON-body request is
  refused (`400 custom_api_read_only_unconfirmed`) until it carries the
  `readOnlyConfirmation` the refusal names for exactly that request; any
  change to the base URL, path, query, headers, body, pagination, login
  configuration, a connection value it uses or the test window needs a
  new one. An import never takes over a file's confirmations: a file with
  JSON bodies is refused (`custom_api_import_read_only_unconfirmed`)
  unless the importer confirms (`readOnlyConfirmed: true`).

String leaves of a body take the same placeholders as query parameters
(connection values, window dates), never secrets or page values. Page
values reach the body through body paths that name an existing value of
the template: `cursor` pagination with `bodyPath` (GraphQL: under
`variables`, e.g. `variables.after`) and `firstPage` `"null"` (default:
the first request sends `null`) or `"omit"` (leave the property out), and
`offset` pagination with `offsetBodyPath` and `limitBodyPath`. A cursor
keeps the JSON type the response gave it. A POST stream stays on its
endpoint: no next URL pagination, no page values in its path, and a
redirect (3xx) fails the run. A body is at most 64 KiB as a template and
128 KiB once its values are filled in. A GraphQL error envelope on a non-2xx
status (other than 401, 403, 3xx and 429) fails with `graphql_errors` too.

In the builder (#869), the Request step chooses the method and, for POST,
a JSON body or a GraphQL query with its variables. The GraphQL check (one
`query` operation, no placeholders in the query) shows as the query is
typed; it is the SDK's check the server runs, not a copy. The Paging step
puts each page value in a URL parameter or a value of the body, never
both, and offers no next-link paging for POST. A JSON-body request is
confirmed twice, each time for the exact request shown: before a test
sends it (a pending question goes away as soon as the request or the test
environment changes, and is asked again), and at **Save** for every
JSON-body stream of the version. Both show the page values the paging
sets, in the URL and in the body, with what the first request sends and
how later requests change them. The saved confirmation covers every
environment's base URL, the login settings, the connection values the
request uses (for a new definition, also the non-secret values its first
connection takes), and the stream's method, path, query, headers, body,
pagination and window; any change to one of these, in any stream, clears
it, and changing the setting back does not restore it. Edits made while a
test runs are kept when its result arrives.

## Bounds

Each request may answer at most 10 MiB (50 MiB once decompressed) within
30 seconds. A run reads at most 200 pages and 100,000 records in at most
30 minutes; a run that reaches one of these ends as incomplete (error class
`budget`): what earlier pages stored stays, and the next run (a new time
window) reads every stream again from the first one. JSON nested deeper than 64 levels is refused.

Requests go out only through the egress guard: https only, public addresses
only, redirects only to the same host and only for GET (with credentials never sent to
another host), and the DNS answer checked once is the one connected to.
Next page links are stored in the run's position without the API key and
any other secret; netrics adds the key again when it requests them.

## Images

A string field with the role `image` holds an image URL. After every
succeeded sync of a stream with an image field, netrics copies the images of
the stream's newest items (by its reporting field; `images.newestItems`,
default 12, at most 50) into the workspace:

- Only from the definition's `images.hosts` (exact hosts or `*.example.com`),
  or, without an `images` block, from the environment host. Only https.
- Through the egress guard, at most 2 MiB and 15 seconds per image, with
  redirects only to the same host. The connection's credentials are sent
  only when the image host is the environment host; other hosts get a plain
  request.
- PNG, JPEG or WebP by their bytes (the Content-Type is ignored), at most
  4096 px per side, metadata stripped without re-encoding.
- Stored per workspace and SHA-256 of the exact URL. A URL already stored is
  not downloaded again, and an image whose bytes are already stored (an
  expiring signed URL) is reused.
- Their own quota per workspace (default 500 images, 200 MiB), apart from
  uploaded images.
- Images that no stream lists among its newest items for 7 days are deleted.
  Only a succeeded sync counts as listing them: when a connection does not
  sync successfully for more than 7 days (paused, or failing), its images
  are deleted too, and its next succeeded sync downloads them again.

A failed or skipped image never fails the sync. The connection page shows
per image stream how many images are stored and how many were skipped, and
why.

### Latest items widget

A dashboard shows the images in a **latest items** widget. It binds to a
published model with an image dimension (a string field with the role
`image`) and a date or time dimension, and shows the newest records (up to 50) as a grid or one at a time, each with its title, an optional subtitle and
its time. Dashboard filters, slide scopes and screen scopes apply as on
measure widgets. Each item's image is looked up by the SHA-256 of its URL
among the stored images; an item outside the stored newest items, or whose
image was skipped, shows a placeholder. Screens load the images only from
netrics, never from the source URL, which no client receives.

Screens get the widget when they ask for it (`?features=items` on
`GET /v1/device/dashboard`); older netrics TV apps and kiosks get a text that
asks to update in its place, and none of its images. A screen may fetch an
item image only while its own current dashboard shows it.

## Instance settings

| Setting                                  | Default | Meaning                                                                |
| ---------------------------------------- | ------- | ---------------------------------------------------------------------- |
| `NETRICS_CUSTOM_API_MAX_DEFINITIONS`     | 50      | definitions per workspace, drafts included (archived ones don't count) |
| `NETRICS_CUSTOM_API_MAX_STREAMS`         | 20      | streams per definition (never above 20)                                |
| `NETRICS_CUSTOM_API_MAX_CONNECTIONS`     | 100     | custom API connections per workspace                                   |
| `NETRICS_CUSTOM_API_MIN_REFRESH_MINUTES` | 15      | the shortest refresh interval (api, worker, migrate)                   |
| `NETRICS_CUSTOM_API_IMAGE_QUOTA_COUNT`   | 500     | item images per workspace (worker)                                     |
| `NETRICS_CUSTOM_API_IMAGE_QUOTA_MIB`     | 200     | MiB of item images per workspace (worker)                              |

Self-hosted only: `NETRICS_CUSTOM_API_PRIVATE_HOSTS` lets custom APIs reach
named hosts or address ranges on your own network (never metadata
addresses). It is off by default and never set on the hosted service; only
the custom API connector receives it, bundled connectors never do. A
service on your own network with a certificate from a private certificate
authority also needs that authority trusted: `NODE_EXTRA_CA_CERTS` on the api
and the worker. See
[deploy/compose/README.md](../../deploy/compose/README.md), "Custom APIs on
your own network".
