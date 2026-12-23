# Web UI redesign

Design for the redesign of the admin web app: the whole project in outline,
and its first stage (foundation and shell) in detail. Written
2026-12-06 from a design conversation with the owner. Items marked
**(call)** were decided by the author, not the owner, and can be overruled.

Clickable reference: [`assets/2026-12-06-web-ui-mockup.html`](assets/2026-12-06-web-ui-mockup.html).
Open it in a browser. It is a throwaway sketch with invented data: it shows
layout, behaviour and motion, and is not code to reuse. Where this document
and the mockup disagree, this document wins.

## Intent

The admin web app (`apps/web`) should look and feel like a designed 2026
product, and stay that way as pages are added. Today it has no component
layer: about 10,800 lines of hand-written CSS, the page header written out
by hand in 19 files, around 25 badge variants. New pages are copy-paste,
and each copy drifts.

The owner wants:

- a modern, detailed, consistent interface modelled on a reference they
  supplied (neutral, light, rounded pills, black as the active colour)
- an area switcher with a dedicated left menu per area, so that areas such
  as data sources and processing can grow separately
- a smart search that also opens things and runs actions
- smooth, native-feeling motion
- reusable components so new pages are assembled, not copied
- everything checked at different screen sizes so it does not break

## Goals

1. A component set in `packages/ui` that every new page is built from.
2. A new app shell: area switcher, per-area menu, workspace switcher,
   search and command palette, in-bar notifications.
3. Light and dark themes from the start.
4. Automated visual checks across sizes, languages, themes and browsers.
5. Every page rebuilt on those components. The owner's rule: the app must
   be consistent, and since there are no real users yet, nothing needs to
   be preserved along the way. `main` never shows a mix of old and new.

## Non-goals

- Anything rendered on TV, kiosk or the Studio canvas
  (`components/studio/*` widget renderers, `--t-*` theme variables, `/tv`,
  `/kiosk`). These stay in step with tvOS and are not touched. (Until
  2026-12-23 this bullet also excluded the Studio editor's own panels;
  stage 5 rebuilds them, see `2026-12-23-web-ui-studio-design.md`.)
- The activity feed behind the bell (see "Bell").
- Full-text search inside data.
- A final logo, typeface and accent colour (see "Theme options").
- Changing any URL.

## Anti-goals

- The default look of an off-the-shelf component kit. Tokens, radii,
  spacing and type are ours from the first commit.
- A second way to build things. Once a component exists, pages use it;
  no page-local variants of buttons, cards, badges or headers.
- A redesign that lands as one unreviewable change.
- Old and new styling side by side in what gets deployed.

## Constraints

From the repository rules and current code:

- One issue per PR; `pnpm format:check && pnpm lint && pnpm typecheck &&
pnpm test`; e2e extended when a flow changes; squash-merge on green CI.
- Dependencies pinned exactly; no releases younger than a few days.
- The web build must be identical with and without `NETRICS_*` values
  (`web-build-env`); no new `NEXT_PUBLIC_*`.
- CSP: `style-src 'self' 'unsafe-inline'`, `font-src 'self'`, no CDN.
  Fonts are self-hosted through `next/font/local`.
- All text comes from the typed catalogs in English and German; a lint
  rule bans hard-coded JSX text. e2e runs in both languages.
- Package layering is lint-enforced (`PACKAGE_LAYERS`); `packages/ui` must
  be given a layer that apps may import and that imports nothing from apps.
- 48 unit test files and the 61 e2e journeys assert CSS class names of the
  current markup. They are rewritten as each page is rebuilt, preferring
  roles, labels and test ids over class names so this does not recur.
- ADR 0018 ("Signal") rejected a component library and utility CSS and
  deferred global search. This work reverses that, so it needs a new ADR
  that supersedes the relevant sections of 0018 (admin tokens, shell,
  "no component library"). The TV sections of 0018 stand.

## Approaches

Three ways to build the foundation were considered.

**A. Tailwind plus owned, shadcn-style components (chosen by the owner).**
Component source lives in `packages/ui` and is restyled to our tokens, so
it is our code. Dialogs, menus, popovers, the command palette and focus
handling come from proven accessible primitives. Fastest for new pages and
works with the shadcn registry tooling. Costs: reverses ADR 0018, adds
pinned dependencies, and old CSS must coexist with Tailwind during the
migration.

