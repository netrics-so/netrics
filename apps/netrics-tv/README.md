# netrics TV

The native viewer app for Apple TV (#58, ADR 0007, ADR 0010, ADR 0011) and,
from milestone 10.1, iPad and iPhone (ADR 0021). It pairs with a netrics
server by code and shows one workspace dashboard. Both platforms are one
App Store app, "netrics TV", with the bundle identifier `tv.netrics`
(universal purchase).

## Layout

- `NetricsKit/` is a Swift package with two libraries. `NetricsKit` holds
  all protocol and formatting logic and imports no UI framework.
  `NetricsUI` is the SwiftUI rendering the tvOS app and the later iOS app
  share (ADR 0021): widget views, the Signal design, the slide canvas and
  its chrome (header, refresh countdown, slide footer), the slideshow
  player (`SlideshowPlayer`: format, pages, rotation), the schema 1 tile
  grid, the scroll view, the demo, the app's String Catalog, and
  `DeviceSession`, the state both apps run on (server choice, pairing,
  unpair). Both build for tvOS
  26, iOS 27 and macOS 26, so their tests run on a Mac.
- `NetricsTV/` is the tvOS app: the slideshow with the Siri Remote's
  commands, focus handling, pairing, server and settings screens. It only
  renders what NetricsKit reports, with NetricsUI's views.
- `NetricsTVTouch/` is the iPhone and iPad app (iOS and iPadOS 27, #410):
  the same server choice and pairing on touch, with "Open approval page",
  "Share link" and "Copy code" (#411), the settings sheet, and the
  dashboard (`TouchDashboardView`): on iPad in screen view sized to the
  window (`PadDashboardView`, #412), on iPhone scroll view in portrait and
  screen view in landscape (`PhoneDashboardView`, #413). Touch in screen
  view is `TouchSlideshowView` (#414): swipes, a widget's detail sheet
  (`WidgetDetailSheet`, worded by NetricsKit's `WidgetDetail` from the
  payload), and chrome that a tap shows and `TouchChrome` hides again;
  scroll view (`TouchScrollView`) opens the same sheet from a card and
  keeps the settings button in the corner. It reports the
  platform `ios` or `ipados` when it pairs. Its
  iOS-only strings (the local network prompt) are in
  `NetricsTVTouch/InfoPlist.xcstrings`.
- `NetricsTV.xcodeproj` builds both apps: the targets `NetricsTV` (tvOS)
  and `NetricsTVTouch` (iPhone and iPad), each with a shared scheme. Their
  sources are synchronized folders, so adding a file to `NetricsTV/` or
  `NetricsTVTouch/` needs no project change.
- `Config/Signing.xcconfig` is the base configuration of both app targets
  and `Config/NetricsTV.entitlements` their entitlements (see Signing
  below).
- `Design/icon/` holds the SVG sources of the app icons and Top Shelf images
  and `render.sh`, which writes them into the tvOS asset catalog and the
  iOS icon.
- `Config/ExportOptions.plist` and `scripts/asc-submit.ts` are the App Store
  release (see Releasing below).

Apple frameworks only: SwiftUI, Swift Charts, Security, CryptoKit,
CoreImage and URLSession.

## Build and test

Needs Xcode 27 (Swift 6.4 toolchain, the 27 SDKs); the apps target tvOS 26
and iOS/iPadOS 27 and later, in the Swift 6 language mode. CI's `netrics-tv` job runs the
commands below on GitHub's `xcode-27` runner image: on every push to `main`,
and on a pull request only when it changes `apps/netrics-tv/`, the vectors in
`packages/domain/test-vectors/`, the server fixture the Swift tests read
(`apps/server/src/devices/fixtures/compare-legacy-payloads.json`) or
`.github/workflows/ci.yml` (otherwise the check shows as skipped). A new file
the Swift tests read from outside `apps/netrics-tv/` goes into the job
`netrics-tv-changes` there too.

```sh
cd apps/netrics-tv/NetricsKit && swift test

cd apps/netrics-tv/NetricsKit && xcodebuild -scheme NetricsUI \
  -destination 'generic/platform=iOS Simulator' build CODE_SIGNING_ALLOWED=NO

xcodebuild -project apps/netrics-tv/NetricsTV.xcodeproj -scheme NetricsTV \
  -destination 'generic/platform=tvOS Simulator' -configuration Debug \
  build CODE_SIGNING_ALLOWED=NO

xcodebuild -project apps/netrics-tv/NetricsTV.xcodeproj -scheme NetricsTVTouch \
  -destination 'generic/platform=iOS Simulator' -configuration Debug \
  build CODE_SIGNING_ALLOWED=NO
```

`StudioLayout.swift` ports the slide layout and readability rules of
`packages/domain/src/studio-layout.ts` (ADR 0015, section 8). Its tests read
the shared vectors in `packages/domain/test-vectors/studio-layout.json`
straight from the repository, so a change on either side must keep both
suites green; `pnpm vectors:studio` regenerates the vectors from the
TypeScript. Compact numbers ("12.9K", German "12,9 Tsd.", narrow "12,3K")
follow `packages/domain/src/compact-format.ts` the same way:
`MetricFormat.compactAmount` runs
`packages/domain/test-vectors/compact-numbers.json`, which
`pnpm vectors:compact` regenerates.

To run it, open `NetricsTV.xcodeproj` in Xcode and pick an Apple TV
simulator (scheme `NetricsTV`) or an iPhone or iPad simulator (scheme
`NetricsTVTouch`). Simulator builds need no signing team. The iOS app takes
the same debug arguments. A build with `CODE_SIGNING_ALLOWED=NO` has no
Keychain entitlement, so in the simulator it cannot keep its server and
credentials across launches; Xcode's own simulator builds ("Sign to Run
Locally") can.

The simulator reaches the Mac's `localhost`. With the local stack running
(`pnpm dev`), choose "Your own server", enter `http://localhost:3000` and
turn on "Allow insecure connections". Debug builds also accept launch
arguments, so a simulator can be driven without a remote:

```sh
xcrun simctl launch <udid> tv.netrics -NetricsDebugServer http://localhost:3000 \
  -NetricsDebugInsecure YES -NetricsDebugAutoConnect YES
```

`-NetricsDebugSettings YES` opens the settings screen after launch.
On iPad, `-NetricsDebugWindowSizes 1376x1032,375x1032` (with
`-NetricsDebugStepSeconds 6`) gives the screen view each size in turn, as a
Split View, Slide Over or Stage Manager window would, to check the re-layout
from a script; `simctl` cannot turn a simulator, a UI test can
(`XCUIDevice.shared.orientation`). On iPhone,
`-NetricsDebugOrientations landscape,portrait` (with the same step) turns
the window in turn (`requestGeometryUpdate`), to check the switch between
scroll and screen view from a script.
`-NetricsDebugDemo YES` opens "Try a demo" right after launch.
`-NetricsDebugPayload /path/payload.json` shows a payload file as if paired,
with no server and nothing in the Keychain (`-NetricsDebugImages /path`
adds image files named by their SHA-256), to compare renderings in the
simulator.

## Signing

The repository is public, so it holds no Apple team ID. Both app targets'
base configuration, `Config/Signing.xcconfig`, leaves `DEVELOPMENT_TEAM`
empty and includes `Config/Signing.local.xcconfig` if it exists. That file
is git-ignored. To sign for a device:

```sh
cp apps/netrics-tv/Config/Signing.local.xcconfig.example \
  apps/netrics-tv/Config/Signing.local.xcconfig
# set DEVELOPMENT_TEAM to your team ID
xcodebuild -project apps/netrics-tv/NetricsTV.xcodeproj -scheme NetricsTV \
  -destination 'generic/platform=tvOS' -allowProvisioningUpdates build
```

Signing is automatic. Xcode creates the development profile once the team
has at least one registered Apple TV: pair it in Xcode > Devices and
Simulators first. A fork signs with its own team and, because bundle
identifiers are unique across teams, also sets its own
`PRODUCT_BUNDLE_IDENTIFIER` in the local file (`tv.netrics` belongs to the
netrics team). Never set the team in `project.pbxproj`: Xcode's Signing &
Capabilities tab writes it there, so pick the team in the local file instead.
For the iPhone and iPad app use the scheme `NetricsTVTouch` and
`-destination 'generic/platform=iOS'`; its development profile needs a
registered iPhone or iPad the same way (connect it to the Mac and turn on
Developer Mode on the device). Both targets share the bundle identifier,
the App Group and the local file, so one `Signing.local.xcconfig` signs
both.

### Entitlements: App Group and Keychain access group

Both targets sign with `Config/NetricsTV.entitlements` (ADR 0021, section 4),
written in build settings only:

- **App Group** `$(NETRICS_APP_GROUP)`, which `Signing.xcconfig` sets to
  `group.$(PRODUCT_BUNDLE_IDENTIFIER)` (`group.tv.netrics`; a fork's own
  identifier brings its own group). `Info.plist` passes it to the app as
  `NetricsAppGroup`. The dashboard and image caches live in
  `Library/Caches/netrics` of the group's container (`CacheLocation`), so a
  later widget extension shares them. A build without the entitlement
  (`CODE_SIGNING_ALLOWED=NO`) keeps them in the app's own Caches directory.
  The group must exist in the team's developer account and be enabled on
  the App ID; automatic signing with `-allowProvisioningUpdates` registers
  it.
- **Keychain access group** `$(AppIdentifierPrefix)$(PRODUCT_BUNDLE_IDENTIFIER)`:
  the application identifier, which needs no registration. It was already
  the group of every Keychain item the tvOS app wrote before the
  entitlement existed, so paired Apple TVs keep their credentials. Being
  first in the list, it stays the default group for new items, which a
  widget extension with the same entry can read.

Apple TVs paired before #410 kept their cache in their own Caches
directory; the first launch moves it into the group container
(`CacheLocation.migrate`, tested in `CacheLocationTests`), so they still
start offline with their last dashboard.

## Releasing

A GitHub Release tagged `netrics-tv/vX.Y.Z` ships both apps
(`.github/workflows/netrics-tv-release.yml`, #434; details in
`docs/release.md`, "netrics TV releases"):

```sh
# TestFlight only
gh release create netrics-tv/v1.2.0 --target main --prerelease --notes "…"
# App Review, with the notes as "What's New"
gh release create netrics-tv/v1.2.0 --target main --notes-file notes.md
# a tag that already exists: upload again, and submit with -f submit=true
gh workflow run netrics-tv-release.yml --ref netrics-tv/v1.2.0 -f submit=true
```

The workflow archives with `MARKETING_VERSION` from the tag and a build
number from the UTC start time (`YYYYMMDD.HHMM`, for example
`20261030.1530`), signs with cloud-managed certificates through an App Store
Connect API key, and uploads with `Config/ExportOptions.plist`.
`scripts/asc-submit.ts` (Node 26, no dependencies, tests in
`asc-submit.test.ts` under `pnpm test`) waits for processing and, on a full
release, attaches the build, sets "What's New" and submits both platforms.
The key, its ID, the issuer ID and the team ID are secrets of the GitHub
environment `app-store`; set them with `gh secret set NAME -e app-store`.
The first version's metadata (screenshots, description, App Privacy, review
contact) is entered once by hand in App Store Connect before the first full
release.

To try the archive and the export options locally without uploading, with
the team from `Config/Signing.local.xcconfig`:

```sh
xcodebuild archive -project apps/netrics-tv/NetricsTV.xcodeproj \
  -scheme NetricsTVTouch -configuration Release \
  -destination 'generic/platform=iOS' -archivePath /tmp/NetricsTVTouch.xcarchive \
  -allowProvisioningUpdates MARKETING_VERSION=1.2.0 CURRENT_PROJECT_VERSION=1
cp apps/netrics-tv/Config/ExportOptions.plist /tmp/ExportOptions.plist
/usr/libexec/PlistBuddy -c 'Set :destination export' /tmp/ExportOptions.plist
xcodebuild -exportArchive -archivePath /tmp/NetricsTVTouch.xcarchive \
  -exportOptionsPlist /tmp/ExportOptions.plist -exportPath /tmp/export \
  -allowProvisioningUpdates
```

## App icons and Top Shelf

The tvOS icon is two layers for the parallax effect: an opaque back layer
(dark background and chart grid) and a front layer with a rising sparkline
on transparency. The Top Shelf images carry the wordmark. The artwork is a
draft until netrics has a logo.

The iOS icon, `NetricsTVTouch/AppIcon.icon`, is in Icon Composer's layered
format, from which the system draws the shape, the Liquid Glass and the
dark, tinted and clear looks. Its `icon.json` fills the background with the
back layer's gradient; its two layers are the same SVGs cut square: the back
layer's glow and grid (without the opaque background) and the front layer's
sparkline, which is glass. Open it in Icon Composer (in Xcode's developer
tools) to preview every look.

Edit the SVGs in `Design/icon/`, then run `apps/netrics-tv/Design/icon/render.sh`.
It needs Google Chrome (headless, also for the system font of the wordmark)
and ImageMagick, renders every slot of the asset catalog and both layers of
the iOS icon at their exact size, drops the alpha channel of opaque images
and checks the sizes.

## Platforms

One codebase, three kinds of device. What differs, and where:

|                     | Apple TV (`NetricsTV`)                                     | iPad (`NetricsTVTouch`)                                                                    | iPhone (`NetricsTVTouch`)                                                                                              |
| ------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- |
| Reports platform    | `tvos`                                                     | `ipados`                                                                                   | `ios`                                                                                                                  |
| View                | Screen view only; the web shows the mode fixed             | Screen view by default; `display_mode = scroll` gives the scroll view                      | Portrait: scroll view; landscape: screen view (`21x9`); `display_mode = screen` keeps screen view in portrait (`9x16`) |
| Format and rotation | 16:9 screen, turned by the device's rotation setting       | From the window's size (4:3, 3:4, any window); rotation setting ignored                    | Follows the phone; rotation setting ignored                                                                            |
| Screen stays on     | While paired (`isIdleTimerDisabled`)                       | Screen view in the foreground only (`TouchScreen.keepsScreenOn`)                           | In screen view in the foreground (landscape, or the screen setting); scroll view follows Auto-Lock                     |
| Input               | Siri Remote: left/right, Play/Pause, press (menu) and hold | Swipe, tap a widget for details, tap elsewhere for pause and settings (#414)               | Same as iPad in screen view; scroll view: tap a card, settings button                                                  |
| Pairing extras      | Code, URL, QR code                                         | Also "Open approval page", "Share link", "Copy code"                                       | Same as iPad                                                                                                           |
| Demo                | Back (Menu) or the press-and-hold menu leaves              | "Leave demo" button                                                                        | "Leave demo" button                                                                                                    |
| Lifecycle           | Scene phase passed to the session (`deviceLifecycle`)      | Same: no polling in the background, refresh on return                                      | Same                                                                                                                   |
| Kiosk setup         | Nothing needed                                             | Guided Access or Single App Mode: [the guide](../../docs/guides/ipad-on-a-wall-or-desk.md) | A desk stand: `display_mode = screen` and the guide's iPhone section                                                   |

The details are in "How it works" below; the wall and desk setup of an iPad
(Guided Access, Single App Mode, Auto-Lock, power, mounting, OLED) is in
[docs/guides/ipad-on-a-wall-or-desk.md](../../docs/guides/ipad-on-a-wall-or-desk.md).

## How it works

- **Server.** A new TV checks netrics cloud (`NetricsCloud.baseURL` in
  `ServerConfig.swift`) at once and shows its pairing code, retrying every
  10 seconds while the cloud is unreachable. Until it is paired, "Use your
  own server" (and back) changes the server. `GET /v1/server` must answer
  `product: "netrics"` and a supported `deviceApiVersion`. The server is
  stored with the credentials; once paired it changes only by unpairing,
  which starts over with netrics cloud.
- **Pairing.** The TV shows the code, the pairing URL the server reports and
  a QR code of `approveUrl`. It polls at `pollIntervalSeconds` and starts a
  new pairing when the code expires or is gone.
- **Credentials.** Tokens and the server live in the Keychain (this device
  only, after first unlock). A new token pair is saved before it is used.
  One refresh runs at a time, 2 minutes before expiry and once after a 401.
  The store owns rotations (#998): a new pair is written only over the pair
  it rotated (an atomic compare-and-set on the Keychain item, which never
  re-adds a deleted one), whenever the rotation completes, so an unpair or a
  forgotten server is never undone. Rotations under way are kept per store
  by server and refresh token: a later step, or a client that replaced the
  one that started it, joins it instead of presenting the same token again.
  Only the loops are tied to the lifecycle.
  Every write a client makes is bound to its pairing (#1025): the server's
  URL and the device. The app reuses the store when it switches servers, so
  a client takes over another pair from it only when it is the same
  pairing's; when the store holds another server or pairing, or nothing
  after "Forget server", the client stops without sending or storing
  anything. A write the Keychain refuses stays pending in the store (one at
  most) and is retried against the pair the Keychain still holds, never
  over a cleared store or a new pairing. A refused deletion stays pending
  the same way, and the store reads as without the item meanwhile. A
  refused read is never taken for a missing item: the store stands in with
  what it last held, and before it ever read everything (a cold launch) the
  app stays on its launch screen and reads again, choosing no server. A
  Keychain this build can never use (an unsigned build: missing
  entitlement) is not waited for: the launch keeps everything in memory.
  The credential item records the server that issued it, and credentials
  count only beside that server, so a switch whose deletion a restart
  forgot never hands them to the new one. An older build's credentials
  (without an issuer) count only beside its own server item.
  A 401 on refresh means the TV was revoked: it forgets its credentials and
  shows a new code.
- **Dashboard.** Polled with `If-None-Match` every `refreshAfterSec`. The
  last payload is cached in the App Group's Caches directory, so an offline start shows
  it at once. Failures back off 5, 10, 20, 40, then 60 seconds, and the
  header shows "Offline — last update HH:MM".
- **Slides (payload schema 2, ADR 0015).** Before the first poll, and every
  6 hours, the app reads `dashboardSchemas` from `GET /v1/server` and asks
  for `?schema=2` only when the server lists it; an older server keeps
  getting today's request and the tiles render as one auto-laid-out screen.
  A cached ETag is only sent with the schema it belongs to. Unknown widget
  types (a newer server) render as an empty themed cell. Slides rotate
  locally by their duration (`SlideRotation`), fade in 400 ms (none with
  Reduce Motion or the "none" transition), and a new payload keeps the slide
  on screen when it still exists. Positions and text sizes come from
  `StudioLayout` and `StudioRender` (ports of the web's studio layout), so
  web and TV place widgets alike; colours are the payload's theme tokens.
- **Screen formats (payload schema 3, ADR 0017).** When the server lists
  schema 3 the app asks for it (else 2, else 1); the payload carries the
  dashboard's primary format, its custom layouts per format and this TV's
  rotation setting. tvOS cannot tell that a TV hangs on its side, so
  everything after pairing (slides, "no dashboard", offline notices) turns
  by the setting: at 90° or 270° a 1080p TV lays out as 1080 × 1920 points.
  The format comes from that rotated size (`formatFor`), each slide shows
  its primary, custom or auto-reflowed layout (`ScreenView.pages`), and
  continuation pages rotate as extra entries for the slide's full duration
  with "1/2" in the header. In 3:4 and 9:16 the dashboard name wraps to two
  lines and the slide name is dropped first (`headerFit`). Apple TV is
  always screen view; the display mode setting is for browser kiosks. A
  schema 2 payload is the `16x9` layout, unrotated, as before.
- **Signal design (ADR 0018 sections 5 and 6, #313).** Widgets draw the
  web's TV design from the theme tokens, never new tokens:
  `SignalDesign.swift` ports `themeSurface` (layered or flat) and the
  colours the web derives with `color-mix` (gradient, inner highlight,
  shadow, 24 unit radius; stale, auth failed and empty borders), the
  freshness footer ("updated 5 min. ago", RelativeDateTimeFormatter in the
  screen language, the same slot and fallback rules as `footerLine`), the
  header's refresh countdown (`refreshAfterSec` after the last answer, left
  out before a name would be cut) and the slide footer ("2 / 3 · Sales ·
  next: Team" with a progress bar). Auth failed, no data and backfilling
  replace the numbers with their own surface. On every slide change values
  count up, lines draw, bars grow and areas fade in over 1.2 s (ease-out
  cubic), driven by one state change that SwiftUI interpolates; afterwards
  only the last point's pulse, the stale dot's blink and the skeleton's
  sweep move. Reduce Motion turns all of it off. Text is SF Pro, values and
  clocks in tabular figures.
- **Data freshness (ADR 0025, #706).** A widget whose data carries
  `freshness` (metric, line, bar, table, compare, goal, latest review and
  measure widgets) words it in `Freshness.swift` instead of "updated …":
  "Up to Nov 15 · fetched 10 min. ago · next ~21:00", "Checked 10 min. ago
  · next check ~14:30", parts dropped from the end where the widget is
  narrow. A late provider reads "Up to Nov 14 · Nov 15 not published yet ·
  checking again ~15:10" in the muted footer; a failing or stale source
  keeps its warning, which names only the day ("Source unreachable · Up to
  Nov 15"), and a provider overdue by a day (status `stale`) is the warning
  "Up to Nov 14 · Nov 15 not published yet". The detail sheet's "Updated"
  row names the stream ("Sales up to Nov 15 · next ~21:00"). A latest
  review shows its cadence ("Checked 10 min. ago · next check ~15:46") in
  the slot a notice would use, so the layout shared with the web is
  unchanged. After a prefix the line starts lower-case ("derived · checked
  5 min. ago"). Times are in
  the device's time zone and clock (12 or 24 hours) and recomputed every
  minute; dates follow the screen language; `dataThrough` is the provider's
  day and never converted. A missing or damaged `freshness` leaves the
  widget as before.
- **Status board streams (#727).** A source's `streams` are listed under
  it with the stream's name first ("Sales up to Nov 15 · fetched 10 min. ago
  · next ~21:00",
  "Reviews checked 10 min. ago · next check ~14:30"), an overdue one in
  the warning colour with only the day and the late wording, and no next
  times while the source's credentials failed. On screens they take only
  the rows the sources leave free (`StatusBoard.streamRows`, as the web's
  `statusWidgetLayout`), so a source is never hidden for a stream; the
  scroll card and the detail sheet list them all.
- **Slide logo (#707).** A slide's `logo` replaces the dashboard's in the
  header while the slide shows; the scroll view puts it before the slide's
  heading, as the web does.
- **Images.** The payload's images are downloaded once with the device
  token from their device URL (only `/v1/device/images/…` on the paired
  server), verified against their SHA-256 and stored by hash in
  `Caches/netrics/images` (in the App Group container). Beyond 50 MB, images the current payload does
  not reference are evicted, least recently used first. Latest-items
  images count against the 50 MB: the newest item of each widget first,
  up to the first image that does not fit. Those beyond it are not
  downloaded; one stored earlier still shows until it is evicted (once
  the cache is over budget), otherwise the item shows the placeholder.
  The dashboard's own images are always kept. They are decoded
  with ImageIO at the widget's pixel size.
- **Latest items (#811).** The app asks for `features=measure_split,items`,
  so the server sends the latest-items widget instead of its text
  placeholder. It shows the newest records of a model as a grid (as many
  readable tiles as fit, never more than the widget's count; extra items
  are left out, not shrunk) or one at a time, cross-faded every
  `rotateSeconds` from the slide's start (no animation with Reduce
  Motion). Item images are among the payload's `images`, so the image
  cache above keeps them for offline playback. An item without a stored
  image, one the payload does not list, or one the server answered with
  404 (a race with the payload; retried with the next poll) shows a
  themed placeholder, never an error. The detail sheet lists the titles.
- **State widget (#875).** The app also asks for `features=state` (the
  query is `features=measure_split,items,state`), so the server sends the
  state widget instead of its "Update netrics TV" text. It shows services,
  servers, deployments or health checks as up, down, failed, building,
  sleeping or unknown (a state this build does not know reads as
  unknown), each as its word and its own SF Symbol shape, never colour
  alone; "up · rolled back" when production serves an older build. The
  list form uses the status board's rows: problems first (as the server
  sorts them), the age of the last change, and "+N more" in the last row,
  so a problem is never the hidden one. The single form shows one item's
  state as large as fits, then drops the "changed 3 hours ago" line and
  the name when room runs short. The payload carries the states, so a
  cached payload plays them offline like any widget; the detail sheet
  lists every item with its change time.
- **Rows widget (#948).** The app also asks for `features=rows` (the
  query is `features=measure_split,items,state,rows`), so the server sends
  the rows widget (ADR 0032 §7) instead of its "Update netrics TV" text.
  It shows up to 50 rows of up to 8 columns as the server sorted and cut
  them (`RowsWidget.swift`); each cell goes through the shared formatter
  (`MeasureCell.text`) in its column's format, numbers with tabular
  figures at the end of their column. On a slide the table fits its tile
  by the domain's rows layout (`StudioLayout.rowsWidgetRowsShown`,
  `rowsWidgetDistinctShown` and `rowsWidgetColumnWidths`, ports of
  `packages/domain/src/studio-layout.ts` run against the `rows*` cases of
  `studio-layout.json`): one line per row, columns as wide as their heads
  and cells need (numeric columns get their room first, text shares the
  rest and ends in "…"), rows give way to the footer, and "12 of 87 rows"
  counts the rows left out, also those beyond the server's limit. Rows of
  a model or of a table without keys are distinct combinations: a
  "Distinct combinations" note when every row fits with it, else "3 of 20
  combinations", never both. "No rows match.", "Data not available" (a
  failed query), "Last valid data", the freshness line and source notices
  read as on measure widgets; notices that leave no room for a row become
  "2 sources have problems" on the tile. Rows carry their source's
  retention deadline (`expiresAt`, ADR 0022): after it the tile, scroll
  card and detail sheet show "Data not available", and a restored cache
  drops them from the stored copy too. Nothing in it takes focus or
  scrolls on Apple TV; a scroll card shows every row, spans the row when
  the widget is at least 6 columns wide (like a table) and scrolls
  sideways when wider than the card; the detail sheet lists every row,
  each cell with its column's name. Damaged columns, rows or cells
  are dropped (a missing cell reads "—"); a widget without columns or rows
  stays an empty cell. `apps/netrics-tv/fixtures/rows-widget-device.json`
  is the payload the server test records (`pnpm fixtures:tv`), decoded by
  `RowsWidgetTests`.
- **Heartbeat.** Every 5 minutes: app version ("tvos", "ios" or "ipados"
  and the version, shown as tvOS, iOS and iPadOS in the web's device list),
  uptime, the last error and the screen: on Apple TV the points after the
  rotation setting, scale, format and screen view; on iPhone and iPad the
  window, scale, its format and the mode in use (`TouchScreen.report`).
- **iPad (ADR 0021 section 3, #412).** Screen view by default, as on the
  TV: NetricsUI's `SlideshowPlayer`, which the tvOS slideshow uses too, over
  the whole window. The format comes from the window's size (`TouchScreen`):
  `4x3` in landscape and `3x4` in portrait on every current iPad, and any
  Split View, Slide Over or Stage Manager window gets the format of its
  aspect; every size change re-lays out at once, offline too, keeping the
  slide on screen. The device's rotation setting is ignored, since an iPad
  knows its orientation. `display_mode = scroll` shows the scroll view
  instead. The screen stays on (`isIdleTimerDisabled`) only in screen view
  while the app is in the foreground; scroll view follows Auto-Lock.
- **Foreground and background (ADR 0021, section 3, #415).** Both apps hand
  the scene phase to the session (`deviceLifecycle` in NetricsUI calls
  `DeviceSession.enterBackground()` and `enterForeground()`, which pass it
  on to `DeviceClient` in order and to a client started later). In the
  background the poll and the heartbeat stop and nothing is sent; inactive
  (Control Center, the app switcher) keeps them going. Back in the
  foreground the client goes at once: while pairing it polls the same
  code (or shows a new one when it expired); once paired the last dashboard
  stays on screen while it refreshes the tokens when due, polls with
  `If-None-Match`, then sends a heartbeat with the fresh token, and the
  5 minute heartbeat starts over. While netrics cloud does not answer, it is
  checked again at once.
  A request in flight when the app leaves is not cancelled, so a token pair
  the server already rotated is still saved. An app the system ended in the
  background starts from the cache like an offline start. A device not
  opened for 90 days finds its refresh token refused and shows a new code.
  There is no background refresh (`BGAppRefreshTask`).
- **Poll guards (#739).** A screen once kept its old dashboard after
  another was assigned, which did not reproduce. The heartbeat's
  `GET /v1/device/me` names the assigned dashboard: when it is another
  than the one on screen, the client polls at once and without
  `If-None-Match`. The header's countdown runs from the last confirmed poll
  (200 or 304); when none has come for more than two refreshes
  (`PollHealth`), the header shows the offline marker with the last update
  instead, so a screen that stopped polling without an error shows it.
- **iPhone (ADR 0021 section 3, #413).** Portrait shows the scroll view,
  landscape screen view full screen in the phone's format (`21x9`; `16x9`
  on an iPhone SE) with the slides rotating and the screen kept on.
  `display_mode = screen` keeps screen view in portrait (`9x16`). The mode
  comes from the window's size (`TouchScreen.displayMode`), so turning the
  phone switches at once, offline too, and the slideshow goes on where it
  was. Pull to refresh in scroll view asks the client for the dashboard now
  (`DeviceSession.refresh`).
- **Scroll view (ADR 0017 section 5).** `ScrollDashboardView` in NetricsUI
  is the scroll view of iPhone and iPad (Apple TV is always screen view),
  as the web's: the header, then each slide as a section with its heading
  over its background image under the slide's dim, the widgets in reading
  order over 1 to 3 columns by `scrollLayout` (`ScrollGeometry`, tested on
  the shared vectors). Its cards (`ScrollCards.swift`) port the web's
  `scroll-widgets.tsx`: text in Dynamic Type's size (1 rem = 32 units, the
  web's `SCROLL_TYPE`), labels and lists in full (the card grows), values
  shrinking and then compact, charts 16:9 between 200 and 360 points,
  images in their aspect at most half the screen high, clocks and
  countdowns ticking locally. At the largest accessibility sizes a table's
  rows stack (label, then value and Δ), where the web keeps its columns.
- **Remote.** On a slide dashboard, left and right change the slide (or page) and
  Play/Pause pauses the rotation ("Paused" in the header). Another
  dashboard arriving while paused stays paused on its first slide, which
  gets its full time after Resume.
- **Menu (#737).** A single press of the clickpad on the dashboard shows a
  small menu at the bottom, as the system's video players do: Pause or
  Resume (when the slides rotate), Settings and the app version
  (`RemoteMenu`). It hides 5 s after the last press, or on Back; while it
  shows, Back closes it instead of leaving the app. It turns with the
  content and moves focus as the settings do (`FocusGrid`). Press and hold
  and Play/Pause stay shortcuts. "Press the clickpad for the menu" shows
  for a few seconds 8 s after the dashboard appears, after a pairing and
  once per app version and build (`MenuHint`, kept in the user defaults).
  It never shows behind the settings: open when it is due, it follows 2 s
  after they close (`PendingHint`). The menu's buttons tell a press from a
  hold, so press and hold opens the settings while the menu shows too. The
  demo keeps its own menu (press and hold).
- **iPhone and iPad (#411).** The pairing screen also opens `approveUrl`
  in Safari ("Open approval page"; the web session approves, the app never
  sees a user credential), shares it, and copies the code. Back in the
  foreground the app polls the same pairing at once (#415, above), or
  shows a new code when it expired. iOS never tells an app that Local
  Network access was denied: when a server on the local network does not
  answer, the server screen and the pairing screen explain the setting and
  open Settings. The settings sheet shows the server, the transport
  setting, the device and the app version, and unpairs as on Apple TV.
- **Demo (#416, ADR 0021 section 5).** "Try a demo" on the pairing screen
  (and on the screen that waits for netrics cloud, so it works with the
  network off) shows a sample dashboard bundled in NetricsUI:
  `Resources/demo-dashboard.en.json` and `.de.json`, schema 3 payloads with
  invented numbers (an "Example Roastery" with sites under example.com), two
  slides, eight widget types, the Midnight theme and no images. The file in
  the device's language is chosen; before it is decoded, `DemoPayload.retime`
  moves its dates to today in the device's time zone (ages stay as old as
  they were, chart buckets move by whole days). The header says "Demo"
  (`\.demoMode`). While it shows, the pairing or the cloud check is stopped:
  nothing is sent, nothing is stored in the Keychain or the cache. Leaving
  returns to the same server and starts its pairing again (a new code). On
  touch the "Leave demo" button leaves; on Apple TV Back (Menu) does, and
  pressing and holding the clickpad opens a menu with "Leave demo". The
  payloads are generated by `packages/contracts/src/tv-demo-payload.test.ts`,
  which also parses them with the zod schema 3 contract; `pnpm demo:tv`
  rewrites them. `DemoDashboardTests` decodes them in Swift.
- **Settings.** Settings in the clickpad menu, press and hold the
  clickpad on the dashboard, or press Play/Pause where there is nothing to
  rotate (one slide, or a schema 1 dashboard). The pairing screen has a
  Settings button. On Apple TV they show the app's version and build
  ("0.3.1 (42)") and, once read, the server's version from its info
  (`GET /v1/server`, `DeviceState.serverVersion`). Unpair revokes the
  device on the server (`POST /v1/device/me/revoke`, #407), then clears the
  Keychain and the cache and shows a new netrics cloud code; offline or on
  an older server (404) it unpairs locally only. Once paired,
  settings turn with the content by the rotation setting; the pairing
  screen and its settings stay upright (`ScreenView.settingsRotation`,
  #298). The tvOS focus engine reads presses along the panel, so on a
  turned screen only the focused button can take focus and the app moves
  focus itself by the press in the content's frame (`FocusGrid`): up on the
  remote is up as the viewer sees it. A turned screen asks to unpair in
  place, since the system's confirmation dialog cannot turn.

`DeviceClient` follows the browser kiosk (`apps/web/src/lib/kiosk-client.ts`)
rule for rule, and its tests cover the same cases. Number formatting, tile
notices and the grid follow `format-metric.ts`, `tile-status.ts` and
`tv-grid.ts`; the widget layout follows `studio-render.ts`, `studio-chart.ts`
and the text widget layout in `studio-widgets.ts`.

## Accessibility

- **VoiceOver.** Every widget is one element, read in the order of its
  card: label, period, value, change, freshness (on Apple TV too). Charts
  are read as their period and range ("Chart, Oct 24 to Oct 30, lowest
  1.2K, highest 1.9K"), a goal as "83 %", stars as "4 of 5 stars", a
  countdown as one phrase; separators, sparklines, bar tracks and warning
  glyph before a widget's notice are hidden. On iPhone and iPad a widget with numbers
  is a button that opens its detail sheet, and every widget in screen view
  has the actions next slide, previous slide and pause. The QR code is
  labelled, the chrome stays on screen while VoiceOver or Switch Control
  runs, and the header is a heading.
- **Dynamic Type (iPhone and iPad).** Pairing, the server screen, settings,
  the detail sheet and the scroll view use the system's text styles, up to
  the largest accessibility size: the pairing code grows (`@ScaledMetric`),
  "Share link" and "Copy code" stack, settings and sheet values start left
  under their label, the sheet opens in full, and in the scroll view a
  countdown puts one unit a line and a comparison one operand under the
  other where they would be cut. Screen view is a fixed canvas scaled to
  the screen (ADR 0015) and keeps its sizes.
- **Reduce Motion.** No slide fade, no count-up, draw or grow, no pulse,
  blink or skeleton sweep, no progress bar fill, and the chrome and the
  tvOS demo hint appear and go without animating.

## Privacy

Both apps ship a privacy manifest (`PrivacyInfo.xcprivacy`), and so do
NetricsKit and NetricsUI (in their resource bundles), which Xcode's privacy
report of an archive lists. No tracking, no tracking domains, no analytics,
advertising or crash-reporting SDKs. Required-reason APIs:

- File timestamps, `C617.1`: the image cache sets and reads its files'
  modification dates in the App Group container (`ImageCache`).
- User defaults, `CA92.1`: debug builds read their launch arguments
  (`DebugLaunch`, `PadDebug`, `PhoneDebug`); release builds do not use
  them, the declaration only covers the debug code.

No system boot time, disk space or active keyboard APIs (the uptime in the
heartbeat is the time since the client started, from `Date`). Both
`Info.plist` files set `ITSAppUsesNonExemptEncryption` to false: the app
uses HTTPS through URLSession and CryptoKit's SHA-256 only, no encryption of
its own.

What the app sends, and only to the server it is paired with (netrics cloud
or the workspace's own server):

- Pairing: the platform (`tvos`, `ios`, `ipados`). The server issues a
  device ID and tokens, kept in the Keychain.
- Heartbeat every 5 minutes: the app version and platform, the seconds
  since the app started, the last connection error and the screen (size in
  points, scale, format and mode).
- Requests carry the device token; no name, email, contacts, location,
  photos, advertising identifier or any other personal data. The person who
  approves a device signs in on the web, never in the app.

App Privacy answers for App Store Connect (a draft, for the netrics cloud
case; a self-hosted server is the workspace's own and sends nothing to
netrics):

| Data type (App Store Connect)                          | Collected | Linked to the user                                               | Tracking | Purpose           |
| ------------------------------------------------------ | --------- | ---------------------------------------------------------------- | -------- | ----------------- |
| Identifiers > Device ID (the device record and tokens) | Yes       | Yes: the device belongs to the workspace whose admin approved it | No       | App Functionality |
| Diagnostics > Other Diagnostic Data (heartbeat)        | Yes       | Yes, the same device record                                      | No       | App Functionality |
| Everything else (contact info, location, usage data …) | No        | –                                                                | –        | –                 |

## Languages

English and German (ADR 0016). The app's own text lives in
`NetricsKit/Sources/NetricsUI/Resources/Localizable.xcstrings` (keyed by the
English text, looked up with `L10n.tr`; `Info.plist` lists both languages); NetricsKit's
formatting words (periods, comparisons, notices) are a typed table in
`Localization.swift`. Before pairing the app follows the Apple TV's
language; once paired, the payload's `locale` (the workspace's screen
language) decides the app's text and number and date formats. Labels in the
payload arrive finished. Tests check that every key has a German value.

## Transport security

HTTPS with a valid certificate is the default. "Allow insecure connections"
is off by default and labelled "not recommended". While it is on, the server
screen, the pairing screen and settings say so. It allows two things:

- Plain HTTP, but only to local-network hosts: private IPv4 ranges,
  loopback, IPv6 unique-local and link-local addresses, `localhost` and
  `.local` names. Plain HTTP to any other host is refused in code, with or
  without the setting. `Info.plist` sets only `NSAllowsLocalNetworking`,
  never `NSAllowsArbitraryLoads`.
- A self-signed certificate, trusted on first use during the server check.
  The SHA-256 of its leaf certificate is pinned. If the server later shows a
  different certificate, the app stops with a warning instead of
  connecting, until the TV is unpaired.

Redirects are not followed: the device API never redirects, and following
one could leave these rules.

## Not done yet

- The iPad guide followed once on a real iPad, and the other device checks
  of milestone 10.1's exit gate (#420).

- Final app icon and Top Shelf artwork (the current ones are a draft).
- App Store Connect record and the first version's metadata; enter the App
  Privacy answers above and check Xcode's privacy report on the first
  archive (#417). The API key secrets of the `app-store` environment, and a
  first pre-release that lands both apps in TestFlight (#434).
- A VoiceOver walk on a real iPhone and iPad (#417 checked the
  accessibility tree in the simulator only).
- A run on a physical Apple TV, and the exit gate of milestone 06. Xcode
  pairs with an Apple TV on another subnet but drops the connection, because
  `remotepairingd` requires the TV to be on the Mac's own link (ARP); put the
  Mac on the TV's subnet first (#129).
- Check the Signal design's cost (shadows, the enter, the continuous cues)
  on a physical Apple TV HD; it is checked in the simulator only (#313).
- Check on a device that App Transport Security lets a pinned self-signed
  certificate through on a host outside the local network. Local hosts are
  exempt from ATS, so they work.
- The hosted domain in `NetricsCloud.baseURL` once it is live.
