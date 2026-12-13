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

## Out of scope

- The Studio editor's own panels, and anything rendered on TV, kiosk or the
  Studio canvas (separate later project)
- The activity feed behind the bell (separate project, likely with
  milestone 14)
- Full-text search inside data
- The final logo, typeface and accent colour
- Changing any URL

## Stages

1. **Foundation and shell.** Components, shell, search and notifications,
   gallery and visual checks. Detailed below.
2. **Data area.** Its pages rebuilt on the components. Starts with a design
   session for the data table, detail page, wizard and whole-page states.
3. **Build area.** Its pages rebuilt.
4. **Admin area**, plus login, onboarding and account pages.
5. **Cleanup and merge.** The last old CSS removed, the full checks run, the
   integration branch merged to `main`.

Issues for stages 2 to 5 are filed when each stage is designed.

Lint holds every page to the tokens of `@netrics/ui` except the legacy
folders and files listed one by one in `LEGACY_WEB` (`eslint.config.mjs`).
Each stage removes the folders it rebuilds from that list; stage 5 ends
with it empty. A new folder is covered without being added anywhere.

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

- Stage 3: the gallery's laptop and wide baselines are not identical (161
  of 276 pairs differ, checked at the final review), so both stay; decide
  per section which size adds nothing before the matrix grows.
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
  Budget per stage: each engine's job under 20 minutes and at most about
  400 new baselines; a page adds the reduced set (English, both themes,
  Chromium and WebKit). Past that, shard within an engine (`--shard`) or
  drop a size.
- Stage 3: on iOS the on-screen keyboard does not shrink `dvh`, so a
  bottom sheet with a focused field may sit under it; not checked on a
  real iPhone in stage 2.
- Stage 3: page header `actions` accept any node, but only `PageAction` elements become items of the phone overflow menu.
- Stage 3: the Overview is only wrapped in the page frame; its quick actions use the old CSS and are unreadable in dark.
- Stage 4: tokens apply only under `<html data-theme>`, so pages outside the root layout (the global error page) get none.
- Stage 4: the account page's sign-out error is tested through its hook only, not rendered.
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

- #1181 (before the merge to main): the reference editor's number
  reading can outlive its evidence, and a single value ignores a
  standing answer.
- #1185 (stage 3): IconButton and a lone Button are under 44 px on
  phones.
- #1180 (stage 3, before more tables inside cards): on phones, decide
  per table whether the chip goes below the name; the "renders 500 rows"
  unit test sits near its 1 s limit.
- #1152 (stage 3, before the Build pages use `useUrlState`): a shallow
  URL write may drop a Back guard's mark.
- #1124 (stage 3): the remaining secret fields (the signed key's private
  key) and the secret field as a package variant.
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
- #1066 (closed by #1086 in substance: tables drop columns below
  1020 px; the issue is still open because `Closes` does not close on
  the integration branch).

Filed from the spec walk: #1187 (stage 3, before more list pages): filter
tiles fill the first screen on phones.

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

## Stage 3

The Build area (Overview, Dashboards, Templates, Goals, Themes, Screens
and their flows). Design:
[Build area](../superpowers/specs/2026-12-13-web-ui-build-area-design.md).
Plan:
[Build area](../superpowers/plans/2026-12-13-web-ui-build-area.md), 29
tasks on the integration branch `redesign/web-ui`, one issue and one PR
each. Its first tasks own the issues carried over from stage 2: #1152,
#1185, #1187, #1192, #1180 and #1124. The stage adds at most 400
baselines.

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