**B. Accessible headless primitives with hand-written plain CSS.** Same
behaviour quality, easier coexistence with today's CSS, less of the ADR
reversed. More styling code to write and maintain, less ready-made
material for new pages.

**C. Everything by hand, no new dependencies.** Keeps the ADR. Rejected:
a good command palette, focus trapping and menus are expensive to build
and easy to get subtly wrong, and that is where "feels native" is decided.

The owner picked A.

## Stages

Agreed order. Each stage is its own set of issues and reviewed PRs.

**Delivery (call):** the work lands on a long-lived integration branch.
PRs target that branch, one issue each, with the usual checks. `main`
keeps deploying the current UI until every stage is done, then the
integration branch is merged in one step. The branch is rebased or merged
from `main` at least at every stage boundary, and other work that touches
`apps/web` UI during this time should be kept small, because it will have
to be redone on the new components. Inside the integration branch, old
pages may look broken between stages; nobody sees that.

1. **Foundation and shell** (this document).
2. **Data area** pages rebuilt on the components.
3. **Build area** pages.
4. **Admin area**, plus login, onboarding and account pages.
5. **Studio**: the Studio's chrome on the components.
6. **Cleanup and merge**: remove what is left of the old CSS, run the
   full checks, merge to `main`.

Separate later project: the activity feed. (The Studio editor panels
became stage 5 on 2026-12-23.)

Page-level patterns that stage 1 does not settle (data table with sorting,
filters, bulk selection and paging; card grid; detail page with tabs;
multi-step wizard; whole-page loading, empty, error and no-access states)
are designed with the owner at the start of the stage that first needs
them, and their components are added to `packages/ui` then.

## Information architecture

Three areas, chosen by the owner. Each has its own left menu. URLs do not
change **(call)**: areas regroup the menu only, so no link breaks and no
redirects are needed.

One URL was added later: stage 3 gives "Templates" an index page at
`templates`. The two install routes keep their URLs.

| Area  | Group      | Menu item       | Existing route (under `/workspaces/[id]`) |
| ----- | ---------- | --------------- | ----------------------------------------- |
| Build |            | Overview        | `(root)`                                  |
| Build |            | Dashboards      | `dashboards`                              |
| Build |            | Templates       | `templates` (new in stage 3)              |
| Build |            | Goals           | `goals`                                   |
| Build |            | Themes          | `settings/themes`                         |
| Build | Display    | Screens         | `screens`                                 |
| Data  | Sources    | Connected       | `sources`                                 |
| Data  | Sources    | Add source      | `connections/new`                         |
| Data  | Sources    | Custom APIs     | `custom-apis`                             |
| Data  | Processing | Data & measures | `data`                                    |
| Data  | Processing | Sync health     | see below                                 |
| Admin | Workspace  | Team            | `team`                                    |
| Admin | Workspace  | Projects        | `settings/projects`                       |
| Admin | Workspace  | Settings        | `settings`                                |

- Permission gating stays as today (`data:edit`, `connections:create`,
  `devices:view`). An area with no visible items is hidden.
- The active area is derived from the current route, extending
  `activeNavKey()` in `lib/app-nav.ts`. Sub-routes map to their parent
  item (for example `connections/[id]` to Connected, `custom-apis/*` to
  Custom APIs, `dashboards/[id]` to Dashboards).
- Clicking an area goes to its first visible item **(call)**.
- "Templates" has two existing destinations and no index page. In stage 1
  it links to `dashboards/stores`; a combined page is a stage 3 question
  **(call)**. Stage 3 answered it
  (`docs/superpowers/specs/2026-12-13-web-ui-build-area-design.md`): the
  item links to a new index, `templates`, which lists what can be started
  and what is installed, and it stays marked on `dashboards/stores` and
  `dashboards/developer`.
- "Sync health" has no page today. ADR 0018 forbids menu items for
  destinations that do not exist, and that rule is kept. In stage 1 the
  item links to `sources` scrolled to its sync table, and shows the count
  of failing or delayed sources as a badge. A dedicated page is a stage 2
  question **(call)**.
