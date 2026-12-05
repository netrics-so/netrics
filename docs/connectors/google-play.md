# Google Play connector

One Google authorization connects multiple Android apps. netrics retains typed
report rows and original provider columns for editable preparations and measures.
This connector supplies datasets, rather than legacy observation metrics.

## Connect and choose apps

1. Choose Google Play in Sources and sign in with the Google account that can
   read your Play Console reports. A self-hosted operator first configures the
   [Google OAuth client](../../deploy/compose/google-oauth.md).
2. Copy your private report bucket URI from the Play Console report downloads
   into Report URI. Both `gs://pubsite_prod_rev_…` and `gs://pubsite_prod_…`
   bucket names are accepted; a pasted path is ignored.
3. Choose the listing country (US by default), used for app names and
   artwork. Advanced settings include listing language, an optional earliest import date, and package names for apps not
   automatically discovered.
4. Choose **Check access and find apps**. This uses the stored authorization;
   it does not save settings or import reports. Partial financial/statistics
   permissions are shown explicitly.
5. Follow all current and future apps, or choose a searchable app list. Save
   settings and selection together to start the first import. Later changes
   use the same credentials. An empty selection stops new app data collection;
   it does not delete retained history or revoke the Google grant.

The connector receives only a short-lived access token. It asks for read-only
Cloud Storage and Play Developer Reporting access, plus the host's identity
scopes. Reporting API discovery supplies names; report package IDs and optional
manual package names cover apps missing from that listing. Private app names
are never cached across connections.

## Data and interpretation

| Dataset         | Retained data                                                                                                        | Suggested use                                                            |
| --------------- | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `install_rows`  | App/day/country, daily user and device installs, original columns                                                    | Sum the chosen install field over a reporting period                     |
| `earning_rows`  | Signed merchant amount/currency, transaction type/day, billing report month, original columns                        | Sum all signed merchant amounts by app and currency                      |
| `rating_rows`   | From Play Console rating overview reports: app/day, daily average rating, total average rating, original columns     | Latest total average rating per app (the rating Play Console shows)      |
| `store_ratings` | From the public Play Store listing: app/country/language/default form factor/day snapshot, score/count, availability | App names and artwork; the listing's own score where Google shows one    |
| `report_status` | App/report type/month, availability, checked time, object names, unmapped row count and invalid-report reason        | Distinguish missing, inaccessible and invalid reports from zero activity |

