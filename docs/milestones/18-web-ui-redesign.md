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

- Stage 2, first item (before any page CSS is deleted): extend the TV
  safety net to every widget type (items, connection metrics, review,
  gauge, image, clock, countdown) by seeding them in `values-dashboard.ts`;
  new baselines only, the existing tv-safety baselines stay byte-identical.
- Stage 2: data tables do not drop secondary columns below 1020 px yet (#1066).
- Stage 2: the gallery's laptop and wide baselines are not identical (161
  of 276 pairs differ, checked at the final review), so both stay; decide
  per section which size adds nothing before the matrix grows.
- Stage 2: visual budget. Stage 1 ends with 1,830 baselines (gallery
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
  Chromium and Firefox two) and a 10-minute limit per test in every engine;
  all other specs run in one job per engine (11 jobs; expected 6 to 10
  minutes each, setup included).
  Budget per stage: each engine's job under 20 minutes and at most about
  400 new baselines; a page adds the reduced set (English, both themes,
  Chromium and WebKit). Past that, shard within an engine (`--shard`) or
  drop a size.
- Stage 2, before the first table: focus return when a menu item opens a
  Modal or Flyout is untested; add a gallery state and a journey then.
- Stage 2: a cut label (truncation) has no `title` or tooltip to read it in
  full.
- Stage 2: on iOS the on-screen keyboard does not shrink `dvh`, so a
  bottom sheet with a focused field may sit under it; check on the first
  real form.
- Stage 2: read-only Select hides its chevron but still opens its popup.
- Stage 2: a read-only unchecked Checkbox is hard to tell from an enabled
  one.
- Stage 2 design session: prop naming drift (`title` / `label` /
  `aria-label` for the same thing; Drawer's `trigger`): one naming before
  more pages use them.
- Stage 2: the palette asks twice when two leave guards are dirty
  (connection page).
- Stage 2: focus after "Stay" from the palette is untested and may land on
  the body.
- Stage 2: page header `actions` accept any node, but only `PageAction` elements become items of the phone overflow menu.
- Stage 2: the page header's overflow menu has no link items yet.
- Stage 2: disabled controls cannot say why they are disabled (Base UI's `focusableWhenDisabled` is not exposed); needed for restricted roles.
- Stage 2: browser autofill in the dark theme has never been looked at; check it on the first real form.
- Stage 2: Textarea has a minimum height of 96 px, a deviation from the mockup not yet confirmed.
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
