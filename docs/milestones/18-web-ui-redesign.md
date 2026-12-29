# Milestone 18 — Web UI redesign

## Outcome

The admin web app looks and feels like one designed product and stays that
way as pages are added. Every page is built from a shared component set in
`packages/ui`, inside a new shell with three areas (Build, Data, Admin), a
search that also opens things and runs actions, and light and dark themes.
Layouts are checked automatically at four sizes, in both languages, both
themes and three browsers.

Design: [ADR 0033](../decisions/0033-web-ui-foundation.md) and the
[design spec](../superpowers/specs/2026-12-06-web-ui-redesign-design.md),
with a [clickable mockup](../superpowers/specs/assets/2026-12-06-web-ui-mockup.html)
(invented data, not code to reuse). It supersedes the admin parts of
[ADR 0018](../decisions/0018-signal-design.md). GitHub milestone
"18 Web UI redesign".

## Dependencies

- Milestone 09.3 (Signal design): the admin this replaces, and the TV
  surfaces this leaves alone.
- Milestone 09.1 (internationalisation): every new string in English and
  German.

## Delivery

The work lands on the long-lived branch `redesign/web-ui`. Each task is one
issue and one PR into that branch. `main` keeps deploying the current UI
until every stage is done, then the branch is merged in one step. The
branch takes `main` at least at every stage boundary.

## In scope

- `packages/ui`: tokens, Tailwind theme, light and dark themes, primitives
  and composed components, with a gallery page that shows all of them
- The app shell: area switcher, per-area menu, workspace switcher, account
  menu, bell, phone drawer
- Global search, the command palette and in-bar notifications
- Every admin page rebuilt on the components, and the old CSS removed
- Visual and behaviour checks: sizes, languages, themes, browsers,
  accessibility
- The Studio editor's chrome (its frame, rail, stage controls, inspector
  and layers), rebuilt on the components in stage 5; its canvas stays a
  dashboard surface

## Out of scope

- Anything rendered on TV, kiosk or the Studio canvas (the dashboard
  surfaces: `tv.css`, the `components/studio/*` renderers, the `--t-*`
  theme variables), except the Studio's editing overlay and its root entry
  in `tv.css`, which stage 5 moves out under the exception its design
  states
- The activity feed behind the bell (separate project, likely with
  milestone 14)
- Full-text search inside data
- The final logo, typeface and accent colour (decided on 2026-12-21, in
  stage 4: the Flap logo from netrics-so/brand, Manrope, no accent)
- Changing any URL

## Stages

1. **Foundation and shell.** Components, shell, search and notifications,
   gallery and visual checks. Detailed below.
2. **Data area.** Its pages rebuilt on the components. Starts with a design
   session for the data table, detail page, wizard and whole-page states.
3. **Build area.** Its pages rebuilt.
4. **Admin area**, plus login, onboarding and account pages.
   Design:
   [Admin area, sign-in and first run](../superpowers/specs/2026-12-21-web-ui-admin-auth-design.md).
5. **Studio.** The Studio's chrome rebuilt on the components, its legacy
   files and CSS removed; the canvas unchanged. Design:
   [Studio](../superpowers/specs/2026-12-23-web-ui-studio-design.md).
6. **Cleanup and merge.** The last old CSS removed, the leftovers of stages
   1 to 5 closed or carried, the full checks run, the integration branch
   merged to `main`.

Issues for stages 2 to 6 are filed when each stage is designed.

Lint holds every page to the tokens of `@netrics/ui` except the
dashboard surfaces (`DASHBOARD_SURFACES_WEB`, `eslint.config.mjs`). A new
folder is covered without being added anywhere.

## Issues, stage 1

Plan:
[foundation and shell](../superpowers/plans/2026-12-06-web-ui-foundation-shell.md).

| #     | Issue                                             | Depends on          |
| ----- | ------------------------------------------------- | ------------------- |
| #1039 | Decision record, milestone and integration branch | –                   |
| #1040 | Tokens, Tailwind, themes and package wiring       | #1039               |
| #1041 | Gallery and the visual check harness              | #1040               |
| #1042 | Display and action components                     | #1041               |
| #1043 | Form components                                   | #1042               |
| #1044 | Layers and the confirmation dialog                | #1042               |
| #1045 | Navigation config for the three areas             | #1040, #1042        |
| #1046 | The new shell                                     | #1042, #1045        |
| #1047 | Workspace switcher, account menu and bell         | #1043, #1044, #1046 |
| #1048 | Notifications in the search pill                  | #1046               |
| #1049 | Command palette                                   | #1044, #1047, #1048 |
| #1050 | Page frame                                        | #1042, #1044, #1046 |
| #1051 | Stage 1 close-out                                 | all above           |

## Stage 1 close-out

Stage 1 ends with every check green on `redesign/web-ui`: unit tests,
the web build check, every e2e journey and the full visual matrix in
Chromium, WebKit and Firefox. The close-out's full visual run had four
Firefox crashes in the notifications check, caused by its own new wait;
after the fix that check passed 48 times in a row in Firefox. `main` had
nothing new to merge at the close-out.

**Expected failures:** none. No journey is marked `test.fixme`. The
pairing journey runs in English only on purpose (it pairs once per run);
that is not an expected failure.

### Spec walk

The spec walked section by section in a browser (Chromium), light and
dark, English and German, at 320, 375, 768, 1280 and 1920 px, on a new
workspace with a project and a failing source.

| Requirement                                                                                                       | State                                                                                        | Issue |
| ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----- |
| Three areas, their groups, items and routes as in the spec's table; URLs unchanged                                | Met; a unit test compares the English labels and their order with the table                  | –     |
| Clicking an area opens its first visible item; empty areas hidden; permissions as before                          | Met                                                                                          | –     |
| Templates links to the store templates                                                                            | Met                                                                                          | –     |
| Sync health links to the sources page at its sync table, with the failing count as a badge                        | Fixed at the close-out: the sync table had no `sync` anchor, so the link opened the page top | –     |
| Full window, only the content container scrolls, rounded top-left corner on the darker background                 | Met at every width; the window never scrolls                                                 | –     |
| Logo toggles the menu and does not navigate                                                                       | Met                                                                                          | –     |
| Area switcher lines up with the content container; the dark pill slides                                           | Met from 720 px                                                                              | –     |
| Search centred in the remaining space; bell; avatar with account settings, language, theme, status page, sign out | Met; below 900 px the search icon sits beside the bell, as in the mockup                     | –     |
| Menu full and minimized (labels as tooltips); logo, edge strip and Cmd/Ctrl+B; arrow on keyboard focus            | Met                                                                                          | –     |
| Menu state per browser without a flash                                                                            | Met: the server renders the stored state                                                     | –     |
| Only the active item has the surface background; menu content slides on an area change                            | Met                                                                                          | –     |
| Workspace switcher at the bottom: workspaces, projects, all projects, new workspace, manage projects              | Met; its popover opens upward                                                                | –     |
| Studio forces the menu minimized and gives it back; viewer, TV mode and other routes unchanged                    | Met; the TV, kiosk and Studio canvas baselines are unchanged                                 | –     |
| Breakpoints 720, 900, 1020 and 1280 px as tokens                                                                  | Met                                                                                          | –     |
| Below 1020 px the search narrows                                                                                  | Met (440 px wide from 1280 px, 233 px at 920 px)                                             | –     |
| Below 1020 px secondary table columns drop                                                                        | Stage 2: there is no data table component yet                                                | #1066 |
| Below 900 px search is an icon and notifications are a bar at the bottom                                          | Met                                                                                          | –     |
| Phones: area switcher as a second row, menu drawer, flyouts as bottom sheets, modals docked to the bottom         | Met; the drawer closes on selection, Escape and the backdrop and holds the switcher          | –     |
| Everything works at 320 px                                                                                        | Met: no sideways scrolling                                                                   | –     |
| Command palette: pages, actions, named things, recent items, `>` for actions, keys, permissions, registry         | Met; on phones it is a top sheet without the key hints                                       | Owner |
| Notifications in the search pill: one object, queue, progress, undo, hover, click, live regions, reduced motion   | Met; Cmd/Ctrl+K works while a notice shows                                                   | –     |
| Bell lists failing sources with a dot                                                                             | Met                                                                                          | –     |
| Flyout, modal (the confirmation dialog on it), Escape, focus trap and restore                                     | Met                                                                                          | –     |
| Long pages: compact header with title and primary action pinned                                                   | Met                                                                                          | –     |
| Stage 1 components, Lucide icons, gallery by direct URL only, typeface and accent switcher in the gallery         | Met                                                                                          | –     |
| Motion with the Motion library                                                                                    | Not used: CSS transitions on the motion tokens do the work; no extra dependency              | Owner |
| Visual language: surfaces, shapes, density, status colours; contrast 4.5:1                                        | Met; muted text darker than the mockup for contrast                                          | Owner |
| Light, dark and system themes from the account menu, without a flash, within the CSP                              | Met                                                                                          | –     |
| Reduced motion removes all motion                                                                                 | Met: no transition or animation left in the shell                                            | –     |
| Old shell and the bare-element rules of `globals.css` removed; TV, kiosk and canvas CSS separate                  | Met                                                                                          | –     |
| `packages/ui` layered, without data, catalogs or workspaces; lint for raw colours                                 | Met; the old shell's files are deleted, so nothing can import them                           | –     |
| Tests: sizes, three browsers, the 48-combination matrix on the gallery and shell states, axe, journeys            | Met                                                                                          | –     |

Unrebuilt pages inside the new shell still use the old CSS and look
wrong in places, most of all in dark mode (the Overview's quick actions,
buttons on the sources catalogue). That is expected until their stage.

### Known gaps

Every deferred item from the stage 1 reviews, one line each, with the
stage that owns it. "Studio" is the separate Studio editor project.

- Every stage: visual budget. Stage 1 ends with 1,830 baselines (gallery
  1,200, shell 624, TV safety 6); the single CI job took 24 of its 30
  minutes, so CI now runs one job per engine, WebKit (the slowest) in
  shards, three workers each; the required check `visual` aggregates
  them. Update 2026-12-11: the gallery file alone ran 12 to 26 minutes on
  one worker (no `fullyParallel`, so a file was one unit), WebKit's second
  shard hit the 30-minute limit, and a shard count could not help. The
  visual config now runs fully parallel and WebKit has three shards;
  expected: every job about 10 to 15 minutes, setup (about 3) included.
  Update 2026-12-13: that was not enough (WebKit's gallery shard took 21
  to 26 minutes and was cancelled at 30; a whole-gallery test hit its
  120 s timeout in Firefox), because `--shard` cuts the test list into
  pieces of equal count and one shard held the wide-size gallery tests.
  Now the gallery spec registers its tests with the sizes innermost, so
  every shard holds every size, has its own jobs (WebKit four shards,
  Chromium and Firefox two) and a 10-minute limit per whole-gallery test
  in every engine (the page frame and editor frame tests keep 120 s);
  all other specs run in one job per engine (11 jobs; expected 6 to 10
  minutes each, setup included).
  Budget per stage: each visual job under about 15 of its 30 minutes
  (the one number, kept in `.github/workflows/ci.yml` beside the
  matrix) and at most about 400 new baselines; a page adds the reduced set (English, both themes,
  Chromium and WebKit). Past that, shard within an engine (`--shard`) or
  drop a size.
- #1273 (before the merge): on iOS the on-screen keyboard does not
  shrink `dvh`, so a bottom sheet with a focused field may sit under it;
  not checked on a real iPhone in stages 2 and 3.
- Studio: the Studio page keeps the old tokens through `tv.css`; its stage padding is 14 px, so the canvas is 12 px narrower between 900 and 1279 px.
- Studio: leaving during a save that is still running asks to discard although the save lands a moment later.
- Studio: the negative Cmd/Ctrl+B check in the Studio journey is weak.
- Stage 5: the off Switch thumb has low contrast in dark.
- Stage 5: a click on a Field's label opens a Select's popup.
- Stage 5: equal-width segments of SegmentedControl widen with the longest label.
- Stage 5: form components have no unit-level interaction tests (static markup only; behaviour is covered by e2e).
- Stage 5: Tabs' keyboard behaviour has no unit test (e2e only).
- Stage 5: the tabs' edge fade observes only the tabs present at mount.
- Stage 5: the tabs' edge fade does not reveal a focused, unselected tab under it.
- Stage 5: the tab list may jump after hydration on phones.
- Stage 5: the tabs' edge fade is left-to-right only.
- Stage 5: a disabled `asChild` Button's inert span passes `tabIndex`, `type`, `form`, `name` and `value` through and drops the child's `target`, `rel`, `data-*` and ref.
- Stage 5: a Spinner present at first render may not be announced.
- Stage 5: raw px sizes remain in the shell (menu row padding, area switcher, edge toggle, logo text) and in `eyebrow` (11 px, no type token).
- Stage 5: focus containment stops at the document, so a document-level key listener would hear keys from inside a layer (none exists).
- Stage 5: the layer stack registers a child before its parent when both open in one render with `defaultOpen`.
- Stage 5: one press dismissing one layer depends on the stack's press listener registering before Base UI's.
- Stage 5: after a press that closed a layer, the stack ignores outside presses until the next pointerdown, so a synthetic click in between (keyboard or script) would be ignored once.
- Stage 5: the gallery's axe runs exclude Base UI's focus guards for every check, not only for layers.
- Stage 5: the palette reads the phone size once per render.
- Stage 5: the palette rebuilds its commands on every shell render.
- Stage 5: the shortcut marks on `<html>` are on or off, not counted, so two providers would clear each other's.
- Stage 5: a notice replaced while it has keyboard focus loses its hold on the timer.
- Stage 5: a synthetic pointermove may hold a notice's timer.
- Stage 5: the raw-colour lint rule has false positives on strings like `"#add"`.
- Stage 5: an import that names a test file with its extension (`…/button.test.tsx`) still resolves in bundlers; only extensionless test imports are blocked.
- Stage 5: `tsc -b` still writes an unused `dist` for `packages/ui`.
- Stage 5: two 300 ms waits before negative checks in `shell-navigation.spec.ts`; fixed 20 and 50 ms sleeps in unit tests (`workspace-switcher.test.tsx`, `lib/i18n/test-render.tsx`, `command-palette.test.tsx`).
- Stage 5: `ShellPalette` has no unit test (its parts and the palette view have).
- Stage 5: `tv.css` was checked on its six pages only; its baselines are named `-light`.
- Stage 5: the gallery's catalog ships with every page: the root layout's provider passes the whole catalog, and the client i18n module imports all catalogs for its English fallback (about 10 to 15 KB per language); a gallery-scoped catalog needs that fallback split first.
- Stage 5: content scroll restoration keys Back and Forward by the Navigation API's entry key; browsers without it fall back to per-URL positions, best effort.
- Stage 5: `app-shell.test.tsx` reads SSR attributes in a fixed order.
- Stage 5: the flyout footer journey checks button height only, not width.
- Stage 5: the open-menu baselines show the popover alone; its placement is checked only by e2e bounds.
- Stage 5: the gallery's tokens labels wrap in Firefox and WebKit, and the px values in the gallery's tokens section repeat `tokens.css`.
- Stage 5: gallery sections stretch to their grid-row neighbour.
- Stage 5: one regeneration once drew the old paper-coloured 1 px edge row in dark gallery baselines; not reproduced since.
- Stage 5: `values-dashboard.ts` hard-codes `data_generations.created_at`; its held-request handler does not abort when the fetch throws.

