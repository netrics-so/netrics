# 0033 — Web UI foundation: owned components, three areas, search

Status: accepted (2026-12-06, owner decision; milestone 18, stage 1:
[#1039](https://github.com/netrics-so/netrics/issues/1039) to
[#1051](https://github.com/netrics-so/netrics/issues/1051)). Decisions
marked **[owner]** were made by the owner; those marked **[call]** were
made by the author of the design and can be overruled.

Supersedes the admin-facing parts of [ADR 0018](./0018-signal-design.md):
the admin half of §1, §2 (admin tokens), §4 (navigation), the rejection of
"a component library or utility CSS framework" in the alternatives, and the
words "global search" in the last bullet of §7. The TV parts of ADR 0018
stand: the TV half of §1, §5 (TV widgets), §6 (motion), the rest of §7, and
§3 (fonts are self-hosted) as a rule.

## Context

ADR 0018 gave the admin a look, but not a way to keep it. The app has no
component layer: about 10,800 lines of hand-written CSS, a page header
written out by hand in 19 files, and around 25 badge variants. A new page
is a copy of an old one, and each copy drifts. ADR 0018 rejected a
component library and utility CSS because the app had one stylesheet and
tests that assert class names, and it deferred global search.

The owner now wants a detailed, consistent 2026 interface that stays that
way as pages are added: areas with their own menus so that data sources and
processing can grow separately, a search that also opens things and runs
actions, native-feeling motion, and reusable components. There are no real
users yet, so nothing needs to be preserved along the way.

Constraints that stay:

- The content security policy allows `style-src 'self' 'unsafe-inline'` and
  `font-src 'self'`, with no CDN. The web build is identical with and
  without `NETRICS_*` values (`web-build-env`), and no `NEXT_PUBLIC_*`
  variable is added.
- All text comes from the typed catalogs in English and German.
- Dependencies are pinned exactly, with no release younger than a few days.
- TV, kiosk and the Studio canvas keep their own dashboard themes and CSS
  (`--t-*` variables, `components/studio/*` renderers, `/tv`, `/kiosk`),
  which are shared with tvOS through test vectors.

## Decision

### 1. Tailwind and owned components in `packages/ui`

**[owner]** `packages/ui` becomes the component package. It holds the
tokens, the Tailwind theme, primitives and composed components, with their
source in the repository, shadcn-style, restyled to our tokens. Dialogs, menus,
popovers, the command palette and focus handling come from proven
accessible primitives. `apps/web` composes them and owns navigation, the
command registry, the notification provider, text and data loading.
`packages/ui` fetches no data, has no message catalogs and knows nothing of
workspaces; it gets a layer in `PACKAGE_LAYERS` that apps may import and
that imports nothing from apps.

Rules that go with it:

- Tokens, radii, spacing and type are ours from the first commit; the look
  is not the default of a component kit.
- Pages use components. There are no page-local variants of buttons, cards,
  badges or headers.
- Components never use raw colour values. **[call]** Lint enforces this in
  new code.
- One easing curve and three durations are tokens. Motion explains a change
  of state and is removed by `prefers-reduced-motion`. **[call]** Stage 1
  uses CSS transitions and animations on these tokens; the Motion library
  the spec names is not added, pending the owner's answer (milestone 18,
  "Open for the owner").
- **[call]** Icons are Lucide, one set everywhere in the shell.

### 2. Why not the alternatives

Three ways to build the foundation were weighed.

- **B. Accessible headless primitives with hand-written plain CSS.** It has
  the same behaviour quality and coexists more easily with today's CSS. It
  lost because it means writing and maintaining all the styling by hand,
  and gives new pages less ready-made material to start from. The cost of
  coexistence does not apply: there is no phase in which old pages must
  keep looking right.
- **C. Everything by hand, no new dependencies.** It keeps ADR 0018 whole.
  It lost because a good command palette, focus trapping and menus are
  expensive to build and easy to get subtly wrong, and that is where
  "feels native" is decided.
- **A (chosen)** costs a reversal of ADR 0018, more pinned dependencies,
  and old CSS that has to be removed page by page. The reversal is the
  point of this record.

### 3. Three areas, one menu per area

The shell has a top bar, a left menu and a content container with a
rounded top-left corner, with no outer margin; only the container scrolls.
The top bar carries the logo, an area switcher, the search, the bell and
the account menu.

- **[owner] Areas:** Build (Overview, Dashboards, Templates, Goals, Themes, and
  Screens under a Display group), Data (Connected, Add source and Custom
  APIs under Sources; Data and measures and Sync health under Processing)
  and Admin (Team, Projects, Settings under Workspace).
- **[call] URLs do not change.** Areas regroup the menu only. The active
  area is derived from the route, and sub-routes map to their parent item.
  Clicking an area goes to its first visible item. An area with no visible
  items is hidden, and permission gating stays as it is.
- **[owner] The menu is full or minimized,** with three ways to toggle:
  click the logo, click the strip between menu and content, or press
  Cmd/Ctrl+B. The Studio forces it minimized while open. **[call]** The
  state is remembered per browser and applied without a flash.
- **[owner]** The workspace switcher sits at the bottom of the menu. Its
  popover also holds the project choice and replaces today's project
  select (the author's proposal, not objected to).
- **Phones (below 720 px):** the area switcher becomes a second row, the
  menu a drawer, flyouts bottom sheets. Everything works at 320 px.
  **[call]** Breakpoints are tokens: 720, 900, 1020 and 1280 px.
- **ADR 0018's rule holds:** the menu lists only destinations that exist.
  **[call]** Sync health has no page yet, so in stage 1 it links to the
  sources page, scrolled to its sync table, and shows the count of sources
  needing attention.

### 4. Global search and the command palette

**[owner]** ADR 0018 left global search out of scope; it is now in. One
control in the middle of the top bar opens a command palette (Cmd/Ctrl+K).

**[call]** The palette lists pages, actions, named things (dashboards,
sources, screens, goals, team members, projects, workspaces) and recent
items. Named things come from the list endpoints the app already has,
fetched when the palette first opens and filtered on the client: there is
no new server search endpoint. Pages can add commands through a registry
while mounted. An action the user may not perform is not listed.

**[owner]** The same control reports the result of actions. The search
pill itself turns dark, resizes to its message and shows it for about five
seconds, as one object transforming in place. Floating toasts, a second
button beside the search, and shrink-then-expand variants were tried and
rejected. Below 900 px the message is a bar at the bottom of the screen.

**[call]** The bell lists failing sources from existing data until the
activity feed, a separate project, exists.

### 5. Light and dark themes

**[owner]** Both themes exist from the start, as semantic tokens, and
components use only those. Typeface and accent colour are single tokens and
stay open until the logo exists.

_Note, 2026-12-21:_ the logo exists (netrics-so/brand) and settles both:
the typeface is Manrope and there is no accent colour (`--accent` equals
ink; signal orange appears in the logo only). Both stay single tokens.
The brand's four colours are `--brand-*` tokens that only the logo and
the entry frame's brand pane read.

**[call]** The theme follows the system by default and can be set to light,
dark or system in the account menu, remembered per browser and applied
before first paint. The defaults are Manrope and no accent. This replaces
the single light palette and teal accent of ADR 0018 §2 for the admin. TV
and kiosk keep their dashboard themes.

### 6. Testing

- **[owner]** Screenshot checks with Playwright in both languages, both
  themes and three engines (Chromium, WebKit, Firefox), on the component
  gallery and the shell states. **[call]** The sizes are 375, 768, 1280 and
  1920 px, which makes 48 combinations. Each rebuilt page later adds a
  reduced set (English, both themes, Chromium and WebKit), also a call.
  Baselines come from one fixed environment.
- A 320 px no-overflow check on the shell, automated accessibility checks
  in both themes, contrast of at least 4.5:1, full keyboard operation.
- Behaviour is covered by e2e, preferring roles, labels and test ids over
  class names, so that tests no longer break on markup changes. Unit tests
  cover the navigation config and the command registry.
- The 61 existing journeys must be green again by the end of the stage
  that rebuilds their pages; none may be left marked as expected failures
  at merge.

### 7. Delivery on an integration branch **[call]**

The work lands on a long-lived branch, `redesign/web-ui`. Each task is one
issue and one PR into that branch, with the usual checks. `main` keeps
deploying the current UI until every stage is done; then the branch is
merged in one step, so `main` never shows old and new side by side. The
branch takes `main` at least at every stage boundary. Other changes to
`apps/web` UI during this time should be small, because they will need to
be redone.

The stages are: foundation and shell; the Data area; the Build area; the
Admin area with login, onboarding and account pages; cleanup and merge.
Page patterns that stage 1 does not settle (data table, card grid, detail
page with tabs, wizard, whole-page states) are designed with the owner at
the start of the stage that first needs them.

The old CSS has no coexistence phase. Stage 1 deletes the old shell and
the global rules on bare elements, and separates TV and kiosk CSS from the
admin CSS so later deletions cannot reach it. Each later stage deletes the
CSS of the pages it rebuilds.

## Alternatives considered

- Options B and C: see §2.
- **Keep ADR 0018's tokens and restyle in place** (the author's addition,
  not in the spec). Rejected: it keeps the copy-and-drift problem that
  started this.
- **A gradual migration with old and new styling deployed together.**
  Rejected by the owner: the app must be consistent, and nothing old needs
  to be kept.

## Consequences

- ADR 0018 carries a note that its admin sections are superseded by this
  record; its TV sections remain the reference for TV.
- Pages on the integration branch that are not yet rebuilt look wrong until
  their stage. That is accepted and never reaches `main`.
- A new set of pinned dependencies (Tailwind, accessible primitives,
  Lucide) enters `apps/web` and `packages/ui`.
- The visual checks run WebKit, Firefox and Chromium in the pinned
  Playwright container (`scripts/visual.sh`), in CI and locally; nothing
  installs WebKit or Firefox on the machine itself.
- Out of scope here: the activity feed behind the bell, search inside data,
  and the final logo, typeface and accent. The Studio editor's chrome
  joined the scope on 2026-12-23 as stage 5 of milestone 18; its canvas
  stays a dashboard surface, with one stated exception for its editing
  overlay (the Studio's design).
- Plan and issues: [milestone 18](../milestones/18-web-ui-redesign.md).
