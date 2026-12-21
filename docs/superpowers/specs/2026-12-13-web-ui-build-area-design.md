# Web UI redesign, stage 3: the Build area

Stage 3 of the web UI redesign
(`docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, milestone 18).
That spec and the stage 2 design
(`docs/superpowers/specs/2026-12-08-web-ui-data-area-design.md`) stay binding:
tokens, layers, shell, testing, the page patterns of
`packages/ui/README.md` ("Page patterns") and the rule that pages are built
only from `@netrics/ui`. This document adds what stage 3 decides.

Paths below are relative to the repository root; `ws/` stands for
`apps/web/src/app/workspaces/[workspaceId]/`.

## Intent

Every page of the Build area (Overview, Dashboards, Templates, Goals,
Themes, Screens, and the flows that hang off them: creating a dashboard,
installing and updating a template, pairing and managing a screen, showing a
dashboard on screens) is rebuilt on the stage 1 and 2 foundation, and the old
CSS of those pages is deleted.

Why now and why more than a reskin: the Build area is where a workspace is
made visible, and today it is the least consistent part of the app. Six
pages use five different ways to create or edit something (an inline panel
that scrolls into view on Dashboards and Goals, a side panel on Screens, a
separate page outside the shell for pairing, stacked cards for templates, a
form in the page for themes) and four different confirmations (a modal, two
inline "are you sure" rows, an `alertdialog` drawn as a notice). Templates
has a menu item but no page. The Overview is three counters.

Owner decisions that bind this stage (standing, 2026-12-06 and 2026-12-08):

- Restructure, not reskin. Quality over quantity; weak layouts are rethought.
- No mockup rounds. The pages are built with the builder's best defaults and
  the owner adjusts on the running app. This document therefore decides;
  product-level defaults are listed under "Decided in the owner's name".
- Content uses the width of the window; forms keep a readable column.
- Flyout for create and edit, modal for confirmations, every dirty editor
  registers a leave guard.
- Pages are built only from `@netrics/ui`; a missing component or variant is
  added to the package and its gallery first; no page CSS; 44 px touch
  targets on phones; one prop naming.
- 44 px on phones is the default of the shared components, not something a
  page asks for; a dense table row keeps its visible size and grows only
  its tap area (#1185, confirmed 2026-12-13).
- A pressed filter tile gets a clearly stronger look, through the tokens
  (#1192, 2026-12-13).

## Goals

- One way to create and edit (a flyout whose open state is in the URL), one
  way to confirm (the Modal behind `useConfirmation`), one way to say a
  result (a notice in the search pill; a Banner for something to act on).
- Two list shapes, chosen by one rule and used everywhere: things recognised
  by how they look are cards with a preview (dashboards, themes, templates);
  things managed by their state are tables (screens, goals, installed
  templates, products).
- Templates becomes a destination: an index of what can be started and what
  is installed, with its updates.
- A screen can be paired, assigned, scoped and revoked without leaving the
  workspace shell.
- No page CSS left for the Build area: `app/styles/dashboards.css`,
  `goals.css` and `screens.css` are deleted, the Build folders leave
  `LEGACY_WEB`, and the Build parts of `globals.css` go.
- Every page works at the four sizes, in both languages and themes, by
  keyboard, and passes axe. Existing URLs stay. Every journey that opens a
  Build page passes again, changed only where the flow itself changed.

## Non-goals

- The Studio editor (`ws/dashboards/[dashboardId]/studio`,
  `components/studio-editor/**`) and its canvas: stage 5 and the separate
  Studio project.
- Anything drawn on a dashboard surface: TV mode (`…/tv`), the kiosk
  (`app/(site)/kiosk`), the slide viewer and scroll view inside the dashboard
  page, theme previews. They are placed inside new chrome, never restyled.
- The Admin area (Team, Projects, Settings), sign-in, onboarding, the account
  page and the slim layout of `app/(site)` (stage 4). The Data area (done).
- New product features and API or contract changes. Exceptions are named in
  "Server and API changes" (there are none that are required).
- A sharing or public-link feature. None exists today (no route and no
  contract for one; the only "shared" things are shared filters and shared
  keys), so there is no sharing dialog to rebuild; the "publish dialog" of
  this stage is the publish-impact confirmation.

## Anti-goals

- A second list, card, thumbnail, progress bar or colour field beside the
  package's. Dashboards and Screens draw their thumbnails with one component.
- A page that restyles a component locally, or a new stylesheet.
- A card/table view switch on a page. One shape per page (see Goals).
- Baselines of TV mode, kiosk or Studio canvas changing
  (`e2e/visual/tv-safety.visual.spec.ts`).
- A menu of options left for the owner. Every open question has a default.
- More than 400 new baselines (see "Testing").

## Today's Build area

What the shell's Build menu lists (`apps/web/src/lib/app-nav.ts`, `ITEMS`):
Overview (`""`), Dashboards (`dashboards`), Templates (`dashboards/stores`;
`activeNav` also marks it for `dashboards/developer`), Goals (`goals`),
Themes (`settings/themes`), and in the group "Display" Screens (`screens`,
only with `devices:view`). The palette adds two Build actions
(`apps/web/src/lib/commands/built-in.ts`): "Create dashboard"
(`dashboards#new-dashboard`) and "Pair a screen" (`connectTvHref`).

The Overview mixes two scopes today: its dashboards and sources are the
active project's, its screens and the source health are the whole
workspace's (`ws/page.tsx`). Dashboards and Goals follow the active
project; Screens lists the workspace's screens whatever the project.

### Routes and components

| Route                                                                                     | Files                                                                                                                                                         | What it does                                                                                                                                                                                                                                                                                                                                                                         | What is weak                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ws/` (Overview)                                                                          | `ws/page.tsx`, `ws/viewer-hint.tsx`, `ws/connections/oauth-outcome.tsx`                                                                                       | Three counters (dashboards, screens online, sources with health), quick actions (New dashboard, Connect a TV, Add source), the OAuth outcome message, redirects old `?disconnected=` links to Sources.                                                                                                                                                                               | Only wrapped in `Page`/`PageHeader`; the body is old classes (`overview-grid`, `card`, `quick-actions`, `button primary`), unreadable in dark (milestone, known gaps). Shows no dashboard and no screen by name. Role as a `role-badge` span. The outcome banner is a bare `div.page-alert`.                                                                                                                                                                                                              |
| `ws/dashboards`                                                                           | `page.tsx`, `dashboards-browser.tsx` (401 lines), `dashboard-thumbnail.tsx`, `ws/create-dashboard-form.tsx` (416)                                             | Card grid with a schematic thumbnail, slide count, accent dot, "on N screens", theme, update badge, "Open in Studio". A templates row of five tiles (two links to the store templates, three buttons). "New dashboard" opens an inline panel above the grid and scrolls to it; `#new-dashboard` opens it. Archived originals in a `<details>`. A line about projects under the grid. | Hand-written header. Create is an inline panel that pushes the grid down, with radio labels, a native `<select>` with `optgroup`, a native colour input and no leave guard. No search, no sort, no filter. Duplicate and Delete exist only on the dashboard's own page. The card holds two links and a chip that is a link. The templates row repeats what the Templates menu item now owns.                                                                                                              |
| `ws/dashboards/[dashboardId]`                                                             | `page.tsx`, `dashboard-view.tsx` (322), `display-mode-switch.tsx`, `slide-viewer.tsx`, `metric-tile.tsx`, `use-server-refresh.ts`, `error.tsx`, `loading.tsx` | The dashboard read-only with live data: scroll view or screen view, shared filters, actions (Open Studio, TV mode, Duplicate, Delete), an archived note, "Change apps" for a store-template dashboard.                                                                                                                                                                               | Breadcrumb is a muted paragraph ending in a slash. Actions are `<button>`s nested in `<Link>`s (invalid markup, two tab stops). In scroll view the actions are passed into the scroll view's own header (`toolbar` of `components/scroll/scroll-view.tsx`), so admin buttons live inside a dashboard surface; in screen view they sit in `div.dashboard-header`. `error.tsx` uses `reset` and links to `/`; `loading.tsx` is four grey tiles. There is no way to put the dashboard on a screen from here. |
| `ws/dashboards/stores`                                                                    | `page.tsx`, `store-template-form.tsx` (1,002), `store-install-editor.tsx`, `store-product-links.tsx` (309), `store-product-identity.tsx` (417)                | Without a query: the App Portfolio install form (sources, scope, "link the same product", review, create). With `?install=<requestId>`: edit an install (scope form, product links, app identity) under one leave guard. `?connection=` preselects a source.                                                                                                                         | One page that is two different things by query. The install is a wizard written as `step === "edit"` / review in one component, with no stepper and no step in the URL. Edit mode stacks three forms whose unsaved states are wired to each other by a ref (`IdentityGuard`) and an in-page `role="alertdialog"` drawn as a notice. Header is hand-written with a bare "Back" link.                                                                                                                       |
| `ws/dashboards/stores/updates/[requestId]`, `ws/dashboards/developer/updates/[requestId]` | two `page.tsx`, `store-update-review.tsx` (1,568), `components/store-update-summary.tsx`, `components/data/publish-impact-dialog.tsx`                         | A template update in five steps: review and apply as data drafts, publish, create the updated copy, compare in Studio, swap onto the screens (and switch back).                                                                                                                                                                                                                      | The largest file of the area. Its own `Steps` list instead of the Stepper. Cards per record with radio decisions; errors as `div.error`. The two pages are near copies. Uses the legacy publish dialog (a `<dialog class="studio-dialog">`).                                                                                                                                                                                                                                                              |
| `ws/dashboards/developer`                                                                 | `page.tsx`, `developer-template-form.tsx` (195)                                                                                                               | Installs the Developer Portfolio (name, sources); lists existing installs with a link to their products.                                                                                                                                                                                                                                                                             | One long form of checkbox rows; the installed list is a bare `<ul>`. The "omitted projects" result replaces the form with a notice and a link.                                                                                                                                                                                                                                                                                                                                                            |
| `ws/dashboards/developer/products/[requestId]`                                            | `page.tsx`, `developer-products.tsx` (1,030)                                                                                                                  | The install's products (a project with one resource per source); add, change, rename, unlink; runs the dashboard updates that follow and shows their outcome, with a publish-impact confirmation.                                                                                                                                                                                    | Product form, rename form and outcome list are cards that appear in the page flow. The confirmation is an inline group with `ImpactList`.                                                                                                                                                                                                                                                                                                                                                                 |
| `ws/goals`                                                                                | `page.tsx`, `goals-view.tsx` (364), `components/goals/goal-form.tsx` (257)                                                                                    | Goal cards with value of target, percent, a progress bar, status; create and edit in an inline panel; delete with an inline confirmation that names the dashboards using the goal.                                                                                                                                                                                                   | Inline panel that scrolls into view; inline delete confirmation inside the card; Edit and Delete as text link-buttons; no sort or filter; the form embeds the Studio inspector's metric picker (`DataFields` of `components/studio-editor/widget-panel.tsx`) and is also opened by the Studio's gauge picker (`components/studio-editor/goal-fields.tsx`).                                                                                                                                                |
| `ws/settings/themes`                                                                      | `page.tsx`, `copy-builtin-button.tsx`                                                                                                                         | Custom and built-in themes with a preview and a contrast badge; "Copy" on a built-in creates a custom theme and opens it.                                                                                                                                                                                                                                                            | Lives under `settings/` and still links "Back to settings", though the menu puts it in Build. Hand-written `h1`; two cards of `<ul>`; errors from Copy as a bare `div.error`.                                                                                                                                                                                                                                                                                                                             |
| `ws/settings/themes/[themeId]`                                                            | `page.tsx`, `theme-editor.tsx` (309)                                                                                                                          | Name, one row per colour token of `THEME_COLOR_TOKENS` (native colour input plus a hex field), text size, live preview, contrast list, Save, Reset to base, Delete.                                                                                                                                                                                                                  | No leave guard although it is an editor with a version (`version` is sent back, a newer one answers 409). No metadata title. Save, Reset and Delete in one row under the preview; the name field sits in `div.dashboard-header`.                                                                                                                                                                                                                                                                          |
| `ws/screens`                                                                              | `page.tsx`, `screens-view.tsx` (623), `ws/device-controls.tsx` (239), `ws/device-scope.tsx` (182)                                                             | Screens as cards or a table (a switch), a details panel beside the list (below it under 1,100 px) with health facts, settings (name, dashboard, orientation, mode), fixed scope per shared filter, and revoke. Revoked screens in a `<details>`.                                                                                                                                     | Two views to maintain; the selected card is a toggle button with `aria-pressed` and the panel is an `aside` that takes no focus and closes on Escape only while focus is inside. On phones the panel opens below the list and the page scrolls to it. Revoke is an inline "Confirm / Cancel" row. Scope uses the Studio's filter input (`components/studio/shared-filters.tsx`). A hand-written close icon as inline SVG. The page throws `notFound()` for a role without `devices:view`.                 |
| `/devices/approve` (pairing)                                                              | `app/(site)/devices/approve/page.tsx`, `approve-form.tsx` (214), `apps/web/src/lib/device-platform.ts`                                                        | Where a TV's QR code and every "Connect a TV" link land: code, workspace, dashboard, name; looks the code up once to suggest a name by platform.                                                                                                                                                                                                                                     | Outside the workspace shell, in the slim legacy layout (`app/(site)/layout.tsx` with `components/nav.tsx`), so pairing from the Screens page leaves the app's frame and does not come back: after success there is a check mark and no link. A hard-coded white stroke in the success mark.                                                                                                                                                                                                               |
| Studio: "Show on screens"                                                                 | `components/studio-editor/assign-tvs.tsx` (177), opened from `studio-editor.tsx`                                                                              | Ticks the screens that show this dashboard; applies with one `updateDevice` per change.                                                                                                                                                                                                                                                                                              | Only reachable inside the Studio. A native `<dialog class="studio-dialog">`. Belongs to stage 5 as it stands; the flow itself is a Build flow (see "Show on screens" below).                                                                                                                                                                                                                                                                                                                              |

Not in the Build menu although the brief names them, and where they go:
project management (`ws/settings/projects/page.tsx`, `project-list.tsx`,
`ws/create-project-form.tsx`) is the Admin menu's "Projects" and is used by
no Build page (`create-project-form.tsx` is imported only by
`settings/projects`), so it is stage 4. Stage 3 touches projects in two
places only: the Dashboards page's pointer to them and the product flyout
of the Developer Portfolio, which can create one.

### Legacy CSS and lint entries held by the area

- `apps/web/src/app/styles/dashboards.css` (622 lines): imported by
  `ws/dashboards/page.tsx` and the two update pages. Templates row, create
  panel, cards, thumbnail stubs, empty states, projects pointer, the update
  page, archived originals.
- `apps/web/src/app/styles/goals.css` (362): imported by `ws/goals/page.tsx`.
  Cards, the bar, empty state, and "The form" (also what the Studio's goal
  dialog shows).
- `apps/web/src/app/styles/screens.css` (468): imported by
  `ws/screens/page.tsx`. View switch, layout, cards, status dot, thumbnail,
  revoked section, table, details panel, device controls, scope.
- `apps/web/src/app/globals.css` (2,498), the sections that Build pages use:
  "Dashboards (#50)", "Approving a TV", "TVs on the workspace page",
  "Themes (#216)", "New dashboard: blank, Overview or Brand (#226)" with the
  native swatch, "Display modes" (the mode switch), "Publish confirmation
  with what depends on the item (#571)", "Area pages", "Links that look like
  buttons", the Overview block, "Wide tables scroll inside their card", "App
  selection stays bounded", "A Developer Portfolio's products", "App
  identity (#708)", "A store-template update concerning this dashboard",
  and the shared bare classes (`card`, `field`, `actions`, `notice`,
  `error`, `muted`, `stack`, `role-badge`, `viewer-hint`, `section-label`).
  The shared classes are also used by stage 4 pages and by the Studio, so
  they do not all go in this stage (see "Architecture").
- `LEGACY_WEB` (`eslint.config.mjs`) entries that stage 3 owns:
  `connections/oauth-outcome.tsx`, `dashboards/**`, `goals/**`, `screens/**`,
  the `themes` part of `settings/**`, `create-dashboard-form.tsx`,
  `device-controls.tsx`, `device-scope.tsx`,
  `components/data/publish-impact-dialog.tsx`, `components/goals/**`,
  `components/store-update-summary.tsx`, and the `devices` part of
  `app/(site)/**`.
- `DASHBOARD_SURFACES_WEB` entries the area renders and does not touch:
  `components/studio/**` (slide canvas, shared filters),
  `components/scroll/**`, `components/theme-preview.tsx`,
  `components/studio-editor/**`. Their CSS is `tv.css`, with one exception:
  `ThemePreview` is styled by the `globals.css` section "A sample slide
  drawn with a theme's tokens" (`.theme-preview*`, `.tp-*`).
- Tests that assert the old markup: the component tests beside the files
  above (`dashboards-browser.test.tsx`, `screens-view.test.tsx`,
  `goals-view.test.tsx`, `store-*.test.tsx`, `developer-*.test.tsx`,
  `approve-form.test.tsx`, `workspace-i18n.test.tsx`), four tests elsewhere
  that import Build files (`components/studio-editor/custom-format.test.tsx`,
  `lib/commands/built-in.test.ts`, `project-navigation.test.tsx`,
  `lib/viewer-zone-dates.test.tsx`) and the journeys that open Build pages.
  "Testing" lists them all, with what each loses.

## Approaches

Three shapes for the area were considered.

**A. Page-for-page rebuild.** Keep every page's structure (the inline create
panels, the Screens side panel, the cards/table switch, Templates as two
unconnected install forms) and replace the markup with components. Cheapest,
smallest risk to the journeys. It keeps the five ways to create, the missing
Templates page and the pairing page outside the shell, which are exactly
what reads as unfinished; it would also need new package components for
patterns the app is abandoning (an in-page panel, a side panel).

**B. Objects first (chosen).** The area is built around its five kinds of
object (dashboard, template install, goal, theme, screen). Each has one list
in one of two shapes (preview cards or table), one flyout to create and
edit, and a full page only where the work is long (install wizards, the
update review, the theme editor) or where the object is shown (the
dashboard). Flows that cross objects ("show this dashboard on screens",
"pair a screen for this dashboard") are flyouts opened from either side.
Templates gets an index. The cost: more new routes of state (`?new=`,
`?screen=`, `?goal=`, `?pair=`), one new URL (`…/templates`), and journeys
whose steps change (inline panel to flyout).

**C. Dashboard-centred hub.** Each dashboard becomes a detail page with tabs
(Preview, Screens, Goals used, Template and updates, Settings), and Screens,
Goals and Templates shrink to cross-cutting lists. It matches how one
dashboard is thought about, but a screen, a goal and a theme belong to many
dashboards, the tabs would duplicate what the Studio owns (settings, theme,
project), and "Settings" on the viewer would compete with the Studio before
stage 5 decides the Studio's shape.

B is chosen: it is the shape the stage 1 and 2 rules already describe
(flyout, modal, full page for long flows), it removes every one-off pattern
instead of re-cladding it, and it leaves the dashboard page and the Studio
boundary where they are, so stage 5 is not pre-empted.

Order inside the stage, as in stage 2: safety net and carry-overs,
components (each with gallery section, tests and baselines), pages from
simplest to hardest, then the deletion of the old CSS.

## Page patterns used

Reused as they are (`packages/ui/README.md`, "Page patterns"): the list page
(`Page width="full"`, `PageHeader`, `StatTileGroup` of filter tiles,
`Toolbar`, `DataTable`), the detail page with `LinkTabs`, the wizard
(`WizardFrame`, `Stepper`, `?step=`), the editor frame (`Page fill`,
`SplitPane`), page states (`PageState`, the page's own skeleton), URL state
(`useUrlState`, `ShallowLink`, `HashRedirect`), `GuardedFlyout`,
`useConfirmation`, the notice API.

Three patterns are new in this stage and join that README section, and one
existing rule gets an exception:

- **Card grid page.** The list page with a grid of `MediaCard`s in place of
  the table: `PageHeader`, optional filter tiles, `Toolbar` (search, a "Sort
  by" `Select`, the count), then a `CardGrid`. Search, sort and filter are
  URL state written in place (`useUrlState` `shallow`, replacing), since
  the list is whole on the client. A card's title is its one link,
  stretched over the card; actions live only in the card's menu, a separate
  tab stop, as in a table row. Empty and filtered-empty use `EmptyState` in
  the grid's place. The grid's columns come from one minimum column width;
  a page sets no breakpoint for it.
- **Filter tiles and the search.** A Build list's filter tiles count the
  whole list, whatever the search (Screens' `screenCounts`, Dashboards'
  `dashboardCounts`); the toolbar's count says what the search leaves
  ("1 of 4"), and a header figure ("2 of 4 online") is always the whole
  list's. The Data area's Connected page counts its tiles under the
  search (`sourceCounts(rows, search)`): the existing exception, to
  reconcile at the stage's close-out (Task 29), not changed before.
- **Flyout as URL state.** A flyout that creates or edits a named thing is
  opened by a query parameter of its list page (`?goal=<id>`, `?goal=new`),
  written without a navigation (`ShallowLink`, or the app's
  `useFlyoutParam`), so it can be linked, survives a reload, and closes with
  Back. Closing goes back when the flyout was opened in this visit, and
  writes the parameter away in place when it was opened by a direct load.
  An id that no longer exists shows the list with an error notice and drops
  the parameter. Every such flyout is a `GuardedFlyout` with `dirty`, and
  `GuardedFlyout` gains the history guard (today it asks at a link, the
  palette and sign-out, not at browser Back), so Back from a dirty flyout
  asks too; the Data area's flyouts gain the same question. #1152
  (a shallow URL write may drop a Back guard's mark) is fixed before the
  first of them.
- **A wizard whose step is server state has no `?step=`.** The README's
  wizard rule says the step lives in the URL. A template update's step is
  the update's state on the server, so its `Stepper` shows progress and its
  done steps are not links. The exception is written into the README's
  "Wizard" and "Page patterns" sections; it covers no wizard whose step is
  the person's own progress through a form.

Which shape a page takes:

| Object                        | List shape                           | Create and edit              | Full page                                        |
| ----------------------------- | ------------------------------------ | ---------------------------- | ------------------------------------------------ |
| Dashboard                     | cards with slide thumbnail           | create: flyout; edit: Studio | the viewer                                       |
| Template                      | cards (available), table (installed) | –                            | install wizards, installed detail, update review |
| Goal                          | table with progress                  | flyout                       | –                                                |
| Theme                         | cards with theme preview             | create: flyout               | editor                                           |
| Screen                        | table                                | pair: flyout; edit: flyout   | –                                                |
| Product (Developer Portfolio) | table                                | flyout                       | –                                                |

## The pages

Permissions are named as the code checks them today (`can(role, …)`); a
control the role may not use follows the package rule: visible with
`disabledReason` where the member would expect it, absent only where whole
sections do not apply to the role. A page the role may not open renders
`PageState kind="no-access"` (today some throw `notFound()`).

Copy principles for every page, English and German: a button names its
object ("Pair screen", "Bildschirm koppeln"), never "OK" or "Submit"; a
destructive button repeats the verb of the title ("Revoke screen"); empty
states say what the thing is in one sentence and offer the one next action;
status words are the same everywhere (Online, Offline, Last opened, Revoked;
Reached, On track words below); figures use `Intl` in the reader's language
with tabular numerals; relative times carry the absolute time as tooltip and
`title` (the shared relative-time component); no sentence is built by
joining translated fragments; German strings are checked at 320 px for
mid-word breaks. German addresses the reader with the informal "du" (du,
dein, dich, dir, in lower case), as the catalogs do. New strings go into
the existing catalogs (`messages/workspace`, whose `devices` part holds the
screen and pairing strings, `dashboards`, `screens`, `goals`, `settings`,
`studio`); keys no page reads any more are deleted in the page's task.

### Overview (`ws/`)

Purpose: say in one screen what the active project shows, where, and
whether anything needs a person; and get a new project to its first
screen.

Scope: the active project, like every other Build and Data page. Counts,
recent dashboards and sources are the project's. The screens are those
that show one of the project's dashboards (a screen showing nothing, or a
dashboard of another project, is on the Screens page, not here). With "All
projects" everything is the workspace's. Workspace-wide health stays where
it is in the shell (the Data badge and the bell); the page no longer loads
the workspace's sources a second time.

Layout (`Page width="full"`):

- `PageHeader`: title the workspace's name; description the active project
  and the role as plain text ("Mobile apps · Your role: Editor", no chip);
  primary action "New dashboard" (`dashboards:create`, links to
  `dashboards?new=blank`); menu actions "Pair a screen" (`devices:manage`,
  `screens?pair=1`) and "Add source" (`connections:create`). Viewers get no
  actions and the viewer hint as the description's second sentence with its
  Team link (the text of `viewer-hint.tsx`, `role="note"` kept).
- At most one `Banner`, in this order of precedence: the OAuth outcome
  (`?oauth=`, error tone as an alert, success as a status; rebuilt on the
  shared query banner so the parameter is dropped after it is shown), else
  "2 sources in Mobile apps need attention" (warning, action "Open
  Connected", which opens the list on its "Needs attention" tile), counted
  with `sourcesNeedingAttention` over the project's sources. As built
  (Task 17): a list the page could not read is said in one notice ("Part
  of this page could not load") with one "Try again", in the slot after
  the attention banner (what needs a person among the parts that loaded
  is still said); each part it concerns says "Could not load" quietly in
  its place (a card's chip, a section's line), and when the notice is not
  the Banner that line carries its own small "Try again"; never a banner
  per section.
- A row of three `CardLink`s (one column on phones, three from 900 px):
  Dashboards ("4 dashboards", description "2 on screens"), Screens ("3 of 5
  online", trailing `StatusChip`; absent without `devices:view`), Sources
  ("6 sources", "All fresh" or "2 need attention"). They replace the
  counter cards and their "All …" links.
- Two sections side by side from 1,280 px, stacked below. As built
  (Task 17), "Screens" comes first (left, and above on smaller windows),
  then "Recently changed": what the screens show and whether one is down
  is the page's first question.
  "Recently changed" (up to six dashboards by `updatedAt` as `MediaCard`s,
  the same card as on Dashboards, without the menu; "All dashboards" as the
  section's action) and "Screens" (up to five of the project's screens as
  a compact `DataTable` with name, status and dashboard; rows link to
  `screens?screen=<id>`; "All screens" as the section's action; no screen:
  one line and "Pair a screen"). Both come from lists the page already
  loads (`listDashboards` for the project, `listDevices`).
- A project without a dashboard shows a "Get started" `Card` instead of the
  two sections: three `CardLink` steps (Add a source, Create a dashboard,
  Pair a screen), each marked done from the counts the page has, each with
  `disabledReason` for a role that may not do it. As built (Task 17): a
  project with nothing yet (no dashboard, source or screen) shows "Get
  started" alone, without the row of cards, so a new workspace is not
  greeted by three zeros; the menu keeps the way to each area.

States: loading is the header with skeleton cards (`loading.tsx`, new);
error `PageState kind="error"` (`error.tsx`, new); an unknown workspace is
the existing `notFound()`. The redirect of old `?disconnected=` links stays.

Keyboard and accessibility: one `h1`; sections are named regions with `h2`;
the three cards are links in reading order; the banner's action is the first
stop after the header.

### Dashboards (`ws/dashboards`)

Purpose: find a dashboard, see where it is shown, open it, start a new one.

Layout: the card grid page.

- `PageHeader`: title "Dashboards"; description the count and the active
  project when one is set ("12 dashboards in Mobile apps"); primary action
  "New dashboard" (`dashboards:create`; with `disabledReason` for a viewer,
  whose hint moves into it); menu action "Browse templates".
- Filter tiles (`StatTileGroup`, single choice, `?show=`): All, On screens,
  Not shown, and "Update available" only while at least one store-template
  install has one. "Archived" is a fifth tile only while archived originals
  exist; it replaces the `<details>` section.
- `Toolbar`: search by name (`?q=`), "Sort by" `Select` (Last changed, the
  default; Name; Screens) (`?sort=`), count "8 of 12".
- `CardGrid` of `MediaCard`s: media a `SlideThumbnail` of the first slide in
  the dashboard's theme with the slide count as its badge; title the name
  (the link to the viewer); description "Changed 5 minutes ago" (relative
  time); badges `StatusChip`s: "On 2 screens" (ok) or "Not shown" (neutral),
  the theme's name (neutral), "Update available" or "Updated copy" (warning)
  for store-template dashboards. The accent dot goes: the thumbnail shows
  the accent. "On 2 screens" is the list's `screenCount`. The grid uses
  `CardGrid`'s `small` minimum column width (14 rem): one column on a
  phone, two on a tablet (owner decision of 2026-12-20), four on a laptop,
  six on a wide window.
- Card menu ("Actions for {name}"): Open in Studio (`dashboards:update`),
  Show on screens (`devices:manage`), TV mode (opens the `…/tv` route),
  Review update (when one is available), Duplicate (`dashboards:create`),
  Delete (`dashboards:delete`, danger, behind the confirmation). An archived
  original's menu holds only "Switch back" (the update page).
- Under the grid, one quiet line as today: "3 projects, 1 archived" with the
  link to Projects.

States: empty workspace `EmptyState` (what a dashboard is, "New dashboard",
secondary "Browse templates"); an active project without dashboards says so
and names the project; "All projects" with dashboards hidden in archived
projects keeps today's sentence and link (#640); a filter or search that
matches nothing offers "Clear filters"; loading is skeleton cards in the
same grid; error and no-access as `PageState`.

Flows:

- Create: `?new=blank|overview|brand` opens the create flyout (below).
  `#new-dashboard` (old links, the palette) is replaced after load by
  `?new=blank` through `HashRedirect`; in-app links point at the final URL
  and `CREATE_DASHBOARD_HASH` goes.
- Duplicate: runs at once, a progress notice that ends in "Duplicated"
  with the action "Open"; the grid refreshes.
- Delete: `useConfirmation`, destructive, title "Delete {name}?", text that
  says what else changes ("2 screens that show it will show nothing"; from
  `screenCount`); on success a notice and the card leaves the grid.
- Show on screens: the flyout below, with the dashboard preselected.

URL state: `?show=`, `?q=`, `?sort=`, `?new=`, `?onscreens=<dashboardId>`.

### Create dashboard (flyout on Dashboards)

A `GuardedFlyout`, title "New dashboard", description the active project
("Starts in Mobile apps") when one is set. Body, in order (Name first at
every size, with the focus on opening: it is the one field Blank needs,
and on a phone it would otherwise sit below eight cards):

1. "Name" (`Field` + `Input`; required for Blank; its placeholder reads as
   an example or a default, never as a value: "e.g. Sales", "Default:
   Overview", "Default: the app's name").
2. "Start with" as a `CardOptionGroup` (one column): Blank ("One empty
   slide in the format you choose"), Overview ("One slide per connected
   source"), Brand ("An app or site with its icon and colour"). Each
   option's icon is a Lucide icon (plus, activity, palette); the dark
   template glyphs go.
3. For Blank: "Screen format" as a `CardOptionGroup` of the screen formats
   (`PREVIEW_FORMAT_ORDER`), each with a `RatioGlyph`, the device as its
   title and the ratio under it ("TV", "16:9"; people think in devices,
   the glyph shows the shape), named by both ("TV, 16:9"); a `description` under the group with today's help text.
   For the templates: a line that says they start in 16:9.
4. For Overview: which sources it reads, or an inline `Banner` (info) with
   "Add source" when there is none; Create is then disabled with that
   reason.
5. For Brand: "App or site" as a `Combobox` (options grouped by naming the
   connection in each option's `description`), the fetched icon beside it,
   "Accent" as a `ColorField` with the contrast result as its description or
   error (read from the icon, a colour of one's own with its ratio and
   "below AA" between 3:1 and 4.5:1, too low below 3:1, theme accent). An
   icon that does not arrive within the colour read's time limit gives way
   to the theme accent, said at the field.

Footer: Cancel and "Create dashboard" (loading while it runs; disabled with
the reason while the icon or its colour is being read). Success navigates to
the new dashboard's Studio, as today. Errors of the request show as a
`Banner` (error) at the top of the body, with the focus moved to it. Dirty
as soon as anything was typed or chosen beyond the opening choice. The
logic of `create-dashboard-form.tsx` (requests, icon fetch, accent reading)
moves unchanged into a hook; the file itself is replaced.

### Dashboard (`ws/dashboards/[dashboardId]`)

Purpose: look at one dashboard with live data and act on it. The surfaces
(scroll view, slide viewer, shared filter bar) are not touched; the chrome
around them is rebuilt.

Layout (`Page width="full"`):

- `PageHeader`: breadcrumb "Dashboards"; title the name; status chips "On 2
  screens" or "Not shown" (for a role with `devices:view`; counted from
  `listDevices`, a request the page does not make today, because
  `getDashboard` carries no screen count), "Archived" for an archived
  original; primary
  action "Open in Studio" (`dashboards:update`, not for an archived one;
  `disabledReason` for a viewer, replacing the separate hint); actions "Show
  on screens" (`devices:manage`) and "TV mode"; menu: "Change apps" (a
  store-template dashboard, as today's rule), Duplicate, Delete (danger).
- One `Banner` when it applies: the archived original's note with its link
  to the update (today `StoreUpdateNote`), or the request's error.
- A row with the view switch, a `SegmentedControl` (label "View", hidden;
  Scroll, Screen), at the start. It leaves the header because header
  actions are page actions (data) only (see "Carried over from stage 2").
- The shared filter bar as it is, then the surface for the chosen mode.
  The scroll view is rendered without its `toolbar`; it keeps its own header
  (logo, name, live state), which is the dashboard as a phone shows it.
  `ScrollView` gets one prop, `headingLevel` (default 1, the page passes
  2). It keeps the `h1` element and its look, because `tv.css` styles the
  scroll view's headings by element; the prop only sets `aria-level` on the
  name (and one level more on the section headings), so the page has one
  level-1 heading for assistive technology and no pixel of a surface moves.

States: a dashboard without widgets is an `EmptyState` under the header
("This dashboard is empty", "Open in Studio", or "Add source" when the
workspace has no data to show); loading is the header's skeleton above a
16:9 `Skeleton`; `error.tsx` renders the shared route error with Next's
`retry`; a missing dashboard is `PageState kind="not-found"` with the way
back to Dashboards. Until the browser's default mode is known the body is
the same skeleton (`aria-busy`), as today.

Phone: primary action in the pinned bar, the other actions in the header's
overflow menu, the view switch full width. `viewport-fit=cover` stays.

Keyboard: header, banner action, view switch, filters, surface; the slide
viewer keeps its own tab list.

### Show on screens (flyout; Dashboards, Dashboard, later the Studio)

Purpose: choose which screens show one dashboard. It is the Studio's
`AssignTvs` as an app flyout (`?onscreens=<dashboardId>` on Dashboards,
`?onscreens=1` on a dashboard's page), needs `devices:manage`.

The flyout reads the workspace's screens and the dashboards' names itself,
in the browser, when it opens (a skeleton meanwhile, an error `Banner` with
"Try again" when the read fails): the statuses are then current, and
neither page loads devices for a flyout that most visits never open.

Body: a sentence that a screen shows one dashboard at a time; then the
workspace's active screens as a `FieldGroup` of `Checkbox` rows, each with
its status chip and, when it shows another dashboard, "Shows {other} now"
as its description, so the member sees what a tick takes away. A screen
with a fixed scope says "Its limit to {values} is removed" (the scope's values; the
filters' names are not loaded here) as soon as its
tick changes. No screens: an `EmptyState` with "Pair a screen" (opens the
pairing flyout with this dashboard preselected). Footer: Cancel, "Save"
("Show on 3 screens" once something changed). Saving applies one
`updateDevice` per changed screen, as today, with a progress notice; a
failure part-way says how many moved and what each screen still waiting
will show, and leaves the flyout open with the person's choice kept. It
then reads the screens again, so the retry is worked out against how they
are now: a screen that gained a fixed scope meanwhile says its limit goes
(and the retry sends `scope: null`), a screen revoked meanwhile leaves the
list with a line that says so, a dashboard archived or deleted meanwhile
ends in a notice with Close only, and the same request failing the same
way twice is said plainly while Save waits for a changed choice. After a
save the page's chips are read again.

The pure function `assignmentChanges` moves from `assign-tvs.tsx` to
`lib/screens.ts` and gains one rule: a change for a screen that has a
scope carries `scope: null`. Without it the server refuses the move (409
`device_scope_dashboard_changed`), which is what today's dialog runs into.
The Studio keeps its dialog until stage 5 and imports the function from
there, so it stops failing too.

### Templates (`ws/templates`, new; `ws/dashboards/stores`, `…/developer`)

Purpose: one place for what a dashboard can be started from and for what is
installed and needs an update.

**Index (`ws/templates`).** A new route; the menu item "Templates" points at
it and `activeNav` marks it for `templates`, `dashboards/stores` and
`dashboards/developer` alike.

- `PageHeader`: title "Templates", description one sentence.
- Section "Start from a template": a `CardGrid` of `CardLink`s: App
  Portfolio (to `dashboards/stores`), Developer Portfolio (to
  `dashboards/developer`), Overview and Brand (to `dashboards?new=overview`
  and `?new=brand`), Blank (`?new=blank`). Each with an icon, one line of
  what it builds and, as badges, what it needs ("App Store Connect or Google
  Play"). A template the role may not install is a card with
  `disabledReason` naming the missing permission (today's `roleCannot`
  texts). A template that needs a source the workspace does not have says
  so on the card and links into Add source from the wizard's first step.
  As built (Task 21): the card's line names what it reads ("Downloads,
  proceeds and ratings from App Store Connect or Google Play."), because
  the full "App Store Connect or Google Play" chip was cut off at the
  14 rem card width. The badge carries the state: "Needs a source"
  (warning, the line then names what to add first), "Setup unfinished"
  (warning, when the only sources of its kind are still being set up,
  which the install endpoints refuse; the line says "Finish setting up
  {source} first"), else "N installed" on a portfolio with installs.
  Every card leads to its template, whatever its state.
- Section "Installed": a `DataTable` of the store-template installs (both
  kinds, from the install lists the pages read today): Name (primary; the
  link to the installed detail or the products page), Template, Dashboards
  (count), Status (`StatusChip` from `stageOf(install)`, which needs only
  the list entry: `review` is "Update available", `progress` "Update in
  progress", `unavailable` "Problem", `finished` and `upToDate` "Up to
  date"). Row menu: Review update, Change apps (App Portfolio), Products
  (Developer Portfolio), Open dashboard. Empty: one line, no frame
  ("Nothing installed yet").

States: loading skeleton of both sections; when one of the two install
lists cannot be read, its rows are left out and an info `Banner` says so
("Installed App Portfolios could not be loaded", "Try again"), instead of
"Nothing installed yet". The page reads them with `loadTemplateInstalls`,
which reports a failed read; `listTemplateInstalls`, which hides it, stays
for the pages that only decorate with updates.

**Install the App Portfolio (`ws/dashboards/stores`).** A `WizardFrame`
(`back` to Templates) with a `Stepper` and `?step=`: Sources (name and the
store connections, "Refresh apps"), Scope (whole portfolio or one app),
Products ("Link the same product across stores": suggestions as buttons,
groups as `Card`s with a name field and an app picker), Review (a
`KeyValueList` of the choices, the definitions list, the warning for more
than 11 products), Done (the omitted apps if any, "Open dashboard", "Back
to Templates"). The step content is in the 720 px column; the app picker
(`MappingApps`, paged at 50) becomes a `Combobox` (`multiple` for a group,
single for the scope) whose options carry the account as `description`.
`?connection=` still preselects a source. No sources: the first step is an
`EmptyState` with "Add source". A role without the permissions gets
`PageState kind="no-access"`. The wizard is dirty from the first change and
registers a leave guard, as today.

**Install the Developer Portfolio (`ws/dashboards/developer`).** The same
frame with three steps: Sources (name, the sources as a `FieldGroup` of
`Checkbox` rows with connector, resource count and project as description;
the limit of sources as the group's error), Review (what will be created,
the projects it reads), Done (omitted projects if any, "Open dashboard",
"Add products"). The list of existing installs leaves this page: it is the
index's "Installed" table.

**An installed App Portfolio (`ws/dashboards/stores?install=<requestId>`).**
The detail page with link tabs at the same URL: `PageHeader` (back to
Templates, title the install's name, status chip, primary action "Review
update" while one is available), one `Banner` for "an update comes first"
(today's `editUpdateFirst`), then `LinkTabs` (`&tab=`): Apps (the scope
form and its review, default), Products (the product links), Identity (icon,
paid or free, website per app). Each tab is one form in the 720 px column
(Identity's table uses the width) with its own Save in `Actions` and its
own leave guard. Because only one tab is mounted, the coupling between the
forms goes: no `IdentityGuard`, no in-page "save identity first" dialog, no
"linking waits" state; switching tabs with unsaved changes asks through the
leave guard like any navigation. Identity failing to load (#708's row
limit) is that tab's own `PageState` at heading level 2; the other tabs
work.

**A Developer Portfolio's products
(`ws/dashboards/developer/products/[requestId]`).** A list page:
`PageHeader` (back to Templates, title the install's name, primary action
"Add product"), a `DataTable` (Product as primary, one column per source
with the linked resource, low priority from the third on), row menu Change,
Rename, Unlink (danger, confirmation). Add and Change open the product
flyout (`?product=new|<projectId>`): project (a new name or an existing
project, as today), then per source a `Combobox` with the suggested
resource first and "None" as a choice. Rename is a small flyout with one
field. After a save the outcome of the dashboard updates it ran shows as a
progress notice and, when something needs a decision, a lasting `Banner`
with the link to the update. When publishing is needed the page asks once,
as today: one `Modal` that lists every ready install with its `ImpactList`
and has a single "Publish and switch" button. The impact is already in the
run's result, so the Modal is built on `Modal` and `ImpactList` directly,
not on `usePublishImpact` (which loads an impact and asks about one thing).

**A template update (`ws/dashboards/stores/updates/[requestId]`,
`…/developer/updates/[requestId]`).** One client component for both routes
(as today) in a `WizardFrame` without `?step=`: the step is the update's
state on the server (`stageOf`, `progressStep` in `lib/store-updates.ts`),
so the `Stepper` shows progress and its done steps are not links (the
exception to the wizard rule, see "Page patterns used"). Steps:
Review, Publish, Copy, Compare, Switch screens (`stepperWidth="full"`).

- Review: the summary line; "Remove all suggested" and "Keep all" as two
  secondary buttons in an `Actions` row; one `Card` per
  record with what changes in counts, the items that ask for a decision as
  a `RadioGroup` each (the item's text, why it is asked), details behind a
  `Disclosure`; an `IssueList` "Before you continue" naming every item
  without a decision, each a link to it. Footer: "Apply as drafts".
- Publish: the drafts in order as a `DataTable` (item, kind, state), "Publish
  all in order" behind the publish-impact Modal (`requireImpact`), the draft
  it stopped at as the row's detail.
- Copy, Compare, Switch screens: per dashboard of the update one `Card` with
  the step's action (Create copy; Open copy in Studio, Open original; Switch
  N screens) and its state; switching asks through `useConfirmation` with
  the screens named (today's `swapConfirmation`). A finished update shows a
  done state with "Switch back" and "Close update".
- A previous update "to swap again" stays behind a `Disclosure` above a new
  review, as today.
- Every success is a notice; a failure is the card's `Banner` with what to
  do next (today's `ProblemText`).

`store-update-review.tsx` is split by responsibility before it is
re-clad (state hook, review, record card, decisions, progress steps,
dashboard steps, wording), behaviour unchanged, as stage 2 did for the
editors.

### Goals (`ws/goals`)

Purpose: see how far each goal is, and keep the list.

Layout: the list page.

- `PageHeader`: title "Goals", description "6 goals, 2 reached", primary
  action "New goal" (`dashboards:create`; disabled with the reason when the
  workspace has no metric a goal can use, today's `noMetrics`).
- Filter tiles (`?show=`): All, Reached, In progress, No data.
- `Toolbar`: search by name (`?q=`), count.
- `DataTable`: Goal (primary: name, second line "metric · app or site ·
  source"), Period (content), Progress (a `ProgressBar` with the percent
  beside it; sorts by progress), Value ("8,300 of 10,000 €", end-aligned,
  "≈" kept for approximate values with its hidden explanation), Status
  (`StatusChip`: "Reached on 12 Mar" ok, "1,700 € to go" neutral, "No data"
  or "Unavailable" warning), Used on (count of dashboards, low priority).
  The row's link opens the goal flyout (`?goal=<id>`, a `ShallowLink`);
  `phoneDetail` is the bar with the value. Row menu: Edit
  (`dashboards:update`), Delete (`dashboards:delete`, danger). A viewer's
  row link opens the flyout read-only.
- Default order: by name, as today; the Progress header sorts.

Goal flyout (`GuardedFlyout`, "New goal" / the goal's name), in order:

1. Name.
2. The metric binding: Source and Metric (`Combobox`), "App or site" where
   the metric has resources, Aggregation (`Select`, shown when the metric
   has more than one a goal can use).
3. Currency (`Select`), for an amount metric: one currency must be named,
   else the server answers `currency_required`. Its options and totals come
   from `useCurrencies`.
4. Filters: the metric's dimensions as rows of a dimension `Select` and a
   value `Combobox`, with "Add filter" (at most ten per goal, the contract's
   limit, said as the reason on the disabled button). A goal that has
   filters shows them on edit; saving keeps the ones not touched.
5. Period (`Select` of the goal periods).
6. Target, with its unit as the field's suffix text and today's range
   messages as its error.

The fields are driven by the pure functions the Studio's inspector uses
(`lib/studio-inspector.ts`: `bindMetricPatch`, `metricsForType`,
`connectionsForType`, `resourcePatch`, `currencyPatch`, `dimensionPatch`,
`filterDimensions`; `lib/goals.ts`: `goalMetrics`, the target's unit) and
the three loading hooks of `components/studio-editor/use-metric-choices.ts`,
imported where they are. The flyout does not embed the Studio's
`DataFields` and does not copy its logic.

Footer: Cancel, Save; editing adds Delete at the footer's start. A save
sends the goal's `version`; a newer one on the server (409) shows a
`Banner` "Someone else changed this goal" with "Reload". A viewer's flyout
is read-only.

Delete: `useConfirmation`, destructive, title "Delete {name}?", text "Shown
by gauges on Lobby and Sales" (from `goal.dashboards`) or "No dashboard uses
it".

States: empty (`EmptyState`, "New goal"; for a viewer the read-only text);
filtered-empty; loading skeleton; no-access for a role without
`dashboards:view` (today `notFound()`).

The Studio's gauge picker keeps the old `components/goals/goal-form.tsx`
until stage 5 (see "Architecture").

### Themes (`ws/settings/themes`, `…/[themeId]`)

The URL stays; the page stops presenting itself as part of Settings (no
"Back to settings").

**List.** The card grid page.

- `PageHeader`: title "Themes", description one sentence, primary action
  "New theme" (`dashboards:update`).
- Two sections, "Your themes" and "Built-in", each a `CardGrid` of
  `MediaCard`s whose media is the existing `ThemePreview` (a dashboard
  surface, used as it is). A custom theme: title the name (link to the
  editor), description "Based on {built-in}", badge the contrast chip ("AA"
  ok, "2 pairs below AA" warning), menu Edit, Duplicate, Delete. A built-in:
  title its name, no link and no menu, one card action as the card's
  footer button, "Customize" (today's Copy: creates a copy and opens it;
  `MediaCard`: a card without a link has one footer action).
- "New theme" opens a flyout (`?new=1`): Name, "Start from" as a
  `CardOptionGroup` of the built-ins. Create opens the editor.
- No custom themes: the first section is an `EmptyState` ("Customize a
  built-in theme to match your brand").

**Editor.** The editor frame (`Page fill`).

- `PageHeader`: back to Themes; title the theme's name; status the contrast
  chip, live; primary action "Save" (disabled with the reason while a
  colour is invalid, a pair fails or the name is empty); menu: "Reset to
  {base}", Delete (danger).
- `SplitPane` (ratio remembered per browser, as the Data editors): start,
  the form: Name, one `ColorField` per colour token with its help text as
  description and "Text on surface is 2.9:1, too low" as its error, Text
  size (`Select`); end, the `ThemePreview` above "Contrast", a `DataTable`
  of the pairs (Pair, Ratio, Result chip) in a polite live region. Below
  1,020 px the panes stack behind "Edit" and "Preview" tabs.
  As built (Task 20): ratios show two decimals ("Text on surface is
  1.20:1, below 3:1", "15.14:1"), as the old editor did, because the
  domain floors a ratio to two decimals so a shown 4.49 never passes as
  4.5; Save is blocked only below 3:1 (the server's limit), a pair below
  AA is a warning at its field, in the chip and beside Save.
- Dirty on any change: a leave guard (new; the page has none today).
- Save conflicts: the request sends `version`; on 409 a `Banner` (error)
  "Someone else saved this theme" with "Reload" (discard and load theirs).
- Delete: `useConfirmation`, destructive. A theme in use is refused by the
  server (409 `theme_in_use`, with the dashboards). That is told, not
  asked: an informing `Modal` built on `Modal` directly, title "This theme
  is still in use", text "Lobby and Sales use it. Change their theme in the
  Studio first.", one button, "Close". `useConfirmation` always has a
  confirm button and is not used for it. As built (Task 20): the title
  names the theme ("“Signal” is still in use"), since the list opens the
  same dialog and a title naming its object reads right there too.
- A role without `dashboards:update` sees every field read-only and no
  Save, with the reason in the header's description.

States: missing theme `PageState kind="not-found"`; `generateMetadata` gets
the theme's name.

### Screens (`ws/screens`)

Purpose: see which screens are up and what they show; pair, change and
revoke them.

Layout: the list page. The cards/table switch goes; the thumbnail moves into
the screen's flyout.

- `PageHeader`: title "Screens", description "3 of 5 online", primary action
  "Pair screen" (`devices:manage`; `?pair=1`).
- Filter tiles (`?show=`): All (not revoked), Online, Offline (offline, and
  handhelds that are away), Revoked (only while any exists). Revoked
  screens show only under their tile; the `<details>` goes.
- `Toolbar`: search by name or dashboard (`?q=`), count.
- `DataTable`: Screen (primary: name, second line the platform; the row's
  link opens the screen flyout, `?screen=<id>`), Status (`StatusChip`:
  Online ok, Offline error, "Last opened 2 h ago" neutral for a handheld,
  Revoked neutral), Dashboard (fill, the name or "No dashboard" muted),
  Last seen (relative time, 8.75 rem), App (version, low priority), Display
  ("3840 × 2160 · 16:9 · Portrait", low priority, omittable on phones). Row
  menu: Edit, Open dashboard, Revoke (danger). Sort by name (default,
  active first), status, last seen.
- A screen revoked on this page shows revoked at once (today's
  `withRevoked`, kept; the tiles and the header count the rows it
  returns, so no separate count correction is needed).

Screen flyout (`GuardedFlyout`, title the screen's name, description its
status and platform, icon a `SlideThumbnail` of what it shows with "Offline"
over it when it is):

- "Health" as a `KeyValueList`: Last seen or Last opened, Platform, App
  ("1.4.2, reported 5 minutes ago"), Display, Paired on, Last error (the
  whole text, wrapped, `lang` as reported; "None").
- "Settings" (`devices:manage`, not for a revoked screen): Name; Dashboard
  (`Combobox` of the active project's dashboards plus the current one, and
  "No dashboard"); Orientation (`Select`, hidden for iPad and iPhone);
  Mode (`Select`; for an Apple TV a read-only field saying "Screen view"
  with the reason as description). Changing the dashboard of a scoped
  screen shows the scope notice as the field's description.
- "Limit what this screen shows" (the fixed scope, #500): one `Checkbox`
  per shared filter of the dashboard with its value field under it when
  ticked. A values filter is a `Combobox` (`multiple`) fed by
  `useFilterValues`: the server searches the filter's values in pages of
  100, so the field searches as it is typed in, offers "Show 100 more", and
  takes a typed value that is not in the list. A range filter is two
  `Input`s, of type `date` for a date filter. Filters the dashboard no
  longer has stay listed so they can be unticked. Without a dashboard or
  without shared filters the section is one explaining line; so it is
  while the Dashboard field holds an unsaved change ("Save the new
  dashboard first, then limit what it shows").
- Footer: Cancel, Save (one `PATCH` with only what changed, scope
  included, instead of today's two forms with two Save buttons; a changed
  dashboard is sent with `scope: null`, which the server requires for a
  scoped screen); at the
  footer's start "Revoke screen" (danger). Revoke asks through
  `useConfirmation` (destructive, "It stops showing dashboards and must be
  paired again"), then the flyout closes with a notice.
- A revoked screen's flyout is read-only with "Revoked 2 days ago". A role
  with `devices:view` only sees the health list and a line that owners and
  admins change screens.

States: no screens: `EmptyState` (what a screen is, "Pair screen"; the
viewer text without the action); filtered-empty; loading skeleton;
no-access `PageState` for a role without `devices:view`.

Phone: two-line rows (name, status, menu; then dashboard and last seen); the
flyout is a bottom sheet. The stage checks the sheet with a focused field on
a real iPhone (milestone gap: `dvh` and the on-screen keyboard).

### Pair a screen (flyout on Screens; `/devices/approve`)

Purpose: approve the code a TV or kiosk shows.

In the workspace it is a `GuardedFlyout` on Screens (`?pair=1`, optional
`&dashboard=<id>` and `&code=`): "Code" (an `Input` with the `code` variant:
monospace, upper case, grouped as the TV shows it, `autocapitalize`, no
spell check, placeholder `XXXX-XXXX`; a code typed in lower case or with
spaces is taken as the same code), "Show" (the dashboard `Combobox`, "No
dashboard" allowed), "Name" (suggested from the platform the code's
device reported, looked up once per complete code as today; description
"For example Lobby left"). Footer: Cancel, "Pair screen". Success closes the
flyout with a notice "{name} is paired. It shows {dashboard} within a
minute." and the new row is in the table. A wrong or expired code is the
Code field's error, with the focus on it. The workspace is the current one,
so the workspace select goes here.

`/devices/approve` keeps its URL and its job as the landing page of a TV's
QR code (and of the sign-in round trip, `here` in `approveQuery`): the same
form component in a `Card` in the 720 px column, with the Workspace `Select`
when the person can pair in more than one, ending on a done state ("Open
Screens" of that workspace, "Pair another"). Above "Pair screen", in
the flyout and on this page alike, the form always says which workspace
gets the screen ("Pairs this screen into the workspace {workspace}.",
also with one workspace) and that only a screen in sight showing this
code should be paired; both lines are quiet text, never dismissed. The
code a link brings is read once and then taken out of the URL in place,
and a code the server already refused is not sent again. Nobody without
`devices:manage` anywhere gets `PageState kind="no-access"`. Its frame
(`app/(site)/layout.tsx`, `components/nav.tsx`) is stage 4's; only the
`devices` folder leaves `LEGACY_WEB`.

In-app entry points ("Pair a screen" on the Overview, the palette's
`pairScreen`, the Screens page, the "Show on screens" empty state) move
from `connectTvHref` to the Screens flyout; `connectTvHref` stays for the
Studio's dialog (stage 5) and the onboarding's screen step (stage 4).

The approve form's dashboard field changes from a native `select` to a
`Combobox`. Seven journeys fill that form by its ids
(`#pairing-dashboard`, `#pairing-name`): two of screens and five Studio
widget journeys that pair a kiosk on the way. They move onto one helper,
`e2e/support/pairing.ts`, in the same task.

### URL state, in one table

| Page                        | Parameters                                                                                                   |
| --------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Overview                    | `?oauth=` (shown once, then dropped)                                                                         |
| Dashboards                  | `?show=`, `?q=`, `?sort=`, `?new=blank\|overview\|brand`, `?onscreens=<id>`; `#new-dashboard` → `?new=blank` |
| Dashboard                   | `?onscreens=1`                                                                                               |
| Templates                   | –                                                                                                            |
| App Portfolio install       | `?step=`, `?connection=`; installed: `?install=<id>&tab=apps\|products\|identity`                            |
| Developer Portfolio install | `?step=`                                                                                                     |
| Products                    | `?product=new\|<projectId>`, `?rename=<projectId>`                                                           |
| Update                      | – (the step is server state)                                                                                 |
| Goals                       | `?show=`, `?q=`, `?goal=new\|<id>`                                                                           |
| Themes                      | `?new=1`                                                                                                     |
| Screens                     | `?show=`, `?q=`, `?sort=`, `?screen=<id>`, `?pair=1&dashboard=&code=`                                        |

Unknown values fall back to the default (the Data area's rule); the display
mode of the dashboard page stays a per-browser preference, not URL state.

## New and extended components (`packages/ui`)

Each with unit tests, `NativeAttributes`, a gallery section with long English
and German text, both themes, axe. New sections are snapped at phone, tablet
and laptop, not wide (see "Testing").

| Component                               | Props                                                                                                                                                                                                                                                                                                                                                                                                                                            | Gallery cases                                                                                                                                                                                                                                                              | Why nothing existing fits                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SlideThumbnail`                        | `aspectRatio` (number); `colors` (`background`, `surface`, `border`, `accent?`, as data, set as CSS variables); `stubs` (`left`, `top`, `width`, `height` in percent, `kind?`: `plain`, `chart`, `bars`, `text`, `quiet?`); `badge?` (node, e.g. "3 slides"); `overlayLabel?` ("Offline"); `size?` (`fill`, the default, or `small` for a flyout's icon slot). Decorative: `aria-hidden`, the caller names the thing.                            | 16:9 with mixed stubs; a tall format letterboxed; no stubs; badge; overlay; small; light and dark page around a dark and a light dashboard theme.                                                                                                                          | Two hand-written thumbnails exist (`dashboard-thumbnail.tsx` with `dashboards.css`, `ScreenThumbnail` in `screens-view.tsx` with `screens.css`), each with its own stub rules. A dashboard's colours are data, not tokens, so the one component takes them as props; the package holds no dashboard logic, only the drawing.              |
| `MediaCard`                             | `media` (node); `title`; `render` (the link element, without children); `description?`; `badges?` (StatusChips); `menu?` (DropdownMenuItems) with `menuLabel`; `footer?` (one action for a card without a link); `disabledReason?`; `headingLevel?`. Without `render` the title is plain text.                                                                                                                                                   | With thumbnail, long German title, a title of 200 characters without spaces, three badges wrapping, with and without menu, footer action, disabled with reason, keyboard focus ring on the card, menu shown on hover and focus where a pointer hovers and always on touch. | `CardLink` has an icon tile, not a media area, and its `trailing` must not be interactive, so a card with a preview and a menu cannot be built from it. The link-stretch-plus-menu behaviour is DataTable's row rule, now for a card.                                                                                                     |
| `CardGrid`                              | `label`; `children`; `minColumnWidth?` (`small` 14 rem, `medium` 18 rem default, `large` 22 rem); `loading?` with `loadingCards?`; `empty?` (an EmptyState). A `<ul>` named by `label`. Columns come from the minimum column width and the container's width alone (as many equal columns as fit): no breakpoint, no fixed column count.                                                                                                         | 1 to 12 cards at each size; loading; empty; mixed heights (cards stretch to the row).                                                                                                                                                                                      | The package has no grid of cards. Three grids (dashboards, themes, templates) make it a component with the skeleton and empty states the list pattern needs. Stage 2's connector grid (Add source, step 1) is not moved onto it: it steps by the window's breakpoints, and moving it would retake ten Data baselines for no visible gain. |
| `ProgressBar`                           | `value` (0 to 1, or `null` for unknown); `label` (its accessible name, e.g. "Sales goal: 83 %"); `tone?` (`default`, `ok` when reached); `valueText?` (shown beside it, tabular); `size?` (`small` in a table cell, `medium`). `role="progressbar"` with `aria-valuenow` unless unknown.                                                                                                                                                         | 0, 37, 100 and over 100 %; below 0; unknown; in a table cell; with a long value text; both themes; reduced motion (the fill does not animate).                                                                                                                             | No progress or meter component exists; Goals draws its own `goal-bar`. Stepper's phone bar is a step marker, not a value.                                                                                                                                                                                                                 |
| `ColorField`                            | `label`; `description?`; `error?`; `value` (hex); `onValueChange`; `pickerLabel` (the swatch's name, "Pick {label}"); `invalidLabel?`; `disabled?`; `readOnly?`; `name?`. A swatch (the native colour input, at least 44 px on phones) joined to a hex `Input`; an unfinished hex keeps the last valid colour in the swatch and marks the field invalid.                                                                                         | Valid; typing an invalid value; with error (contrast too low); disabled; read-only; long German label; 320 px.                                                                                                                                                             | `Field` labels one control; this is two controls with one value and one message. The theme editor and the Brand template both hand-write it today (`theme-token`, `new-dashboard-accent`).                                                                                                                                                |
| `RatioGlyph`                            | `ratio` (width over height); `label?` (else decorative). A small outlined rectangle of that shape in the current text colour, for a `CardOption`'s `icon`.                                                                                                                                                                                                                                                                                       | 16:9, 4:3, 9:16, 1:1, 21:9, inside CardOptions.                                                                                                                                                                                                                            | The format glyph is the Studio's (`FormatGlyph` in `components/studio-editor/format-switcher.tsx`), styled by legacy CSS and reserved for stage 5; Lucide has no icon per ratio.                                                                                                                                                          |
| `Input` (extended)                      | `variant?`: `code` (monospace, wide tracking, upper case as typed)                                                                                                                                                                                                                                                                                                                                                                               | In the form section: a pairing code, filled and with error.                                                                                                                                                                                                                | A pairing code needs the look the TV shows; today a page class (`pairing-code-input`).                                                                                                                                                                                                                                                    |
| `SecretInput`, `SecretTextarea` (#1124) | The app's `secret-input.tsx` moves into the package unchanged in behaviour (masked text that password managers neither save nor fill, copy and cut blocked, the password-type fallback where the mask is missing). `SecretTextarea` is its multi-line form for a private key: the same mask where the browser has it, shown as typed where it has not (there is no password textarea), never in form history, spell check or grammar extensions. | In the form section: empty, filled, with error, the multi-line key.                                                                                                                                                                                                        | The secret field exists only in the app (the custom API login step, the connection update review and the token field already use it there), and the signed key's private key is a clear-text textarea.                                                                                                                                    |
| `Combobox` (extended)                   | `search?` (`value`, `onValueChange`: the caller searches, for example on the server, and the options are shown as given); `loading?` with `loadingLabel`; `more?` (`label`, `onLoad`, `loading?`: a last row "Show 100 more"); `createOption?` (from the typed text to an option, or `null`: a value that is not in the list). Without them it is the Combobox of stage 2.                                                                       | A list of 5,000 invented values searched "on the server": typing, loading, more, nothing found, a typed value taken; by keyboard.                                                                                                                                          | The Combobox searches only the options it is given. A screen's scope picks from a shared filter's values, which the server searches in pages of 100; the legacy filter input that does this belongs to the dashboard surfaces.                                                                                                            |
| `StatTileGroup` (extended, #1187)       | `phoneLayout?`: `auto` (default: a group of filter tiles is compact below 720 px, two tiles per row, each one line of label and figure, 44 px high, its description left to assistive technology) or `stacked` (one full tile per row, for figures with a description or trend).                                                                                                                                                                 | Filter tiles at phone width, five tiles, German.                                                                                                                                                                                                                           | Four or five filter tiles fill the first phone screen before the table starts (Connected, Sync health), and three more list pages get tiles. Two per row keeps every filter in sight; a row that scrolls sideways would hide some.                                                                                                        |
| `StatTile` (pressed, #1192)             | No new prop. Two tokens, `--selected` (the surface of a pressed toggle) and `--selected-line` (its line, the ink): a pressed filter tile takes that surface with a 1.5 px line, its label in ink and semibold, the check mark kept. Still never by colour alone and never the 2 px focus ring.                                                                                                                                                   | The stat tile section retaken.                                                                                                                                                                                                                                             | A pressed tile differs from a hovered one only by a faint fill step; the owner asked for a clearly stronger state, through the tokens.                                                                                                                                                                                                    |
| `IconButton`, `Button` (#1185)          | `phoneTarget?`: `size` (default: the control is 44 px below 720 px, also the small size and a Button outside `Actions`) or `area` (the control keeps its visible size and only its tap area grows to 44 px). `area` is for dense rows: DataTable's row menu, EditableGrid's row buttons. No Button or IconButton in the app sets its own phone size today, so there is no caller override to remove.                                             | Buttons and icon buttons at phone; a dense row.                                                                                                                                                                                                                            | Two package controls are under 44 px on phones unless a caller remembers. The owner confirmed: 44 px by default, dense table rows keep their look and grow the tap area.                                                                                                                                                                  |
| `DataTable` (#1180)                     | No new prop. In a stacked row the status chip goes below the name when the frame is narrower than the name's least width plus the status column's least width (`minWidth`, from `chipLeastWidth` of the table's labels) plus the menu; the fixed 21 rem goes. The "Status" header follows the chips.                                                                                                                                             | A table with short chips and one with long German chips inside a card at 375 px.                                                                                                                                                                                           | Today every table inside a card on a phone puts even "Failed" below the name. Decided per table by its own chips: run tables keep the chip beside the name; Screens, Goals and the installed templates, whose chips are sentences, put it below.                                                                                          |
| `PageHeader` (extended)                 | `actions` and `menuActions` are lists of actions as data (`PageActionProps`: label, icon, tone, onClick, disabled with reason, a link element); anything else is a type error, and a Server Component can pass them (everything but `onClick`: a handler needs a Client Component).                                                                                                                                                              | Existing section, unchanged look.                                                                                                                                                                                                                                          | Closes a stage 1 gap: only page actions become items of the phone overflow menu, so other controls cannot be passed.                                                                                                                                                                                                                      |
| `FieldGroup` with `Checkbox` rows       | No new component: a documented pattern (a row is a `Checkbox` with `description`).                                                                                                                                                                                                                                                                                                                                                               | One case in the form section: a list of sources with a second line.                                                                                                                                                                                                        | Used by both install wizards and "Show on screens"; documented so pages do not invent a row.                                                                                                                                                                                                                                              |

Not added, on purpose: a side panel (the Screens details become a flyout), a
view switch, a "tile link" (the Overview uses `CardLink`), a contrast badge
(a `StatusChip` with words), and a `useConfirmation` without a confirm
button (the one refusal of the stage is a plain `Modal`, see Themes).

## Carried over from stage 2

The first tasks of the stage own the open issues that the new pages would
otherwise multiply:

- **#1152, the Back guard on shallow URL writes.** `useUrlState().shallow`
  writes with a `null` history state and so drops the leave guard's mark.
  It writes through `replacePageState` and `pushPageState` of
  `lib/leave-guard.ts` instead, which keep the mark. In the same task
  `GuardedFlyout` registers its leave guard with the history option, so
  browser Back from a dirty flyout asks. Fixed before the first flyout
  that is URL state; proven in a browser without the Navigation API.
- **#1185, 44 px on phones by default** (`IconButton`, `Button`; table above).
- **#1187, filter tiles fill the first phone screen** (`StatTileGroup`).
- **#1192, a stronger pressed state for filter tiles**, through the tokens.
- **#1180, the chip under the name on phones**, decided per table by its
  chips; and the "renders 500 rows" unit test made relative (50 rows against 500) instead of a wall-clock limit.
- **#1124, the remaining secret fields**: the secret field becomes a package
  component and its callers (the custom API login step, the connection
  update review, the token field) import it from there; what is still
  typed in clear text, the signed key's private key, becomes its
  multi-line form.
- Without a number: `PageHeader` actions typed as data (`PageActions`); the iOS
  keyboard under a bottom sheet (checked on a real iPhone with the screen
  flyout); the Overview's quick actions unreadable in dark (gone with the
  Overview's rebuild).

Each of these retakes existing baselines (phone sizes, the stat tiles, the
Connected and Sync health pages at 375 px) and adds none.

## Architecture

### Where things live

- **Server components stay the default.** Each page loads with the
  functions of `apps/web/src/lib/api.ts` it uses today, turns the result
  into serialisable rows and catalog text, and hands them to a small client
  component beside it that declares the table or grid
  (`dashboards-grid.tsx` beside `dashboards/page.tsx`, `screens-table.tsx`,
  `goals-table.tsx`, `themes-grid.tsx`, `installs-table.tsx`,
  `products-table.tsx`), as `sources-table.tsx` does.
- **Flyouts are client components** beside their page, each fed by the page
  with what it needs and opened by URL state through one hook,
  `useFlyoutParam` (`components/page/use-flyout-param.ts`): open is a
  shallow push, close goes back when the hook made the entry and replaces
  otherwise, an unknown value is told once and dropped. Their request logic
  moves out of the old view files into hooks or `lib/` functions with their
  tests: `use-create-dashboard.ts` (from `create-dashboard-form.tsx`),
  `use-screen-form.ts` (from `device-controls.tsx` and `device-scope.tsx`:
  one patch with only what changed), `use-pairing.ts` (from
  `approve-form.tsx`), `use-goal-form.ts` (from `goal-form.tsx`'s state),
  and in `lib/screens.ts` (which exists and already holds `screenPreview`
  and `countScreens`): `assignmentChanges` (moved from `assign-tvs.tsx`),
  `screenState` with its words, and `slideStubs()`, which feeds
  `SlideThumbnail` from either the list's `preview` or a full dashboard and
  replaces `thumbnailFrame` and the drawing half of `screenPreview`.
- **Shared Build pieces** in `apps/web/src/components/build/`: the dashboard
  `MediaCard` composition (Dashboards and the Overview), the screen status
  chip, the Show on screens flyout, the pairing form with its hook, the
  scope fields with `useFilterValues`.
- **`useFilterValues`** (`components/build/use-filter-values.ts`) is new:
  search, paging and labels of one shared filter's values. It wraps
  `loadDimensionValues` (`lib/dashboard-data-api.ts`: the server searches,
  pages of 100) with a 150 ms debounce, drops answers that arrive late, and
  feeds the extended `Combobox`. `components/studio/shared-filters.tsx`,
  where that loading is inline today, is not touched.
- **Shared with the Data area.** The helpers in
  `apps/web/src/components/data-area/` that are not about data
  (`use-url-state`, `shallow-link`, `hash-redirect`, `hash-focus`,
  `query-banner`, `query-notice`, `relative-time`, `text-with-time` with
  `time-slot`, `route-states`, `route-tabs`, `tab-param`, `page-link`,
  `search-key`, `load-error-banner`) move to `apps/web/src/components/page/`
  in the stage's first task, a pure move; `DataRouteError`,
  `DataRouteNotFound` and `DataRouteNoAccess` become `RouteError`,
  `RouteNotFound`, `RouteNoAccess` (their texts are already under
  `workspace.routeStates`). The connection status chip, connector mark and
  sync-run parts stay in `data-area`.
- **Publish impact.** The Data area already has the confirmation on Modal
  with the legacy hook's signature (`usePublishImpact`, `PublishImpactModal`
  and `ImpactList` in `apps/web/src/components/data/editor/publish-impact.tsx`,
  which re-exports `publishAfterConfirmation` and `ImpactCheck` from the
  legacy file). The update review switches to `usePublishImpact`
  (`requireImpact`). The products page does not fit that hook: its impact is
  already in the run's result and it asks once for all ready installs, so it
  shows one `Modal` with one `ImpactList` per install.
  `publishAfterConfirmation` and `ImpactCheck` move into the new file, the
  third importer of the legacy file (`components/data/model/model-logic.ts`,
  a type import) is repointed, and
  `components/data/publish-impact-dialog.tsx` is deleted and leaves
  `LEGACY_WEB`.
- **`StoreUpdateSummary`** (`components/store-update-summary.tsx`) is shared
  with the Data area: `components/data/update-banners.tsx` renders it. Its
  rebuild on components therefore changes a stage 2 page; that page's
  baselines are retaken in the same task and both callers are checked.
- **Template installs that cannot be read.** `listTemplateInstalls`
  (`lib/api.ts`) turns a failed read into an empty list. A variant beside
  it, `loadTemplateInstalls`, returns the installs and which of the two
  lists could not be read, so the Templates index can tell "nothing
  installed" from "could not be read"; `listTemplateInstalls` stays for the
  pages that work without updates. A web-app function, not an API change.
- **Contracts** are unchanged by the plan; no page keeps data the API does
  not return. That was the plan's intent: fixes during the stage did
  change the contract, the OpenAPI document and the schema (migration
  `0112_failed_syncs.sql`, `failedSyncs`, 409 `device_revoked`, the
  sync-run "failed" rule). The milestone record lists them under
  "Contracts, schema and the merge to `main`", with the deploy order for
  the merge: the migration with the API, the API before the web app.

### Boundaries

- **Studio (stage 5).** Not touched: `ws/dashboards/[dashboardId]/studio`,
  `components/studio-editor/**`, `app/styles/studio.css` (but for the rules
  moved into it, below). Four things are shared with it:
  - `components/goals/goal-form.tsx` is opened by the Studio's gauge picker
    (`components/studio-editor/goal-fields.tsx`). Stage 2's rule applies:
    the Goals page gets a new flyout; the old form stays for the Studio,
    stays in `LEGACY_WEB` (narrowed from `components/goals/**` to that file,
    marked stage 5), and the rules it needs from `goals.css` ("The form",
    which styles the inspector's field classes inside `.goal-form`) move
    into `studio.css` unchanged.
  - The metric binding's loading hooks
    (`components/studio-editor/use-metric-choices.ts`: `useResources`,
    `useCurrencies`, `useDimensionValues`) are imported by the goal flyout
    where they are. No lint rule forbids it, and moving them would edit
    Studio imports.
  - `components/studio-editor/assign-tvs.tsx` stays; it imports
    `assignmentChanges` from `lib/screens.ts` and re-exports it (a Studio
    test imports it from there), and with it stops failing on scoped
    screens. Stage 5 replaces the dialog with the Show on screens
    flyout.
  - `components/project-select.tsx` is used only by the Studio's inspector:
    stage 5, stays listed.
- **Dashboard surfaces.** The dashboard page renders `ScrollView`,
  `SlideViewer` and `DashboardFilters`; the theme pages render
  `ThemePreview`. They are placed in new chrome and keep their CSS:
  `tv.css` for the scroll view, the slide viewer and the filters, and for
  `ThemePreview` the section "A sample slide drawn with a theme's tokens"
  of `globals.css` (`.theme-preview*`, `.tp-*`), which is not in `tv.css`
  and must survive this stage. The one code change in a surface file is
  `ScrollView`'s `headingLevel` prop, which sets `aria-level` only (the
  kiosk and the Studio's format preview keep the default and render the
  same markup as today). `tv-safety.visual.spec.ts` must stay
  byte-identical; it runs in every task that touches `globals.css` or a
  surface file.
- **TV mode and kiosk.** `…/tv` and `app/(site)/kiosk` are not opened by
  any task. Links to TV mode stay links.
- **Stage 4.** `ws/settings/**` except `themes`, `ws/team/**`,
  `ws/create-project-form.tsx`, `app/(site)/layout.tsx`, `settings`,
  `status`, `components/nav.tsx`, `components/onboarding/**` (its screen
  step keeps `connectTvHref`).

### How the legacy CSS shrinks

- Deleted: `app/styles/dashboards.css`, `app/styles/goals.css`,
  `app/styles/screens.css`, with their imports (only Build pages import
  them). The test that lists the CSS files of `apps/web` is updated.
- `globals.css`: a class goes with the task that rebuilds its last user;
  the cleanup task removes what is left. The lists were made by searching
  each class as a `className` outside the Build files, and the cleanup
  repeats the search before it deletes.
  - **Goes in this stage** (Build only): `.dashboard-header`,
    `.dashboard-name-input`, `.tile-grid`, `.tile-skeleton`; `.pairing-*`,
    `.device-mode-fixed`; `.theme-*` except the preview, `.contrast-badge`;
    `.new-dashboard-*`, `.data-badge`, `.publish-impact-list`,
    `.page-actions`, `.overview-*`, `.quick-actions`, `.table-scroll`;
    `.app-picker-list`, `.checkbox-row`, `.store-template-*`,
    `.developer-products-list`, `.store-product-*`, `.viewer-hint`,
    `.nowrap`.
  - **Unused already, goes too:** `.tile-placeholder`, `.tile-unconverted`,
    `.device-list`, `.device-error`, `.new-dashboard-swatch`,
    `.workspace-list`, `.health-badge`, `.studio-link`.
  - **Stays for the surfaces and the Studio:** the whole section "A sample
    slide drawn with a theme's tokens" (`.theme-preview*`, `.tp-*`); in
    "Dashboards (#50)" `.tile` and `.sparkline` (the tile view of the kiosk
    and the Studio's metric widget, the sparkline); `.device-screen` (the
    Studio's format preview); `.studio-dialog` and `.assign-list` (the
    Studio's dialogs); in "Wide tables scroll inside their card"
    `.measure-fields` and `.group-by-choice`; `.studio-update-note`;
    everything else the Studio uses ("Studio slides", the format switcher,
    custom layouts, device frames, "Use app icon", "Studio inspector").
  - **Stays for stage 4:** `.page-header` and `.page-meta`, `.role-badge`,
    `.section-label`, `.checkbox` and `.inline`, the other shared bare
    classes while stage 4 pages use them (`card`, `field`, `actions`,
    `notice`, `error`, `muted`, `stack`), "Projects (#640)", the brand dot
    of the slim top bar, "New deployment notice", the Signal tokens.
- `LEGACY_WEB`: the first task replaces each Build glob with the files that
  exist under it today, one by one, so a new file in those folders is
  linted from its first line. Each page task then removes the files it
  replaces. After the stage: no file of `dashboards`, `goals`, `screens`,
  `settings/themes` or `app/(site)/devices`, no `create-dashboard-form.tsx`,
  `device-controls.tsx`, `device-scope.tsx`, `connections/oauth-outcome.tsx`,
  `publish-impact-dialog.tsx` or `store-update-summary.tsx`. What stays is
  listed by path with its stage: `…/studio/page.tsx` (stage 5), the `tv`
  folder (a dashboard surface), `components/goals/goal-form.tsx` (stage 5),
  the rest of `settings` and of `app/(site)` (stage 4).

## Server and API changes

None. The design was cut to what the endpoints return today:

- Dashboards filters, sort and search run on the whole list the page
  already loads (`listDashboards`, which carries `screenCount` and the
  thumbnail's `preview` per dashboard); "Update available" comes from the
  install lists.
- The Overview uses `listDashboards` and `listConnections` for the active
  project and `listDevices`, which it calls today; its second, unscoped
  `listConnections` goes (workspace-wide health is the shell's).
- The dashboard page gains one request: `listDevices`, for a role with
  `devices:view`, for the header chip "On 2 screens" (`getDashboard` has no
  screen count). The Dashboards list needs none for its chips.
- The Show on screens flyout reads the workspace's screens and dashboard
  names in the browser when it opens (`fetchDevices`, `fetchDashboards`,
  both exist), so it always shows the screens as they are now and the two
  pages' server loads do not grow for a flyout most visits never open.
- Saving a screen with its scope is one `PATCH` of the existing device
  endpoint (`updateDevice`: name, dashboard, rotation, mode and scope are
  fields of one body), where the page sends two requests today. The
  server's rule was read: a scoped screen that changes its dashboard
  without `scope` is refused (409 `device_scope_dashboard_changed`),
  `scope: null` clears it, and a scope sent along is checked against the
  new dashboard. The page loads filters only for the dashboards screens
  show now, so a changed dashboard is saved with `scope: null`, and the
  scope of the new dashboard is set in a second edit.
- "Show on screens" stays one request per changed screen, each with
  `scope: null` for a screen that has a scope (today's dialog omits it and
  such a move fails).
- The Templates index reads the two install lists the template pages read.

Named so that nobody adds them quietly: no endpoint for a batch assignment,
no "used on" count for themes (the delete answer already names the
dashboards), no server paging for dashboards or screens, no preview image
of a screen, no sharing or public link (none exists in the routes or the
contracts). If a workspace's dashboard list grows past what one response
should carry, paging is a later change to the list endpoint and the grid
gets a `Pagination`; not in this stage.

## Testing

As in the redesign spec and stage 2. In addition:

**Unit.** Each new component: its states, `NativeAttributes`, prop naming.
`MediaCard`: the link's name, the menu as a separate stop, nothing
interactive inside the link. `CardGrid`: 0, 1 and 200 cards, a title of 200
characters without spaces. `ProgressBar`: values below 0 and above 1,
unknown. `ColorField`: invalid input keeps the last colour and marks the
field. `Combobox`: a controlled search does not filter by itself, "more"
appends, a late answer does not replace a newer one, a typed value is
offered once. `lib/screens.ts`: `assignmentChanges` (a scoped screen gets
`scope: null`, an unscoped one no `scope` key), the stub maths for every
screen format (the cases of today's `thumbnailFrame` and `screenPreview`
tests carry over). The hooks: a screen patch holds only what changed and
sends `scope: null` when the dashboard changes; the pairing lookup runs
once per complete code; create-dashboard requests for the three choices
(the existing `blankDashboardRequest` cases); a goal request for an amount
metric names its currency and keeps its dimension filters. Each page's
client component: rows from fixtures, the empty and filtered-empty states,
permission variants.

Component tests that assert old markup are rewritten on roles and names
with their page: `dashboards-browser.test.tsx`, `screens-view.test.tsx`,
`goals-view.test.tsx`, `store-template-form.test.tsx`,
`store-product-links.test.tsx`, `store-product-identity.test.tsx`,
`store-update-review.test.tsx`, `developer-template-form.test.tsx`,
`developer-products.test.tsx`, `approve-form.test.tsx`,
`workspace-i18n.test.tsx`. Four tests outside the area import Build files
and move with them: `components/studio-editor/custom-format.test.tsx`
renders `CreateDashboardForm` (its case moves to the new flyout's tests);
`lib/commands/built-in.test.ts` imports `NEW_DASHBOARD_HASH` from
`dashboards-browser.tsx` (there are two constants for the one hash, that
one and `CREATE_DASHBOARD_HASH` in `built-in.ts`; both go);
`project-navigation.test.tsx` imports `ApproveDeviceForm` and
`DeviceControls`; `lib/viewer-zone-dates.test.tsx` renders `ScreensView`.

**Journeys (`e2e/`).** Each journey that opens a Build page is run before
and after its task; selectors move to roles and names. Those that assert
old classes or controls, by what they lose: `screens-revoke`
(`.screen-card`); `developer-products-journey`
(`.developer-products-confirm`); `store-update-journey`
(`.store-update-progress`, three `details` classes, `summary`);
`store-quick-setup-journey` (two `section` classes,
`.store-update-versions`, a bare `select`); `store-identity-journey`
(`selectOption`, `[data-product=…]`); and seven that pair a screen through
the approve form's `#pairing-dashboard` select and `#pairing-name`:
`screen-journey`, `live-screen-journey`, and the Studio widget journeys
`items-widget-journey`, `field-format-journey`, `rows-widget-journey`,
`state-widget-journey`, `table-picker-journey`. All seven move onto one
helper, `e2e/support/pairing.ts`, in the pairing task.

Also open Build pages and are kept green: `dashboard-delete-journey`,
`viewer-hint`, `store-header`, `store-scope-journey`,
`store-app-slides-journey`, `developer-portfolio-journey`,
`product-slide-journey`, `active-project-journey`, `projects-journey` (the
Dashboards page's projects line), `shell-palette` (the palette's
`createDashboard` and `pairScreen` change destination),
`slide-scope-journey`, `dashboard-filters`, `tv-mode`, and the visitors of
the dashboard page `freshness-journey`, `locale-format-journey`,
`time-grain-journey`, `viewer-scope-journey`,
`viewer-saved-widgets-journey`.

Flows that change and need their journey rewritten: creating a dashboard
(inline panel to flyout), pairing (the flyout in the workspace; one journey
keeps `/devices/approve?code=` as a QR landing), revoking (confirmation
Modal), deleting a dashboard from the list as well as from its page, the
store journeys (wizard steps in the URL, the installed page's tabs), the
developer journeys (flyout, one Modal), the update journey (Stepper). New
journeys: Templates index (open a wizard, open an installed row, the
installs unreadable); Show on screens from Dashboards (a screen moves and
the old dashboard's chip changes; a scoped screen moves; one request
fails); Goals (create a money goal, edit by row link, delete with the
dashboards named, `?goal=` reload and Back); theme editor (leave guard,
conflict banner, delete refused while in use); Screens (filter tiles,
`?screen=` reload, scope saved with settings in one request, a filter with
more values than one page); keyboard-only pass of each list (card link then
its menu; row link then its menu); the phone drawer plus a bottom-sheet
flyout with a focused field at 375 px.

**Visual.** The stage adds at most 400 baselines, and every engine's job
stays under 20 minutes. Each task has an allowance; the sum is 392.

- Gallery, 112: three new sections (`media-cards` with `SlideThumbnail`
  and `CardGrid`; `progress`; `color-field`) at phone, tablet and laptop in
  both languages, themes and three engines (36 each). New sections skip the
  wide size: laptop and wide differ only in width for components that do
  not change layout at 1,280 px. The open asynchronous Combobox is four
  images (laptop, both languages and themes, Chromium). Additions to
  existing sections (`Input` variants, the secret fields, the checkbox
  rows, the compact and pressed tiles, the 44 px controls) retake existing
  images and add none.
- Pages, 280: 28 states in the reduced set (10 each, `forEachPageVariant`),
  in a new `e2e/visual/build.visual.spec.ts` with its seed
  `e2e/visual/build-seed.ts`, saved under
  `e2e/visual/__screenshots__/build.visual.spec/`. The states: Overview
  (filled, "Get started"); Dashboards (filled, the Archived tile, the
  create flyout open on Brand); Dashboard page (screen view chrome with the
  surface masked); Show on screens flyout; Templates index; App Portfolio
  wizard (Sources, Products, Review); Developer Portfolio wizard (Sources, Review, Done);
  installed App Portfolio (Apps, Identity); Products (list, flyout); Update
  (Review with decisions, Publish, Switch screens); Goals (filled, flyout);
  Themes (list, editor; stacked is the phone variant of the same state);
  Screens (filled, screen flyout, pair flyout); `/devices/approve` (form,
  done).
- Empty states have no page baseline (an empty Dashboards list, an empty
  dashboard, no screens): `EmptyState` and `CardGrid`'s empty state are in
  the gallery, and each page's empty state is asserted by its journey and
  by axe. If a task needs a state that is not in the list, it takes it from
  the eight images of slack or drops another state of its own; the cap does
  not move.
- The harness of `e2e/visual/data-page.ts` is made general
  (`openAreaPage`, `checkAreaPage` in `e2e/visual/area-page.ts`; the Data
  names stay as wrappers so no existing snapshot is renamed). Two things
  the Data pages did not need are added: a state with an open flyout is
  snapped as the window shows it and axe includes the flyout (a flyout is
  drawn outside the page's content), and a page outside the workspace
  shell (`/devices/approve`) names what is snapped. The live surface
  inside the dashboard page is masked: its look is `tv-safety`'s job.
- CI: the page specs get a third suite. `NETRICS_VISUAL_SUITE=build` runs
  `build.visual.spec.ts`, `pages` everything else but the gallery, so the
  `pages` job per engine keeps stage 2's time (Chromium 10.7, WebKit 11.8,
  Firefox 6.6 minutes) and the three `build` jobs start near it.
- TV safety: no new baselines; the nine existing ones byte-identical.

**axe and sizes.** axe on every page state at laptop in both themes and on
the phone in light, once per state in Chromium, and the 320 px
sideways-overflow check once per state, as the Data pages do. The close-out
walks every page in Chromium, light and dark, English and German, at 320,
375, 768, 1,280 and 1,920 px, and the keyboard once per page.

## Risks

- **The update review is 1,568 lines of state.** A re-clad that changes
  behaviour is the likeliest regression of the stage. Mitigation: split
  first with the tests unchanged (its 1,077-line test stays green), then the
  frame, then the steps; `store-update-journey` before and after each.
- **Removing the coupling of the installed page's three forms.** Today
  applying a scope saves or discards unsaved identity choices because both
  are on the page (#708, #723). With tabs only one form is mounted; the
  leave guard must ask on a tab change. A journey proves it before the old
  guard code is deleted.
- **The goal flyout re-composes the metric binding.** The binding's state
  changes are pure functions (`lib/studio-inspector.ts`, `lib/goals.ts`)
  and its loading is three hooks, so the flyout is a composition, not a
  re-implementation. What can go wrong is the field list: Currency
  (required for amount metrics, the server answers `currency_required`) and
  the dimension filters (up to ten, stored on the goal) must be there, or a
  money goal cannot be created and a goal with filters is saved wrongly.
  One thing lives only in the Studio's component: the effect that writes
  the resource's names into the binding. The goal request does not send
  them, so the flyout does not need it.
- **Scope values need a server search.** A filter can have thousands of
  values. The Combobox's asynchronous mode and `useFilterValues` are built
  and tested before the screen flyout; a late answer replacing a newer one
  is the bug to test for.
- **Moving a scoped screen.** Today's Studio dialog fails on it (409). The
  shared function now sends `scope: null`, which removes a restriction
  somebody set on purpose; the flyout says so on the row before saving.
- **Deleting shared classes from `globals.css`.** A class removed for Build
  may still style a stage 4 page, the Studio or a surface; the theme
  preview's section is the one most easily taken for Build CSS. Rule:
  delete by the lists above and a fresh search, run `tv-safety` and the
  Studio journeys in the same task, and leave a class when in doubt (stage
  5 empties the file).
- **A new URL (`…/templates`)** and a changed menu route need the nav
  model's test and the redesign spec's table to agree; "Templates" must
  still be marked on the old routes.
- **Flyouts as URL state and the leave guard** (#1152). Fixed before the
  first flyout; each flyout's journey includes Back with unsaved changes.
- **Bottom sheets and the iOS keyboard** (milestone gap). Checked on a real
  device in the screen flyout task; if a focused field sits under the
  keyboard, the fix is in `Flyout`, once.
- **44 px by default moves many phone baselines** (#1185). Retaken by
  family and looked at one by one, before the new sections are snapped, so
  no new baseline is taken twice.
- **`StoreUpdateSummary` is on a Data page.** Its rebuild is checked on the
  Data & measures workspace as well as on the Build pages.
- **The baseline cap.** 392 of 400 are spoken for. A task that wants more
  drops one of its own states first.

## Order of building

Each task is one issue and one PR into `redesign/web-ui`.

| #   | Task                                                                                                                                                                                                                 | Depends on            | Lane |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------- | ---- |
| 1   | Safety net: move the shared page helpers to `components/page`, generalise the visual page harness, `build-seed.ts`, the `build` visual suite, narrow the `LEGACY_WEB` globs, run every Build journey as the baseline | –                     | A    |
| 2   | #1152: shallow URL writes keep the Back guard's mark; `useFlyoutParam`                                                                                                                                               | 1                     | A    |
| 3   | #1185: 44 px on phones by default; `PageHeader` actions typed                                                                                                                                                        | –                     | B    |
| 4   | #1187 compact filter tiles, #1192 pressed state, #1180 chip under the name                                                                                                                                           | 3                     | B    |
| 5   | `SlideThumbnail`, `MediaCard`, `CardGrid`                                                                                                                                                                            | 3                     | B    |
| 6   | `ProgressBar`, `ColorField`, `RatioGlyph`, `Input` `code`, the checkbox-row pattern                                                                                                                                  | 3, 5                  | B    |
| 7   | #1124: `SecretInput` and `SecretTextarea` in the package; the remaining secret fields                                                                                                                                | 3                     | B    |
| 8   | `Combobox` asynchronous search and "more"; `useFilterValues`                                                                                                                                                         | 1, 3                  | B    |
| 9   | Publish impact on Modal for Build; `StoreUpdateSummary` and the OAuth outcome banner on components; delete the legacy dialog                                                                                         | 1, 3                  | A    |
| 10  | Screens list (table, tiles, states) and the shared screen pieces of `lib/screens.ts`                                                                                                                                 | 2, 4, 5               | B    |
| 11  | Screen flyout: health, settings, scope, revoke; iPhone check                                                                                                                                                         | 8, 10                 | B    |
| 12  | Pair a screen: flyout and `/devices/approve`; entry points; the pairing helper and its seven journeys                                                                                                                | 6, 10                 | B    |
| 13  | Dashboards list (grid, tiles, toolbar, duplicate, delete, states)                                                                                                                                                    | 2, 4, 5, 10           | A    |
| 14  | Create dashboard flyout (`?new=`, hash redirect, palette)                                                                                                                                                            | 6, 12, 13             | A    |
| 15  | Show on screens flyout (Dashboards and dashboard page)                                                                                                                                                               | 10, 12, 13            | A    |
| 16  | Dashboard page chrome, states, `ScrollView` heading level                                                                                                                                                            | 13, 15                | A    |
| 17  | Overview                                                                                                                                                                                                             | 9, 10, 11, 12, 13, 14 | A    |
| 18  | Goals: table, flyout, delete; the old form's rules into `studio.css`                                                                                                                                                 | 2, 4, 6               | A    |
| 19  | Themes list and "New theme" flyout                                                                                                                                                                                   | 2, 5                  | B    |
| 20  | Theme editor (split pane, leave guard, conflict, delete in use)                                                                                                                                                      | 6, 19                 | B    |
| 21  | Templates index, the new route and the menu                                                                                                                                                                          | 5, 9, 13, 14, 15      | B    |
| 22  | App Portfolio install wizard                                                                                                                                                                                         | 6, 16, 21             | B    |
| 23  | Developer Portfolio install wizard                                                                                                                                                                                   | 6, 21                 | B    |
| 24  | Installed App Portfolio: tabs Apps, Products, Identity                                                                                                                                                               | 22                    | B    |
| 25  | Developer Portfolio products: table, flyouts, one publish Modal                                                                                                                                                      | 9, 23                 | B    |
| 26  | Template update: split `store-update-review.tsx`, no behaviour change                                                                                                                                                | 9                     | A    |
| 27  | Template update: frame, Stepper, Review step                                                                                                                                                                         | 26                    | A    |
| 28  | Template update: Publish, Copy, Compare, Switch screens                                                                                                                                                              | 27                    | A    |
| 29  | Cleanup and close-out: delete the three stylesheets and the Build parts of `globals.css`, `LEGACY_WEB`, README "Page patterns" with the wizard exception, spec walk, milestone                                       | all                   | –    |

Two lanes run side by side. Before the pages: lane A does 1, 2 and 9 (the
app's side; 9 after lane B's task 3, because both retake phone images of
the Data pages), lane B does 3 to 8 (the package, 3 first because it
retakes phone baselines the others add to). Then the pages:

- Lane A: 18, 13, 26, 14, 15, 16, 27, 28, 17 (Goals; the Dashboards list;
  the template update's split; the create and Show on screens flyouts and
  the dashboard page; the rest of the update; the Overview last, since it
  links into everything).
- Lane B: 10, 11, 12, 19, 20, 21, 22, 23, 24, 25 (Screens, the screen
  flyout and pairing; the themes; the templates).

Where the lanes meet, the later task waits, because both edit the same
files: 13 for 10; 14 and 15 for 12; 21 for 13, 14 and 15; 22 for 16; 17
for 11 and 12. Task 29 closes both.

## Decided in the owner's name

Each is a default built into the pages; the cost is what changes if it is
overruled.

- **Objects-first shape (approach B).** Reason: one way to create, edit and
  confirm. Overruled toward a dashboard hub: the dashboard page gains tabs,
  tasks 15 and 16 grow, the lists stay.
- **The Overview shows the active project, like every other Build and Data
  page.** Its counts, recent dashboards and sources are the project's; its
  screens are those that show one of the project's dashboards; "Get
  started" shows when the project has no dashboard; workspace-wide health
  stays in the shell's badge and bell. Reason: a page that mixed two scopes
  could not name what it counts. Overruled toward a workspace-wide
  Overview: two more unscoped requests and new copy; about half a task.
- **A Templates index at a new URL, `…/templates`.** Reason: the menu item
  had no page and installs had no list. Overruled: the index content moves
  to the top of `dashboards/stores` and the menu route reverts; about one
  task.
- **The templates row leaves the Dashboards page.** Reason: Templates is in
  the menu; the row pushed the dashboards down. Overruled: a "Start from a
  template" section of `CardLink`s above the grid, small.
- **Dashboards are cards, Screens and Goals are tables; no view switch.**
  Reason: one shape per page; a fleet and a list of targets are read by
  state. Overruled for Screens or Goals: a `CardGrid` variant of that page
  (`MediaCard` with thumbnail or `ProgressBar`), one task each.
- **A card grid's columns follow one rule: as many as fit at a minimum
  column width.** Reason: no breakpoint of its own, and the same rule for
  dashboards, themes and templates. Overruled toward fixed counts per
  window width: a prop and new baselines for the three pages.
- **New dashboard asks for the name first, then what to start from.**
  Reason: Name is the one required field, and on a phone it sat below
  eight cards, off screen; it takes the focus on opening. Overruled: the
  order of five blocks in one component and three baselines.
- **Create dashboard in a flyout, not an inline panel or a page.** Reason:
  the layer rule. Overruled toward a full page: the hook is reused in a
  `WizardFrame`; about half a task.
- **A screen's details and settings in a flyout, not a side panel or a
  page.** Reason: the layer rule; phones get a sheet instead of a scroll
  jump. Overruled toward a page per screen: a new route and a detail page
  with tabs (Health, Settings, Scope); about two tasks.
- **Pairing inside the workspace as a flyout; `/devices/approve` stays for
  the QR code.** Reason: pairing from Screens should end on Screens.
  Overruled: the entry points point back at `/devices/approve`; small.
- **The pairing form always names the target workspace and says "Only
  pair a screen you can see showing this code."** Reason: a planted QR
  code or a shared pairing link must not get someone else's screen into
  the workspace with one tap (device-code phishing). Overruled: two
  catalog lines and their tests go; small.
- **One Save for a screen's settings and scope.** Reason: two Save buttons
  in one panel. Overruled: two `Actions` rows in the flyout; small.
- **Changing a screen's dashboard clears its fixed scope in the same
  save; the new dashboard's scope is set in a second edit.** Reason: the
  scope belongs to one dashboard's filters, and the page has only the
  filters of the dashboards screens show now. Overruled: the flyout loads
  the chosen dashboard's filters when the choice changes; about half a
  task.
- **Moving a scoped screen with "Show on screens" removes its scope, and
  the row says so first.** Reason: today the move fails without a reason.
  Overruled toward refusing: the row is disabled with the reason; small.
- **The Studio's dialog removes a scoped screen's limit too, and its row
  says so in the flyout's sentence, until stage 5 replaces the dialog.**
  Reason: the dialog sends the same changes as the flyout
  (`assignmentChanges`), so a move no longer fails with 409; the one line
  on its row is the only change to the Studio. Overruled toward refusing
  in the Studio: the dialog leaves scoped screens unticked with the
  reason; small.
- **Revoked screens only under their filter tile.** Reason: they are
  history, not fleet. Overruled: shown at the end of "All", dimmed; trivial.
- **"Show on screens" available from the Dashboards list and the dashboard
  page, not only the Studio.** Reason: it is the last step of building a
  dashboard and needs no editing. Overruled: the flyout stays unused until
  stage 5 puts it in the Studio.
- **Duplicate and Delete in a dashboard card's menu.** Reason: today they
  need the dashboard opened first. Overruled: remove two menu items.
- **Dashboards default sort: last changed.** Reason: the one being worked
  on is first. Overruled: one constant.
- **The accent dot on dashboard cards goes; the thumbnail carries the
  accent.** Overruled: `MediaCard` gets a `mark` slot; small.
- **Overview: three link cards, recent dashboards and screens, a "Get
  started" card; the role as text, not a chip.** Reason: say what is shown
  and where, not three counters. Overruled: any section can be dropped
  without touching the others.
- **Overview, as built (Task 17): "Screens" before "Recently changed".**
  Reason: what the screens show and whether one is down is read first; on
  a phone five screen rows come before six tall cards. Overruled: swap the
  two sections; one line and the baselines.
- **Overview: a project with nothing yet shows "Get started" alone.**
  Reason: three cards that each say "none yet" push the first step down
  and say nothing; the menu has the areas. Overruled: one condition, the
  cards come back above "Get started".
- **Overview: one notice for the parts that could not be read.** Reason:
  at most one Banner per page; a banner and a "Try again" per section
  would stack up to three identical ones. Each part says "Could not load"
  quietly where it would be. Overruled: a banner per section; small.
- **Themes keep their URL under `settings/` but present as a Build page
  (no "Back to settings").** Reason: URLs do not change; the menu decides
  the area. Overruled toward moving the route: a redirect and nav change.
- **"Copy" of a built-in theme is called "Customize"; a "New theme" flyout
  chooses the base.** Overruled: catalog text only.
- **The theme editor asks before leaving with unsaved changes and offers
  "Reload" on a save conflict.** Reason: the rule for every dirty editor.
  Not expected to be overruled.
- **Deleting a theme that is in use informs and does not ask: a Modal that
  names the dashboards, with one button, "Close".** Reason: there is
  nothing to confirm, the server refuses. Overruled toward "delete and
  reset those dashboards to the base theme": an API change.
- **An installed App Portfolio is one page with three tabs, each saved on
  its own.** Reason: removes the cross-form guard and the in-page dialog.
  Overruled toward one long page: the forms stack in `Card`s and the shared
  guard returns; about one task.
- **The Developer Portfolio's installed list moves to the Templates index.**
  Overruled: a section on its install page; small.
- **A template update's step is not in the URL.** Reason: the step is the
  update's state on the server; a URL could claim a step that has not
  happened. The wizard rule of `packages/ui/README.md` gets this exception
  in writing. Overruled: `?step=` for looking back at done steps,
  read-only.
- **The products page asks once before publishing, for all installs
  together.** Reason: it does so today; one question per install would be
  new behaviour. Overruled: one Modal per install in turn; small.
- **Pages a role may not open say so (`no-access`) instead of "not found"**
  (Screens, Goals, Themes). Reason: stage 2's page states. Overruled: one
  branch per page.
- **The viewer hint becomes the reason on the disabled action (and one
  sentence on the Overview), not a separate note on every page.** Reason:
  the package's disabled-with-reason rule. Overruled: an info `Banner` per
  page; `viewer-hint.spec.ts` shows which.
- **Project management is stage 4** (the Admin menu's "Projects"), although
  its create form sits in the workspace folder. Overruled: two more tasks
  here (list as table, create and rename in flyouts).
- **On phones a group of filter tiles is compact, two per row** (#1187).
  Reason: every filter stays in sight and the table starts on the first
  screen. Overruled toward one scrolling row: a variant of the same prop
  and the phone baselines of five pages.
- **A pressed filter tile has its own surface and an ink line** (#1192, the
  owner asked for a stronger state; the look is the builder's). Overruled:
  two token values.
- **The chip goes below the name on phones for Screens, Goals and the
  installed templates, and stays beside it in the run tables** (#1180).
  Reason: each table's own chips decide. Overruled per table: its status
  column's least width.
- **A private key is masked like any secret where the browser can mask a
  text area, and shown as typed where it cannot** (#1124). Reason: no
  browser has a password text area. Overruled toward never masking: one
  attribute.
- **German says "du".** Reason: the catalogs do (every "Sie" and "Ihr" in
  them is third person). Overruled: every German string of the app, not of
  this stage alone.
- **At most 400 new baselines.** New gallery sections skip the wide size;
  empty states have no page baseline (the gallery covers them); a task
  that needs more drops one of its own. Overruled toward the full matrix:
  36 more for the wide size and 30 for the empty states.
- **The dashboard page keeps the scroll view's own header under the page
  header** (the name appears twice in scroll view), and the scroll view
  keeps its `h1` element and look: on the dashboard page it only announces
  itself one level lower. Reason: surfaces are not restyled, and `tv.css`
  styles that heading by element. Overruled: needs a change to the scroll
  view, which is the Studio project's.
- **The Add source connector grid keeps its own layout.** Reason: moving it
  onto `CardGrid` retakes Data baselines and changes nothing a person
  sees. Overruled: one small task and ten baselines.

## Open issues that belong to this stage

- #1152, #1185, #1187, #1192, #1180, #1124: see "Carried over from stage
  2" (tasks 2, 3, 4 and 7).
- Without a number, from the milestone's "Known gaps": the gallery's laptop
  and wide baselines (decided above for new sections; the existing sections
  are not retaken); the iOS keyboard under a bottom sheet (task 11);
  `PageHeader` actions and the phone overflow menu (task 3); the Overview's
  quick actions unreadable in dark (task 17).
- Assigned to stage 3 by the stage 2 close-out: the publish dialog of the
  Build area and the Overview's OAuth banner (task 9).
- Not this stage, listed so they are not picked up: #1181 (before the
  merge), #1161, #1170, #1182, #1146, #1087, #1114 (stage 5), #1066 (closed
  in substance).

## Left to the builder

Exact spacing, icon choice, the values of the two new tokens, the column
priorities of each table, the wording of each string in both languages, the
split of the large files, the seed's invented names. Each choice a user
sees is listed in the task's PR body so the owner can review them on the
running app.