- Menu counts (number of dashboards, sources and so on) are shown only
  where the layout already loads that list; no new requests are added for
  counts **(call)**.

## Shell

Full window, no outer margin. Three regions: a top bar, a left menu, and a
content container with a rounded top-left corner on a slightly darker
background. Only the content container scrolls.

### Top bar, left to right

1. **Logo.** A placeholder mark and the word "netrics" until the real logo
   exists. Clicking it toggles the menu between full and minimized (owner's
   choice). It does not navigate; Overview in the Build area is home.
2. **Area switcher.** A pill group whose left edge lines up with the left
   edge of the content container. The active area is a dark pill that
   slides between positions.
3. **Search**, centred in the remaining space (see "Search and
   notifications").
4. **Bell**, then **account avatar** opening the account menu (account
   settings, language, theme, status page, sign out).

### Left menu

- Full by default: icon, label, optional count. Groups have small
  uppercase headings.
- Minimized: icons only, with the label as a tooltip.
- Three ways to toggle, all owner's choices: click the logo; hover the
  boundary between menu and content, where a 1 px line and a small (18 px)
  round arrow fade in, vertically centred, and click anywhere on that
  strip; or press Cmd/Ctrl+B. The arrow is also shown on keyboard focus.
- The state is remembered per browser **(call)**. It must not cause a
  flash of the wrong state on load.
- The active item has a white (surface-coloured) background. Nothing else
  in the menu uses that treatment.
- The menu content slides in subtly when the area changes.

### Workspace switcher

At the bottom of the left menu, above a hairline (owner's choice). Flat:
a small dark square with the workspace initial, the workspace name, a
chevron; a soft grey background on hover only. Minimized, it shows just
the initial.

It opens a popover upward that lists workspaces and, for the current
workspace, its projects, replacing today's separate project `<select>`
(author's proposal, not objected to). "All projects", create workspace
and manage projects are in the popover. Selecting a project behaves as
the current project switcher does.

### Studio, viewer and chromeless routes

- **Studio** (`dashboards/[id]/studio`): stays inside the shell with the
  top bar; the left menu is forced to minimized while the Studio is open
  and returns to the user's setting on leaving (owner's choice). This
  replaces the `rail` variant of `shellVariant()`. The Studio's own UI is
  rebuilt in stage 5 (its design of 2026-12-23); the menu rule above
  stays.
- **Dashboard viewer** (`dashboards/[id]`): keeps today's layout inside
  the content container (reduced padding, same width cap) **(call)**.
- **TV mode** (`dashboards/[id]/tv`), `/welcome`, `(auth)`, `(site)`:
  unchanged in stage 1.

### Responsive behaviour

Breakpoints are tokens, used everywhere instead of ad-hoc values:
**720, 900, 1020, 1280 px** **(call)**.

- **Below 1020:** the search field narrows; secondary table columns drop.
- **Below 900:** search is an icon; notifications move to the bottom (see
  below).
- **Below 720 (phone):** the area switcher becomes a full-width second row
  of the top bar; the left menu becomes a slide-in drawer opened by a menu
  button, with a backdrop, closing on selection, Escape and backdrop tap;
  the workspace switcher lives in the drawer; flyouts become bottom
  sheets; modals dock to the bottom.
- Everything must work at 320 px width, as milestone 09.3 required.

## Search and notifications

One control in the centre of the top bar does both.

### Resting state: search

A pill showing a magnifier, "Search or jump to…" and the shortcut hint.
Click or Cmd/Ctrl+K opens the command palette.

### Command palette

A centred dialog with an input, grouped results and a footer of key hints.

- **Sources of results, first version** **(call)**: pages (every menu
  item across all areas), actions (add source, create dashboard, pair a
  screen, invite a teammate, switch theme, switch language, minimize
  menu, sign out), named things (dashboards, sources, screens, goals,
  team members, projects, workspaces), and recently opened items when the
  query is empty.
- Named things come from the list endpoints the app already has, fetched
  when the palette first opens and filtered on the client. No new server
  search endpoint.
- Typing `>` first restricts results to actions.
- Arrow keys move, Enter runs, Escape closes. Permission rules apply: an
  action the user may not perform is not listed.
- Commands are registered through a small registry so a page can add its
  own while it is mounted (for example "Sync all" on the sources page).

### Notification state

When the app reports the result of an action, the search pill itself
transforms: it turns dark, resizes to fit the message, and shows a status
icon, a title, an optional short detail and an optional action (Undo,
Retry, Open). The magnifier slides to the right end of the pill, behind a
thin divider, and still opens search. After about five seconds it
transforms back.

This exact behaviour was reached after several rejected variants. Do not
"improve" it into any of these:

- separate floating toasts in a corner (too hidden)
- a notification pill next to a separate shrunken search button (reads as
  two objects)
- shrinking to a circle first and then expanding, or anchoring the motion
  to one edge (felt hectic and stuck)

It is one object, transforming in place, in one move.

Rules:

- One line. Long text is truncated. Detailed errors belong next to the
  thing that failed; the pill only announces them.
- A queue: one message at a time, in order.
- Progress: a message can start with a spinner and be updated in place to
  success or failure.
- Hover pauses the timer. Clicking the pill outside its action dismisses.
- Cmd/Ctrl+K works throughout.
- Announced to assistive technology through a polite live region; errors
  assertive.
- **Below 900 px** there is no room in the top bar, so the same message
  appears as a full-width bar at the bottom of the screen (owner agreed).
- With reduced motion, states switch without the transformation.
- One API for the whole app, usable from client components: show, update,
  dismiss; kinds success, error, progress; optional undo callback.

### Bell

The owner wants a full activity feed (syncs, invitations, template
updates, screens going offline). That needs backend work and is its own
project, likely alongside milestone 14. Until then the bell opens a short
list of failing or delayed sources from existing data, replacing today's
source-health link in the top bar, with a dot when there is at least one
**(call)**. "Failing" here and for the Sync health badge means the
existing `sourcesNeedingAttention()` count (auth failed, needs
reauthorization, outage, unfinished setup). There is no "delayed" state in
the data; the mockup invented it **(call)**.

## Layers: when to use what

Agreed with the owner.

| Need                                   | Component                       |
| -------------------------------------- | ------------------------------- |
| Create or edit something from a list   | Flyout from the right           |
| Short confirmation, mainly destructive | Centred modal                   |
| Result of an action                    | Notification in the search pill |
| Long multi-step flow                   | Full page                       |
| Row or item actions                    | Dropdown menu                   |

- **Flyout:** header with icon, title, one-line context and close; a
  scrolling body; a fixed footer with Cancel and the primary action on the
  right, and a destructive action on the left when editing. The list stays
  visible, dimmed, behind it. Unsaved changes prompt before closing.
- **Modal:** says what will be affected, not just "are you sure". The
  destructive button names the action ("Delete source"). In stage 1 the
  existing `useConfirmation` hook is re-implemented on the new Modal with
  the same API, so there is one confirmation dialog everywhere, including
  the Studio **(call)**. Its current behaviour is kept: type-to-confirm,
  initial focus on Cancel for destructive questions, and keyboard events
  not reaching Studio shortcuts. The `no-alert` lint rule keeps pointing
  at it.
- Escape closes the topmost layer. Focus is trapped and restored.
- **Long pages:** when the page title scrolls out of view, a compact
  header with the title and the page's primary action stays pinned at the
  top of the content container (owner agreed).

## Components in stage 1

Everything the shell and the gallery need. Each takes its text as props or
children so the i18n lint rule is satisfied at the call site.

- **Shell:** AppShell, TopBar, AreaSwitcher, SideNav (group, item, count),
  WorkspaceSwitcher, AccountMenu, MenuEdgeToggle, mobile drawer.
- **Page frame:** Page, PageHeader (breadcrumb, title, meta, actions,
  pinned compact form), Section.
- **Actions:** Button (primary, secondary, ghost, danger; default and
  small; with icon; loading), IconButton, DropdownMenu, Tooltip, Kbd.
- **Forms:** Field (label, optional marker, help, error), Input, Textarea,
  Select, Switch, SegmentedControl, Checkbox, Radio.
- **Layers:** Flyout, Modal, Popover, CommandPalette.
- **Feedback:** the search-and-notification pill, StatusChip (ok, warning,
  error, neutral), Banner, Skeleton, EmptyState, Spinner.
- **Data display:** StatTile, Tabs, Avatar, a simple List/row layout. The
  full data table is stage 2.
- **Icons:** Lucide, one set everywhere, replacing `nav-icon.tsx` in the
  shell **(call)**. Connector logos keep `connector-icon.tsx`.

Building from the shadcn registry is expected; which registry items are
taken and how they are adapted is left to the builder. Motion uses the
Motion library **(call)**, pinned.

### Gallery

A page inside the app that renders every component in every state, in the
current language and theme. It is the target of the visual checks and the
reference when building pages. It is available in development and in e2e,
and reachable in production only by direct URL **(call)**; it is not in
the menu. It must not add a `NEXT_PUBLIC_*` variable or make the build
depend on the environment.

## Visual language

Reference values are in the mockup's `:root` block. They are a starting
point; final values are tuned against contrast checks.

- **Surfaces:** a warm near-white app background, white content container
  and cards, hairline borders instead of heavy shadows. Shadows only on
  things that float (flyout, modal, menu, palette, the notification pill).
- **Active and primary:** near-black on light, near-white on dark. The
  primary button, the active area pill and the notification pill share it.
- **Shape:** pills for buttons, chips and the top-bar controls; 12 px
  radius for inputs and menu items; 16 px for cards; 22 to 24 px for
  flyouts, modals and the content container corner.
- **Density:** 40 px controls, 44 px inputs, 14 px base text, tabular
  numerals for figures.
- **Status colours:** green, amber, red, each with a tinted background,
  defined per theme.

### Themes

Light and dark from the start (owner's choice). Colours are semantic
tokens (`background`, `surface`, `ink`, `ink-muted`, `line`, `fill`,
`accent`, status pairs, and an "on-ink" colour for content on the dark
pill). Components never use raw colours. The theme follows the system by
default and can be set to light, dark or system in the account menu,
remembered per browser, applied before first paint so there is no flash
**(call)**. The CSP must keep holding; if an inline script is needed for
this it must fit the existing policy.

Because every page is rebuilt before the merge to `main`, both themes
cover the whole admin app when it ships. TV, kiosk and the Studio canvas
keep their own dashboard themes.

### Theme options stay open

The owner decided to postpone typeface and accent colour until the logo
exists. So:

- **Typeface** and **accent** are single tokens. Changing either is a
  one-line change with no component edits.
- Defaults for now **(call)**: Manrope (already self-hosted in the repo)
  and no accent (accent equals ink).
- The gallery page carries a small switcher, as in the mockup, to preview
  the candidate typefaces (Manrope, Geist, Figtree, Onest) and accents
  (none, blue, today's teal, violet, orange), and whether the accent also
  colours primary buttons. Candidate fonts are self-hosted, loaded only on
  the gallery page, and removed once the owner decides. This switcher is
  a decision aid, not a user feature.

> **Note, 2026-12-21:** decided with the logo. The logo is the Flap logo
> from netrics-so/brand, copied byte for byte into `packages/ui` and
> drawn by its `Logo` component; the typeface is Manrope, the brand's
> typeface; there is no accent colour (`--accent` equals ink, signal
> orange appears in the logo only). The look switcher, the candidate
> typefaces and `data-accent-buttons` are removed.

### Motion

- One easing curve and three durations as tokens; components do not
  invent their own.
- Motion explains a change of state: the area pill slides, the menu
  resizes, layers enter from where they live, list rows leave when
  deleted. Nothing moves for decoration.
- Animate transform and opacity where possible. The menu width and the
  search pill width are the accepted exceptions.
- `prefers-reduced-motion` removes all of it.

## Replacing the old CSS

There is no coexistence phase to engineer: nothing old has to keep looking
right while the work is in progress.

- Stage 1 deletes the old shell (`components/app-shell/app-shell.tsx`, its
  styles, `nav-icon.tsx`) and reworks `lib/app-nav.ts` rather than
  duplicating it.
- Stage 1 also removes the global rules in `globals.css` that style bare
  elements (`button`, `input`, `table` and so on), so new components are
  never fighting them. Unrebuilt pages on the integration branch will look
  wrong until their stage; that is accepted.
- Each later stage deletes the CSS of the pages it rebuilds
  (`app/styles/<area>.css` and the matching parts of `globals.css`).
- What must survive untouched: the TV and kiosk surfaces, the Studio
  canvas widget renderers and the `--t-*` dashboard theme variables. Their
  CSS is separated from admin CSS in stage 1 so later deletions cannot
  reach it, and their existing tests and tvOS test vectors keep passing at
  every stage.

## Architecture

- `packages/ui`: tokens, the Tailwind theme, primitives and composed
  components. No data fetching, no `next/*` imports beyond what a client
  component needs, no message catalogs, no knowledge of workspaces.
- `apps/web`: composes them. Navigation config, the command registry, the
  notification provider, i18n text and data loading live here.
- Navigation is one typed config: areas, groups, items, the permission
  each needs, icon, route and route-matching. The shell, the palette's
  "pages" group and the tests all read it.
- Server components stay the default. Client components are the
  interactive leaves (switcher, menu toggle, palette, pill, layers).
- Lint: add `packages/ui` to `PACKAGE_LAYERS`; forbid importing old shell
  pieces; forbid raw colour values in new component code.

## Testing

Owner's choices: sizes, both themes, both languages, three browser
engines.

- **Sizes:** 375, 768, 1280, 1920 px wide **(call)**, plus a 320 px
  no-overflow check on the shell.
- **Browsers:** Chromium, WebKit, Firefox.
- **Full matrix** (4 sizes × 2 languages × 2 themes × 3 browsers = 48) on
  the gallery and the shell states: menu full and minimized, each area,
  phone drawer open, palette open, notification showing, flyout, modal.
- **Reduced set** on each rebuilt page, added in the stage that rebuilds
  it: all sizes, English, both themes, Chromium and WebKit **(call)**.
- Screenshot comparison with Playwright (`toHaveScreenshot`). Baselines
  must come from one fixed environment so they do not differ by machine;
  how (for example a pinned container image in CI and for local updates)
  is left to the builder. Animations are disabled in snapshots.
- **Behaviour tests (e2e):** area switching, menu toggle by logo, edge and
  shortcut, state persistence, palette navigation and actions by
  keyboard, notification queue, progress and undo, drawer on phone, focus
  trap and restore in layers, Studio forcing the menu minimized.
- **Unit tests** for the navigation config (route to area and item,
  permission gating) and the command registry.
- **Accessibility:** automated axe checks on the gallery and shell in both
  themes; contrast at least 4.5:1; full keyboard operation.
- The 61 e2e journeys describe behaviour that must still work. Each is
  green again by the end of the stage that rebuilds its pages, with
  selectors moved to roles, labels and test ids. On the integration
  branch, journeys for areas not yet rebuilt may be marked as expected
  failures, each with the stage that fixes it; none may remain at merge.
- The existing Playwright setup installs Chromium only; CI and the local
  instructions gain WebKit and Firefox.

## Decision record and milestone

- A new ADR supersedes the admin-facing parts of ADR 0018 and records:
  Tailwind and owned components in `packages/ui`, the three-area shell,
  global search, light and dark themes, the test matrix.
- A milestone document in `docs/milestones/` lists the stages and issues,
  following the existing format. Numbering is the builder's to pick.

## Left to the builder

- The exact dependency list and versions, within the pinning rule.
- Which registry components to start from and how far to adapt them.
- File layout inside `packages/ui`.
- How the menu state and theme are stored and applied without a flash.
- Final token values, tuned for contrast.
- How screenshot baselines are produced reproducibly.
- How stage 1 is cut into issues and PRs.

## Open, for later stages

- Final logo, typeface and accent. **Decided on 2026-12-21:** the Flap
  logo from netrics-so/brand, Manrope, no accent (see "Theme options stay
  open").
- A dedicated Sync health page; a combined Templates page.
- The activity feed.
- Page patterns listed under "Stages".