Since the split of 2026-12-23 these lines belong to stage 6, except those
the Studio's design takes (its section "Open issues this stage closes or
touches").

Closed at the close-out, no action:

- Fixed at the final review (#1068): stacking by open order; native
  attributes on every component; the Flyout's dirty-without-handler,
  hidden first focus and footer touch targets; the page header's primary
  action going inert while visible; the palette's stale lists; a notice
  action running twice; scroll positions on Back and Forward; leave
  guards for dirty flyouts; Ctrl+K on Apple systems; the project-switch
  lock per instance; the lint scope (inverted: all of `apps/web/src` but
  `LEGACY_WEB`), named and arbitrary colours, breakpoints and durations,
  new stylesheets; the visual CI job split per engine; the Command and
  Drawer gallery sections; a skip link; ADR 0033's Motion and CI claims.
- Closed by ruling: the focus ring is one `focus-ring` on `--accent`
  (Task 5's "form focus ring uses --accent, not ink").
- Fixed here: the `notice-rest` flake; `confirmIn` without a description; the label test checking truthiness only, and a menu key missing from the model being caught only by the shape test (now one test compares the whole menu with the spec's table); the `styles.css` header; ADR 0033's line wraps; a duplicated comment in `gallery.visual.spec.ts`; `shell-palette.spec.ts` waits with the shared hydration helper; Firefox page crashes in the notifications check's axe run, caused by the close-out's own `toBeVisible` wait (now a count), and its clock pause failing under load (now read again).
- Closed by stage 4: tokens outside the root layout (`app/global-error.tsx` renders its own `<html lang data-theme="system">` with the admin stylesheet and the fonts' classes, `global-error.test.tsx`; #1389); the account page's sign-out error is rendered and tested on the page (`account-cards.test.tsx`; #1385).
- Fixed by earlier tasks: shadcn aliases verified (Task 2); react in `packages/ui` (Task 4); image pinned by digest, `visual.sh` readiness loop and no `npx` outside the lockfile, `visual` in the CI list (Task 3); bare-element rules and `revert-layer` overrides gone, TV notices styled by `tv.css` (Task 8); Escape with a Select open in a flyout, flyout and modal touch targets, modal inline styles (Task 6); sign-out and the minimized menu's empty room (Task 9); German mid-word breaks and one focus ring (Task 5).
- Intended: Tailwind's default radius and ease names removed; Tailwind's theme writing `--x: var(--x)` (tokens.css wins, styles.css says why); axe also checks WCAG 2.1; `snap`'s extra mask argument; menus as popovers, not `role=menu` (Task 9 review).
- Not a defect today: numeric `duration-*` and `animate-*` are unused (motion uses the tokens or `motion-safe:`); the "could not switch to" notice with an empty project name is unreachable (the name comes from the list the row came from); the 27 ms timer jitter in the TV checks is inside a 500 ms margin and CI is green.
- Information only: `@babel/runtime`'s age at install (now old enough); WebKit axe timeouts under load (`test.slow`); the unrelated `developer-products` and `workspace-gone-routes` flakes (not seen in the close-out runs); Firefox in the container crashing on role queries (tests use CSS and test-id locators); `pnpm visual:update` keeping sub-threshold changes (documented in `CLAUDE.md`); pairing a screen from the palette needs `devices:manage` (permission rule).
- Filed: unordered per-connection notices (#1054).
- Fixed after the final review (#1069), before any stage 2 page: the
  lint allow list names the legacy workspace folders one by one, so the
  workspace layout, the Overview and new folders are covered; native
  attributes on PageHeader, Breadcrumb, Tooltip, the Command parts,
  PopoverGroup and the separators; the current menu item's shadow
  (`shadow-raised`; lint now refuses a shadow that is not a token);
  content scroll on a navigation that changes only the query; the
  freshness journey's comments on the lost click.

### Open for the owner

Stage 1 decisions to confirm or change (each is small):

- On phones the palette is a sheet at the top, without the footer of key
  hints (they are keyboard-only, and German wraps at 320 px).
- Muted text is darker than in the mockup, for 4.5:1 contrast.
- The area switcher hides its icons below 900 px.
- `cmdk` brings an unused dialog (about 18 KB gzip) into the shell's code.
- With German labels, a page header's actions wrap under the title even
  at 1280 px.
- Motion is CSS transitions on the motion tokens, not the Motion library
  the spec names.

## Issues, stage 2

Plan:
[Data area](../superpowers/plans/2026-12-08-web-ui-data-area.md), on the
[stage 2 spec](../superpowers/specs/2026-12-08-web-ui-data-area-design.md).
One row per task; each task is one issue and one PR.

| Task | Issue | Issue title                                                    | PR    |
| ---- | ----- | -------------------------------------------------------------- | ----- |
| 1    | #1073 | TV safety net for every widget type                            | #1074 |
| 2    | #1075 | One prop naming for packages/ui                                | #1076 |
| 3    | #1079 | Stage 1 carry-overs the tables and headers need                | #1082 |
| 4    | #1085 | DataTable, Pagination, Toolbar                                 | #1086 |
| 5    | #1080 | Card, KeyValueList, CodeBlock                                  | #1081 |
| 6    | #1089 | Stepper and WizardFrame                                        | #1090 |
| 7    | #1091 | PageState                                                      | #1092 |
| 8    | #1083 | SplitPane                                                      | #1084 |
| 9    | #1093 | StatTile as a toggle, and link tabs                            | #1096 |
| 10   | #1077 | Workspace sync runs endpoint                                   | #1078 |
| 11   | #1103 | Sync health page, and the page test harness                    | #1104 |
| 12   | #1106 | Connected list                                                 | #1108 |
| 13   | #1115 | Connection detail: frame and Overview tab                      | #1117 |
| 14   | #1119 | Connection detail: Datasets and Sync tabs                      | #1120 |
| 15   | #1101 | Connection form parts                                          | #1102 |
| 16   | #1121 | Connection Settings: general, sign-in, danger zone             | #1122 |
| 17   | #1128 | Connection Settings: signed keys and App Store panels          | #1129 |
| 18   | #1133 | Connection Settings: Apple Ads, Search Console, store settings | #1134 |
| 19   | #1144 | Add source wizard                                              | #1145 |
| 20   | #1159 | Custom APIs: list, detail, connect                             | #1162 |
| 21   | #1163 | Custom API builder: frame and step in the URL                  | #1165 |
| 22   | #1171 | Custom API builder steps: Basics, Login, Request               | #1173 |
| 23   | #1174 | Custom API builder steps: Response, Paging, Review             | #1175 |
| 24   | #1116 | Data & measures workspace                                      | #1118 |
| 25   | #1105 | Editor building blocks                                         | #1107 |
| 26   | #1126 | Preparation editor and step form: split                        | #1127 |
| 27   | #1130 | Preparation editor: new frame                                  | #1131 |
| 28   | #1135 | Preparation step forms (1 of 2)                                | #1137 |
| 28   | #1136 | Preparation step forms (2 of 2)                                | #1138 |
| 29   | #1150 | Model editor: split                                            | #1151 |
| 30   | #1156 | Model editor: frame, tables, relationships, preview            | #1158 |
| 31   | #1164 | Model editor: measures and dimensions                          | #1166 |
| 32   | #1168 | Reference table editor                                         | #1169 |
| 33   | #1184 | Data area: cleanup and stage 2 close-out                       | #1186 |

Fixes during the stage, outside the task list: DataTable column widths,
row detail and Pagination focus (#1109, #1110, #1123 in #1125); steady
tables on hydration and names before chips on phones (#1140, #1160 in
#1172); flaky journeys (#1132 in #1139, #1141 and #1142 in #1143, #1153
in #1157); the items fixtures' retention (#1113); visual CI headroom
(#1154 in #1155, #1176 in #1177); 44 px touch targets for segments and
CodeBlock's Copy (#1178, #1179 in #1183).

## Stage 2 close-out

Stage 2 ends with the Data area rebuilt on `@netrics/ui`: Connected, Add
source, a source's page, Custom APIs and their builder, Data & measures
with its three editors, and Sync health. `sources.css`, `custom-api.css`
and `data.css` are deleted; `LEGACY_WEB` holds no Data folder, only single
files that callers outside the area still import, each with its stage
(the shared expression builder, format editor and connector icon of the
Studio: stage 5; the publish dialog of the Build area and the Overview's
OAuth banner: stage 3). The few rules the Studio's row filter and measure
fields still need moved into `studio.css` unchanged; the Studio panels
render as they did with `data.css` loaded (and no longer depend on having
visited a Data page first).

The close-out ran every check on the branch: unit tests (11,063 passed, 6 skipped), the web
build check, the OpenAPI check, every journey in English and German
(771 passed, 5 skipped), and the full visual matrix in Chromium, WebKit and Firefox
(all passed). No timing-sensitive test failed in these runs (#1087,
#1114 and #1180's "renders 500 rows" stayed green).

**Expected failures:** none. No journey is marked `test.fixme`; the five
skipped journeys are language-specific on purpose (a German check in the
English project and the reverse, and the live screen journey, which pairs
once per run).

### Baselines and engine time

Stage 2 added 662 baselines (2,492 now, 1,830 at its start), against a
budget of about 400 that the planning rulings raised to about 450:

- gallery: 447 (nine new sections in the full matrix, 48 each: cards,
  split pane, tables, wizard, wizard in a page, form steps, page state,
  combobox open, editable grid; the editor frame's reduced set of 11;
  four "disabled reason open" images);
- the rebuilt pages: 212 (20 page states, 10 each in the reduced set, and
  the Connected list 12);
- TV safety: 3 (the widgets dashboard on TV, kiosk and Studio canvas);
  the six older TV safety baselines are byte-identical.

The overrun is the component rule (every new section in the full
matrix). Cheapest cut if the budget is firm: the wide size of the stage
2 sections (minus 108), whose laptop and wide images differ only in
width (see stage 1's known gaps).

#1100 is fixed: each gallery section is snapped on a whole pixel, so a
section above that grows by a fraction no longer moves the baselines
below it. That retook 939 gallery images once (sub-pixel shifts only).

Engine time on CI (#1186, three workers per job): Chromium gallery 8.3
and 5.5 minutes, pages 10.7; Firefox gallery 6.1 and 6.2, pages 6.6;
WebKit gallery 6.8, 6.9, 8.8 and 7.5, pages 11.8. Every job is well
under the 20-minute budget. Locally (four workers, one run per engine,
all specs): Chromium 15.9, WebKit 26.9, Firefox 12.6 minutes.

### Spec walk

The stage 2 spec walked section by section in Chromium against a seeded
workspace (every source state, 68 sync runs, a reference table, a
preparation, a model, four custom APIs): Connected (with a filter and the
old `#sync` anchor), Add source, a source's four tabs (a typed unknown
tab, a missing source), Custom APIs (list, detail, builder, new), Data &
measures (list, the three editors, a deleted model), Sync health (a page
past the end, a result filter). Light and dark, English and German, at
320, 375, 768, 1280 and 1920 px (480 screenshots), axe at 375 and
1280 px, the keyboard once per page.

| Spec section                                                                                                                     | State                                                                                                   | Issue |
| -------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ----- |
| Width: full-width list, detail and editor pages; forms, settings and wizard steps in a 720 px column                             | Met                                                                                                     | –     |
| List page: header, filter tiles as toggles, toolbar, table; whole row a link, row menu a separate stop                           | Met                                                                                                     | –     |
| Column priority below 1020 px, two-line rows on phones                                                                           | Met (closes #1066 in substance)                                                                         | #1066 |
| Sorting on the client with `aria-sort`; pagination "1–25 of N", page numbers from 720 px; `?page=` past the end clamps           | Met                                                                                                     | –     |
| Skeleton, empty state with the primary action, filtered-empty with "Clear filters"                                               | Met                                                                                                     | –     |
| Numbers end-aligned with tabular figures; relative times with the absolute time as tooltip and title                             | Met                                                                                                     | –     |
| Tiles summarise above the table                                                                                                  | On phones the tiles fill the first screen (one per row) and push the table below it                     | #1187 |
| Detail page: header, one problem banner, tabs as URLs; unknown `?tab=` shows the default                                         | Met                                                                                                     | –     |
| Connection page in four tabs, every old card placed; old anchors open their tab                                                  | Met; no pause (ruled), "Next sync" for "used on" (ruled)                                                | –     |
| Wizard: back/cancel, title, Stepper, column, pinned footer; done steps clickable; `?step=`; leave guard; "Step 2 of 4" on phones | Met (Add source, custom API builder)                                                                    | –     |
| Connector grid as cards with search and category                                                                                 | Met                                                                                                     | –     |
| Editors: full width, header with status and Save/Publish, two panes with a remembered divider, stacked tabs below 1020 px        | Met (preparation, model, reference table)                                                               | –     |
| Sync health at `…/sync`, `sources#sync` redirects, tiles for the period, one table of runs, filters, paged                       | Met; the tiles follow one Period select (ruled)                                                         | –     |
| Whole-page states: error, no-access, not-found; loading as the page's skeleton                                                   | Met                                                                                                     | –     |
| No horizontal scrolling at 320 px; axe clean                                                                                     | Met on every walked page, both themes and languages                                                     | –     |
| Keyboard only                                                                                                                    | Met: row links then their menus, tiles, toolbars and tabs in reading order; no focus on anything hidden | –     |
| The menu's Sync health badge and the Needs attention tile                                                                        | Count differently (the badge includes unfinished setups)                                                | Owner |
| `sources.css`, `custom-api.css`, `data.css` deleted, Data folders out of `LEGACY_WEB`                                            | Met                                                                                                     | –     |
| TV, kiosk and Studio canvas baselines unchanged                                                                                  | Met: the six older baselines byte-identical, three new                                                  | –     |

### Known gaps

Open issues of the stage, with the stage that owns each:

- #1181: the reference editor's number reading and a single value's
  standing answer; fixed during stage 3 (#1203).
- #1161 (stage 5): one endpoint for a custom API's connections with
  their state.
- #1170 (stage 5): manual tables accept empty keys and name no value for
  a duplicate key in the API.
- #1182 (stage 5): a cast step's rejected-rows count is shown nowhere.
- #1146 (stage 5): a model or preparation delete answers "try again"
  under load from other workspaces.
- #1087 and #1114 (stage 5): unit tests that fail under parallel load
  (`kiosk-client.test.ts`, `workspace-gone-routes.test.ts`) or depend on
  the wall clock (`time-grain-journey` near 08:00 UTC).
- #1066: closed (tables drop columns below 1020 px, #1086).

Filed from the spec walk: #1187 (filter tiles fill the first screen on
phones), done in stage 3.

### Open for the owner

Asked by the spec, to decide after seeing the pages:

- The connection page as four tabs (Overview, Datasets, Sync, Settings)
  versus one long ordered page.
- The wizards' 720 px content column versus the full width (Add source's
  first step, the connector grid, already uses the full width).
- Sync health as its own page (`…/sync`, in the menu and the bell)
  versus a tab or section of Connected.
- The Textarea's minimum height of 96 px (stage 1 gap, unchanged).

Asked during the stage, not answered yet:

- Publishing a model or preparation that nothing uses: skip the
  confirmation? Both ask today ("Nothing uses this yet").
- Real saved drafts for the custom API builder ("drafts you can come back
  to"): until decided there is no "Save draft" button; the builder keeps
  its draft per browser tab, as before (#1165).
- The Visual/Formula toggle's screen-reader name: "Show as" or "Edit as"
  (the expression field says "Edit as").
- "Measure type" as the name of the measure flyout's first select (was
  "Calculation", which the formula builder also uses) (#1166).
- Unarchive for custom API definitions (the list shows archived ones
  with "Show archived").
- Two "Sync now" buttons on a connection's page: keep both or one.
- Needs attention: the Connected list's tile does not count unfinished
  setups (they are under "Setting up") while the shell's badge does, so
  the badge can say 3 while the tile says 2 (#1108).
- The pressed filter tile's strength (fill surface, hairline, ink label
  and a check mark; no accent colour) (#1096).
- The range control on Sync health: one "Period" select (24 hours, 7 or
  30 days) for tiles and table together (#1104).

Visible choices made by the tasks, each listed in full in its PR body
(review them on the running app):

- Components (#1081, #1082, #1084, #1086, #1090, #1092, #1096): Card,
  CardLink and CardOption looks (hairline, no shadow, the danger zone in
  muted red); KeyValueList term beside value from 720 px; CodeBlock never
  wraps, Copy says "Copied" only when the clipboard took it; SplitPane's
  hairline divider with a grip, "Edit | Preview" tabs below 1020 px,
  remembered per browser; DataTable with no zebra stripes, the whole row
  a link, the row menu shown on hover or focus (always on touch), phone
  rows of two lines, Pagination with at most seven entries; Stepper
  markers and the phone's "Step 2 of 4" bar; PageState icons (no lock
  icon) and no entrance animation; disabled-with-reason controls at 45 %
  with a tooltip above.
- Sync health (#1104): one Period select; tiles Runs, Succeeded, Failed,
  Running and "Sources failing" (a count only); 25 runs a page; Mode,
  Rows written and Error from 1020 px; Started relative with the absolute
  time as tooltip.
- Connected (#1108): tiles All, Healthy, Needs attention, Setting up (no
  Paused, Finding 4); Connector and version gives way first; Next sync
  says "Paused" while credentials fail; pages of 50; the row menu Open,
  Sync settings, Settings; the catalogue left the page (it is Add
  source's first step); notices for finished results, lasting banners
  for results to act on.
- Connection page (#1117, #1120, #1122, #1129, #1134): "Sync now" as the
  header's primary action for everyone (disabled with the reason);
  Reload history and Disconnect/Delete in the header's menu; Overview
  tiles Last successful sync, Rows, Interval, Next sync ("Used on"
  replaced, Finding 5); Datasets with a Switch per row; the Sync tab's
  Schedule, History and Sync runs cards, no pause control; Settings as
  cards in a 720 px column, keys replaced in flyouts, a refused key no
  longer opens its form by itself; Search Console properties as cards;
  the custom API update review as its own page.
- Add source (#1145): the Stepper Choose source, Connect, Choose data,
  Done; the connector grid as cards with search and category in the URL;
  a "done" step with Build a dashboard, Add another source, Open source.
- Custom APIs (#1162, #1165, #1173, #1175): the list's columns and the
  hidden archived ones; the definition's tabs Builder (default),
  Connections, History; the builder's six steps with a full-width
  Stepper and a "Before you continue" list; no "Save draft"; Discard
  asks only when something would be lost; the read-only question before
  a JSON-body test is a modal.
- Data & measures (#1118, #1131, #1158, #1166, #1169): tabs Tables,
  Preparations, Models ("Datasets" renamed "Tables"); a table's row opens
  a read-only preview; New is a menu; the editors are full-width pages
  with the name as title, a status chip, Publish primary and Save draft
  beside it (in the menu on phones); the preparation's steps as rows with
  a menu; the model's four tabs with error marks; measures and
  dimensions as tables with flyouts; the reference table's fields table
  and editable rows grid, Save asking nothing (as before).

## Issues, stage 3

The Build area (Overview, Dashboards, Templates, Goals, Themes, Screens
and their flows). Design:
[Build area](../superpowers/specs/2026-12-13-web-ui-build-area-design.md).
Plan:
[Build area](../superpowers/plans/2026-12-13-web-ui-build-area.md), 29
tasks on the integration branch `redesign/web-ui`, one issue and one PR
each. Its first tasks closed the issues carried over from stage 2:
#1152, #1185, #1187, #1192, #1180 and #1124.

| Task | Issue | Issue title                                                                                      | PR    |
| ---- | ----- | ------------------------------------------------------------------------------------------------ | ----- |
| 1    | #1201 | Safety net: shared page helpers, visual harness, lint list                                       | #1204 |
| 2    | #1152 | Shallow URL writes keep the Back guard; `useFlyoutParam`                                         | #1216 |
| 3    | #1185 | 44 px on phones by default; `PageHeader` actions typed                                           | #1224 |
| 4    | #1187 | Filter tiles on phones, pressed state (#1192), chip under the name (#1180)                       | #1231 |
| 5    | #1222 | SlideThumbnail, MediaCard, CardGrid                                                              | #1223 |
| 6    | #1229 | ProgressBar, ColorField, RatioGlyph, the pairing code input, checkbox rows                       | #1230 |
| 7    | #1124 | The secret field in the package                                                                  | #1242 |
| 8    | #1225 | Combobox with a caller's search and "more"; useFilterValues                                      | #1226 |
| 9    | #1233 | Publish impact on Modal for Build; StoreUpdateSummary and the OAuth outcome banner on components | #1235 |
| 10   | #1258 | Screens list, and the shared screen pieces                                                       | #1259 |
| 11   | #1265 | Screen flyout: health, settings, scope, revoke                                                   | #1266 |
| 12   | #1275 | Pair a screen: flyout, /devices/approve, entry points, one pairing helper                        | #1276 |
| 13   | #1264 | Dashboards list                                                                                  | #1270 |
| 14   | #1294 | Create dashboard flyout                                                                          | #1295 |
| 15   | #1289 | Show on screens flyout                                                                           | #1291 |
| 16   | #1298 | Dashboard page: chrome, states, heading level                                                    | #1299 |
| 17   | #1300 | Overview                                                                                         | #1305 |
| 18   | #1255 | Goals                                                                                            | #1257 |
| 19   | #1251 | Themes list and the "New theme" flyout                                                           | #1252 |
| 20   | #1284 | Theme editor                                                                                     | #1286 |
| 21   | #1301 | Templates index, the new route and the menu                                                      | #1304 |
| 22   | #1309 | App Portfolio install wizard                                                                     | #1310 |
| 23   | #1311 | Developer Portfolio install wizard                                                               | #1314 |
| 24   | #1318 | Installed App Portfolio: tabs Apps, Products, Identity                                           | #1319 |
| 25   | #1320 | Developer Portfolio products: table, flyouts, one publish Modal                                  | #1321 |
| 26   | #1247 | Template update: split, no behaviour change                                                      | #1249 |
| 27   | #1277 | Template update: frame, Stepper, Review step                                                     | #1278 |
| 28   | #1285 | Template update: Publish, Copy, Compare, Switch screens                                          | #1287 |
| 29   | #1325 | Cleanup and stage close-out                                                                      | #1326 |

Fixes during the stage, outside the task list: the stage 2 review's
follow-ups (#1208 in #1209, #1211 in #1215, #1217 in #1219, #1218 in
#1221, #1206 and #1213 in #1214, #1181 in #1203, #1197 in #1205); a
caller's element read in development (#1227 in #1228); paging replaces
the history entry (#1239 in #1243); an untouched new item is not unsaved
(#1240 in #1244); save conflicts keep the draft (#1207 in #1308); a
revoked screen takes no changes (#1271 in #1296); focus after a delete
(#1274 in #1280; #1267 in #1268); journeys that waited too little
(#1236 in #1237, #1250 in #1261, #1279, #1290 and #1283 in #1297, #1316
in #1317); CI: e2e shards per language (#1246 in #1262), the
development-mode journeys (#1241 in #1245, #1269), the docker legs
(#1292 in #1293); the plan's hand-over after the split (#1253 in #1254);
the outage from two failed syncs in a row (#1193 in #1196).

### Contracts, schema and the merge to `main`

> **For the merge of `redesign/web-ui` to `main`:** the stage carries a
> database migration (`0112_failed_syncs.sql`) and API changes the web app
> relies on. The migration runs with the API's release, and **the API
> deploys before the web app** (ADR 0013): the web app reads the new
> optional `failedSyncs` field and the `device_revoked` answer.
>
> **Stage 4 adds** migrations `0113_email_confirmation.sql` (the budget's
> table `email_confirmation_sends`; every existing account counts as
> confirmed) and `0114_terms_acceptance.sql` (three nullable columns on
> the login record `auth."user"` and the same three on `users`); both run
> with the API's release. **Stage 4 itself needs no deploy order:** a new
> web app on an old API shows no confirm step and no terms box (the old
> API reports neither), and an old web app on the new API works, except
> that on an installation that sends mail a new account's "Create
> workspace" is refused with the general error until the new web app is
> live. "API first" stays for stage 3's `0112` and its API changes. The
> windows and the operational rules are listed under "Stage 4 at the
> merge" below.

The stage was planned without a contract change, but three of its fixes
(#1196, #1209, #1296) changed the API, its contract and the schema, and
one more (#1205) the API's behaviour:

- **Migration `0112_failed_syncs.sql`** (#1193 in #1196): two columns on
  `connection_state` (`failed_syncs`, `failed_sync_job_id`) and a backfill
  `UPDATE` from `consecutive_failures`. Forward-only; it sets a 5 s
  `lock_timeout`, so a busy table fails the migration (to be re-run)
  instead of queueing every request behind it.
- **`failedSyncs`** (#1193 in #1196, #1209): a new optional field of a
  connection's state view, the failed syncs in a row (a sync with its
  retries counts once). The API's `health` keeps its meaning; the admin
  pages show an `outage` with fewer than two as "Sync failed"
  (`displayHealth`). Optional on purpose: a web app of the previous
  release parses the view strictly while the API deploys first.
- **409 `device_revoked`** (#1271 in #1296): `PATCH …/devices/:id` refuses
  a revoked device for every field, where it answered 404 or applied the
  change. New in the contract: `DEVICE_REVOKED`, `UPDATE_DEVICE_CONFLICTS`
  and `updateDeviceErrorResponseSchema`.
- **The sync-run "failed" rule** (#1208 in #1209): a run stopped by the
  provider's request limit no longer counts as failed in sync-run lists,
  the Failed tile, the `result=failed` filter and the failing
  connections.
- **Custom API drafts** (#1197 in #1205): the draft check also refuses a
  base URL with a login written without a scheme and login headers under
  the login method's own headers; archive and restore change the row in
  one guarded statement. No contract shape changed.
- **OpenAPI** (`packages/contracts/openapi.json`): `failedSyncs` in the
  connection views and the device update's 409 schema; the tvOS client is
  generated from it.
- **Address confirmation, the server** (#1337, Task 4 in #1338): migration
  `0113_email_confirmation.sql` (the table `email_confirmation_sends`,
  installation-level and without `UPDATE` for the app role, and every
  existing account marked confirmed, under a 5 s `lock_timeout`); the
  route `POST /v1/email-confirmation`; 403 `email_not_confirmed` on
  `POST /v1/workspaces` and `POST /v1/bootstrap` when the installation
  sends mail; `emailConfirmation` in the setup status (default `"off"`)
  and `user.emailConfirmed` in `/v1/me` (default `true`); the library's
  `/api/auth/send-verification-email`, `/verify-email` and
  `/change-email` answer 404. The migration runs with the API's release;
  with the contract's defaults neither order of the two deploys opens
  anything. An installation whose `SMTP_URL` is set but wrong gates new
  accounts that can get no mail; the operator fixes or unsets `SMTP_URL`.
- **Resend and change of an unconfirmed address** (#1337, Task 5 in #1343):
  `POST /v1/me/email-confirmation` mails the session's own address a new
  link (204 also for a confirmed account and without mail, nothing sent
  then); `PATCH /v1/me/email` moves an unconfirmed account to another
  address, the login record and the app's user row in one transaction with
  the installation audit event `auth.email_changed` (the same transaction
  deletes the account's outstanding password-reset links), and mails the new
  address (403 `email_confirmation_off` without mail, 403
  `email_already_confirmed`, one 400 `email_unusable`). Both draw on one
  budget in `email_confirmation_sends`: 5 mails in 15 minutes per account
  and per client address, sign-up's own mail counted as the first but never
  refused (sign-ups themselves are bounded only by the sign-up rate limit,
  20 in 10 minutes per client address) (429
  `email_send_limit`), and at most 3 changes per account in 24 hours, an
  attempt refused as taken included (429 `email_change_limit`); a mail
  that is not delivered answers 502 `email_delivery_failed`. The library's
  rate rules for its closed `/send-verification-email` and `/change-email`
  are removed. No migration (the table is `0113`'s); no deploy order
  needed.
- **Terms acceptance, the server** (Task 6 in #1345): two optional API
  values, `NETRICS_TERMS_URL` and `NETRICS_PRIVACY_URL` (https, at most
  2,048 printable ASCII characters, no space; both or neither, else the
  API does not start); `terms` in the setup status (`{ termsUrl,
privacyUrl }`, default `null`). With both set, every account creation
  but the first setup (open sign-up and an invitation's sign-up alike)
  must carry `x-netrics-terms-accepted` equal to the terms address, one
  space, the privacy address, compared exactly; otherwise 400
  `TERMS_NOT_ACCEPTED` and no account. The first-setup owner is exempt
  because the setup token was consumed for that account, never because a
  setup-token header was sent. Migration `0114_terms_acceptance.sql`:
  three nullable columns (`terms_accepted_at`, `terms_url`,
  `privacy_url`) on the login record `auth."user"` and on `users`, no
  backfill, every lock under a 5 s `lock_timeout`. The configured
  addresses and the server's time are written in the same insert that
  creates the login record (the library's `additionalFields`, which
  refuses them in a sign-up or update body and leaves them out of its
  answers), and copied to `users`, with the installation audit event
  `terms.accepted`, by whichever path provisions the domain user (the
  sign-up hook, or the session's self-heal if that hook failed), exactly
  once. Neither `/v1/me` nor the library's session answer exposes them;
  no contract changed for this. The migration runs with the API's
  release.
  **Deploy window:** both values are unset by default, and while they are
  unset the API asks for nothing, so the API can deploy before or after
  the web app. Once they are set, the API refuses every sign-up and
  invitation sign-up that does not send the header, and the web app of
  the previous release sends none: setting them while that web app is
  still live refuses every new account there until the new web app is
  live. So the hosted service sets the two addresses only after the new
  web app is live, and self-hosters set them (if at all) after upgrading
  both images. Publish the legal texts under addresses that change with
  the text: the stored addresses are what tells the versions apart, and
  nobody is asked again when they change.
- **Replacing an open invitation** (Task 21 in #1377, an authorisation
  fix on the route the Team page builds on): inviting an address that has
  an open invitation in the workspace replaces it, as before (its link
  stops working), but now only when the caller may revoke that
  invitation by `DELETE`'s own rule (only owners manage owner
  invitations); otherwise `POST /v1/workspaces/:id/invitations` answers
  403 `invitation_not_replaceable` and changes nothing. Every
  replacement is audited in the same transaction as the creation:
  `invitation.revoked` (metadata `reason: "replaced"`) for each replaced
  invitation, and `replaces` on the new one's `invitation.created`.
  Invitations for one address are serialised per workspace (a
  transaction-scoped advisory lock), so two replacements at once leave
  one open invitation. No migration; the contract's shapes are
  unchanged (the 403's description in `openapi.json` names the code).
  The previous web app has no handling for the new code and shows the
  API's generic message.

#### Stage 4 at the merge

What stage 4 changes in the contract, all with defaults that a web app of
the previous release parses:

- In the setup status: `emailConfirmation` (`"required"` or `"off"`,
  default `"off"`) and `terms` (`{ termsUrl, privacyUrl }`, default
  `null`); in `/v1/me`: `user.emailConfirmed` (default `true`).
- Three new routes: `POST /v1/email-confirmation` (confirm with a link's
  token), `POST /v1/me/email-confirmation` (send the link again) and
  `PATCH /v1/me/email` (correct an unconfirmed address).
- Three library routes closed (they answer 404):
  `/api/auth/send-verification-email`, `/verify-email` and
  `/change-email`.
- The error 403 `email_not_confirmed` on the two create routes,
  `POST /v1/workspaces` and `POST /v1/bootstrap`, where the installation
  sends mail; 403 `invitation_not_replaceable` on
  `POST /v1/workspaces/:id/invitations` (above).

The windows between the two deploys, and what the operator does:

- **Accounts made on the old API after `0113` ran.** The migration marks
  every account that exists when it runs as confirmed. An account that
  the previous API creates after that (the migration has run, the new
  API is not serving yet) is unconfirmed and was mailed nothing. On an
  installation that sends mail it meets the confirm step at its first
  "Create workspace" and gets its link with "Send the link again".
- **A new sign-up between the API deploy and the web deploy.** The new
  API mails a link to `/confirm-email`, which the previous web app does
  not serve. The link works for 24 hours: once the new web app is live
  it works, and "Send the link again" sends a fresh one.
- **The two terms addresses** (`NETRICS_TERMS_URL`,
  `NETRICS_PRIVACY_URL`) must be plain ASCII `https` addresses (the API
  does not start otherwise) and are set only after the new web app is
  live: with them set and the previous web app live, every sign-up is
  refused. The hosted service checks its sending domain's records with a
  real sign-up before the address gate is on (its private runbook, not
  this repository).
- **The reset mail is sent without the request waiting for it** (Task 13,
  in `apps/server/src/auth/index.ts`): the answer comes as fast for an
  address with an account as for one without, and a failed send is
  logged by the request's own line ("password reset email not sent")
  with the error's name only: no address, link or token. The mailer's own
  failure line (`apps/server/src/mail/mailer.ts`, SMTP failure or SMTP
  not configured) still names the recipient's address until #1367 is
  fixed. The reset page no longer says that the mail could not be sent.
- **Re-inviting an address** replaces its open invitation only if the
  caller may revoke that invitation (403 `invitation_not_replaceable`
  otherwise), and every replacement is audited (Task 21, above).
- **TV mode, the Studio and kiosk addresses** show an unknown page as a
  bare "404" heading and one line, and a render error in TV mode as one bare
  line: no frame, no link, no button (`app/not-found.tsx` through
  `lib/screen-surface.ts`, Task 19). The response status is 404 for a kiosk
  address but 200 for an unknown dashboard in TV mode or the Studio (#1390),
  and 200 for the TV render error (the `[dashboardId]/loading.tsx` state
  streams first). The Studio's render error keeps its Retry and its way back
  (in the old style until stage 5, #1396).
- **The sign-in page's `next`** (`safeNextPath`, `web/lib/next-path.ts`)
  is hardened against control characters and other values that would
  leave the site, and refuses `/api` paths (Task 11). The fix is on this
  branch; `main` keeps the previous check until the merge.
- **`/gallery`** is reachable in production builds, as before (no index,
  no link to it). Every example there is inert: the entry examples,
  including first setup's, send nothing (Task 14).

## Stage 3 close-out

Stage 3 ends with the Build area rebuilt on `@netrics/ui`: the Overview,
Dashboards and the dashboard page, Create dashboard, Show on screens,
Templates (the new index, the two install wizards, the installed App
Portfolio, the Developer Portfolio's products, the template update),
Goals, Themes and the theme editor, Screens, the screen flyout and
pairing (also `/devices/approve`). `dashboards.css`, `goals.css` and
`screens.css` are deleted. `globals.css` has no Build rule left, and no
rule for a class that no code names (the close-out also removed the Data
area's and the old settings' leftovers, such as the old key file field,
the OAuth choice rows and the retention fields); what it keeps is read
by the dashboard surfaces, the Studio or the pages of stage 4.
`globals-css.test.ts` pins the removed and the kept classes and fails on
a class that no code in `apps/web` or `@netrics/ui` names, whole or
through a className template (`help contrast-${level}` names every
`contrast-*` class). `.tile-grid`
and `.tile-skeleton` stay for TV mode's and the Studio's own
`[dashboardId]/loading.tsx` and go when `tv/` and `studio/` get their own
boundaries. `LEGACY_WEB` holds no Build file but the
Studio's page (stage 5) and those two boundary files; TV mode's files pass
the token rules as they are, so they are listed nowhere. What else stays
in it is labelled with its stage (stage 4: sign-in, onboarding, OAuth,
team, settings, the kiosk and the pages outside the workspace, the old
top navigation and the new deployment notice; stage 5: the Studio's
expression builder, format editor, connector icon, goal form and project
select). The confirmation dialog left the list: it is built from
`@netrics/ui` only.

The close-out ran every check on the branch: unit tests (12,527 passed, 6 skipped), the
format, lint and type checks, the web build check, the OpenAPI check (in step
with the contract the stage changed: see "Contracts, schema and the merge
to `main`" above), every journey in English and
German (1,101 passed, 7 skipped), and the visual checks: the Build and pages suites in
Chromium, WebKit and Firefox and the gallery in Chromium locally
(build 275 passed, pages 334, gallery 41); CI on this close-out's PR (#1326) ran every suite in every engine; the gallery in WebKit and Firefox ran only there.

**Expected failures:** none. No journey is marked `test.fixme`; the
skipped journeys are language-specific on purpose (a German check in the
English project and the reverse, and the live screen journey, which pairs
once per run).

### Baselines and engine time

Stage 3 added 388 baselines (2,880 now, 2,492 at its start), within its
cap of 400:

- gallery: 112 (the media cards section 36, progress 36, colour field
  36, the searched Combobox 4);
- the Build pages: 272 (`build.visual.spec`);
- the Data area: 4 (`data.visual.spec`, the save conflict);
- TV safety: none; its nine baselines are byte-identical to the stage's
  start.

Engine time on CI (the last task's run, #1321, three workers per job),
with the new `build` suite in its own job per engine: Chromium gallery
8.6 and 8.2 minutes, build 6.8, pages 8.3; Firefox gallery 7.5 and 7.6,
build 3.2, pages 10.1; WebKit gallery 7.2, 7.7, 7.2 and 7.7, build 4.3,
pages 10.6. Every job is under the budget (about 15 of its 30 minutes,
`ci.yml`). Locally (four
workers, one run per suite): build 8.8 minutes and pages 23.9 in all
three engines, the gallery 8.7 in Chromium.

### Spec walk

The stage 3 spec walked page by page in Chromium against the visual
seed's workspace (three dashboards and a long-named fourth, five
screens with one scoped and one revoked, four goals, a theme, four
template installs with an update and an archived original): Overview,
Dashboards (with the Archived tile), New dashboard, Show on screens
(from the list and the dashboard page), the dashboard page, Templates,
both install wizards, the installed App Portfolio's three tabs, the
Developer Portfolio's products, the template update, Goals with a new
and an amount goal, Themes, New theme, the theme editor, Screens, a
scoped screen's flyout, Pair a screen and `/devices/approve`; the
Studio's "Show on screens" dialog and the theme previews once. Light
and dark, English and German, at 320, 375, 768, 1280 and 1920 px (500
screenshots), with a horizontal-overflow check at every one of them,
and the keyboard once per page. The Studio's goal dialog ("New goal…"
on a goal widget) was opened once per language, light and dark, at 1280
and 375 px: complete and usable, and pixel-identical with the base's
CSS put back (every rule this stage removed from `globals.css`;
`goals.css` had no importer). In dark it stays light, as before: the
Studio keeps its old tokens (stage 1's known gap). The Studio's "Show on
screens" dialog was checked the same way in English, light and dark, at
1280 and 375 px: pixel-identical with the base's CSS. The inspector's
accent hint for a failing accent (#111111, 1.02:1) says so in words and
as an alert, but in the muted colour of any help line: `.studio .help`
in `studio.css` outweighed `.studio .contrast-fail` and `-warn` in
`globals.css`, as it had since October (#1327, fixed in the final
review's fix wave, #1329: the hint shows its warning and danger colour).

| Spec section                                                                                  | State                                                                                                                                   | Issue          |
| --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| Page patterns: card grid page, flyout as URL state, filter tiles and the search               | Met after the final review: Goals counted its tiles under the search until its fix wave; now all three Build lists count the whole list | –              |
| Overview: project scope, link cards, Screens before Recently changed, Get started, one notice | Met                                                                                                                                     | –              |
| Dashboards: cards, tiles, search, sort, card menu, columns by one minimum width               | Met; two columns on a tablet, four at 1280 px, six at 1920 px                                                                           | –              |
| Create dashboard: Name first, then what to start from, formats, templates                     | Met                                                                                                                                     | –              |
| Dashboard page: header, chip, Show on screens, TV mode, scroll view below                     | Met                                                                                                                                     | #1302, #1303   |
| Show on screens: rows with status and what a tick replaces, one Save                          | Met; the Studio's dialog keeps its look                                                                                                 | –              |
| Templates: index, badges, one update Banner, Installed table                                  | Met                                                                                                                                     | #1307          |
| Install wizards, installed App Portfolio, Developer products, template update                 | Met                                                                                                                                     | #1306, #1322   |
| Goals: tiles, table with progress, flyout                                                     | Met                                                                                                                                     | –              |
| Themes: list, Customize, New theme, editor with Edit and Preview                              | Met                                                                                                                                     | #1256          |
| Screens: tiles, table, flyout with health, settings and scope; pairing flyout and page        | Met; the pairing form names the workspace and warns                                                                                     | #1273          |
| No horizontal scrolling at 320 px                                                             | Met on every walked page, both themes and languages                                                                                     | –              |
| Keyboard only                                                                                 | Met: header, tiles, toolbar, then each card's or row's link and its menu; a flyout keeps Tab inside                                     | –              |
| Phones: filter tiles compact, two per row                                                     | Two per row at 375 px; one per row where the group is narrower than 340 px (320 px), so no label is cut (#1231)                         | Owner          |
| Empty slides on thumbnails                                                                    | Drawn as a dark block; the seed's dashboards have empty first slides                                                                    | #1220          |
| The Studio's goal dialog and "Show on screens" dialog, the theme previews                     | Met; both dialogs look as at the stage's start; the inspector's accent hint shows its warning and danger colour again since #1329       | #1327 (closed) |
| TV, kiosk and Studio canvas baselines unchanged                                               | Met: the nine baselines byte-identical                                                                                                  | –              |

No new deviation was found; the small items the walk met are already on
#1220.

### Tile figures and the search

The Build area's filter tiles count the whole list, whatever the search
(spec, "Filter tiles and the search"): Dashboards and Screens did from
the start; Goals counted under the search until the stage's final review
found it (pages I2) and its fix wave changed it, so at the close of the
stage all three Build lists count the whole list. The Data area's
Connected page counts its tiles under the search
(`sourceCounts(rows, search)`), the one page that does. Not reconciled:
either way is one argument in one place (`sources-table.tsx` or the
Build pages' count functions), but it changes the figures a person sees
and their tests. Open for the owner below: three Build lists one way,
one Data page the other.

### Known gaps

Open issues of the stage, one line each:

- #1220 (package, stage 5 at the latest): small items from the reviews
  of stages 2 and 3 (prop contracts, gallery examples, unit tests the
  reviews asked for); the stage's close-out findings are added there.
- #1232 (stage 5): the leave guard does not ask before a jump through the
  browser's history list.
- #1256 (Studio): a theme preview's High contrast label is clipped at
  card size; a bright frame around dark previews in dark mode.
- #1260 (CI): the development-mode journeys' step becomes blocking after
  a clean trial.
- #1263 (CI): build once and share it across the e2e shards and visual
  legs.
- #1273 (before the merge): the flyout sheet with the on-screen keyboard
  on a real iPhone.
- #1302 (Studio): the shared filter bar's contrast in dark themes, its
  wrapping on phones and its inset.
- #1303 (package): a full-width SegmentedControl for phones.
- #1306 (server): one unreadable template update row fails the whole
  installs list.
- #1307 (package): a visible row-action column for DataTable.
- #1327 (Studio, closed by #1329): the inspector's accent contrast hint
  did not show its warning or danger colour (a cascade order since
  #326); the hint and the Studio's other warn lines take it now.
- #1312 (shell): a strip inside the phone's search button is drawn again
  after a drawer or popover closes.
- #1322 (server): a template update's apply sometimes answers 409
  `version_conflict`; the products page retries once until it is fixed.
- Flaky tests, each with its issue: #1282 (developer products journey),
  #1290 (data workspace journey), #1313 (shell popover snapshots),
  #1315 (`tv-safety` states waiting for widget content), #1323 (show on
  screens journey), #1324 (auto-preview journey), #880
  (`workspace-delete-fence`).

Stage 1's and 2's stage 3 lines are done and removed above: the gallery's
wide size (new sections skip it), page header actions (#1224), the
Overview's quick actions (#1305), #1152, #1185, #1180, #1124 and #1187.
The iOS keyboard under a bottom sheet is #1273.

### Open for the owner

Decided in the owner's name by the spec (its section "Decided in the owner's
name" has the reason and the cost of each); each is built and can be
changed:

- Objects first: lists of dashboards, templates, goals, themes and screens,
  each thing edited in its own flyout or page, not a dashboard hub with tabs.
- The Overview shows the active project, like every other Build and Data
  page; workspace-wide health stays in the shell's badge and bell.
- A Templates index at the new URL `…/templates`; the templates row left
  the Dashboards page.
- Dashboards, themes and templates are cards; Screens and Goals are
  tables; no view switch.
- A card grid's columns follow one rule (as many as fit at a minimum
  width); on a tablet the grids show two columns (decided 2026-12-20:
  recorded, not open).
- New dashboard asks for the name first, then what to start from.
- Create dashboard, a screen's details and settings, pairing, Show on
  screens, a goal, a new theme and a product are flyouts, not pages.
- Pairing inside the workspace as a flyout; `/devices/approve` stays for
  the QR code.
- The pairing form always names the target workspace and warns: "Only
  pair a screen you can see showing this code." (both sentences' wording
  is the owner's to choose).
- One Save for a screen's settings and its scope; changing a screen's
  dashboard clears its fixed scope in the same save.
- Moving a scoped screen with "Show on screens" removes its limit, and the
  row says so first; the Studio's old dialog does the same until stage 5.
- Revoked screens only under their filter tile.
- "Show on screens" on the Dashboards list and the dashboard page, not
  only in the Studio; Duplicate and Delete in a dashboard card's menu.
- Dashboards sorted by last changed; the accent dot on cards is gone, the
  thumbnail carries the accent.
- Overview: three link cards, Screens and Recently changed, "Get started";
  the role as text. As built, "Screens" comes before "Recently changed"; a
  project with nothing yet shows "Get started" alone; one notice for the
  parts that could not be read, and at most one notice (Banner) per page
  in the whole area (decided 2026-12-20: recorded, not open).
- Themes keep their URL under `settings/` but present as a Build page;
  "Copy" of a built-in is "Customize"; "New theme" chooses the base.
- The theme editor asks before leaving and offers Reload on a conflict;
  deleting a theme in use informs (a Modal naming the dashboards, one
  button) and does not ask.
- An installed App Portfolio is one page with three tabs, each saved on
  its own; the Developer Portfolio's installed list moved to the
  Templates index.
- A template update's step is not in the URL.
- The products page asks once before publishing, for all installs
  together.
- Pages a role may not open say so (`no-access`); the viewer hint became
  the reason on the disabled action.
- Project management is stage 4.
- On phones a group of filter tiles is compact, two per row; a pressed
  tile is inverted (ink fill); the status chip goes below the name per
  table.
- A private key is masked where the browser can mask a text area.
- German says "du".
- At most 400 new baselines (new gallery sections without the wide size,
  empty states without page baselines).
- The dashboard page keeps the scroll view's own header under the page
  header; the Add source connector grid keeps its own layout.

The stage's open follow-up issues: #1220 (small items from the reviews),
#1232, #1256, #1260, #1263, #1273, #1282, #1290, #1302, #1303, #1306,
#1307, #1312, #1313, #1315, #1322, #1323, #1324 and #880, each with one
line under "Known gaps" above (#1327 was closed by #1329).

Choices made during the stage, each to keep or change:

- "Review update" on a dashboard card is an item of the card's menu,
  beside its "Update available" chip; a "Review update" button in the
  card's footer is the alternative.
- Back from the Studio reopens an empty "New dashboard" flyout (a save
  never steps back; each opening is a new form).
- Device-first format labels in New dashboard (TV, Portrait, Ultra-wide,
  Classic, Tablet portrait) with the ratio under each; the Studio's
  device preview names 3:4 differently (#1220).
- The pairing page names the workspace and shows the warning above.
- A wizard's finished install is remembered for the browser session, and
  one Back from Done leaves the wizard.
- Templates index (#1304): the card badges "Needs a source", "Setup
  unfinished" and "N installed", with the card's line naming what it
  reads or what to add, in place of a "what it needs" chip that was cut
  at 14 rem; one update Banner above the Installed table (the package's
  DataTable has no visible row action yet, #1307).
- The Dashboards empty state on a phone stacks "New dashboard" and
  "Browse templates" at different widths (`EmptyState`'s layout of two
  actions).
- Installed App Portfolio (#1319): one Save per tab, so unlinking a
  product waits for "Save links", and removes the product's pricing and
  website (its apps go back to their own); Identity has no conflict
  detection, the last save per app wins (the endpoint keeps no version);
  the long automatic pricing label ("Automatic (now free: no proceeds in
  the last 90 days)") is cut on narrow controls (a shorter wording is the
  alternative); the page's one Banner slot and its order.
- Developer products (#1321): rows open Change; the "Last change" section
  is session memory only (gone on reload or with the next change); its
  notices say what was saved, then how many updates need you or are ready
  to publish, never "updated" before publishing; the browser retries an
  update's apply once on `version_conflict` until #1322 is fixed.
- Saves without conflict detection, listed on #1207 (screens, projects,
  the workspace's name, connection settings, store template product
  identity, moving data between projects): the last save wins and
  nothing is said; a precondition needs a server change.
- On phones a group of filter tiles is two per row, and one per row
  where the group is narrower than 340 px (a 320 px phone), so no label
  is cut (#1231).
- Tile figures and the search: the three Build lists (Dashboards,
  Screens, Goals) count the whole list, Connected (Data) counts under the
  search; one rule for both is open.
- Demo data for the preview workspace: goals, screens, a theme, and apps
  in the store sources, so the Build pages show more than empty states.
- Branch protection on `main` before the redesign merges.

## Issues, stage 4

The Admin area (Team, Projects, Settings), sign-in and the first run, the
pages outside the workspace (Account, Status, not found) and the server's
address confirmation and terms acceptance. Design:
[Admin area, sign-in and first run](../superpowers/specs/2026-12-21-web-ui-admin-auth-design.md).
Plan:
[Admin area, sign-in and first run](../superpowers/plans/2026-12-21-web-ui-admin-auth.md),
24 tasks on the integration branch `redesign/web-ui`, one issue and one PR
each. Its API changes and the merge note are under "Contracts, schema and
the merge to `main`" above.

| Task | Issue | Issue title                                                                        | PR    |
| ---- | ----- | ---------------------------------------------------------------------------------- | ----- |
| 1    | #1334 | Safety net: take `main`, lint list, the `admin` suite, the auth journeys           | #1335 |
| 2    | #1339 | The brand: `Logo`, tokens, icons, the decision aid removed                         | #1347 |
| 3    | #1352 | `EntryFrame`, `PasswordInput`, the field action; the app's entry shell; gallery    | #1354 |
| 4    | #1338 | Server: address confirmation, the gate                                             | #1340 |
| 5    | #1343 | Server: resend and change, one budget (also closes #1337)                          | #1344 |
| 6    | #1345 | Server: terms acceptance                                                           | #1346 |
| 7    | #1348 | Journeys with mail: the sink, the mail project, the admin suite's stack            | #1349 |
| 8    | #1307 | @netrics/ui: a visible row-action column for DataTable                             | #1350 |
| 9    | #1336 | Notices outside the shell; the deployment notice on them                           | #1342 |
| 10   | #1351 | The kiosk to `app/(screen)`; `SiteFrame`; `/devices/approve` in it; "No code yet?" | #1355 |
| 11   | #1358 | Sign in and create account (closed sign-up, the terms box)                         | #1359 |
| 12   | #1375 | Confirm your address: the step, /confirm-email, resend, wrong address              | #1376 |
| 13   | #1365 | Forgot password and new password; the four routes' headers                         | #1366 |
| 14   | #1368 | First setup                                                                        | #1369 |
| 15   | #1379 | Invitation                                                                         | #1380 |
| 16   | #1357 | Name your workspace (`/`, `/?new=1`) and the shell's new-workspace flyout          | #1360 |
| 17   | #1364 | The first run on the Overview; `…/welcome` redirects; the old onboarding goes      | #1371 |
| 18   | #1384 | Account                                                                            | #1385 |
| 19   | #1388 | Status; not found, errors and the global error                                     | #1389 |
| 20   | #1353 | Team: members table, member flyout, change role, remove, leave                     | #1356 |
| 21   | #1374 | Team: invitations table, invite flyout, shown once, revoke; palette and hash       | #1377 |
| 22   | #1361 | Projects: table, tiles, flyout, archive                                            | #1362 |
| 23   | #1386 | Settings: one form, read-only view, danger zone, anchors                           | #1387 |
| 24   | #1391 | Cleanup and stage close-out                                                        | #1394 |

Outside the task list: CI runs `netrics-tv` only when the tvOS app or
what it reads changes (#1381 in #1382; on pull requests it is skipped
otherwise, which counts as passed).

A push to the integration branch `redesign/web-ui`, which is how every
squash merge arrives there, runs only the `check` job (every other job is
skipped), so two green pull requests that fail together are caught right
after the merge. Task branches get no push run; their pull request runs CI.

## Stage 4 close-out

Stage 4 ends with the Admin area and everything before the shell rebuilt
on `@netrics/ui`: the entry frame (sign in, create account with the terms
box, first setup, password reset, the invitation, confirm your address,
name your workspace), the first run as the Overview's "Get started", the
site frame (Account, Status, not found, `/devices/approve`), Team (members
and invitations), Projects and Settings, the deployment notice outside
the shell, and the brand's logo. `app/styles/auth.css` is deleted;
`app/styles/` holds `studio.css` only. `globals.css` keeps the Signal
tokens and what the dashboard surfaces, the Studio and its editors (the
goal form, the expression builder, the format editor) name; the close-out
removed the last rules no code reads (`.container`, `form.stack`,
`form.inline`, the workspace-creation `.checkbox`, `.notice.warning`,
`.table`, the old key card's `#replace-key` rules), and
`globals-css.test.ts` pins them with the stage's other removals, keeps
one class per section and the Signal tokens' block, and checks that
`LEGACY_WEB` holds stage 5's entries only (the Studio's page and the two
boundary files beside it, the six data editor files, the goal form, the
connector icon, the project select). `e2e/visual/snap.css` is gone (its
one rule hid an attribute nothing sets since the look switcher went).

The close-out ran every check on the branch. Locally, on a machine busy with
other projects (load average 50 to 136): the format, lint and type checks;
unit tests (13,411: 13,384 passed, 6 skipped, 21 timed out under the load in
17 files, which all passed when run again with three workers); the web build
check and the OpenAPI check; every journey in English and German (1,306
passed, 8 skipped, 4 failed once and passed on a re-run: two known,
`developer-products` with #1322's `version_conflict`, and two added to
#1392); the mail journeys (27 passed). The visual checks could not complete
locally: in the pinned container (emulated amd64, sharing Docker with other
projects' busy stacks) the Build suite (267) and the Data suite (176) passed
in Chromium, then the gallery's whole-page tests in Chromium, a second run
of the pages suite and a Chromium-only `tv-safety` run failed on timeouts
and browser crashes (none reported an image difference) and were stopped;
the `admin` suite was not run locally. CI on this close-out's pull request
(#1394) ran every suite in every engine and passed (one Chromium gallery
shard after one re-run of the known screenshot timeout).

**Expected failures:** none. No journey is marked `test.fixme`; the
skipped journeys are language-specific on purpose.

### Baselines and engine time

Stage 4 added 308 baselines (3,180 now, 2,872 at its start commit
`437ba08c`), the plan's number and within its cap of 340. None was
deleted or renamed.

- The `admin` suite: 260 (`admin.visual.spec` 250, `admin-account.visual.spec`
  10): the entry pages, the confirm flow, first setup, the invitation,
  name your workspace and the new-workspace flyout, "Get started", Team
  and its flyouts, Projects, Settings, Account, Status, not found and the
  deployment notice, mostly in the reduced set (English, light and dark,
  Chromium, plus WebKit and Firefox at laptop size); 13 of them German.
- The gallery: 48 (the entry section 36, the entry frame page 12; Task 3),
  20 of them German.
- TV safety: none; its baselines are byte-identical to the stage's start
  (`git diff --stat 437ba08c..HEAD -- e2e/visual/__screenshots__/tv-safety.visual.spec`
  prints nothing).

By task: Task 3 48, Task 9 10, Task 11 40, 12 30, 13 30, 14 10, 15 10,
16 20, 17 10, 18 10, 19 20, 20 20, 21 20, 22 10, 23 20; the others none.

Pre-existing baselines the stage changed on purpose (361 files, reviewed
with their tasks): the brand's logo, Task 2, 254 (the shell
192, the Build suite 62); the site frame around `/devices/approve` and
the pairing flyout, Task 10, 22 (10 of them Task 2's again); the gallery's
tables section, Tasks 8 and 20, 48 (the row action column, then the
"You" chip); the gallery's form and colour field sections, Task 11, 22
(the terms example, error lines that no longer hyphenate); the Data
suite's Add source steps, Task 17, 20 (the explainer sentences), and the
Build suite's "Get started" cards, Task 17, 5. Within the stage, Task 11
retook 38 of Task 3's entry images and Task 21 14 of Task 20's Team
images.

Engine time on CI (this close-out's run, #1394, on the whole stage's
suites, three workers per job), with the new `admin` suite in its own job
per engine: Chromium admin 7.2 minutes, build 7.9, pages 12.2, gallery
9.2 and 8.5; Firefox admin 3.8, build 3.8, pages 7.9, gallery 7.2 and
10.6; WebKit admin 3.5, build 4.6, pages 10.5, gallery 7.6, 8.6, 7.3 and
8.2. Every job is under the budget (about 15 of its 30 minutes,
`ci.yml`); Chromium's pages job is the closest.

### Spec walk

The stage 4 spec walked page by page in headless Chromium on a production
build, against seeded workspaces (two members, an open invitation shown as a
link, an active and an archived project, demo data): sign in, create
account, forgot and new password (ready and invalid), first setup (an open
installation sends it to sign-in), the invitation (signed out, signed in as
someone else, unknown link), the confirm link's landing (with and without a
token), Status and not found signed in and out, a TV-mode address signed
out, the Overview with "Get started", Team with the member and invite
flyouts, Projects (active, archived, the rename flyout), Settings, Account,
`/devices/approve`, `/?new=1` and someone else's workspace. Light and dark,
English and German, at 320, 375, 768, 1,280 and 1,920 px (560 screenshots),
with a horizontal-overflow check at each: none overflows (that check
measured the document only; the shell scrolls in its own content container,
see the retake below). The keyboard once per page in both languages at 1,280
px: every stop the probe could read has a name (the logo link's name is in
its drawing, which the probe does not read), the order follows the page
(logo, the block's fields, the password's toggle, "Forgot password?" after
it, the primary button, the quiet links, the footer; in the shell the skip
link first), and the table rows show their focus on the row. In that German
pass focus left all three flyouts it opened (member, invite, project) after
their last control: Tab put it on the flyout's focus guard, then on the page
(`body`), then on the shell's skip link behind the flyout, where it rested
for two presses before it came back to "Close" (#1399). The pass ran while
the full journey suite used the same servers. A dedicated check afterwards,
on a quiet stack, found focus contained in every case (the member, invite,
project and new-workspace flyouts, English and German, at 1,280 and 375 px,
two full cycles of Tab and of Shift+Tab each), but with time between the
presses it could not show the cause. The cause is the library's: Base UI
(1.9) moves the focus from a guard at the layer's edge to the first or last
control in the next animation frame, and it marked the page behind only
`aria-hidden`, not `inert`; a second Tab inside that frame, which a busy
machine or key repeat makes likely, reached the first control of the page
behind. Fixed in the stage's fix wave: while a Flyout, Modal, Drawer or the
command palette is open, everything behind it is `inert`
(`packages/ui/src/lib/inert-outside.ts`), so the browser never puts the
focus there, whatever the timing; a journey presses Tab twice inside one
held frame at both edges of a flyout and never lands behind it
(`e2e/shell-layers-trap.spec.ts`). The first run once per language at 375 px
through the pages (create account, name your workspace, the Overview): no
overflow. On the `mail` stack, once per language at 1,280 and 375 px (52
screenshots): sign-up with the terms box (refused unticked, with the box's
error), the confirm step, "I have confirmed" before confirming, "Send the
link again" and its notice, the mailed link opened signed out (confirm, then
"Address confirmed"), the same link again ("This link no longer works"), the
link of another account pressed while signed in ("Continue with this
account", "Switch account"), name your workspace, the Overview, the reset
mail and its page. The global error once, forced on a production build by
making the workspace layout's connections read answer 500, in both languages
and both schemes at 1,280 and 320 px: 500, its own tokens and logo, one
"Reload" as the first tab stop, no frame, no overflow; in English also for a
German account (#1393).

Retaken after the close-out's review: the shell pages with content below
the fold (the first-run Overview, Team with its invitations, Projects
active and archived, Settings with the danger card, Account) at 320 and
375 px, light and dark, English and German (48 screenshots), each grown
to the content container's full height, with the overflow measured on
the document and on the content container: none overflows. And, signed
in as a member at 1,920 px in both languages: an unknown dashboard at
its TV-mode and Studio addresses and an unknown `/kiosk/…` path (a bare
"404" and one line, no control; status 200, 200 and 404), a render
error in TV mode (one bare line, no control) and in the Studio (the old
error strip with "Try again" and "Back to your workspaces", #1396).

| Spec section                                                               | State                                                                                                                                                                  | Issue               |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| The entry frame: two panes, one column on tablets and phones, logo, footer | Met; the tablet logo at the block's column and the dark hairline as corrected                                                                                          | –                   |
| Sign in, create account, the terms box                                     | Met; the box's error unticked, links to both addresses                                                                                                                 | –                   |
| Forgot password and new password                                           | Met; the invalid link's state with "Request a new link"                                                                                                                | –                   |
| First setup                                                                | Met on an open installation (sends to sign-in); the closed walk is #1373                                                                                               | #1373               |
| Invitation: signed out, someone else, unknown                              | Met                                                                                                                                                                    | –                   |
| Confirm your address: the step, resend, the landing in its three outcomes  | Met on the `mail` stack in both languages                                                                                                                              | –                   |
| Name your workspace and the new-workspace page                             | Met; "Back to {workspace}" and "Sign out" on `/?new=1`                                                                                                                 | –                   |
| The first run: "Get started", demo data, Hide                              | Met; the chips "Next step" and "Demo data added" look alike (owner)                                                                                                    | Owner               |
| Team: members, invitations, member and invite flyouts                      | Met; three-line rows on phones, as corrected                                                                                                                           | –                   |
| Projects: tiles, table, flyout, archived                                   | Met                                                                                                                                                                    | –                   |
| Settings: one form, danger card                                            | Met; the only workspace's disabled delete says its reason in the card (fix wave)                                                                                       | –                   |
| The site frame: Account, Status, not found, `/devices/approve`             | Met                                                                                                                                                                    | –                   |
| Not found and errors outside the shell; the global error                   | Met; as a member the TV, Studio and kiosk 404s and the TV error line are bare; the Studio's error is the old strip; the global error is English on a failed first load | #1393, #1390, #1396 |
| Notices outside the shell and the deployment notice                        | Met in the `mail` walk (resend notice in the bottom bar); the deployment notice by its baselines and journeys                                                          | –                   |
| No horizontal scrolling at 320 px                                          | Met on every walked page, both themes and languages                                                                                                                    | –                   |
| Keyboard only                                                              | Met; the flyouts' focus trap held only with time between presses until the fix wave made the page behind an open layer inert                                           | #1399               |
| TV, kiosk and Studio canvas baselines unchanged                            | Met: byte-identical to the stage's start                                                                                                                               | –                   |

Not done, for the owner (a headless browser cannot):

- A password manager's autofill and save on the entry forms, in Chromium
  and in Safari.
- A real iPhone: the invite flyout and the entry forms with the on-screen
  keyboard (#1273 stays open until checked with a device).
- A real screen reader (VoiceOver, NVDA): the 100 ms delay of
  announcements outside the shell, and the deployment notice returning
  after later notices.
- A real Apple TV.

### Known gaps

Open issues of the stage, one line each, with the stage that owns them:

- #1273 (before the merge): the flyout sheet and the entry forms with the
  on-screen keyboard on a real iPhone; not checked with a device.
- #1341 (server, before the merge): the request log records auth tokens
  carried in URLs (the library's reset link, the invitation accept path).
- #1363 (server): an idempotency key for `POST /v1/workspaces`, so a lost
  answer can never create a second workspace.
- #1367 (server): the mailer logs the recipient's address when a send
  fails or SMTP is not configured.
- #1370 (server): a project create whose answer is lost can be repeated
  into a duplicate.
- #1372 (stage 5): two Data area helpers still read `DataTable`'s markup
  instead of its `ref`.
- #1373 (CI): walk first setup through the web page in the `selfhost` job.
- #1383 (CI): a guard that the `netrics-tv` path filter covers every file
  the Swift tests read.
- #1390 (stage 5): TV mode and the Studio answer an unknown dashboard
  with 200 instead of 404.
- #1392 (CI): the one-off failures of this stage that passed on a re-run,
  to de-flake together.
- #1393 (stage 5): the global error page is English for a German person
  when the first load fails.
- #1396 (stage 5): the Studio's render error is still the old unstyled
  strip.
- #1397 (server): `POST …/demo` adds a second demo when the workspace
  already has one.
- #1220 (package): small items from the reviews; this stage's deferred
  review findings go to the stage's final review.

Filed at the close-out: #1392, #1393, #1396, #1397, #1398 and #1399. The
stage's fix wave closed #1378 (a refresh while a URL-state flyout is open),
#1398 (the Overview's role in lowercase) and #1399 (the flyouts' focus
trap under load).

The stage 1 known gaps owned by stage 4 (tokens outside the root layout,
the account page's sign-out error) are closed and removed above.

### Open for the owner

Decisions to take (each has a default that is built or kept):

- **A hotfix of the `safeNextPath` hardening to `main` before the merge?**
  Default: no. The check on `main` is older than this stage; the fix ships
  with the merge (Task 11's review).
- **Should a wall screen in TV mode retry by itself after an error**, or
  stay on its bare line until someone reloads? Default: no automatic
  retry (Task 19).
- **Should `/gallery` be gated or left out of production builds?**
  Default: leave it reachable (no index, no link) with every example
  inert.
- **netrics-so/brand#4** (the "Where the brand is used" rows for this
  repository's eleven copies) waits for the owner's merge.
- **Branch protection on `main`**: the rule below, to be set in GitHub
  before stage 6 merges.

Decided in the owner's name by the spec (its section "Decided in the
owner's name" has the reason and the cost of each); each is built and can
be changed. Where to see it is in brackets.

The frames and the entry pages:

- Two frames and one spine (the spec's approach B): the entry frame for
  everything before a workspace, the site frame for pages outside one;
  no third frame
  (any entry page; `/settings/account`, `/status`).
- The entry frame has two panes, the form at the start and the brand at
  the end, not a centred card; one column on tablets and phones
  (`/login` at 1,280 and 375 px).
- The brand pane shows "netrics" in split-flap tiles and one sentence:
  "Your numbers on the wall, up to date. Nobody has to touch the screen."
  (`/login` from 1,020 px).
- The last tile flips once when an entry page opens; never with reduced
  motion (`/login`).
- A new password is typed once and can be shown; the second field is gone
  (`/reset-password` with a link from the reset mail).
- Signed out, the theme is chosen in the footer ("Appearance"); the
  language follows the installation and the browser (any entry page).
- "Forgot password?" sits at the end of the Password label's row and
  comes after the field and its show button in the tab order (`/login`).
- Sign-up's "this address has an account" message stays as it was:
  confirmed by the owner on 2026-12-21 ("Keep the session"; recorded, not
  open) (`/signup` with a taken address).
- A favicon and an apple-touch icon; no web manifest (the browser tab).

Address confirmation (only where the installation sends mail):

- The gate is on creating a workspace, not on signing in: an unconfirmed
  account is signed in and meets "Confirm your address" at `/`.
- The gate applies only where mail is configured (`SMTP_URL`); without
  mail nobody is asked.
- Accounts that existed before the upgrade count as confirmed (migration
  `0113`).
- A link, not a code; it works for 24 hours; opening it confirms nothing,
  the page's "Confirm address" button does (`/confirm-email?token=…`).
- Confirming signs nobody in: confirmed on another device, the page says
  "Address confirmed" and offers "Sign in".
- A mistyped address is corrected on the step ("Wrong address?"), only
  while the account is unconfirmed.
- An emailed invitation counts as confirmation, also for an account that
  exists: accepting it confirms the address.
- "Send the link again" is for the signed-in person and their own
  address only; the library's signed-out resend is closed on the server
  (controller's call 1).
- Resend and "Wrong address?" share one budget: 5 mails in 15 minutes
  per account and per client address, and at most 3 address changes per
  account in 24 hours (controller's call 2).
- A link pressed while signed in as another account confirms the link's
  account and says so, naming both addresses, with "Continue with this
  account" and "Switch account"; it never moves on by itself
  (controller's call 3).
- An address change writes the login record and the app's user row in
  one transaction through the stage's own route; the library's
  change-email stays closed (controller's call 4).
- Stage 4 needs no deploy order; "API first" stays only for stage 3's
  migration and API changes (controller's call 5; the merge note above).
- The confirm route reads the account's flag first, so a used link says
  "This link no longer works" (controller's call 6).
- The library's three mail routes are closed twice, in the bridge and in
  the library's settings (controller's call 7).
- A change refused because the address cannot be used still counts
  against the 3 changes a day (controller's call 8).
- The budget is counted under a lock on the account, so two requests at
  once cannot both take the last mail (controller's call 9).
- With the gate off, changing the address answers 403
  `email_confirmation_off`; no page offers it there (controller's call 10).

Terms (only where the installation names its terms and privacy addresses):

- The terms box is not ticked in advance, sits above the button and names
  both texts in one sentence (`/signup`, the invitation page).
- The acceptance stores the time and the two addresses as accepted, on
  the login record and the user's row; nobody is asked again when the
  addresses change.
- First setup is exempt from the box (`/setup`).
- The box's acceptance is sent as the terms address, one space, the
  privacy address, compared exactly by the server (controller's call 11).
- First setup is exempt only when the setup token was used up for that
  account, never because a header was sent (controller's call 12).

Workspaces, the first run, Team, Projects, Settings and the pages outside:

- Deleting a project is not in this stage: Projects offers archive only
  (not put to the owner).
- An invitation link exists only where there is no mail; with mail,
  invitations are mailed and no link is shown (not put to the owner).
- After sign-in a person with several workspaces lands in the first of
  their list, as before.
- The first run ends in the shell, on the Overview's "Get started"; the
  welcome pages are gone and old `…/welcome` links redirect.
- "Get started" shows until its three steps are done, it is hidden, or a
  dashboard in scope is on a paired screen; demo data does not finish
  step 1 (the Overview of a new workspace).
- "Hide" is remembered per browser and workspace (a cookie), not per
  person (the card's menu).
- Step 2 opens "New dashboard" on "One slide per connected source" once a
  real source exists.
- The workspace form's demo box stays ticked (owner decision 5, recorded,
  not open; `/` and the shell's "New workspace").
- "New workspace" inside the shell is a flyout; `/?new=1` stays as a page.
- The create-workspace page offers "Sign out" (`/` without a workspace).
- Account, Status, the pairing page and not found share the site frame
  outside the workspace.
- Team is one page with two tables (members, invitations), not tabs.
- A role is changed in the member's flyout, and every change asks first.
- Each role carries one sentence on what it may do, checked against the
  permission table by a test; the owner may change the wording (the
  member and invite flyouts).
- Every member can leave a workspace from their own row; the only owner
  cannot until another owner exists.
- Revoking an invitation and archiving a project ask first.
- The invitation link without mail is shown once, in the invite flyout,
  with a question before it is closed uncopied.
- Projects show what they hold (dashboards and sources).
- Settings has one Save for name, time zone, screens' language and
  currency.
- The three link cards (Projects, Themes, Team) left Settings; the menu
  has them.
- A role that may not change settings sees their values, read-only, and
  who can change them.
- On the account page the language saves when it changes; the password
  has its own button.
- Not found answers the same for an unknown URL and for someone else's
  workspace.
- The new deployment notice is a notice: the search pill in the shell,
  the bottom bar outside it, with "Reload now" while it waits.
- The reset, setup and invitation URLs (and `/confirm-email`) are served
  with no referrer and no store.
- The kiosk moved to a route group of its own (`app/(screen)`), its markup
  untouched.
- At most 340 new baselines; entry and Admin states in the reduced set
  (308 used).
- German says "du", also on the sign-in page.

Also from the reviews, not yet decided: the demo data's failure shows one
fixed sentence ("The demo data could not be added. Try again, or connect
a source instead."), whatever went wrong; and two tabs pressing "Explore
with demo data" can add two copies (#1397). For the stage's final review
(test fidelity, not the owner's): the first-run viewer journey makes its
viewer by demoting the workspace's creator instead of inviting one.

To look at on the running app (choices made in the owner's name; each is
built and can be changed):

- The entry frame: the board's flip (the brand has no motion file for the
  board; the tile's halves are cut from the board's own drawing), the
  dark theme's hairline between the panes, and the logo at the start of
  the block's column on tablets (not at the start of the band).
- The first-run card: step 1 counts the sources a project's dashboards
  can read (the project's and the unassigned ones); the card does not
  show while a dashboard in scope is on a paired screen (read on every
  visit, so unpairing the last screen can bring it back); once hidden
  there is no way to show it again; "Explore with demo data" is offered
  inside a project too, where its result lands unassigned and can read as
  half done; the chips "Next step" and "Demo data added" look the same.
- Projects: with nothing archived, the one "Active" tile is selected and
  spans the full width as a dark band, heavy for one number.
- Settings: "Delete workspace" in the only workspace is disabled; its
  reason ("This is your only workspace. Create another one first.") is
  the button's tooltip on hover and keyboard focus, shown when it is
  pressed, and its accessible description, but no line in the card at
  rest.
- Confirm link, "signed in as someone else": both addresses in full in
  the sentences, the buttons short ("Continue with this account",
  "Switch account"); addresses on the buttons are a copy change.
- The notice queue: a sticky notice (the deployment notice) never blocks
  later ones; it returns after them (Task 9).
- German: the screenshots cover German only in the entry section of the
  gallery (18 images), the long entry frame (2), Account (2), Status (2),
  not found (2), the invite flyout (1), the shown-once link (2), archived
  Projects (1), Team (1), Settings (1) and the delete question (1). Team's
  states beyond its one image, the member flyout, the confirm step and
  the link's landing, name your workspace and the new-workspace flyout,
  sign in, create account, the reset pages, first setup, the invitation
  page and "Get started" have English images only; the journeys and the
  walk below cover them in German.

Choices the tasks' pull requests list for review (the bodies have the
exact wording in both languages):

- Brand (#1347): the split-flap tile with the wordmark, the symbol alone
  on phones and in the minimized menu; a favicon and an apple-touch icon.
- Entry frame (#1354): the brand pane's tiles and sentence; "Appearance"
  and "Status" in the footer; the password's show toggle before "Forgot
  password?" in the tab order; "Signed in as {email}" and "Sign out" in
  the footer.
- Notices (#1342): the deployment notice's two states and "Reload now";
  the bar at the bottom outside the shell at every width.
- Site frame (#1355): "Back to the app", "Sign in" for a visitor, "No
  code yet?" under the pairing code.
- Sign in and create account (#1359): the titles and sentences, the
  network failure line, field errors before sending, the terms box's
  wording and its error, "Sign-up is closed" with "Sign in".
- Confirm your address (#1376): the step's three actions, the 60 s wait,
  the help line, the landing's one button.
- Password reset (#1366): "Check your inbox" with "Use another address";
  one new-password field; "This link no longer works" with "Request a new
  link".
- First setup (#1369): the token first, "Show token", no links.
- Invitation (#1380): the wrong-account Banner's own title, the closed
  states with a lock, "Not now" as a full-width secondary button.
- Name your workspace (#1360): the demo box ticked; "Back to {first
  workspace}" on `/?new=1`; the shell's flyout and the palette's "Create
  workspace".
- First run (#1371): step 1 named "Connect a source"; the card's quiet
  action and its menu with "Hide"; the Add source explainer sentences.
- Account (#1385): five cards; the language saves on change; one error
  line shared by the cards.
- Status, not found, errors (#1389): "Checked at" in the header with
  "Check again"; the not-found words; the global error's words and its
  one "Reload".
- Team (#1356, #1377): "You" beside the name, role as text; three-line
  rows on phones; every role change asks; "Only you so far" as the empty
  invitations' title; "Back to the link" and "Close without copying".
- Projects (#1362): the "Shown now" chip, the contents column, archive
  not destructive (its confirm has the focus), "Undo" on the archive
  notice.
- Settings (#1387): one Save for the general cards; the read-only view's
  line; the danger card; old anchors moved to Projects and Team.

Recorded, decided by the owner on 2026-12-22 (not open): `netrics-tv` runs
on pull requests only when tvOS or shared-package paths change (as built in
#1382: `apps/netrics-tv`, `packages/domain/test-vectors`, the server's
legacy payload fixture and `.github/workflows/ci.yml`); a reviewed pull
request that touches no tvOS or shared Swift file may merge into the
integration branch when `netrics-tv` is the only check not green and was
cancelled for lack of a runner, never when it ran and failed (the final
review runs it on the whole branch before `main`). One merge under this rule
was made while `netrics-tv` was not cancelled but still queued: Task
15's #1380 merged after two cancelled attempts with a third re-run waiting;
that run later ended without a runner (it shows as failed after 15 minutes on
#1380).

Earlier owner items listed at the end of the stage 3 ledger are out of
this stage's scope.

### Branch protection for `main`

Prepared for the owner to set in GitHub before stage 6 merges
`redesign/web-ui` (nothing is applied by this stage; `main` has no branch
protection and no ruleset today). As a ruleset on the default branch
(Settings, Rules, Rulesets, "New branch ruleset"), target `main`:

- Restrict deletions; block force pushes.
- Require a pull request before merging (no direct pushes), with 0
  required approvals (a sole maintainer could not approve their own
  pull request; review happens as the stage's reviews do); allowed merge
  method: squash.
- Require status checks to pass, with these check names (as the jobs
  report them): `check`, `docker (amd64)`, `docker (arm64)`, `e2e`,
  `migrations`, `selfhost`, `visual`, `web-build-env`, and `netrics-tv`.
  `e2e` and `visual` are the aggregating jobs (green only when every
  shard and engine is); `docker` reports one check per architecture, so
  both are named.
- Require branches to be up to date before merging: two pull requests
  green against an older `main` can otherwise combine into a red `main`,
  and a `main` push deploys (it happened once on the integration branch,
  where no run follows a merge). `main` merges are rare, so the extra run
  a behind pull request needs costs little there.
- `netrics-tv`: proposed as required. On a pull request that changes
  none of its four paths (`apps/netrics-tv`, `packages/domain/test-vectors`,
  `apps/server/src/devices/fixtures/compare-legacy-payloads.json`,
  `.github/workflows/ci.yml`), the job is skipped
  (`netrics-tv-changes` decides, #1382), and a skipped required check
  counts as passed; on one that does, it runs and must pass, which is
  exactly when it matters. The cost: such a pull request, including any
  that changes `ci.yml` and the redesign's own merge, waits when GitHub
  has no `xcode-27` runner, and an owner can merge past it with a
  bypass. Leave it out instead if that wait is not acceptable; it then
  guards nothing.
- Optional: `signing` (the release signing path on a throwaway image),
  which every pull request runs today.
- Not required: `Proof`, a check that appears on pull requests but comes
  from no job in `ci.yml` (it was skipped on this stage's pull
  requests).
- Bypass: the owner only.

## Issues, stage 5

The Studio: its chrome (the frame, the bar, the rail, the stage, the
inspector, the editors and the layers) rebuilt on `@netrics/ui`, the
canvas unchanged. Design:
[Studio](../superpowers/specs/2026-12-23-web-ui-studio-design.md). Plan:
[Studio](../superpowers/plans/2026-12-23-web-ui-studio.md), 22 tasks on
the integration branch `redesign/web-ui`, one issue and one PR each. No
API, contract or schema change (`pnpm openapi:check` unchanged).

| Task | Issue | Issue title                                                                          | PR    |
| ---- | ----- | ------------------------------------------------------------------------------------ | ----- |
| 1    | #1408 | Safety net: journeys on roles, test ids, guards made stage-proof, scope documents    | #1409 |
| 2    | #1413 | Canvas harness, byte-identical                                                       | #1414 |
| 3    | #1411 | Logic pinned                                                                         | #1412 |
| 4    | #1410 | Package: StageFrame                                                                  | #1415 |
| 5    | #1416 | Package: inspector parts and controls                                                | #1419 |
| 6    | #1417 | Package: FileDrop, DeviceFrame, icons, canvas tokens                                 | #1420 |
| 7    | #1421 | Route, states, context, the studio suite                                             | #1422 |
| 8    | #1425 | Frame and session                                                                    | #1426 |
| 9    | #1431 | Overlay out of tv.css (change 1)                                                     | #1432 |
| 10   | #1427 | Rail                                                                                 | #1428 |
| 11   | #1435 | Stage                                                                                | #1436 |
| 12   | #1437 | Previews and custom formats                                                          | #1438 |
| 13   | #1429 | Inspector frame, Slide tab, images, the removal pattern                              | #1430 |
| 14   | #1444 | Editors 1: metric, line, bar, table, compare                                         | #1445 |
| 15   | #1441 | Editors 2: measures, model-bound and table-bound                                     | #1442 |
| 16   | #1448 | Editors 3: rows, items, state; the legacy data files                                 | #1449 |
| 17   | #1450 | Editors 4: gauge with the goal flyout, review, status, text, clock, countdown, image | #1451 |
| 18   | #1439 | Filters and Dashboard tabs; the filter bar; the dashboard page's slide tabs          | #1440 |
| 19   | #1433 | Play; Show on screens                                                                | #1434 |
| 20   | #1446 | Tablet and phone                                                                     | #1447 |
| 21   | #1452 | Legacy deletion and guards; tv.css change 2                                          | #1453 |
| 22   | #1454 | Close-out                                                                            | #1464 |

Outside the task list: #1418 (a line chart's vertices in TV mode drawn
differently by when the page hydrates; the wall's pictures are taken
after a fresh drawing, #1423, with two `tv-safety` retakes the owner
agreed to). The stage closed #1396, #848, #1035, #1302 and #1303 with its
tasks (#1035 by hand at the close-out: its four items were done in
#1426, #1430 and #1451), and touched #1390, #1016, #1220 and #1405 (each has a comment
saying what stays open).

## Stage 5 close-out

Stage 5 ends with the Studio's chrome rebuilt on `@netrics/ui`: the
`StageFrame` with the bar, one banner slot, the slides rail, the stage
with its format tabs, previews and custom formats, the editing overlay
(out of `tv.css` by the exception's two changes), the inspector with
its Slide, Filters and Dashboard tabs and a widget's Data, Style and
Layout tabs over the rebuilt editors of every widget type, Choose image,
the goal flyout, Play and Show on screens, the tablet's sheet and the
phone's review mode. `app/styles/` is gone (`studio.css` was its last
file); `globals.css` keeps what stage 6 takes ("What stage 6 takes"
below); `LEGACY_WEB` is empty. What a wall screen renders did not
change: the 11 `tv-safety` pictures are exact at every task, and the
canvas the Studio shows computes as the harness's
(`studio-canvas-inherit`).

The close-out ran every check on the branch. Locally, on a machine
shared with other projects (load average 7 to 16 at each step's start):
the format, lint and type checks; unit tests (14,114 passed, 6
skipped); the guard tests by name (`eslint.layering`, `globals-css`,
`app-boundaries`, `studio-chrome`); the web build check and the OpenAPI
check (unchanged); every journey in English and German (1,434 passed, 8
skipped, none failed); the mail journeys (27 passed). The visual checks
in the pinned container ran every Chromium suite but `admin` (746
passed, the `tv-safety` wall exact, none failed) and WebKit's first 102
tests (none failed), then were stopped: the emulated WebKit gallery took
about five minutes a page, hours more for WebKit and Firefox. The 63
`studio` images of the retaken states passed two compare runs in all
three engines. CI on this close-out's pull request (#1464) ran every
suite in every engine and passed, after one re-run each of two known
flakes (the `settings-delete-question` screenshot in WebKit's admin job,
the first run's pairing journey in `e2e (en 1/3)`, #1392).

**Expected failures:** none. No journey is marked `test.fixme`
(`grep -rn "test.fixme" e2e` prints nothing).

### Baselines and engine time

Stage 5 added 363 baselines (3,543 now, 3,180 at its start commit
`61a0b212`, the plan's merge before Task 1), against the plan's 339 and
under its cap of 380. None was deleted or renamed.

- The `studio` suite: 241 (Tasks 7, 8, 11 to 20): the Studio's states,
  mostly in its eight variants (tablet, laptop and wide in light and dark
  in English, laptop in German in both themes; laptop in English light
  also in WebKit and Firefox), and review mode at the phone (Task 20).
- The gallery: 118 (the stage frame page, the inspector parts and
  controls, the editor parts, `ScrollRow`).
- The Build suite: 2 (Task 18's dashboard page with the rebuilt filter
  bar and slide tabs; 10 of its pictures changed with them).
- TV safety: 2, the device previews of the harness (Task 2). Its other
  pictures changed only by the owner's consent: by git
  (`git diff --diff-filter=M --name-only 61a0b212..HEAD -- e2e/visual/__screenshots__/tv-safety.visual.spec`)
  exactly three paths for four retakes: `studio-canvas-empty` and
  `studio-canvas-values` from the Studio unchanged (Task 2, #1414, owner
  2026-12-23), `kiosk-widgets` and `studio-canvas-empty` again from a
  fresh drawing (#1418, #1423, owner 2026-12-24).

By task: Task 2 2, 4 10, 5 72, 6 36, 7 20, 8 20, 11 20, 12 40, 13 33,
14 10, 15 10, 16 26, 17 14, 18 25, 19 20, 20 5; the others none.

Pre-existing baselines the stage changed on purpose (reviewed with
their tasks): the gallery, 450 changes over Tasks 5, 6, 8, 9, 11, 13,
17, 18 and 20 (the icons, the menus, the form and tabs sections, the
tokens), the Build suite's dashboard page, 10 (Task 18), and the three
`tv-safety` retakes above. Within the stage, later tasks retook earlier
tasks' `studio` images when they rebuilt a region (Task 13's 120, Task
20's 60, among others). The close-out retook 53 `studio` images whose
regions the earlier tasks had masked or hidden: `studio-conflict` and
`studio-save-refused` (20, Task 8's masks of the rail, the stage and the
inspector), `studio-choose-image` (10, and its empty library's 3),
`studio-goal-flyout` (10) and `studio-show-on-screens` (10), whose
Studio behind the layer is shown again. `studio-play-controls` (10)
lifted the same hiding and came out byte-identical: Play's black root
covers the Studio whole, and the live player stays hidden, a dashboard
surface.

Engine time on CI (this close-out's pull request, #1464, on the whole
stage's suites, three workers per job; minutes per job from its start
to its end): the `studio` suite in Chromium 6.0, 5.2 and 5.0 (three
shards), Firefox 3.7, WebKit 4.8, all under its 12 minutes a job
(`ci.yml`); the others: Chromium admin 6.3, build 9.8, pages 9.4,
gallery 8.2 and 9.9; Firefox admin 4.0, build 3.7, pages 8.7, gallery
11.2 and 11.1; WebKit admin 3.5, build 4.7, pages 14.5, gallery 7.9,
9.5, 12.1 and 10.7. Every job is under the budget (about 15 of its 30
minutes); WebKit's pages job is the closest.

### Spec walk

The spec walked section by section in headless Chromium on a production
build, by a script that drives the browser through Playwright, not by a
person at the keyboard (the look is the owner's, below), against seeded workspaces (the values dashboard of the `studio`
suite's seed, a metric and a gauge on a second slide): English and
German, light and dark, at 375, 768, 1,280 and 1,920 px, and at 1,439
and 1,440 px once (English, light). The panel state each width shows
matches the plan: at 375 px review mode (the note, the format select,
the preview and the slides); at 768 px the 88 px rail and the inspector
as a sheet (peek with nothing selected, 72 px; half with a widget); at
1,280 and 1,439 px the 88 px rail, the 304 px inspector and the add
widget button; from 1,440 px the 208 px rail with the docked palette and
the 352 px inspector (the stage 764 px wide at 1,440, 1,244 px at
1,920). No page scrolled sideways at any width (the format tabs scroll
inside their row in German at 768 px, as designed; the held editor's
clipped bar is below). No console error.

- Keyboard only, once through the Studio at 1,280 px: the shell, then
  the bar (Hide slides, Dashboards, Play, Show on screens, Save, More,
  Hide inspector; Undo and Redo are disabled and out of the order), the
  rail (Add slide, each slide, Add widget), the stage (the format tabs
  as one stop, All formats, each widget by its name and place, the
  status line's Copy, Paste and Duplicate), the inspector; the order
  wraps to the skip link, no trap. An arrow on a focused widget moves it
  or says why not ("… cannot move further that way."), and Escape puts
  the focus on the canvas group. Found: once the canvas's data has
  loaded, the line chart's and the table's scroll areas inside the
  canvas take two tab stops before the widgets (#1461).
- Tablet and phone, the review-mode hold (not checked by hand before):
  with the goal flyout open and a name typed, the window made 375 px
  wide (from 768 and from 1,280 px) keeps the editor and the flyout, the
  focus stays in the field; Escape asks "Discard your changes?"; Discard
  closes the flyout and review mode comes, the focus on the page's
  heading. With the typed name cleared while its field has the focus,
  the editor waits; Tab moves the focus and review mode comes (the clean
  flyout goes with the editor). While held, the one-column editor's bar
  is wider than the window under the flyout: the page does not scroll
  sideways, the bar's end (Save and More) is clipped out of sight; the
  flyout covers it and closing the flyout ends the hold.
- The error state, forced once: a proxy answered 500 to the themes read
  (an essential list): "The Studio could not be opened" with Try again,
  Back to the dashboard and a reference, inside the shell, in English
  and German. Found: the reference is Next's hash of the error message,
  the same for every failed list read (#1463).
- Offline once, the network cut after an edit: the state reads
  "Offline" and Save is disabled; with the network back the state is
  "Unsaved changes" and Save is enabled again; the draft stays.
- Delete widget from the inspector head's menu leaves the focus on the
  page (#1460, Task 13's B-M13).
- The format tabs' Phone tab is named "Phone , Scroll view" (#1459).
- In the pinned container's German pictures the compact rail's "Widget
  hinzufügen" breaks inside the word (#1462).

Not done (real devices, the owner's): see "Open for the owner".

### Known gaps

Issues filed by the close-out, all in milestone 18 for stage 6:

- #1455: small behaviour defects of the inspector and the editors left
  by the stage's reviews (images, Layout, the data editors, filters,
  goals and reviews, the bar's disabled buttons without a reason).
- #1456: Play on touch (the swallowed tap, the retry's reading state).
- #1457 (package): a busy `Button` drops the focus while it saves (the
  Studio's Save, Hide this review, the Goals page).
- #1458: the workspace shell's projects read fails the whole page.
- #1459 to #1463: the walk's findings above.

Left from the reviews without an issue, for stage 6 (no function lost,
nothing a person meets as a fault): `StageFrame`'s server-render and
focus tests (Task 4); the gallery states for `DropdownMenuContent`'s
`anchor` and the ghost danger button's focus and disabled looks, a flush
`Disclosure` content option (the palette's `-ms-6.5`), `MediaCard`'s
title alignment and app code copying the error line's look (all added
to #1220); the Layout tab's tests of confirmPlacement and the page Select, an app test
for the "Saving…" reasons and Customize's description, the keyboard
journeys' per-stop checks, `ScrollRow`'s bound test and an exactly-once
test of the filter labels; the filter label reads' cost on phones; the
number format code's stale comments and small guards (Task 15); the
"Open dashboard page" link built as a string instead of from the links
module; `step: "own"` for other removals; the pictures of the seven
editors' tabs, the tablet slide-tab pictures (peek strips) and the
German tablet rows picture (the Source under the footer); the goal
flyout's and the filter rows' list structure for screen readers; the
gallery form example's sample count. The earlier stages' open issues
stay where they were (#1220, #1392, #1404, #1405, #1424 for the visual
clock helper).

Found by the close-out's review, recorded for stage 6 without a fix:

- Review mode's wait for a typing focus watches the whole document
  (a MutationObserver on its subtree) while a wait lasts, so every
  change of the page asks again; cheap, and it ends with the wait.
- The hold is written in an effect after the commit: between a commit
  that makes a layer dirty and that effect, a window change in the same
  frame could still see the old hold (theoretical; a layout effect
  would close it).
- At tablet the sheet behind Choose image was scrolled differently from
  run to run in the visual suite; the cause is not known (perhaps the
  sheet's detent transition, which a person would see as a jump). The
  `studio-choose-image` spec pins the scroll for its picture.

The focus after deleting an image from Choose image's library, carried
from Task 13, was checked by the close-out: a unit test and a journey
(`studio-image-journey`) now see it go to the next tile and, after the
last one, to the drop field, and both fail when it does not.

Since stage 1's "Stage 5:" known-gap lines were left to this stage's
design, they belong to stage 6 (above).

### What stage 6 takes

The spec's boundary ("What stage 6 takes"), which this stage kept:

- `globals.css`: the device screen's base rules (`.device-screen`,
  `.device-viewport`, `.device-viewport--scroll`) in its section "Device
  screens", moved to `tv.css` with the harness's device images as proof;
  the Signal tokens, the shared bare classes, `.tile*` and `.sparkline`,
  the theme preview and `a.button` moved to `tv.css` or deleted, each
  with its proof (`globals-css.test.ts` lists each kept section's
  classes); then `globals.css` itself deleted or reduced to what a
  surface needs, with `globals-css.test.ts` (#1405).
- `tv.css`: the rules nobody reads after stage 5, removed with the same
  byte-identical proof: `.dashboard-filter*`, `.play-controls`, and
  `--canvas-grid`, `--canvas-grid-strong` and `--selection-ring-strong`
  in the kept `.editor-canvas` variable block; the header's line 3 ("and
  its editing overlay"), which the overlay no longer is; line 6, which
  still names `app/styles/studio.css`. Not read by anything either, kept
  by Task 21: `.label`, `.field*` and `a.button` in `globals.css`.
- `hasValueLabels` and `filterValueText`, each written twice (the
  dashboard surface's copy and the Studio's).
- TV mode's half of #1390 (an unknown dashboard answers 200 there; a
  404 would read before TV's loading state, which changes what a wall
  shows, call 27).
- `LEGACY_WEB`: the constant and its README paragraph removed.
- From the final review of stage 5, each needing a design of its own:
  the Studio's two contexts and its folders' boundaries (#1465); one
  Undo per action in the data editors (#1466); one way to hold a
  field's unfinished text (#1467); a package inline message for notes,
  warnings and errors, and `ImageField` (#1468); the chrome the Studio
  built beside the package (#1469); one way to load an option list and
  say it failed (#1470); the blocks copied between the table measure
  and rows editors (#1471); a typed family module per widget type
  (#1472).
- Everything else open in milestone 18, the "Stage 5:" lines of stage
  1's known gaps (above), #1273 and #1341.
- The merge: its method (the owner's), branch protection, the deploy
  order, `ci.yml` conflicts, and a whole-branch `netrics-tv` run.

### Open for the owner

Not done by the close-out, since they need a real device or the owner's
eye (the spec's "Manual" list):

- Touch editing on a real iPad in Safari: select, move, resize, the
  sheet's drag, the rail's reorder.
- The phone's slide sheet with the on-screen keyboard on a real iPhone
  (#1273's check: the keyboard does not cover Done).
- Play full screen in Safari and Firefox.
- A file dragged from the desktop onto Choose image.
- VoiceOver once through the canvas: select, move, the announcements.
- A trackpad drag on a large dashboard at 1,920 px.
- The look in both themes and languages at the four widths, the owner's
  to adjust.

Decided in the owner's name (the spec's list; each is built and can be
overruled at the cost the spec names), with what a person sees:

- (1) The Studio's frame is the package's `StageFrame`: bar on top, one
  banner under it, slides at the start, the picture in the middle, the
  inspector at the end; its gallery page is `/gallery/stage-frame`.
- (3, 4) The inspector is tabs: a widget's Data (Content for a widget
  without data), Style and Layout, its Title above the tabs; with
  nothing selected, Slide, Filters and Dashboard.
- (5) No zoom: the picture always fits its stage; hiding the slides and
  the inspector (the bar's two buttons) makes it bigger.
- (6) The format tabs (TV, Portrait, … Phone) sit at the top of the
  stage, not in the bar.
- (8) No "edits still being checked" banner: while a check runs, Save,
  Discard and Load theirs are disabled with that reason and the state
  reads "Checking…".
- (9) One banner at a time, the most urgent first: someone else saved,
  not saved, could not reach netrics, sources could not be listed, a
  template update.
- (10) A list the canvas does not need that fails to load shows its
  error with Try again in its own field; the Studio stays open.
- (11) Without the right to manage screens, Show on screens is there,
  disabled, and says why.
- (12) 3:4 reads "Tablet" in the Studio and in New dashboard.
- (13) From 1,440 px the widget palette is docked at the rail's foot
  (two columns, drag a tile onto the slide); below, an "Add widget"
  button opens the same list in a popover (click to add, no drag).
- (14, 15) Nothing a person sees: the canvas's test page is a gallery
  page, and the resting grid lines on a slide look exactly as before.
- (16) The selected widget has a two-tone ring (dark inside light), seen
  on light and dark dashboards.
- (17) Play's controls (position, back, pause, next, Exit) are the
  admin's look over the unchanged player.
- (18) On a phone the dashboard page's filters are one "Filters" button
  that opens a sheet.
- (19) A slide's filter scope uses the same per-filter rows as the
  screen flyout.
- (20) Images are chosen in a "Choose image" flyout (upload, app icons,
  library); the field shows the chosen image with Change and Remove.
- (21) On a phone (or a window lower than 540 px) the Studio is review
  mode: preview, rename and set up slides and widget titles; arranging,
  adding, removing and reordering need a larger screen.
- (22) On a tablet widgets move and resize by touch; the palette has no
  drag there (the popover adds by tap).
- (23) Leaving during a save says the save finishes on its own; leaving
  during a check says its result is lost.
- (24) Nothing a person sees: an unfinished number format blocks Save
  as before, now tracked in state.
- (25, 26, 27, 28) Nothing a person sees: unread `tv.css` rules stay
  for stage 6, the `studio` picture suite and its cap, TV mode's loading
  and error states moved unchanged (an unknown dashboard in TV mode
  still answers 200), the device screen's rules kept in `globals.css`.
- (29) "Edit goal" opens the goal flyout in place, on the bound goal.
- (30) Escape deselects only while the focus is on the canvas; in the
  tablet sheet it lowers the sheet; elsewhere it does what the focused
  control does.
- (32) Slides reorder by drag or Alt+Arrow as before; a rows widget's
  columns by Move up and Move down. No new drag list.

(2, 7 and 31 were decided by the owner on 2026-12-23.)

Told along the way, for the owner's look:

- The overlay's four contrast departures from the first table, now in
  the spec as built (Task 9): the hover's surface halo, the drop
  outline's surface ring, the blocked fill at 15 %, the blocked readout
  in `on-ink`.
- Below 1,020 px the stage head stays one row, "All formats" an icon
  (Task 11).
- A custom format's head is three rows (Make primary alone, the heading
  with Back to auto, the page tabs) (Task 12).
- On a phone, "Discard this text" acts at once and cannot be undone
  (stated in the spec); while a dirty flyout holds the editor at phone
  width the editor shows its one-column layout until the flyout closes;
  a Combobox's half-typed search is lost when the window crosses the
  phone width (Task 20).
- A number out of range is handled two ways: "0" typed in a widget's
  Column (Layout tab) stays in the field as unfinished text, the widget
  keeps its place and Save waits; "3" typed in a slide's Duration goes
  into the draft and the field is marked invalid, and Save lists it
  (Task 13).
- A label cut off on TVs is marked with the error mark, not a warning
  mark; a warning look for it needs a change in the component package
  (Task 11).
- On a format other than the primary, its controls (Shown on,
  Customize, Make primary, the page stepper) are a second row of the
  stage head, so the head is about 40 px taller there than on the
  primary format (Task 12).
- In the narrow slide rail (88 px) the note "Widgets are added in the
  primary format. Switch to TV" wraps to about seven short lines; on the
  primary format a band of about 80 px stays empty above the canvas
  (Task 12).

## Stage 6

Cleanup and the merge to `main`. Design:
[Cleanup and the merge to `main`](../superpowers/specs/2026-12-26-web-ui-cleanup-merge-design.md).
The owner's decisions of 2026-12-26:

1. Scope: everything before the merge (the old CSS, the eight
   architecture refactors #1465 to #1472, every open issue of milestone
   18 and the 16 leftovers, which get the milestone).
2. Merge method: `redesign/web-ui` goes into `main` by a merge commit, a
   recorded exception to `CLAUDE.md`'s squash rule.
3. The owner reviews the Studio hands-on now; findings become stage 6
   tasks through the `owner-review` intake.
4. TV mode's loading and error screens are pinned first as two new
   `tv-safety` baselines, then their rules move into `tv.css`, then
   `globals.css` is deleted.
5. #1390's TV half stays as it is: an unknown dashboard in TV mode
   answers 200 with the not-found state.
6. #1393: the global error page shows its short text in English and
   German together.

## Security invariants

- No new request carries data across workspaces. The palette reads only
  list endpoints the app already calls, with their existing permission
  checks.
- The content security policy does not loosen: fonts from `'self'`, no CDN,
  and no inline script beyond what the existing policy allows.
- The web build stays identical with and without `NETRICS_*` values, and no
  `NEXT_PUBLIC_*` variable is added.

## Verification

- Stage 1: the full matrix of 48 combinations (four sizes, two languages,
  two themes, three browsers) on the gallery and the shell states, plus
  the 320 px no-overflow check and automated accessibility checks.
- Text contrast of at least 4.5:1 in both themes, and every control
  operable by keyboard.
- The 61 e2e journeys are green again by the end of the stage that rebuilds
  their pages, with selectors on roles, labels and test ids.
- TV, kiosk and Studio canvas tests and the tvOS test vectors pass at every
  stage.
- With `prefers-reduced-motion`, nothing animates.

## Exit gate

On `main`, every admin page is built from `@netrics/ui` and none uses the
old CSS; no journey is marked as an expected failure; the full visual
matrix is green; and the owner has walked the app in both themes and both
languages on a phone, a tablet and a desktop.