Provider reporting details are described in Google's
[downloadable report reference](https://support.google.com/googleplay/android-developer/answer/6135870?hl=en).
Installs come from country reports. Financial rows retain charges, fees, taxes,
refunds and adjustments, including additional adjustment archives. Their dates
are Pacific reporting dates; billing month is a separate replacement key.
Reports arrive after the activity they describe; earnings are monthly, not live.

The net amount is a report-derived merchant amount, not a bank payout or gross
sales. Currencies remain separate. Rows with no identifiable package remain in
an explicit account-level `__unmapped` partition when following all apps; they
are never distributed across apps. A chosen-app import reports the omitted
unmapped count. Blank install values remain null, not zero. Aggregates with
some missing inputs expose a partial status; an explicit preparation filter
can deliberately exclude those inputs.

**Ratings source: Play Console rating reports.** Play Console writes a monthly
rating report per app into the same bucket as the install reports
(`stats/ratings/ratings_<package>_<yyyyMM>_overview.csv`, UTF-16 with BOM,
columns `Date`, `Package Name`, `Daily Average Rating`, `Total Average Rating`).
Only the `overview` dimension is read; the per-country, device, version and
language files are not. `Total Average Rating` is the rating Play Console
displays, to four decimals (Play Console rounds it to three); `Daily Average Rating` is the
average of that day's new ratings. Play Console writes `0.0` on days without new
ratings and for an app without ratings: both are recorded as null, never as zero
stars. The report has **no rating count**, and none is derived or estimated, so
the rating count stays empty for Google Play. Reports lag a few days behind, and
monthly files exist from the month an app started reporting. Rows are keyed on
app and day; a month read again replaces that app's month. Rating report
availability is recorded in `report_status` with `report_type` `ratings`, like
installs and earnings (`not_published`, `permission_missing`, `invalid_report`
with its reason). Reading statistics reports needs the same Play Console
permission as install reports.

The store portfolio template (version 2) shows, per Google Play app, the latest
total average rating with its report day as "Checked at" (a date, so it reads
as the same Pacific report day in every viewer time zone), and an empty rating
count. When the latest rating report month that is not merely unpublished
could not be read or is no longer accessible, the last rating and its day stay,
with that reason ("Rating report could not be read", "No access to rating
reports"); a new month not published yet is the normal report lag and neither
changes "Available" nor hides a problem with the month before. Every other app
the connection reads shows why there is no rating: no ratings yet, no rating
report yet (a selected app synced before rating reports were read, then without
a day), no access, or an unreadable report. These are the apps with install or
rating report status, written for selected apps from their first sync; apps
discovered for the account but not selected never appear, and before a
connection's first sync the widget has no Google Play rows.

Play rating reports cover all countries, so their rating country is the value
`ALL`, shown as "All countries" / "Alle Länder" (version 2 gives the rating
country a display name, the same value in every language; App Store
storefronts keep their country codes). A dashboard whose rating-country filter
selects specific countries, such as `US`, therefore shows no Google Play
ratings until `ALL` is added to it.

Installs of version 1 are offered this change as a template update; nothing
changes before it is applied and its drafts are published. Applying registers
the rating report datasets for the install; if a sync registers them between
the review and the apply, the apply answers `store_update_stale` and the
update is reviewed again. Scores are never added or averaged across apps, days
or stores. Google's
[rating explanation](https://support.google.com/googleplay/android-developer/answer/138230?hl=en)
describes how the published rating differs from a lifetime average.

**Public Play Store listing: names and artwork.** The connector still reads the
listing's structured data, without authentication, for the configured
country/language and its default form factor, and keeps a daily snapshot in
`store_ratings`. It supplies app names and artwork. Its score and count are
recorded where Google shows them, but small apps often have none on the public
page, so the template no longer uses them. This is a best-effort public
presentation source, **not a documented API**: an incomplete listing is recorded
as such; a site change, blocking response or failed lookup records nothing, so a
snapshot collected earlier the same day is kept.

## Optional datasets

On the connection's page, **Synced data** can turn off `earning_rows` (the
earnings reports), `rating_rows` (the Play Console rating reports) and
`store_ratings` (the public store listing). A sync then neither lists nor
reads those report files, and does not ask the Play Store for the
listing, not even for the daily app icon refresh (which then uses only
artwork a sync read before, #1023); `report_status` names only the reports
it read. `install_rows`
and `report_status` are always read. The connection check does not probe
the earnings reports while they are off, and judges access by the install
reports alone; discovery lists install reports only. Stored rows of a dataset turned off stay readable; preparations, models
and widgets that use it say it is not synced. Turning it on again reads
its history once more with a backfill.

## Refresh, correction and retention

The default first import requests one year. An optional earliest date can
request older available reports; provider availability still applies. Syncs run
every six hours and revisit recent reporting windows and recently changed old
objects. Continuation cursors pin the import window and object generation;
changed content restarts the pending partition. An app/report-month replacement
publishes only after every page is committed. A missing, inaccessible or corrupt
report updates status and keeps previously published records.

Report headers are matched by name, ignoring case and repeated whitespace
(Play Console has delivered both `Package Name` and `Package name`); original
columns keep the delivered names. An `invalid_report` status carries a short
`reason` code, such as `missing_columns:Package Name`, `scope_mismatch`,
`encoding`, `malformed_csv`, `invalid_value`, `duplicate_days`, `archive` or
`too_large`, and
never row values. When a connector update can read reports an earlier version
refused, or reads a new kind of report, the next scheduled sync reads the
whole import window again once, as a backfill does, so those months are not
left invalid or missing. Reading rating reports was such an update: existing
connections import a year of ratings on their next sync.

The connector declares its rows as kept until deleted. Earnings original
columns may contain order identifiers and postal data, so that JSON field is
classified personal, and a new connection therefore keeps earnings rows for 90
days unless the person chooses a longer period or "until deleted" in the setup
or the connection's "Data retention" settings; the other datasets start at
until deleted. Connections created before per-connection retention keep until
deleted. Workspace or installation retention still caps every choice (see
[retention per connection](../data-processing.md#retention-per-connection)).
Losing Google authorization pauses future ingestion; it does not remove
workspace history.

## When numbers arrive

Play Console writes its reports into the bucket some days after the
activity, without a fixed time. Widgets show which day (or month) the
numbers go up to ([ADR 0025](../decisions/0025-data-freshness.md)); since
Google names no publication time, netrics shows no "next" time for Google
Play, and the connection syncs every 6 hours.

| Data          | Up to                                                              |
| ------------- | ------------------------------------------------------------------ |
| Installs      | Per app: the newest day in that app's install reports a sync read  |
| Ratings       | Per app: the newest day in that app's rating overview reports      |
| Earnings      | The last complete calendar month whose earnings report a sync read |
| Store listing | No day: when netrics last read every app's public listing          |

- Days and months are **Pacific Time**, as in Play Console, and are shown as
  Google names them.
- Install and rating reports usually lag a few days. An app whose report
  could not be read, or that has none yet, shows no day for it.
- Earnings are monthly: a month counts once it has ended in Pacific Time
  and its earnings report could be read. A file for a running month does
  not count.
- The store listing counts as checked only when the listing of every app
  could be read in that sync.
- An account with more than about 1,000 apps gets one "up to" day per kind
  of report instead of one per app: the oldest of its apps' days.

## Current implementation boundaries

There is no fixed app or retained-history count. Account discovery and dataset
pages resume through host execution budgets.

The first read of a report parses it incrementally. `runtime.fetch` buffers each
response under the host limit (10 MiB by default), so an object above 8 MiB is
read as generation-pinned byte ranges of at most 8 MiB, checked against the
object's size and generation; smaller objects are one request, as before. Bytes
then pass through incremental raw-deflate per ZIP member (the whole central
directory is checked first), fatal streaming text decoding with the same
UTF-8/UTF-16 detection, and an incremental CSV parser, one typed row at a time.
The raw object, inflated members, decoded text and an intermediate CSV table are
never held whole, and rows of unselected apps in a shared earnings archive are
dropped as they are read. A report object above 64 MiB is refused before any of
its body is transferred and recorded as `invalid_report`; the 64 MiB inflation
budget per archive, CRC/size checks and explicit ZIP64 rejection still apply.

Since [#519](https://github.com/netrics-so/netrics/issues/519)
([ADR 0024](../decisions/0024-streaming-connector-staging.md)) typed rows are
written to the stage while the report is read, per app in parse order, and are
no longer collected and sorted first. Each app holds at most one pending page,
and all pending pages together stay under 8 MiB of row JSON (the largest is
written out early as a shorter page). Measured locally on 2026-11-06 with
Node 24 before this change (historical) for a synthetic 40 MiB earnings archive
(3.7 MiB deflated, 626,205 lines), incremental parsing had lowered peak RSS for
one selected app holding a tenth of the lines from 1.19 GB to 321 MB, and for
all apps from 2.19 GB to 1.30 GB.
`stream.test.ts` checks that streaming 48 MiB of report text or inflated
archive retains under 8 MiB of live memory.

Measured with Node 26 for #501 and again after #519 (synthetic earnings archives
in UTF-8 with 26 columns, real host staging, three runs each, see
[data workload validation](../data-scale-validation.md#google-play-first-read-memory)):
before #519, peak heap for an all-apps first read was about 22 times the
inflated CSV (1.4 GiB at 63 MiB), a stage was refused above about 23 MiB of CSV,
and every later turn then read the whole report again. Now every measured size
is staged: the 63 MiB all-apps archive takes 22.4 MiB of compressed stage and
17.8 s to read, retains at most 45 MiB above the baseline (162 MiB sampled heap
including uncollected garbage), and later turns read only the stage.

The worker durably stages parsed report sets as per-app transport pages. A
continuation reads only its required pages (consecutive staged pages up to about
one full page of rows), including after a worker/connector
restart, while the pinned stage remains available. Earnings archives are shared
across the selected apps in that report task. Every continuation still lists
current metadata and re-authorizes exact object generations through metadata-only
GETs; it does not reuse cached private data after object access is withdrawn.
Changed generations, app/configuration scope or parser versions use a new stage
and restart the pending app partition.

Staging lasts at most 24 hours, shortened by source/workspace retention, and reads
never renew it. Missing or expired staging causes a real provider re-read and
restarts the incomplete partition. Resumed publication keeps the original source
collection time and retention deadline. Atomic staging publication, digest checks,
forced RLS and connection-scoped access apply; temporary bytes count toward the
separate workspace connector-cache admission budget until the stage expires.
`maxConnectorStagingBytes` defaults to 128 MiB in aggregate; `0` refuses new
stages and `null` removes the aggregate ceiling. Lowering it does not evict
already admitted live stages. Raw pages and records count toward
`maxWorkspaceBytes`; total raw, staging and prepared storage can exceed that raw
cap. If the host has no incremental staging or refuses a stage (size, quota or
storage error), the report task continues without one: each turn reads the
report again and emits up to eight pages of its app, keeping only those rows,
so a task costs about one read per app plus one per eight pages. A rebuilt stage
restarts only the pending app partition; apps already
completed in the task are not emitted again. A stage is bounded to 128 MiB of stored bytes, which since
[ADR 0024](../decisions/0024-streaming-connector-staging.md) are gzip-compressed
pages (as for `maxConnectorStagingBytes`), and its metadata to 1 MiB, with the normal per-page/record transport limits. The scheduler
prunes expired pages in batches. See [ADR 0023](../decisions/0023-connector-dataset-staging.md).

The persisted fixture in `apps/server/src/sync/staging.test.ts` covers 20,001
install rows from a 1,698,034-byte UTF-16 provider report, two selected apps and
earnings/adjustment archives. Fresh connector instances on every turn return 24
parsed pages with exactly four media downloads, one per provider object. The
local run on 2026-11-05 took about 2.1 seconds and retained 10,197,736 staged JSONB
bytes. RSS samples rose from about 209 MiB to 410 MiB; these are process samples,
not isolated peak allocation measurements. This verifies bounded restart/reuse
behavior, not production capacity or concurrent customer load. The test also
covers corrections, cache expiry, object permission loss, quota, cancellation,
retention, tenant isolation and cleanup.

Large-report streaming and warehouse-scale load acceptance remain open; uncapped
storage policy does not imply unbounded file or query processing. Raw generation
publication currently copies retained records.

Editable portfolio templates, confirmed Apple/Google identity mappings and
provider status beside every dependent dashboard widget are separate 11E work;
this connector alone does not complete that customer journey.

## Domains (#987)

Google Play apps have **no domain** in netrics: suggestions for them use the
app's name (an App Store app and its website matched by domain still bring
the Google Play app along by name).

The listing's contact website is only readable through the Google Play
Developer API's edits (`edits.details`), and reading it means opening an
edit. Google allows one open edit per app and user: opening one discards
an edit the same account already has open, such as a release being
prepared in Play Console or by a CI pipeline. netrics will not risk that,
so it does not ask for the `androidpublisher` scope and does not read the
website. The public listing's structured data names the app and its
rating, not the developer's website.
