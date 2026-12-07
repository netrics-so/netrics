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
Chromium, WebKit and Firefox. `main` had nothing new to merge at the
close-out.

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

Small things found during stage 1 and left for the stage that owns them.

- **Stage 2 (Data area):** page header `actions` accept any node, but only
  `PageAction` elements become items of the phone overflow menu, and the
  menu has no link items yet; disabled controls cannot say why they are
  disabled (needed for restricted roles).
- **Stage 3 (Build area):** the Overview is only wrapped in the page
  frame; its quick actions use the old CSS.
- **Stage 4 (Admin, login, onboarding, account):** tokens apply only under
  `<html data-theme>`, so pages outside the root layout (the global error
  page) get none; the account page's sign-out error is tested through its
  hook only.
- **Studio editor (separate project):** the Studio page keeps the old
  tokens through `tv.css` and a 14 px stage padding (the canvas is 12 px
  narrower between 900 and 1279 px); leaving during a save that is still
  running asks to discard; the negative Cmd/Ctrl+B check in the Studio is
  weak.
- **Stage 5 (cleanup), components:** read-only Select still opens its
  popup, a read-only unchecked Checkbox is hard to tell apart, the off
  Switch thumb has low contrast in dark, a Field label click opens a
  Select; equal-width segments widen with the longest label; the tabs'
  edge fade knows only the tabs present at mount, does not reveal a
  focused tab and is left-to-right only; a disabled `asChild` Button
  passes some attributes through and drops the child's ref; a Spinner
  present at first render may not be announced; a few raw px sizes remain
  in the shell (menu row padding, logo text) and `eyebrow` (11 px).
- **Stage 5, layers and palette:** focus containment stops at the
  document; the layer stack registers a child before its parent when both
  open in one render; the one-press-one-layer rule depends on listener
  order; the palette reads the phone size once per render, rebuilds its
  commands on each shell render, and asks twice when two leave guards are
  dirty; focus after "Stay" from the palette is untested; the shortcut
  mark is on or off, not counted.
- **Stage 5, notifications:** keyboard focus on a notice that is replaced
  loses its hold on the timer.
- **Stage 5, lint and build:** the raw-colour rule has false positives on
  strings like `"#add"`, misses named colours and does not read `.css`;
  `tsc -b` still writes an unused `dist` for `packages/ui`.
- **Stage 5, tests:** a few waits by time (two 300 ms waits before
  negative checks, 50 ms settles in a unit test); `app-shell.test.tsx`
  reads attributes in a fixed order; the flyout footer check measures
  height only; the open-menu baselines show the popover without the page;
  the TV safety net does not cover every widget type and its baselines
  are named `-light`; the gallery's laptop and wide baselines are
  identical.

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
