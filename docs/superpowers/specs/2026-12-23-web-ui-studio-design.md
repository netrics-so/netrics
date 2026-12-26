# Web UI redesign, stage 5: the Studio

Written 2026-12-23 against `redesign/web-ui` at 68ef4838. The owner's four
answers of that day and the six calls made for the owner are recorded
under "Owner decisions, 2026-12-23" and built into every section; no
question is left open.

Stage 5 of the web UI redesign
(`docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, milestone
18). That spec and the designs of stage 2
(`docs/superpowers/specs/2026-12-08-web-ui-data-area-design.md`), stage 3
(`docs/superpowers/specs/2026-12-13-web-ui-build-area-design.md`) and
stage 4 (`docs/superpowers/specs/2026-12-21-web-ui-admin-auth-design.md`)
stay binding: tokens, layers, shell, testing, the page patterns of
`packages/ui/README.md` and the rule that pages are built only from
`@netrics/ui`. ADR 0015 (the Studio) and ADR 0017 (screen formats and
display modes) stay binding as they are: this stage changes how the
Studio looks and is laid out, not its model. This document adds what
stage 5 decides.

Paths below are relative to the repository root; `ws/` stands for
`apps/web/src/app/workspaces/[workspaceId]/`, `dash/` for
`ws/dashboards/[dashboardId]/`, `web/` for `apps/web/src/`, `se/` for
`web/components/studio-editor/`.

## Calls made for the owner

Each is marked "(my call)" where the design uses it, so it can be found
and overruled on the running app. The cost of overruling is under
"Decided in the owner's name" near the end.

Approved by the owner on 2026-12-23, with six answers: re-layout;
split into stages 5 and 6; tablet edits, phone reviews; the limited
`tv.css` exception (decisions 1 to 4); delete is "Undo, no question"
(calls 7 and 31, as designed); canvas room is "Narrower panels at
1,280" (call 2, as now worded). Calls marked "decided by the owner" are
no longer the designer's.

1. The new package frame is called `StageFrame` (bar, banner, rail,
   stage, inspector); it is a package part, not an app part.
2. Region sizes (decided by the owner, 2026-12-23: "Narrower panels at
   1,280"): below 720 px review mode; 720 to 1,019 px compact rail
   (88 px) and the inspector as a bottom sheet; 1,020 to 1,439 px compact
   rail and a docked inspector of 304 px; from 1,440 px the rail 208 px
   and the inspector 352 px by default, resizable from 304 to 480 px.
3. The inspector's three sections are tabs (Data, Style, Layout), not
   stacked sections; for widgets without data the first tab is called
   Content. Title stays above the tabs.
4. With nothing selected the inspector has three tabs: Slide, Filters,
   Dashboard.
5. No zoom beyond "fit" in this stage; collapsing the rail and the
   inspector is the way to a bigger canvas.
6. The format switcher sits at the top of the stage, not in the top bar.
7. Delete of a slide or widget never asks: it happens, says so in a
   notice with Undo. What cannot be undone asks. Decided by the owner,
   2026-12-23 ("Undo, no question").
8. The "edits still being checked" banner goes: Save, Discard and Load
   theirs are disabled with a reason while a check runs, and the state
   chip says "Checking…".
9. One banner slot, priority: conflict, save refused, could not reach
   netrics, sources could not be listed, store-template update.
10. Lists the page reads that the canvas does not need degrade per
    control (a Combobox's or Select's load error with Retry); the page
    fails only for the reads the canvas draws from.
11. A role without `devices:manage` sees "Show on screens" disabled with
    a reason instead of not at all.
12. Format names have one source that New dashboard and the Studio both
    read: `dashboards.formatNames` in `messages/dashboards` (TV,
    Portrait, Ultra-wide, Classic, Tablet), which gains `scroll`
    ("Phone"); `studio.formats.names` goes. For the Studio this changes
    one word: 3:4 is "Tablet", not "Tablet portrait".
13. The add-widget palette stays docked at the rail's foot (two-column
    tiles, drag to place) from 1,440 px, with the wide rail it needs (at
    1,440 px the canvas is still about 764 px wide); in the compact rail
    (below 1,440 px) it is an
    "Add widget" button that opens the same list in a popover, click to
    add, no drag.
14. The canvas harness is a gallery page (`/gallery/studio-canvas`),
    signed in, reading the dashboard it is given.
15. The resting overlay (faint grid lines on free cells) keeps its exact
    values; everything that shows only on hover, focus, selection, drag
    or a mark is restyled. The `.editor-canvas` element, its frame rule
    and its inline sizing stay as they are.
16. The selection mark is a two-tone ring (2 px ink inside 1 px surface)
    so it reads on light and dark dashboard themes.
17. Play's controls become chrome outside the `.play-mode` element; the
    player inside is untouched.
18. The rebuilt filter bar collapses to one "Filters" button with a
    bottom sheet on phones.
19. The slide's scope fields reuse the screen flyout's per-filter parts.
20. Images are chosen in a "Choose image" flyout (upload, app icons,
    library); the inspector shows the chosen image with Change and
    Remove.
21. The phone's review mode edits slide settings and widget titles only;
    adding, removing and reordering slides and the dashboard's settings
    need a larger screen. Review mode also applies to a window lower
    than 540 px.
22. Tablet: touch drag and resize on the canvas yes, drag from the add
    palette no.
23. During a running save the leave question says the save finishes on
    its own; with a running check it says the check's result is lost.
24. The partial number-format check (`reportInvalidFormat`, which reads
    the page's markup) is replaced by a registry of unfinished texts in
    state, as formula drafts already are.
25. Old `tv.css` rules that nothing reads after this stage (the filter
    bar's `.dashboard-filter*` and Play's `.play-controls`, and the
    overlay variables in the kept `.editor-canvas` variable block) stay
    in `tv.css`; stage 6 removes them with the same proof.
26. A new visual suite `studio` with its own job per engine; at most 380
    new baselines (339 planned).
27. TV mode's loading and error boundaries move unchanged into `tv/` and
    join `DASHBOARD_SURFACES_WEB`. TV mode gets no layout and no read
    before its loading state, so TV's half of #1390 (an unknown
    dashboard answers 200) stays open.
28. The device screen's base rules (`.device-screen`, `.device-viewport`,
    `.device-viewport--scroll`) stay byte for byte, in a kept section
    "Device screens" of `globals.css`, not in the package and not in
    `tv.css` (which may not gain rules); stage 6 moves them to `tv.css`
    with the same proof. Two new harness images prove the preview.
29. "Edit goal" opens the goal flyout in place on the bound goal, for
    everyone with `dashboards:update` (the Goals page's rule), replacing
    today's link to the Goals page.
30. Escape deselects only while the focus is in the stage (the canvas
    or a widget on it); in the tablet sheet it moves the sheet to peek;
    elsewhere it does what the focused control does.
31. Back to auto is one undo step in the reducer, so it no longer asks:
    it happens and the notice offers Undo. Decided by the owner,
    2026-12-23 ("Undo, no question").
32. The slide rail keeps today's reorder code (pointer and Alt+Arrow);
    a rows widget's columns keep Move up and Move down. No new sortable
    list part.

## Intent

The Studio is where a dashboard is made, and it is the last admin screen
that still looks and behaves like the product of 2025. It is one
1,466-line component that holds twenty pieces of state, a 288 px
inspector that carries forms of up to a thousand lines, up to four
banners stacked over the canvas, glyphs for icons (↶ ↷ ▶ ⚠), native
`<select>`s and `<dialog>`s, `title` tooltips, three ways to remove a
thing, no dark theme, and the raw breakpoints of the old CSS. It imports
nothing from `@netrics/ui`. Beside the rebuilt Build area it reads as
another product.

Stage 5 rebuilds the Studio's chrome on the package and keeps
everything it does. The model stays: a rail of slides at the start, the
live canvas in the middle, an inspector at the end, a format switcher
over the canvas, one draft saved explicitly (ADR 0015 §9). What changes
is the frame, every control, the inspector's organisation (per widget:
Data, Style, Layout), one banner slot, the dark theme, tablets as full
editors and phones as reviewers.

What a wall screen shows does not change by one pixel. The canvas is the
same `SlideCanvas` with the same `LiveWidget`s that TV mode and the
kiosk draw; the `tv-safety` baselines stay byte-identical. To let the
chrome around the canvas change size at all, the canvas check moves
first to a fixed-size test page; only then may the chrome move.

Owner rules that bind this stage (standing, and 2026-12-06 to
2026-12-23):

- "Transition the interface into 2026 and not this AI slop kind of
  thing": modern, attention to detail, usable, consistent, smooth,
  reusable components, clean architecture, quality over quantity.
- No mockup rounds. The Studio is built with the builder's best defaults
  and the owner adjusts on the running app. This document decides; what
  the owner did not decide is marked "(my call)".
- Content uses the full window width; forms keep a readable column.
- Pages are built only from `@netrics/ui`; no page CSS; a missing
  component or variant goes into the package and its gallery first. At
  most one `Banner` per page.
- No function is lost. German says "du"; both languages complete. Light
  and dark; four widths; three browsers; keyboard.
- Every dirty editor registers a leave guard.
- Nothing private or production-specific in this public repository.

## Owner decisions, 2026-12-23

Put to the owner as a questionnaire; the option names are quoted
verbatim.

1. **Studio depth: "Re-layout (Recommended)".** Keep the model (slides
   rail, canvas, inspector, format switcher); rebuild the frame and every
   control from `@netrics/ui`; the inspector reorganised into sections
   per widget (Data, Style, Layout); one banner slot; dark mode.
2. **Stages: "Split in two (Recommended)".** Stage 5 is the Studio and
   its legacy files; stage 6 is the cleanup, the leftovers and the merge
   to `main`.
3. **Small screens: "Tablet edits, phone reviews (Recommended)".**
   Tablets get the full editor with the inspector as a bottom drawer;
   phones preview per format, Play, Show on screens, slide settings and
   widget titles, with a note that layout editing needs a larger screen.
4. **`tv.css`: "Limited exception (Recommended)".** First the canvas
   screenshot check moves to a fixed-size test page and is proven
   byte-identical to today's images; then only the Studio's root entry
   and the editing-overlay section may leave `tv.css`; everything a wall
   screen renders stays untouched and proven by `tv-safety`.

Calls made for the owner before this design, by the controller of the
stage (the owner may overrule each):

5. **The inspector is a docked pane** on a new three-region editor frame
   in the package, and a bottom drawer below `narrow`. Not a flyout: a
   flyout would hide the live canvas, which is the point of editing.
6. **The editing overlay and the device frames are chrome**: admin
   tokens, light and dark. The overlay leaves `tv.css` (under decision
   4). The device frames were never in `tv.css`: their bezels are in
   `globals.css` ("Display modes", from line 850) beside the device
   screen's base rules, which are surface and stay (call 28).
7. **The filter bar** in admin pages and the Studio (#1302) and the
   dashboard page's slide tabs are rebuilt as chrome in stage 5;
   ThemePreview's label clipping (#1256) is left (a surface type-scale
   question).
8. **Duplicates go by adopting the rebuilt parts**: `ShowOnScreensFlyout`,
   the goal flyout, `ConnectorMark`, `ExpressionField` and `FormatField`,
   the package's `SlideThumbnail` and `RatioGlyph`, one problems list.
9. **The merge method** (merge commit or squash) is not decided here:
   stage 6, the owner.
10. **The scope documents** (milestone 18, ADR 0033, the first redesign
    spec) are amended by this stage: the Studio's chrome is now in
    scope. The exact wording is under "Documents to amend".

## Goals

- The Studio is a page of the same product as Build, Data and Admin:
  built from the package, light and dark, the shell's tokens, its icons,
  its tooltips, its layers, its notices, its type.
- One frame for an editor with three regions (`StageFrame`, in the
  package), whose regions size themselves by the four widths and never
  by a page's own pixels.
- An inspector that holds long forms in a readable way: a head that says
  what is selected, Title always in sight, three tabs per widget (Data,
  Style, Layout), a footer pinned at the bottom, and every field a
  package field.
- One banner slot with a fixed priority; results as notices; problems as
  one `IssueList` that leads to the field.
- One pattern for every removal, one for every question, one shortcut
  scope that stops at open layers (#848).
- Every dirty state guarded, pending checks and uploads included (#1035).
- Tablets edit; phones review and rename.
- The canvas, Play's slides, device screens and the scroll view render
  as they do today. The nine `tv-safety` baselines are byte-identical at
  the end of every task, and from Task 2 on so are the two device
  preview images the harness adds.
- The Studio's legacy files are gone at the end: `app/styles/studio.css`,
  the Studio's sections of `globals.css`, every `LEGACY_WEB` entry, the
  legacy goal form, connector icon, project select and the six old data
  editor files. `components/studio-editor/**` leaves
  `DASHBOARD_SURFACES_WEB` and passes the token rules.
- The widget editors' domain logic (race guards, server refusals,
  consent, pins, drafts) survives unchanged, proven by tests written
  before the views change.
- The Studio's address answers 404 for an unknown dashboard (the
  Studio's half of #1390) and shows a `PageState` when it fails (#1396).

## Non-goals

- Anything a wall screen renders: the canvas (`SlideCanvas`,
  `LiveWidget`, the 16 renderers), `SlidePlayer`, `ScrollView`, the
  device screen's content, ThemePreview (#1256 stays open), TV mode, the
  kiosk, the tvOS app and its test vectors.
- A new interaction model: floating panels, a canvas-first layout, a
  command-driven editor, multi-select, grouping, free placement off the
  12 × 8 grid, zoom beyond "fit" (my call), rulers, guides.
- Autosave, drafts or a separate publish step (ADR 0015 §9: an explicit
  Save is the publish; "Drafts and publishing are a later option").
- Detecting a conflict before Save (polling, presence). A conflict is
  found at Save, as today.
- A drag-and-drop library (ADR 0015 §9: own pointer code), and any
  reordering that does not exist today: the rail keeps its own reorder
  code, a rows widget's columns keep Move up and Move down, the custom
  format's pages are not reordered (my call 32).
- TV mode's half of #1390: TV mode keeps its loading state exactly, and
  no clean way to answer 404 there without a read before that state was
  found (call 27).
- Server, API, contract or schema changes. The stage changes no endpoint.
  One API client function is added for a read the page already does on
  the server (devices, for the Show on screens refresh) if it does not
  exist yet.
- The merge to `main`, branch protection, the deploy order, closing the
  stage 1 task issues, the package's known gaps from stage 1: stage 6.
- The leftovers of earlier stages that do not touch the Studio (#1372,
  #1393, #1404, most of #1405, #1232, #1161, #1170, #1182, #1146, #1087,
  #1114): stage 6.
- #862 and #1054 (surface behaviour of the renderers): not this
  milestone.

## Anti-goals

- A re-skin: the same 288 px column, the same stacked banners, package
  controls in the old places.
- A flyout or modal for editing a widget: the canvas must stay in sight
  and live while a field changes.
- A second copy of a part the app already has: a second "Show on
  screens", a second goal form, a second connector logo, a second
  expression or format editor, a second slide thumbnail or format glyph,
  a second problems list.
- A Unicode glyph used as an icon, a `title` attribute used as a tooltip,
  a native `<select>` or `<dialog>`, a `<details>` used as a section.
- A shortcut that acts on the draft behind an open layer.
- A dirty state that shows "Saved" or leaves without a question.
- A pixel of difference in `tv-safety`, or a `tv.css` edit outside the
  exception below.
- A page that restyles a component locally, or a new stylesheet.
- More than 380 new baselines.

## What stage 6 takes

Stage 6 is "Cleanup and merge". The boundary, so nothing falls between
the two:

| Item                                                                                                                                                                                                | Stage 5                                                    | Stage 6                                                                                                                             |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `app/styles/studio.css`                                                                                                                                                                             | deleted                                                    | –                                                                                                                                   |
| `globals.css`: the Studio's sections (boolean pills, status sources, Studio slides, display modes and device frames, help colour, app icon, inspector, measure fields, store note)                  | deleted                                                    | –                                                                                                                                   |
| `globals.css`: the device screen's base rules (`.device-screen`, `.device-viewport`, `.device-viewport--scroll`)                                                                                    | kept byte for byte in a section "Device screens" (call 28) | moved to `tv.css` with the harness's device images as proof                                                                         |
| `globals.css`: the Signal tokens, the shared bare classes, `.tile*` and `.sparkline`, the theme preview, `a.button`                                                                                 | left (their last readers are not the Studio)               | moved to `tv.css` or deleted, each with its proof                                                                                   |
| `globals.css` itself                                                                                                                                                                                | kept                                                       | deleted or reduced to what a surface needs                                                                                          |
| `tv.css`: `.studio-page` in the root lists and the header comment's root list, the overlay's rules (`.editor-overlay` to `.editor-empty`)                                                           | out (the exception's two changes)                          | –                                                                                                                                   |
| `tv.css`: rules nobody reads after stage 5 (`.dashboard-filter*`, `.play-controls`; `--canvas-grid`, `--canvas-grid-strong`, `--selection-ring-strong` in the kept `.editor-canvas` variable block) | left, listed                                               | removed with the same byte-identical proof                                                                                          |
| `LEGACY_WEB`                                                                                                                                                                                        | empty                                                      | the constant and its README paragraph removed                                                                                       |
| `DASHBOARD_SURFACES_WEB`                                                                                                                                                                            | loses `components/studio-editor/**`                        | unchanged                                                                                                                           |
| `globals-css.test.ts` (#1405)                                                                                                                                                                       | redesigned for the stage's removals                        | removed with `globals.css`                                                                                                          |
| Issues                                                                                                                                                                                              | the ones under "Open issues this stage closes or touches"  | everything else open in milestone 18 (TV mode's half of #1390 included), the "Stage 5:" lines of stage 1's known gaps, #1273, #1341 |
| The merge                                                                                                                                                                                           | –                                                          | method (owner), branch protection, deploy order, `ci.yml` conflicts, the whole-branch `netrics-tv` run                              |

## The Studio today

Read from the code at 68ef4838. What the design leans on was verified
there.

### Route and loading

`dash/studio/page.tsx` (162 lines, in `LEGACY_WEB`) needs
`dashboards:update` (else it redirects to the dashboard page) and sends
an archived store-template original to its read-only path. It reads in
two waves: the workspaces and the dashboard first (an unknown one is
`notFound()`), then twelve lists in parallel (metrics, connections,
workspace, themes, images, projects, dashboards, devices with
`devices:manage`, currency conversion, goals, template installs,
connectors). Only the connectors list may fail; any other failure throws
to `dash/error.tsx`. It imports `app/styles/studio.css` (its only
importer) and wraps everything in `<div className="studio-page">`, a
`tv.css` surface root, so the whole chrome draws with the old Signal
tokens and never follows the admin's dark theme.

`dash/loading.tsx` (a "Loading" line and a grid of `.tile` skeletons)
and `dash/error.tsx` (a bare `SurfaceState` for TV mode, the old red
strip for the Studio) serve both TV mode and the Studio; the dashboard
page has its own in `dash/(page)/`. Because `loading.tsx` streams before
the page calls `notFound()`, an unknown dashboard answers 200 (#1390).

The shell forces the menu minimized on the Studio
(`web/lib/app-nav.ts`, `"forced-minimized"`).

### What is on the screen

From 900 px a 56 px toolbar, up to four banners, the filter bar, then
three columns `172px | 1fr | 288px` (160/264 below 1,280, 148/252 below
1,100), each scrolling on its own. Below 900 px everything stacks.

- Toolbar: "Dashboards" breadcrumb, the name as `h1` (the focus target
  after Discard), "Saved / Unsaved changes / Saving…", "n formats to
  check" (`format-attention.tsx`); on the right the live indicator, Undo
  ↶, Redo ↷, Discard (asks), ▶ Play, "Show on screens (n)" (with
  `devices:manage`), Save (Ctrl/Cmd+S).
- Banners: store-template update note; save conflict ("Load theirs",
  asks when dirty; "Save mine as a copy"); "edits still being checked"
  (#1022); save error with a list of problems whose items select the
  slide and widget; models catalog failed with Retry (a bare
  `p.error`).
- Filter bar: `DashboardFilters` from `web/components/studio/shared-filters.tsx`,
  drawn by `tv.css` (`.dashboard-filter*`). It is used by the dashboard
  page and the Studio only; no TV or kiosk renders it.
- Rail (`slide-rail.tsx`): title with count and total rotation time,
  "+ Slide" (at most 12), a keyboard hint line, the slides (drag handle,
  schematic thumbnail, number, name, seconds, "hidden", "⚠ check", cut-off
  count; Alt+Arrow and pointer reorder; Delete asks); at its foot the
  add-widget chips (`add-widget-menu.tsx`: click adds at the first free
  spot, drag places with an outline and readout; blocked types disabled
  with the reason in `title`).
- Stage: the format switcher (`format-switcher.tsx`, a tablist: the
  primary format, the others, Phone as "Scroll view"; per tab Primary,
  Auto or Custom, "n to review", warnings, a screens marker; "All
  formats"), then one of four views: the editor canvas with `CanvasHead`
  above and `StatusLine` plus the clipboard bar below
  (`editor-canvas.tsx`, `canvas-extras.tsx`, `studio-status.tsx`); the
  custom format editor (`custom-format.tsx`); a read-only device
  preview with Customize and Make primary (`format-preview.tsx`); the
  all-formats overview.
- Inspector: a widget selected: `WidgetPanel` (`widget-panel.tsx`,
  1,991 lines). Nothing selected: `SlideSettings` (with its inline
  "Delete slide n? Delete / Cancel"), then the shared filter editor
  (`se/shared-filters.tsx`), then `DashboardSettingsPanel`
  (`inspector.tsx`).
- Layers: Play (`play-mode.tsx`, full screen, the `SlidePlayer` of TV
  mode), "Show on screens" (`assign-tvs.tsx`, a native `<dialog>`), New
  goal (`goal-fields.tsx`, a native `<dialog>` around the legacy
  `web/components/goals/goal-form.tsx`), questions (package `Modal`
  through `useConfirmation`), the leave guard, the rows widget's
  personal-field question, the compare widget's "Save as measure" flow.
- A polite live region announces every move, upload and format change.

### State

- `StudioEditor` (`se/studio-editor.tsx`) gets the dashboard and the
  lists as about twenty props and copies those that change in the
  Studio (images, goals, devices) into state.
- The draft lives in `useReducer(createStudioReducer)`
  (`web/lib/studio-document.ts`, 2,243 lines, 36 actions, a history of
  100). A second reducer (`formatViewReducer`,
  `web/lib/studio-formats.ts`) holds the switcher's target, page, device
  and overview.
- Other state in the component: formula drafts per widget, preview
  values of the shared filters, saving, error, conflict, show problems,
  playing, assigning, the slide awaiting its delete question, the
  dragged-in outline, the saved slides (for "formats to check"), the
  pending-edits store (`web/lib/studio-pending.ts`).
- Fetched in the browser: published models, bindable tables, product
  apps, resource icons, resources, currencies, dimension values, filter
  values, rows and compare previews, and every widget's data through
  `DashboardDataProvider` (live, polled as on TV).
- Derived per render: the document's problems, readability per format
  (a 90-line `useMemo`), target statuses, rebase blockers, the theme's
  tokens, the `StudioEnv` passed to every renderer.

### What is weak

- Up to four full-width banners stacked over the canvas; the catalog
  failure a bare line.
- Three patterns for removal: a slide asks inline in the inspector, a
  widget never asks, Discard asks in a modal.
- The type `<select>` disables blocked types and joins every reason into
  one paragraph, so nobody can tell which reason belongs to which type.
- A 288 px column holds forms of up to a thousand lines in `<details>`,
  with no tabs and no pinned actions.
- Below 900 px everything stacks; there is no tablet or phone design.
- No dark theme; the grid and the selection use the old teal accent.
- The loading state is the 2020 tile skeleton; the error is the old red
  strip (#1396); an unknown dashboard answers 200 (#1390).
- Shortcuts are window listeners that only check "typing in a field";
  behind the native dialogs they still fire (#848).
- Pending checks and uploads show "Saved" and are not guarded; a save in
  flight asks "discard?" although it lands; the leave guard does not
  guard the browser's Back (`useLeaveGuard(dirty)` without
  `history: true`) (#1035).
- Twelve lists must all load or the whole Studio fails.
- Save is refused by reading the page's DOM for an invalid input
  (`reportInvalidFormat(document)`), not by state.
- Its own copies of package and app parts: two `Problems`, a native
  "Show on screens" beside the Build flyout, the legacy goal form beside
  the goal flyout, `connector-icon` beside `ConnectorMark`, the legacy
  expression and format editors beside `ExpressionField` and
  `FormatField`, its own `SlideThumbnail` and `FormatGlyph`; format names
  kept in two catalogs (`studio.formats.names` and
  `dashboards.formatNames`) that disagree on 3:4 ("Tablet portrait"
  against New dashboard's "Tablet", #1220).
- Size: `widget-panel.tsx` 1,991 lines with twelve components and about
  thirty props; `studio-editor.tsx` 1,466; `table-measure-fields.tsx`
  1,150; `rows-fields.tsx` 1,063. Catalogs reach the fields by prop
  drilling.
- Not covered: 13 source files of `se/` have no unit test of their own
  (`add-widget-menu`, `assign-tvs`, `format-switcher`, `goal-fields`,
  `image-picker`, `inspector`, `play-mode`, `shared-filters`,
  `slide-rail`, `slide-settings`, `state-fields`, `use-draft-product-apps`,
  `use-metric-choices`); the chrome has no visual baseline and no axe
  run; 24 journeys open the Studio by its address, and 18 journey files
  select chrome by class or id (`.studio-rail .rail-select`,
  `.rows-fields`, `.measure-fields`, `.measure-formats`,
  `.items-fields`, `.state-fields`, `.studio-inspector …`,
  `.inspector-section`, `.group-by-choice`, `.format-chip[data-target]`,
  `.dashboard-filter-trigger`, `.dashboard-filter-popover`,
  `.dashboard-filter-chips`, `.dashboard-filter-options`,
  `.editor-widget`, `.slide-frame`, `#widget-type`, `#dashboard-name`,
  `#slide-name`, `#slide-logo-file`). Selectors on surface classes (`.sw-*`,
  `.studio-header*`, `.slide-screen`, `.studio-offline`, `.device-viewport`) are fine: the
  surface does not change.

## Hard constraints

### What a wall screen renders never changes

Guiding rule of this stage: where tidying the Studio collides with "what
a wall screen or the rendered canvas shows never changes", the
constraint wins and the tidying moves to stage 6 or is dropped.

The nine `tv-safety` baselines (`e2e/visual/tv-safety.visual.spec.ts`:
TV mode, kiosk and Studio canvas, each on the boards `empty`, `values`
and `widgets`) are byte-identical at the end of every task of this
stage. No task retakes them. A task whose run shows a difference in one
of them stops and is fixed, never re-baselined. The same holds from
Task 2 on for the two device-preview images the harness adds (below):
eleven images in all. Wherever this document says "byte-identical" for a
`tv-safety` image it means: the image passes `tv-safety`'s exact
comparison, every pixel within 1 level per channel of the committed
baseline, anti-aliased pixels included, no share of pixels allowed to
differ, masked areas (the clock) and their one-pixel edge left out (`e2e/visual/surface-snap.ts`, from Task 2 on; the 1 level
absorbs the raster noise one build shows between runs). Each picture is
taken after the page is drawn anew (`surface-snap.ts`, `repaint`):
after the enter motion the picture depended on Chromium's drawing
history, so `tv-mode-widgets` and `kiosk-widgets` showed one of two
pictures of the same page, up to 7 levels apart on ten pixels of a line
chart (#1418). A fresh drawing gives one picture in every run; all
eleven images are exact, and no image is pending
(`e2e/visual/exact-pending.ts` is empty).
Playwright's own comparison alone (threshold 0.2, anti-aliased pixels
skipped) is not this check, and a clean `git status` after a passing run
proves nothing by itself: a passing run writes no image. The owner had
`studio-canvas-empty` and `studio-canvas-values` retaken once in Task 2
(2026-12-23), from the unchanged Studio, because the images of
2026-12-06 were no longer reproduced by it, and `kiosk-widgets` and
`studio-canvas-empty` once more for #1418 (2026-12-24), from the fresh
drawing; no other retake.

Inside the Studio these are the surface, and their markup, classes,
inline styles and the CSS rules they read do not change:

- the `.editor-canvas` element with `SlideCanvas` and its `LiveWidget`s
  inside: the element, its class, its frame rule in `tv.css`
  (`position: relative; flex: none; border-radius: 10px; overflow:
hidden; box-shadow: var(--canvas-shadow)`), its inline theme style and
  its inline sizing (for formats other than 16:9 today's `width: 100%;
max-width: calc(70vh × ratio); margin-inline: auto` stays on it; a
  16:9 canvas has none and fills the width it is given). Its rendered
  box stays as today; new sizing logic goes on a wrapper outside it;
- Play's `.play-mode` element with `.play-stage` and `SlidePlayer`
  inside, and `.play-empty` on the "all slides are hidden" text;
- in a device preview, the `.device-screen` element and the
  `.device-viewport` (and `.device-viewport--scroll`) element inside it,
  with their inline sizes and scale, and the `SlideCanvas` or
  `ScrollView` they hold;
- TV mode's loading and error boundaries (moved, not changed).

Everything around them is chrome and is rebuilt.

### The `tv.css` exception, worded exactly

`tv.css` is edited in this stage by exactly two changes and nothing
else, after the harness exists:

**First, the harness (Task 2), with no `tv.css` edit.** The three
`studio-canvas-*` checks move from the live Studio page to a fixed-size
test page, `/gallery/studio-canvas` (my call; see "Testing"), which
renders today's `EditorCanvas` unchanged in a box of the same size and
sub-pixel position as today's (measured on today's build before anything
changes: the box 1,364 × 767.25 for `empty` and `values` in the 1,920 ×
1,080 window, 1,764 × 756 for `widgets` in 2,520 × 1,080; the images,
cut on whole pixels, are 768 or 769 and 757 high), with no
`.studio-page` element above it. Before it, the same task takes two new
images of the device preview from today's live Studio, on the `values`
board: the 9:16 auto preview on "Portrait TV" and the Phone scroll view,
each snapped on its `.device-screen` element (the bezel is not in the
picture), and then reproduces them on the harness
(`?box=device-portrait` and `?box=device-scroll`). The task is done when
all five harness images are byte-identical to the images taken from
today's Studio (the two new ones reviewed and committed once; `empty`
and `values` retaken once by the owner's decision, see "Hard
constraints"). Only then may any task change the size of
the rail, the inspector or the stage, or the device previews' frame.

**Change 1 (Task 9): the overlay's rules leave.** From the section
"Canvas" (today lines 5246 to 5491), the rules from `.editor-overlay` to
the end of `.editor-empty`: `.editor-overlay`, `.editor-gridlines`,
`.editor-grid`, `.editor-gridline`, `.editor-grid-cell`,
`.editor-widget*`, `.editor-handle*`, `.editor-outline*`,
`.editor-readout`, `.editor-badge*`, `.editor-review`, `.editor-empty`.
The section's heading and the `.editor-canvas` frame rule at its top
stay, and so does the `.editor-canvas` variable block (today lines 284
to 294): the frame rule reads `--canvas-shadow` from it. Its other
variables (`--canvas-grid`, `--canvas-grid-strong`,
`--selection-ring-strong`) are unread afterwards and stay for stage 6.

**Change 2 (Task 21): the Studio's root entry leaves.** `.studio-page`
in every root list (127 entries in today's file) and in the header
comment, which names the roots: the comment's list loses `.studio-page`
and its sentence about it ("and .studio-page: the Studio is not
restyled in stage 1 …") becomes "The Studio's editing overlay left
this file in stage 5 of the web UI redesign." This comment edit is part
of change 2; no other comment changes (".editor-*" stays in the
comment's list of surface classes: `.editor-canvas` is still one).
Task 21 makes it once no element carries the class.

What does not change, whatever else this stage does: `.editor-canvas`
as a root in every root list and its frame rule; every other root; the
`@keyframes` after the overlay's rules (`studio-slide-progress`,
`sw-*`); every rule on `.studio-*` classes that the slide header and the
canvas draw (`.studio-header*`, `.studio-canvas`, `.studio-offline`,
…); Play's rules (`.play-mode`, `.play-stage`, `.play-empty`, and
`.play-controls`, which goes unread); `.device-viewport--scroll
.scroll-view`; the filter bar's rules (unread). Rules nothing reads
after this stage stay in the file and are listed for stage 6 (my call
25).

The overlay's rules move to the app's overlay component, drawn with the
package's tokens. Its resting state, the one the `studio-canvas-*`
images show (faint grid lines on the free cells), keeps its exact
computed values (my call 15): the grid lines sit on the dashboard's own
colours, not on the admin's surface, so they are canvas colours, not
theme colours. They enter `packages/ui/src/styles/tokens.css` as
`--canvas-grid` and `--canvas-grid-strong` with today's values, the same
in both themes, and are read only by the overlay (`tokens.test.ts` lists
them as non-text tokens). Everything that shows only on hover, focus,
selection, a drag, a review flag, a problem or a cut-off label is
restyled with admin tokens, light and dark (see "The stage").

The overlay is also taken out of the surface root's subtree: today it is
a child of `.editor-canvas`, so `tv.css`'s unlayered rules for elements
under a root would reach package components inside it. After Task 9 the
canvas box is a chrome wrapper (`data-slot="canvas-box"`,
`position: relative`, sized by the stage) holding two siblings: the
unchanged `.editor-canvas` with `SlideCanvas`, and the overlay group
over it at exactly its box, clipped to the same 10 px corner as
`.editor-canvas` (so grid lines near a corner draw as today). The
harness renders this same component, so the check covers the new
structure; the snapshot's target stays the overlay group.

### The device screen's base rules (my call 28)

The rules `.device-screen` (`position: relative; overflow: hidden;
background: #000`), `.device-viewport` (`position: absolute; top: 0;
left: 0; transform-origin: 0 0; overflow: hidden`) and
`.device-viewport--scroll` (`overflow-y: auto; overscroll-behavior:
contain; scrollbar-width: none`) live today in `globals.css`'s "Display
modes" section (from line 850), which this stage deletes, and `tv.css`
reads `.device-viewport--scroll` (`.device-viewport--scroll
.scroll-view`). They are surface: they keep their values and class
names, and the preview's markup keeps the classes. Their home in this
stage is a kept section "Device screens" of `globals.css` (moved there
unchanged when the rest of "Display modes" goes): not the package
(they are not chrome) and not `tv.css` (which may not gain rules in this
stage). Stage 6 moves them to `tv.css` with the two harness images as
proof. Only the frame around the screen (bezel, stand, label, the
device choice, page controls) is chrome and becomes `DeviceFrame`.

Each task that touches the canvas box, the overlay, the device preview
or `tv.css` runs the whole `tv-safety` spec (all eleven images) and the
kiosk and TV journeys.

### No function lost

The complete inventory, read from the code. Each line is a function the
plan must map to a task and a test; "Where after" names the region of
this design that carries it. A function is removed only by a line here
that says so (none is).

| #   | Function                                                                                                                                                       | Where after                                                                   |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
|     | **Page and loading**                                                                                                                                           |                                                                               |
| 1   | `dashboards:update` required; others go to the dashboard page                                                                                                  | route (unchanged)                                                             |
| 2   | Archived store-template original goes to its read-only path                                                                                                    | route (unchanged)                                                             |
| 3   | Unknown dashboard: not found (in the Studio now with status 404, #1390)                                                                                        | `studio/layout.tsx`                                                           |
| 4   | Page title "Studio" in both languages                                                                                                                          | route metadata                                                                |
| 5   | The shell's menu forced minimized while open, given back on leaving                                                                                            | shell (unchanged)                                                             |
| 6   | Store-template update note (four kinds: available, copy, archived, archived copy) with its link                                                                | banner slot, priority 5; overflow menu item                                   |
|     | **Document and saving**                                                                                                                                        |                                                                               |
| 7   | One draft of the whole dashboard; explicit Save; Ctrl/Cmd+S                                                                                                    | top bar; shortcuts                                                            |
| 8   | Save sends the whole document with its version; the server's answer replaces the draft (ids, field types, re-based primary)                                    | `use-studio-save.ts` (logic kept)                                             |
| 9   | During a save the draft is frozen and the editor inert                                                                                                         | frame (`inert` on rail, stage, inspector)                                     |
| 10  | Save refused while a check is pending (#1022)                                                                                                                  | Save disabled with reason; state chip                                         |
| 11  | Save refused while a number format holds a partial currency code                                                                                               | unfinished-text registry; IssueList                                           |
| 12  | Save refused while a formula draft is not applied                                                                                                              | unfinished-text registry; IssueList                                           |
| 13  | Save refused while the document has problems; problems listed, each selecting its slide and widget                                                             | banner (save refused) with `IssueList`                                        |
| 14  | Conflict (409 `version_conflict`): "Load theirs" (asks when dirty), "Save mine as a copy" (creates, then opens the copy's Studio)                              | banner, priority 1                                                            |
| 15  | Server refusal for a rows widget's personal fields, on Save and on Save as a copy: the widget is shown, the question asked, the fields confirmed               | `use-studio-save.ts` + confirmation (logic kept)                              |
| 16  | Make another format primary: saves with `primaryFormat`; refused for overflow or hidden widgets, with reasons; "Move overflow to new slides"                   | stage, preview head                                                           |
| 17  | Discard (asks, destructive), focus to the heading after                                                                                                        | overflow menu; confirmation                                                   |
| 18  | Undo and Redo (history of 100); Ctrl/Cmd+Z, Shift+Ctrl/Cmd+Z, Ctrl/Cmd+Y outside text fields                                                                   | top bar; shortcuts                                                            |
| 19  | State: Saved / Unsaved changes / Saving…                                                                                                                       | state chip (plus Checking…, Offline)                                          |
| 20  | "n formats to check" for the saved version                                                                                                                     | top bar, after the state chip                                                 |
| 21  | Live indicator: "Live on Office wall, Kitchen" / "Not on any screen"                                                                                           | top bar                                                                       |
| 22  | Leave guard while dirty or a formula draft is pending                                                                                                          | `useLeaveGuard(…, { history: true })`, wider (#1035)                          |
| 23  | Polite announcements of moves, uploads, formats, pages                                                                                                         | live region (unchanged texts)                                                 |
| 24  | API errors in the reader's language (`apiErrorMessage`)                                                                                                        | banner, field errors                                                          |
|     | **Slides**                                                                                                                                                     |                                                                               |
| 25  | Add a slide (at most 12, reason when full)                                                                                                                     | rail head                                                                     |
| 26  | Select a slide; the selected one `aria-current`                                                                                                                | rail                                                                          |
| 27  | Rename, duration (dashboard default, 5–3,600 s), show on screens (enabled)                                                                                     | Slide tab                                                                     |
| 28  | Background image with dim 0–80 %                                                                                                                               | Slide tab                                                                     |
| 29  | Slide logo: its own or the dashboard's                                                                                                                         | Slide tab                                                                     |
| 30  | Scope per shared filter (#707)                                                                                                                                 | Slide tab                                                                     |
| 31  | Reorder: Alt+Arrow, pointer drag, Move up / Move down                                                                                                          | rail (today's reorder code); Slide tab menu                                   |
| 32  | Duplicate; delete (the last slide cannot go)                                                                                                                   | Slide tab menu; rail row menu; Delete key in the rail                         |
| 33  | Rail facts: count, total rotation time, seconds, hidden, "check", cut-off count, thumbnail                                                                     | rail                                                                          |
|     | **Widgets**                                                                                                                                                    |                                                                               |
| 34  | Add by click (first free spot) or by dragging onto the canvas (outline, readout, blocked in the warning colour); blocked types with their reason               | add-widget palette / popover                                                  |
| 35  | Select, move, resize by pointer (8 handles, snap to cells, no overlap)                                                                                         | stage overlay                                                                 |
| 36  | Arrows move, Shift+Arrows resize, Delete/Backspace delete (in a custom format: hide), Escape deselect (focus on the canvas)                                    | stage overlay keys                                                            |
| 37  | Copy, paste (also onto another slide), duplicate: Ctrl/Cmd+C, V, D and buttons; primary format only                                                            | status line; shortcuts                                                        |
| 38  | Done; Delete                                                                                                                                                   | inspector footer                                                              |
| 39  | Change type, with blocked types and their reasons; a rows type waits for its consent; proposed filter mappings come along                                      | Type Combobox (Data tab)                                                      |
| 40  | Title with "shown as …" preview and its fit warning                                                                                                            | inspector, above the tabs                                                     |
| 41  | Position line ("column 5, row 2, 4 × 3", per format and page)                                                                                                  | inspector head description; Layout tab                                        |
| 42  | Problems of the widget                                                                                                                                         | inspector `IssueList`                                                         |
| 43  | Fit check at the foot (fits / cut / partial)                                                                                                                   | Layout tab                                                                    |
| 44  | "Content changes apply in every format" note while a custom format is edited                                                                                   | inspector, above the tabs                                                     |
| 45  | Per-type fields: every row of "Widget editors"                                                                                                                 | Data/Content and Style tabs                                                   |
| 46  | Filter exclusions (which dashboard filters do not apply)                                                                                                       | Data tab                                                                      |
| 47  | Readability ("cut off on TVs") marks on widgets, counts on slides                                                                                              | overlay marks; rail                                                           |
| 48  | Review flags on auto-placed widgets; "Looks good" per widget and for all                                                                                       | overlay marks; custom format head; Layout tab                                 |
|     | **Dashboard**                                                                                                                                                  |                                                                               |
| 49  | Name; project (archived ones shown)                                                                                                                            | Dashboard tab                                                                 |
| 50  | Theme (built-in and custom groups), "Edit themes" link                                                                                                         | Dashboard tab                                                                 |
| 51  | Accent override: picker, hex field, contrast hint (#1327)                                                                                                      | Dashboard tab (`ColorField`)                                                  |
| 52  | Logo; show header                                                                                                                                              | Dashboard tab                                                                 |
| 53  | Rotation: auto-advance (with "only the first slide shows"), default duration, transition fade/none                                                             | Dashboard tab                                                                 |
| 54  | Dashboard-level problems                                                                                                                                       | Dashboard tab `IssueList`                                                     |
| 55  | Shared filters: define (type, label), map to model dimensions or table fields per source, remove; orphaned mappings removable                                  | Filters tab                                                                   |
| 56  | Filter preview values in the filter bar, reset when the filters change                                                                                         | filter bar                                                                    |
|     | **Images**                                                                                                                                                     |                                                                               |
| 57  | Upload PNG/JPEG/WebP up to 1 MiB, by button and by drop                                                                                                        | Choose image flyout (`FileDrop`)                                              |
| 58  | Library with sizes; delete (refused while in use)                                                                                                              | Choose image flyout                                                           |
| 59  | "Use app icon" (#226); app icons the server stores join the library                                                                                            | Choose image flyout                                                           |
| 60  | An upload that lands after its target changed is dropped (#1022, #1035)                                                                                        | `image-field` logic kept, generation fixed                                    |
|     | **Formats (ADR 0017)**                                                                                                                                         |                                                                               |
| 61  | Format switcher: primary, others, Phone (scroll view); state per tab; "n to review"; warnings; screens marker                                                  | stage head                                                                    |
| 62  | All formats overview                                                                                                                                           | stage head toggle                                                             |
| 63  | Read-only device preview with device choice (TV, TV portrait, wide monitor, monitor, portrait monitor, tablet landscape and portrait, phone)                   | stage, `DeviceFrame`                                                          |
| 64  | Customize a format for a slide; Back to auto (asks today; one undo step)                                                                                       | preview head; custom format head; no question, Undo (call 31)                 |
| 65  | Custom format editing: move, resize, pages add/remove (remove only empty), move widget to page, hide in this format, hidden list with "Show"                   | stage; Layout tab                                                             |
| 66  | Readability warnings per format with "show" links                                                                                                              | preview; switcher tab marks                                                   |
| 67  | Screen markers from paired devices                                                                                                                             | switcher tab marks                                                            |
| 68  | Page stepping in previews and custom formats                                                                                                                   | stage head                                                                    |
|     | **Play and screens**                                                                                                                                           |                                                                               |
| 69  | Play the draft's rotation full screen; arrows step, Space pauses, Escape ends; "all slides hidden" state                                                       | Play                                                                          |
| 70  | Show on screens: tick screens, unsaved changes are not shown, moving a scoped screen clears its scope, "Connect a TV"                                          | `ShowOnScreensFlyout`                                                         |
|     | **Goals, measures, consent**                                                                                                                                   |                                                                               |
| 71  | New goal from a gauge (`dashboards:create`, a dialog in the Studio; the goal joins the list and binds the widget); "Edit goal", today a link to the Goals page | `GoalFlyout`; "Edit goal" opens it in place for `dashboards:update` (call 29) |
| 72  | Compare "Save as measure": check, preview, create, open the model, check again, start over, bound measure                                                      | compare fields (views rebuilt, flow kept)                                     |
| 73  | Rows: personal-field consent before a rows widget is made or changed                                                                                           | confirmation (logic kept)                                                     |
| 74  | Review: "Hide this review" (calls the API at once)                                                                                                             | review fields (now asks)                                                      |
| 75  | Discard, Load theirs and Save as a copy wait for pending checks, as Save does (#1022)                                                                          | disabled with the reason; `use-studio-save.ts`                                |
| 76  | The canvas shows live data (polled as on TV) with the shared filters' preview values and each slide's scope                                                    | stage (surface unchanged)                                                     |
| 77  | Selecting a slide starts its formats on their first page; the format view follows the selection                                                                | stage (`formatViewReducer` kept)                                              |

### Leave guard for every dirty state

The Studio is dirty, and leaving asks, while any of these holds:

- the draft differs from the saved version (`isDirty(state)`);
- a formula draft is not applied;
- an unfinished text is held (a partial currency code; a typed value a
  field does not take yet);
- a pending edit runs (`pending.count > 0`: a rows check, a source or
  version change waiting for its check, a type change waiting for its
  consent, an image upload, an app icon, a goal being created) (#1035);
- a save or a copy is in flight.

`useLeaveGuard(dirty, message, { history: true })`, so the browser's
Back asks too. The message (my call): while saving, "Your changes are
being saved. Leave anyway? The save finishes on its own."; while a
check or upload runs on a clean draft, "A check is still running. If
you leave now, its result is lost."; otherwise the guard's standard
text. The pending-edits store notifies its subscribers when work starts
as well as when it settles (today it notifies on settle only, so a
started check never reaches the indicator), and the state chip reads it.

### Language, widths, themes, keyboard, the package's rules

- Every string in English and German, from the `studio.*` catalogs;
  German says "du". Keys no view reads any more are deleted in the task
  that drops their last reader.
- Four widths are designed and snapped: phone 375, tablet 768, laptop
  1,280, wide 1,920; the breakpoints are the package's (`phone` 720,
  `compact` 900, `narrow` 1,020, `wide` 1,280), never a page's own.
- Light and dark admin themes; the canvas always in the dashboard's
  theme.
- Everything works by keyboard: every region is reachable, the canvas
  is editable without a pointer (ADR 0015 §9), every icon button has a
  name and a tooltip with its shortcut.
- `packages/ui/README.md`'s rules hold: one prop naming, native
  attributes through, disabled with a reason, focus return, inert
  behind layers, touch targets, motion tokens, no page CSS.

## Approaches

### How far the Studio is rethought

**A. Re-skin.** Same DOM shape and regions, package controls in place of
the old ones, dark mode through tokens. Cheapest; the journeys' structure
survives. It keeps the 288 px column with thousand-line forms in
`<details>`, the stacked banners, the inline slide delete beside a widget
delete that never asks, the joined type reasons, and the 900 px "stack
everything" below. The main usability problems are the layout, so a
re-skin leaves them.

**B. Re-layout on the package (chosen by the owner).** Keep the model:
rail, canvas, inspector, format switcher, one draft and an explicit
Save. Rebuild the frame as a package part that sizes its regions by the
four widths, rebuild every control from the package, organise the
inspector per widget (Data, Style, Layout), one banner slot, the dark
theme, a tablet and a phone design. The cost: every chrome file is
rewritten, 18 journey files move off class and id selectors first, and the
canvas check must move to a fixed-size page before the chrome may change
size.

**C. A new interaction model.** Floating panels, a canvas-first layout
with contextual toolbars, a command-driven editor. A product project of
its own, with risk to the sixteen widget editors that encode a lot of
domain behaviour (consent, pins, refusals, drafts), and nothing the owner
asked for.

### The inspector's form

**A. A docked pane on a three-region frame, a bottom drawer below
`narrow` (chosen, call 5).** The canvas stays in sight and live while a
field changes; the Data editors' two-pane frame already proves a docked
editor beside a live preview.

**B. The shared flyout pattern.** Consistent with create and edit
elsewhere, but it covers the canvas, and the Studio's fields change what
the canvas shows with every keystroke.

**C. `SplitPane` stage | inspector, the rail as a popover.** Reuses an
existing part, but hides the slides, which are the Studio's main
navigation, and `SplitPane` stacks its panes behind tabs below 1,020 px,
so a tablet could not see the canvas and a field at once.

### `tv.css` and the canvas baselines

**A. Move the canvas check to a fixed-size harness first, prove it
byte-identical, then let the chrome size the stage, and take the
overlay and the Studio's root entry out of `tv.css` under a stated
exception (chosen by the owner, decision 4).** Keeps "the wall never
changes" provable while freeing the layout.

**B. Keep the stage exactly 1,364 px wide at 1,920 px for ever.** Holds
the rail, the inspector and the padding to today's numbers: the layout
cannot be redesigned.

**C. Retake the three images once, reviewed.** Simple, but a retaken
image proves nothing about the surface: it is the one check of the
surfaces the redesign may not move.

## The editor frame

### `StageFrame` (new, in `packages/ui`) (my call)

A page-filling frame for an editor that works on a picture: a bar on
top, an optional banner under it, and three regions below: `rail` at the
start, `stage` in the middle, `inspector` at the end. It knows nothing of
dashboards: it lays out, sizes, scrolls, collapses and turns the
inspector into a sheet. Built on Base UI where focus or keys are
involved.

Props (`NativeAttributes` reach the root):

- `bar` (`ReactNode`): the editor's top bar, 56 px high, the frame's
  full width, a `role="toolbar"` is the caller's (the Studio passes a
  `Toolbar`).
- `banner` (`ReactNode`, optional): one `Banner`, between the bar and
  the regions, inset by the stage's padding, never stacked.
- `rail`, `stage`, `inspector` (`ReactNode`); `railLabel`,
  `stageLabel`, `inspectorLabel` (`string`): each region is a named
  landmark: the rail a `<nav>`, the stage a `<section>`, the inspector
  an `<aside>` (the shell owns the page's `<main>`).
- `railCollapsed`, `onRailCollapsedChange`, `inspectorCollapsed`,
  `onInspectorCollapsedChange` (controlled; the caller renders the
  toggle buttons in its bar).
- `inspectorWidth` + `onInspectorWidthChange` (px; the caller keeps it
  per browser in a cookie, as the split of the Data editors) and
  `inspectorWidthLimits` (`[304, 480]` in the Studio).
- `sheet` + `onSheetChange`: below `narrow`, the inspector sheet's
  detent: `"peek" | "half" | "full"`.
- `sheetTitle` (`ReactNode`): what the peeking sheet shows beside its
  handle (the selection's name).
- `labels`: `{ divider, sheetHandle, sheetExpand, sheetCollapse }`.
- `compactRail` (`boolean`, read by the caller's rail through a
  `data-compact` attribute and a hook, `useStageFrameLayout()`, which
  also says `"wide" | "narrow" | "sheet"` so the caller can render a
  shorter rail row or a popover instead of a palette).

Regions by width (decided by the owner, call 2; the package's
breakpoints, plus a new token `xwide` at 1,440 px in
`src/lib/breakpoints.ts` and the README's token table, my call, since
the package allows no page breakpoint of its own):

| Window            | Rail                                   | Stage                   | Inspector                                                                                                                      |
| ----------------- | -------------------------------------- | ----------------------- | ------------------------------------------------------------------------------------------------------------------------------ |
| from 1,440 px     | 208 px, collapsible to 0               | the rest, 24 px padding | docked, 352 px by default, resizable 304 to 480 px by a divider (pointer, arrow keys by 16 px, Home and End), collapsible to 0 |
| 1,020 to 1,439 px | compact 88 px, collapsible to 0        | the rest, 16 px padding | docked, 304 px, no divider, collapsible to 0                                                                                   |
| 720 to 1,019 px   | compact 88 px, not collapsible         | the rest, 16 px padding | a bottom sheet over the stage's lower part (below)                                                                             |
| below 720 px      | not used: the Studio shows review mode | –                       | –                                                                                                                              |

Worked widths with the shell's minimized menu: at 1,280 px the canvas
box is about 790 px wide (1,280 less the menu, 88, 304 and 32 of
padding); at 1,440 px about 764 px; at 1,920 px about 1,244 px.

The stage never gets narrower than 360 px: above 1,020 px, when the
window would make it so, the inspector shrinks to its minimum and then
the rail collapses to compact; the frame never scrolls sideways. Each
region scrolls on its own (`overflow: auto`, `overscroll-contain`); the
bar and the banner do not scroll. The frame fills its container like
`SplitPane` (a definite width and height); in the app it is the last
child of a `Page fill` inside the shell's content container.

The divider is the same component as `SplitPane`'s (shared from
`#lib/split-ratio` and a `PaneDivider` part both use): `role="separator"`,
`aria-valuenow` in px, named by `labels.divider`, `onInspectorWidthChange`
once per key, double click or finished drag, never per move.

The bottom sheet (720 to 1,019 px) is part of the frame, not a layer: it
is not modal, nothing behind it is inert, the stage above it stays
usable. Detents: `peek` 72 px (the handle, `sheetTitle`, and an expand
button), `half` 50 % of the frame's height, `full` the frame's height
less 112 px (the bar and the stage head stay in sight). The handle is a
button (`labels.sheetHandle`) that cycles peek → half → full → half on
Enter or Space and follows a vertical drag (pointer, with a 4 px
threshold, settling on the nearest detent); Escape inside the sheet
moves it to `peek` and the focus to the handle. The sheet animates
height with `duration-base ease-standard`, nothing with reduced motion.
At `half` the stage's height ends at the sheet's top edge, so a stage
that fits its content (the Studio's canvas) shrinks into the visible
part; at `full` the stage keeps the `half` size behind the sheet and is
`inert` (it cannot be seen whole).

Gallery: its own page, `/gallery/stage-frame` (as `/gallery/editor-frame`
and `/gallery/entry-frame`): long German labels in the bar, a rail of
twelve rows, a stage with a 16:9 box that fits, an inspector with a long
form and a pinned footer, a banner, both collapsed states, and below
1,020 px the sheet at each detent (its step in the visual spec opens
them). Which panel state each snapped width shows: phone 375 the
frame's one-column fallback (the Studio itself shows review mode
there), tablet 768 the compact rail and the sheet at `half`, laptop
1,280 the compact rail and the 304 px inspector, wide 1,920 the 208 px
rail and the 352 px inspector. The 1,440 px boundary is between two
snapped widths; a unit test of `StageFrame` covers 1,439 and 1,440. README: a section "Stage frame" and a line in "Page patterns"
("Stage editor", below).

Relation to the existing frames: `SplitPane` stays the two-pane part
(an editor and its preview, stacked behind tabs below 1,020 px); the
Data editors' `EditorFrame` stays on it. `StageFrame` is for an editor
whose picture is edited in place and must stay visible at every width
above a phone; it reuses `SplitPane`'s divider part and its cookie
helper, not its tabs.

### The Studio's page

`dash/studio/page.tsx` renders `<Page width="full" fill>` with the
`StudioEditor` client component as its only child; `StudioEditor` renders
the `StageFrame`. The page has no `PageHeader`: the Studio's bar is its
header, and its `h1` is the dashboard's name. No `.studio-page` element
exists after Task 8 for the rebuilt regions (see "Order of building" for
how the old regions keep it until each is rebuilt).

## The top bar

A `Toolbar` (`label`: "Studio") in the frame's `bar`, 56 px, on
`bg-surface` with a `border-line` bottom edge. From start to end:

1. **Rail toggle** (from 1,020 px): `IconButton` `panel-start`, label
   "Hide slides" / "Show slides", `aria-pressed` false while hidden.
2. **Back**: from 1,020 px a quiet text link "Dashboards" with a
   `chevron-left` icon to the Dashboards list; below, an `IconButton`
   with that label and a tooltip. (A link, so it is guarded by the leave
   guard like any link.)
3. **Name**: the dashboard's name as the page's one `h1` (`Truncate`,
   tooltip with the whole name when cut), `tabIndex` -1 so Discard can
   put the focus there. Not editable in place; rename is in the
   Dashboard tab (my call: one place to rename).
4. **State chip** (`StatusChip`, `aria-live="polite"`):
   - "Saved" (no tone) while clean;
   - "Unsaved changes" (warning dot) while dirty;
   - "Saving…" (a `Spinner` in the chip) while a save or copy runs;
   - "Checking…" (a `Spinner`) while a pending edit runs and nothing
     else is unsaved;
   - "Offline" (bad dot) while the browser reports no network; Save is
     then disabled with "You are offline. Your changes stay here until
     you save."
5. **Formats to check** (saved version only, as today): a ghost
   `Button` "2 formats to check" with a `warning` icon that selects the
   first such format in the switcher.
6. (flexible space)
7. **Live indicator** (with `devices:manage`): `StatusChip` with the
   `screen` icon: "Live on 2 screens" (ok dot) or "Not on any screen";
   its tooltip lists the screens' names. From 1,280 px only; below, the
   same line is the first item of the overflow menu (not interactive).
8. **Undo** and **Redo**: `IconButton`s `undo` and `redo`, tooltips
   "Undo" with `Kbd` ⌘Z / Ctrl Z and "Redo" with ⇧⌘Z / Ctrl Y (the
   platform's key, as the shell's tooltips show it), disabled with no
   reason while there is nothing to undo or redo, disabled with "Saving…"
   while saving.
9. **Play**: secondary `Button` with the `play` icon, "Play" (from
   1,020 px; below, in the overflow menu).
10. **Show on screens**: secondary `Button` with the `screen` icon,
    "Show on screens" or "Show on screens (2)" (from 1,020 px; below, in
    the overflow menu). Without `devices:manage`: disabled with "Your
    role cannot choose screens." (my call).
11. **Save**: primary `Button`, "Save", tooltip with `Kbd` ⌘S / Ctrl S.
    Disabled with a reason: "No changes to save." (clean), "Saving…",
    "Waiting for a check to finish." (pending), "You are offline. …".
    Never hidden.
12. **More**: `IconButton` `more` opening a `DropdownMenu`: Discard
    changes (`tone="danger"`, disabled with "No changes to discard."
    while clean); Keyboard shortcuts (opens a `Popover` listing them with
    `Kbd`); Open dashboard page; the store-template update item when one
    exists ("Review template update", a link); below 1,020 px also Play,
    Show on screens and the live line.
13. **Inspector toggle** (from 1,020 px): `IconButton` `panel-end`, "Hide
    inspector" / "Show inspector".

The format switcher, device choice and Scroll/Screen view are not in the
bar (my call): they belong to the stage, whose picture they change, and
they need the room the stage head gives them.

## One banner slot, notices, problems

### The banner slot

`StageFrame`'s `banner` holds one `Banner`. What competes for it, by
priority (my call); the slot shows the highest that applies, and a lower
one shows when the higher clears. Nothing is stacked and nothing is
lost: each lower item has a second home named here.

| Priority | When                                                                                       | Tone    | Title / text                                                                                                         | Actions                                                          | Second home                       |
| -------- | ------------------------------------------------------------------------------------------ | ------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | --------------------------------- |
| 1        | Save or copy answered 409 `version_conflict`                                               | error   | "Someone else saved this dashboard" / "Your changes are still here. Save them as a copy, or load the saved version." | "Save mine as a copy" (primary), "Load theirs" (asks when dirty) | –                                 |
| 2        | Save refused on the client (problems, unapplied formula, unfinished text) or by the server | error   | "Not saved" / "Fix these first:" and an `IssueList` of the problems (or the server's message)                        | –                                                                | the inspector's `IssueList`       |
| 3        | Save or copy failed for the network                                                        | error   | "Could not reach netrics" / "Nothing was saved. Your changes are still here."                                        | "Try again"                                                      | state chip "Offline" when offline |
| 4        | The published models or the bindable tables could not be listed                            | warning | "Some data could not be listed" / "Fields that choose a model or table may be empty."                                | "Try again" (retries both)                                       | the fields' own load errors       |
| 5        | A store-template update concerns this dashboard                                            | info    | as today's four notes                                                                                                | the note's link                                                  | the overflow menu item            |

The banner never takes the focus by itself except for priorities 1 to 3,
which appear in answer to Save: the banner then takes the focus (its
title, `tabIndex` -1), as `FormFailure` does. The personal-field
refusal is not a banner: it asks (the confirmation) and then says in a
notice "Confirmed. Save again." or, after a copy, "Confirmed. Choose Save
mine as a copy again." (#1035's fourth item).

### Notices

Results go to the app's notice API (the search pill's notifications; the
bottom bar below 720 px), never to the banner: "Saved.", "Saved as a
copy." (on the copy's page), "Changes discarded.", "Loaded the saved
version.", "Image uploaded.", "App icon added.", "Image deleted.",
"Screens updated.", "Widget deleted." with "Undo", "Slide deleted." with
"Undo", "Widget copied.", "Format 9:16 is now primary.", "Goal
created.". Moves, resizes and selection changes are not notices; they go
only to the live region, as today.

### Problems

One component, `StudioProblems` (`se/inspector/studio-problems.tsx`),
on the package's `IssueList`. Each problem is an item whose `target` is
the field it is about when there is one (the widget's binding field in
the Data tab, the slide's scope field), else the widget's button on the
canvas or the slide's row in the rail. `onReveal` selects the slide and
the widget, switches the inspector to the tab that holds the target, and
opens the sheet to `half` below 1,020 px; `IssueList` then moves the
focus. Used in the banner (priority 2, all problems), in the widget
inspector (that widget's), in the Dashboard tab (the dashboard's). The
two `Problems` components and `inspector-problems` go. A tab that holds
a problem shows `TabsTrigger`'s `problem` mark.

## The slides rail

The rail (`se/rail/slide-rail.tsx`) is a `<nav>` named "Slides".

**Head** (sticky at the rail's top): the title "Slides" with "5 · 3 min
20 s" as its description (count and total rotation time, as today's
words); an `IconButton` `plus` "Add slide" (disabled with "A dashboard
has at most 12 slides." when full). In the compact rail the head is the
add button only; the count is in the button's tooltip.

**List**: the slide rows, reordered by today's code (pointer drag with
its insertion target and Alt+Arrow, `insertionIndex` and
`reorderTarget` from `web/lib/studio-document.ts`), moved unchanged into
`se/rail/use-slide-reorder.ts` (my call 32: no new sortable part). A row
is one button that selects the slide (`aria-current="true"` on the
selected one) and holds:

- the package's `SlideThumbnail` (the app's `slideStubs()` for the
  slide in the primary format, the theme's colours), 16:9 box;
- "3" and the name ("Slide 3" when unnamed), one line, `Truncate`;
- a second line: "12 s" and, as `StatusChip`s, "Hidden", "Check" (a
  problem, warning tone), "2 cut off" (warning tone);
- a drag handle (`grip` icon) at the row's start, visible on hover and
  focus and always on touch, hidden from assistive technology as today
  (the keys below are the accessible way);
- a row menu (`IconButton` `more`, on hover and focus, always on touch):
  Duplicate, Move up, Move down, Delete (disabled with "A dashboard needs
  at least one slide." on the last one).

In the compact rail (88 px) a row is the thumbnail with the number over
its corner; the name, seconds and marks are the button's accessible name
and its tooltip; the marks become a dot on the thumbnail's corner (the
warning tone, with the words in the name). No handle and no menu in the
compact rail: reorder by Alt+Arrow and by drag of the whole row on
pointer, the menu by Shift+F10 and the context menu key; the Slide tab
has Move up and Move down.

Keys (ADR 0015 §9 kept): Up and Down move between rows; Enter selects;
Alt+Up and Alt+Down move the selected slide (announced "Slide 3 moved to
position 2 of 5", as today); Delete and Backspace delete it (no question:
the notice offers Undo; decided by the owner, call 7); Home and End to the first and last.
The keyboard hint line under the head goes; the keys are in the
shortcuts popover and in the list's `aria-describedby`.

**Add widget** at the rail's foot (my call 13): from 1,440 px, with the
wide rail, a
`Disclosure` "Add widget", open by default, holding a two-column grid of
16 tiles (type icon and name, 56 px high). A tile is a button: click
adds the widget at the first free spot; a pointer drag onto the canvas
places it with the outline and readout of today (blocked in the warning
colour, refused with "No room there" announced). A blocked type is a
disabled tile with its reason as `disabledReason` (tooltip, focusable):
each type says its own reason. In the compact rail and on tablets the
foot is a secondary `Button` `plus` "Add widget" that opens a `Popover`
with the same list as rows (icon, name, the reason under a blocked one);
choosing one adds it at the first free spot; no drag (my call). The
palette and the button are hidden while a custom format is edited, as
today (widgets are added in the primary format); in their place the
foot says "Widgets are added in the primary format." with a link-button
that switches to it.

## The stage

The stage (`se/stage/stage.tsx`) is a `<section>` named "Canvas", on
`bg-subtle`. It holds the stage head, the picture and the status line.

### Stage head

One row, about 56 px (the format tabs' two lines at the package's tab
padding; Task 11). Below 1,020 px it stays one row of 48 px: each tab
is one line (its glyph and name; the second line's words stay in its
name for a screen reader, Task 20), the tabs scroll behind their edge
fade and "All formats" shows as its icon; on the primary format the
clipboard group sits at the row's end there (the status line is not
shown on a tablet, below):

- **Format switcher**: the package's `Tabs` (with its edge fade on
  overflow), one `TabsTrigger` per target in `previewTargets()` order:
  the primary format first, the others, Phone last. Each trigger: the
  `RatioGlyph` (Phone: `scroll`), the format's name from the shared
  catalog (TV, Portrait, Ultra-wide, Classic, Tablet, Phone; my call
  12, #1220) and, from 1,020 px, a
  second, quieter line: "Primary", "Auto", "Custom", or for Phone
  "Scroll view" (below 1,020 px in the name only). `count` shows "n to review" as a figure with its words
  in the name; `problem` marks readability warnings ("needs
  attention"); a screens marker is a small `screen` icon with "2 screens
  use this format" in the name and tooltip. The tab panel is the
  picture below. Keys are the Tabs' (arrows, Home, End), as today's
  `tabKeyTarget`.
- **All formats**: a toggle `Button` (`aria-pressed`) with a grid icon
  at the end of the row, "All formats".
- On a preview target only: **Device** `Select` ("Shown on": the
  target's devices, e.g. TV, TV portrait for 9:16), and **Customize**
  (secondary, "Arrange 9:16 by hand" in its tooltip) and **Make
  primary** (ghost) when allowed (below).
- On a target with pages: a page stepper (`IconButton`s
  `chevron-left`/`chevron-right` around "Page 2 of 3").

The device `Select`, Customize, Make primary and the page stepper sit in
a second row under the tabs, which shows only when the shown format has
such controls (Task 12): beside six two-line tabs one row left room for
one tab at 1,280 px and for none at 768 px.

### The picture

One of four views, as today:

1. **Editor canvas** (the primary format, or a custom format: below). A
   quiet line above the canvas, left-aligned with it: "Slide 3 · Sales"
   and, as `StatusChip`s, "Check" and "2 cut off" (today's
   `CanvasHead`); not on a tablet (720 to 1,019 px), where the slide's
   name is the sheet's title and its marks are the rail row's (Task 20). Then the **canvas box**: the largest box of the
   format's aspect ratio that fits the stage's body less its padding,
   centred, never larger than the format's reference size (1,920 px wide
   for 16:9); it follows the stage's size live (a `ResizeObserver`, no
   transition). The fit is computed by `use-stage-fit.ts` and set on the
   canvas box, a wrapper outside `.editor-canvas`. The `.editor-canvas`
   element inside keeps today's inline sizing as it is: a 16:9 canvas has
   none and fills the box's width; any other format keeps `width: 100%;
max-width: calc(70vh × ratio); margin-inline: auto` (my call 15), so
   where that cap is smaller than the box it still applies, as today. The
   harness gives the wrapper today's box.
2. **Custom format editor**: the same canvas box on the format's grid,
   with its head (below).
3. **Device preview** (a non-primary format in auto, or Phone):
   `DeviceFrame` (new, in the package: the bezel, stand and label only)
   around today's read-only `.device-screen` > `.device-viewport` (with
   `--scroll` for Phone) and its `SlideCanvas` or `ScrollView`, with
   today's inline sizes and scale (`frameLayout()`, unchanged); the
   frame is fitted to the stage, the screen inside is not restyled (call
   28); readability warnings under it as an
   `IssueList` whose items select the widget in the primary format ("show"
   today).
4. **All formats**: a `CardGrid` (`minColumnWidth` small, 14 rem, so a
   tablet shows two columns; Task 12) of
   `MediaCard`-like tiles, each the target's `DeviceFrame` preview at
   card size with the target's name, its state and its marks; a card is
   one button that opens that target.

### The editing overlay

The overlay group (`role="group"`, named "Canvas", described by the
canvas help text, focusable with `tabIndex` -1) sits over
`.editor-canvas` in the canvas box, as a sibling (see the `tv.css`
exception). Its parts, in admin tokens, light and dark:

| Part                                               | Resting (in the `studio-canvas-*` images)                      | Restyled                                                                                                                                                                                                                                                                                                                 |
| -------------------------------------------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Grid lines on free cells                           | 1 px `--canvas-grid`, 4 px corner (today's values, kept)       | –                                                                                                                                                                                                                                                                                                                        |
| Canvas frame (`.editor-canvas`'s rule in `tv.css`) | 10 px corner, `--canvas-shadow` (unchanged, stays in `tv.css`) | –                                                                                                                                                                                                                                                                                                                        |
| Widget button                                      | transparent, no border                                         | hover: 1.5 px ring `ink` at 60 % with a 1 px `surface` halo at 60 % outside it (as built, Task 9: ink alone vanished on a dark dashboard); focus-visible and selected: two-tone ring (2 px `ink` inside 1 px `surface`), my call                                                                                         |
| Handles (8)                                        | not shown                                                      | 10 px squares, `surface` fill, 1.5 px `ink` border, `rounded-small`/2; 24 × 24 px hit area under `pointer: coarse`                                                                                                                                                                                                       |
| Grid cells while dragging                          | not shown                                                      | 1 px dashed `--canvas-grid-strong` (kept value: it sits on the slide)                                                                                                                                                                                                                                                    |
| Drop outline and readout                           | not shown                                                      | 2 px `ink` outline with a 1 px `surface` ring outside it, on `ink` at 15 %; readout a small `bg-ink text-on-ink` label; blocked: `warn` outline on `warn` at 15 % (the widget under it stays visible), readout `bg-warn text-on-ink` (`text-warn-ink` on `warn` fails contrast in both themes) (as built, Task 9)        |
| Problem                                            | not shown in the boards                                        | 1.5 px dashed `warn` ring                                                                                                                                                                                                                                                                                                |
| Cut-off label badge, review flag                   | not shown in the boards                                        | a `StatusChip`-like badge (warning; review in `info`), at the widget's bottom end; on the selected widget outside the box                                                                                                                                                                                                |
| Empty slide                                        | not shown in the boards                                        | an `EmptyState` over the canvas: "This slide is empty", "Add a widget from the list, or drag one here." and an "Add widget" button that opens the add popover; on a canvas lower than 280 px its short form (the title and the button on one line), chosen by a CSS container query on the canvas's own height (Task 20) |

Pointer: today's code (press, 4 px threshold, pointer capture, snap,
refuse overlap, the outline in the warning colour) is kept as it is. On
touch (tablets) the overlay sets `touch-action: none` and the same
pointer code moves and resizes (my call: yes).

Keys on a focused widget, unchanged: arrows move by a cell, Shift+Arrows
resize, Delete and Backspace delete (in a custom format: hide), Escape
deselects and puts the focus on the overlay group. Escape deselects only
while the focus is in the stage (the overlay group, a widget on it, or
the stage's own controls; my call 30): in the inspector, the rail, the
bar or a field it does what that control does, and in the tablet sheet
it moves the sheet to peek. It is a key handler on the stage region,
never on the document. Tab moves through the
widgets in reading order (row, then column). With the clipboard:
Ctrl/Cmd+C, V, D (primary format only). Every move is announced as
today. The Layout tab's number fields are the other keyboard way to
place a widget exactly.

### Status line

Under the canvas box, aligned with it, from 1,020 px: the theme's name
and an accent swatch ("Midnight · accent #3b82f6"), "Header on"/"Header
off"; at the end the clipboard group (on a tablet, 720 to 1,019 px, the
line is not shown: the clipboard group moves to the stage head's end,
the theme and the header are the Dashboard tab's; Task 20) (`IconButton`s `copy` "Copy widget", `paste`
"Paste widget", `duplicate` "Duplicate widget", each with its `Kbd` in
the tooltip, disabled with a reason: "Select a widget first.", "Nothing
copied yet.", "Widgets are added in the primary format.").

### Custom formats

While a custom format is edited (ADR 0017 §4), a head over the canvas
box: "9:16 arranged by hand for this slide" with a `RatioGlyph`; the
page tabs (`Tabs`, "Page 1 of 2", …) with "Add page" (`IconButton`
`plus`) and "Remove page 2" (`IconButton` `trash`, disabled with "Only
an empty page can be removed." while it holds widgets); "Back to auto"
(ghost; it asks today, but the reducer records it as one undo step, so
it no longer asks: it happens and the notice "9:16 is arranged
automatically again." offers Undo; decided by the owner, call 31); when
widgets are flagged for review, a line "3 widgets were placed for you.
Check them." with "Looks good for all" (ghost). The hidden widgets of
this format are a list under the canvas ("Hidden in 9:16"), each with
"Show in 9:16".

**Make primary** (preview head): asks ("Make 9:16 the primary format?",
today's text) and saves; when blocked, the button is disabled with the
blockers as its reason and an `IssueList` under the head names each
slide ("Slide 2 has widgets that do not fit") with "Move overflow to new
slides" (secondary) when that resolves it.

## The inspector

The inspector (`se/inspector/inspector.tsx`) is an `<aside>` named
"Inspector", built on `InspectorPanel` (new, in the package): a head, an
optional line of notes, a body that scrolls, and a footer pinned to the
bottom. It switches on the selection:

- a widget is selected: the widget inspector;
- nothing is selected: the slide inspector (tabs Slide, Filters,
  Dashboard; my call).

Below 1,020 px the same panel is the sheet's content; the sheet's
`sheetTitle` is the head's title.

### The widget inspector

**Head**: the type's icon (16 px), the type's name as the panel's title
(`h2`, "Bar chart"), and the position line as its description ("Column
5, row 2 · 4 × 3", "… · page 2 of 3 in 9:16"); actions: a row menu
(`IconButton` `more`): Copy, Duplicate, Hide in this format (custom
format only), Delete.

**Notes** (only when they apply): "Content changes apply in every
format." (custom format); the widget's `StudioProblems`.

**Title** (above the tabs, always in sight): `Field` "Title" (or "Title
(optional)" when a label is drawn without one), `Input` with the default
label as placeholder, `maxLength` as today; description "Shown as
**Downloads · Wurfel**"; the fit warning as the field's `error`-styled
warning line (`role="status"`), as today's `contrast-warn`.

**Tabs** (`Tabs`, full width, 40 px): **Data** (or **Content** for text,
clock, countdown and image; my call), **Style**, **Layout**. The chosen
tab is kept while another widget of the same family is selected and
reset to the first tab for another family. A tab holding a problem or
an unfinished text shows the `problem` mark. Per type, see "Widget
editors".

**Layout tab** (every type): "Position": `NumberField`s Column (1 to 12) and Row (1 to 8), side by side; "Size": Width and Height (from the
type's minimum to what fits), each change one `placeWidget` (refused
with the field's error "Another widget is there." when it would
overlap); in a custom format "Page" (`Select`) and "Hide in this
format" (`Switch`); "Looks good" (secondary) on a flagged widget; the
fit check as a line with its icon (`check`, `warning`, `info`) and
today's text.

**Footer** (pinned): "Done" (secondary; deselects; when the widget holds
an unfinished text it stays and the tab with it is shown, the field
focused) and "Delete widget" (ghost, `tone="danger"`; in a custom format
"Hide in 9:16").

**Type** (first field of the Data/Content tab): a `Combobox` "Type" of
the 16 types; a blocked type is a disabled option whose `description` is
its own reason ("Needs a published model"), so each reason sits under
its type. Choosing one runs today's `changeType` (sequence token, the
rows consent, the proposed mappings), unchanged.

### The slide inspector

**Head**: "Slide 3", description "3 of 5 · 12 s"; menu: Duplicate, Move
up, Move down, Delete (disabled on the last slide with its reason).

**Tabs**: **Slide**, **Filters**, **Dashboard** (the dashboard's tab
holds a `problem` mark when the dashboard has problems).

**Slide tab**:

- "Name" (`Input`, placeholder "Slide 3").
- "Duration" (`NumberField`, unit "s", 5 to 3,600, step 1, placeholder
  the dashboard's default "15", description "Empty: the dashboard's
  default").
- "Show on screens" (`Switch`, description "Off: the slide is skipped
  in the rotation.").
- "Background" (`ImageField`, "None" allowed) and, with an image, "Dim"
  (`Slider`, 0 to 80 %, step 5, its value as `valueText` "40 %").
- "Logo" (`ImageField` with the option "Dashboard's logo").
- "Scope" (an `InspectorSection`, only with shared filters): per shared
  filter a `Checkbox` "Limit Region" and under a ticked one the filter's
  value input (the screen flyout's per-filter parts, my call: a values
  filter is a `Combobox multiple` on `useFilterValues`, a range two
  `Input`s). Without shared filters: "Add a shared filter in the Filters
  tab to limit a slide." with a link-button to that tab.

**Filters tab**: the dashboard's shared filters, one `InspectorSection`
per filter titled with its label: "Type" (`Select`), "Label" (`Input`),
then per source of the dashboard's widgets the mapping ("Field in
Sales": `Select` of the model's dimensions or the table's fields, "Not
used" allowed), and "Remove filter" (ghost danger; no question, Undo).
An orphaned mapping (a source no widget uses any more) is listed with
"Remove". At the end "Add filter" (secondary). The logic of
`se/shared-filters.tsx` (pinned versions, the history of preparations)
is kept; #1016's "one history request per preparation and version" is
fixed where the view is rebuilt (it is a request in the view).

**Dashboard tab**:

- "Name" (`Input`, required: an empty name is an unfinished text).
- "Project" (`Select`: "No project", the projects, archived ones as
  "Old name (archived)"; the legacy `project-select.tsx` goes).
- Section "Look": "Theme" (`Select` with option groups "Built-in" and
  "Custom", a new `group` field of `SelectOption`), with a `TextLink`
  "Edit themes"; "Accent" (`ColorField`, "Theme's accent" when empty,
  the contrast hint as its description in the warning or error wording
  of #1327, a ghost `IconButton` `reset` "Use the theme's accent"); "Logo"
  (`ImageField`); "Show header" (`Switch`).
- Section "Rotation": "Advance automatically" (`Switch`, description
  "Off: screens show the first slide only."), "Default duration"
  (`NumberField`, s), "Transition" (`SegmentedControl` Fade / None).
- The dashboard's `StudioProblems` at the top of the tab when there are
  any.

### Inspector parts

- `InspectorPanel` (package): `title`, `description`, `icon`, `actions`
  (head), `notes`, `children` (body), `footer`. The body has a 20 px
  side padding, 16 px between fields, fields at the panel's full width
  (the readable column here is the panel itself).
- `InspectorSection` (package): a titled group inside the body,
  `title`, `description`, `actions`, `collapsible` + `defaultOpen` (a
  `Disclosure` underneath; collapsed state kept per section id in
  `sessionStorage` by the caller). Used for long groups (a rows widget's
  columns, a compare widget's two sides, a filter).
- No `<details>`, no `fieldset.legend` of the old CSS; `FieldGroup` for
  a radio or checkbox group.

## Widget editors

### Per type

Every field is a package field (`Field` with `Input`, `Textarea`,
`Select`, `Combobox`, `Switch`, `Checkbox`, `RadioGroup`,
`SegmentedControl`, `NumberField`, `Slider`, `ColorField`) or one of the
shared parts below. Lists that are long or searched (connections,
metrics, models, tables, time zones, goals, dimension values) are
`Combobox`es; short fixed lists are `Select`s; two to four exclusive
choices shown at once are `SegmentedControl`s. A list read in the
browser that fails is the control's `loadError` with "Try again" (a
`Combobox` that searches), or its field's error line with "Try again" at
the label row (a `Combobox` without search, or a list whose other options
must stay choosable).

| Type                        | Data / Content tab                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Style tab                                                                                                                                                                           |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| metric                      | Type; Source (`Combobox` of connections); Metric (`Combobox`); Aggregation (`Select`, when more than one); Period (`Select` of the periods; there is no "Dashboard's period": the model has none); App or site (`Combobox` with "All apps", when the metric has resources); Currency (`Select`: display, exact, converted, when an amount; while the conversions cannot be read, display and exact only, the load error in the field's line with "Try again"); Filters (one row per dimension filter, as the Goals flyout's: dimension `Select`, value `Combobox`, Remove `IconButton`; a secondary "Add filter" `Button`); Dashboard filters (a `FieldGroup` "Applies" of `Checkbox`es, the exclusions) | Show change (`Switch`); Sparkline (`Switch`)                                                                                                                                        |
| line                        | as metric                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Previous period (`Switch`); Axis labels (`Switch`)                                                                                                                                  |
| bar                         | as metric, plus Group by (`Select`) and Bars (`NumberField`, today's limits)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | – (the tab says "Nothing to style for this type.")                                                                                                                                  |
| table                       | as metric, plus Group by and Rows (`NumberField`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        | Change column (`Switch`); "Others" row (`Switch`)                                                                                                                                   |
| compare                     | Type; two `InspectorSection`s "Top" and "Bottom" (numerator, denominator), each with the metric fields; Show as (`SegmentedControl` Percent / Ratio); Ratio label (`Input`, in both formats: the canvas draws it in both); Dashboard filters; section "Save as measure" (the flow, below)                                                                                                                                                                                                                                                                                                                                                                                                                | Change (`Switch`)                                                                                                                                                                   |
| measure, model-bound        | Type; Source (`Combobox` of models and tables, each with its `ConnectorMark`, grouped "Models" and "Tables"); Version (`Select`: "Follow the latest", or a pinned version); Measures (`Combobox multiple`); Split by (a `FieldGroup` of `Checkbox`es for a value or a table, which group by several dimensions; a `RadioGroup` for a chart); Time grain (`Select`, beside each grouped date); Limit (`NumberField`); Filter (`ExpressionField`); Period filters; Filter mappings; Chart interaction (#490)                                                                                                                                                                                               | View (`SegmentedControl` Value / Line / Bars / Table, with icons); per view its options (as today); Number formats (`FormatField` per measure)                                      |
| measure, table-bound (#947) | as model-bound, the source a table with its pin and kind (manual / prepared), values (field and aggregation), mappings proposed on choosing a table (one undo step, #1016)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | as model-bound                                                                                                                                                                      |
| rows                        | Type; Source (model, prepared table or table, with `ConnectorMark`); Columns (one `InspectorSection` per column: Label `Input`, Format `FormatField`, and `IconButton`s Move up, Move down and Remove, as today's buttons; "Add column" `Combobox`); Sort by (`Select`) and Direction (`SegmentedControl` Ascending / Descending); Limit (`NumberField`); Filter (`ExpressionField`); the personal-field consent (asks)                                                                                                                                                                                                                                                                                  | – (a line: number formats are set per column on the Data tab, in each column's section)                                                                                             |
| items                       | Type; Model (`Combobox`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Layout (`SegmentedControl` Grid / Rotate); Count (`NumberField`); Seconds per item (`NumberField`, s, rotate only); Image fit (`SegmentedControl` Fit / Fill); Show time (`Switch`) |
| state                       | Type; Model (`Combobox`); Item (`Combobox`); Mapping (as today, per state a `Select`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Layout (`SegmentedControl` Single / List); Limit (`NumberField`, list only); Show changed (`Switch`)                                                                                |
| gauge                       | Type; Goal (`Combobox` of goals with progress as description; create option "New goal…" with `dashboards:create`, opens `GoalFlyout`); "Edit goal" (secondary, opens `GoalFlyout` on that goal in place of today's link to the Goals page; for `dashboards:update`, my call 29)                                                                                                                                                                                                                                                                                                                                                                                                                          | Show time left (`Switch`)                                                                                                                                                           |
| review                      | Type; Connection (`Select` of connections with reviews); App (`Combobox` with "All apps"); Lowest rating (`SegmentedControl` 1 to 5 stars); Only with text (`Switch`); "Hide this review" (ghost danger, asks: "Hide this review on every screen?", then calls the API)                                                                                                                                                                                                                                                                                                                                                                                                                                  | Show author (`Switch`); App icon (`Switch`)                                                                                                                                         |
| status                      | Type; Sources (`RadioGroup` "All sources" / "Chosen sources", and under the second a `FieldGroup` of `Checkbox`es, one per connection, at most today's number, the rest disabled once it is reached, the limit in words as the group's description)                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Show age (`Switch`)                                                                                                                                                                 |
| text                        | Type; Text (`Textarea`, 500 characters, the count as description, the preview under it as today's `TextPreview`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Size (`SegmentedControl` Body / Heading / Display); Align (`SegmentedControl` with `align-start/center/end` icons)                                                                  |
| clock                       | Type; Time zone (`Combobox`: "Viewer's time zone" first, then the IANA zones)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Hours (`SegmentedControl` 24 h / 12 h); Show date (`Switch`); Date style (`Select`, with a date); Show zone (`Switch`)                                                              |
| countdown                   | Type; Date (`Input type="date"`), Time (`Input type="time"`); Time zone (`Combobox`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Show target (`Switch`); Done text (`Input`)                                                                                                                                         |
| image                       | Type; Image (`ImageField`, with "Use app icon" in its flyout)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Fit (`SegmentedControl` Fit / Fill); Align (`SegmentedControl`, icons)                                                                                                              |

Which field sits in which tab is one pure table, `se/inspector/widget-tabs.ts`
(type → the field groups per tab), with a test that every field group of
today's `WidgetPanel` appears in exactly one tab for its type. A field
that belongs to "Data" for one type and "Style" for another is decided
there, not in a view.

### Shared parts adopted (call 8)

- **`ExpressionField`** (`web/components/data/fields/expression-field.tsx`)
  for every filter expression (measure, table measure, rows). Its
  unapplied text is the widget's formula draft, kept in the Studio's
  registry as today (`formulaDraftKey`). The legacy `ExpressionEditor`
  and the builders behind it go.
- **`FormatField`** (`web/components/data/fields/format-field.tsx`) for
  every number format (measure formats, rows columns). It reports a
  partial currency code through a new `onTextChange(text, value | null)`
  (the package's contract for a typed text that may not be a value yet),
  which the Studio keeps in its unfinished-text registry; the
  `data-format-editor` hook and `reportInvalidFormat` go.
- **`ConnectorMark`** (`web/components/data-area/connector-mark.tsx`)
  for a source's logo in the source pickers; `connector-icon.tsx` goes.
- **`ShowOnScreensFlyout`** (`web/components/build/show-on-screens-flyout.tsx`)
  for "Show on screens" (below); `assign-tvs.tsx` and `connectTvHref` go.
- **`GoalFlyout`** (`ws/goals/goal-flyout.tsx`) for New goal and Edit
  goal (below); `goal-fields.tsx`'s dialog and
  `web/components/goals/goal-form.tsx` go.
- **`SlideThumbnail`** and **`RatioGlyph`** (package) in the rail, the
  switcher, the overview; the Studio's own `SlideThumbnail` and
  `FormatGlyph` go.
- **`StudioProblems`** on `IssueList`, once.

### The rule for the logic inside the editors

The widget editors hold behaviour that took several reviews to get
right: the sequence tokens that drop a type change made moot by a newer
choice or another widget; the rows consent that runs before a rows
widget is made; the refusal handling that confirms personal fields and
retries; table pins and proposed mappings; the field types a server
answer records; formula drafts; compare "Save as measure" with its
checks; the image upload that is dropped when its target changed; the
pending-edits tracking that holds Save. The rule:

1. **Logic out first, unchanged.** Before a view is touched, its logic
   moves into hooks and pure functions beside it (`use-*.ts`), by a
   pure move: same code, same names inside, the view calling the hook.
   The hooks are listed under "Architecture".
2. **Tests pinned before the view changes.** Each hook gets unit tests
   of its race and refusal cases, written against the moved code and
   green before the view task starts (Task 3). The tests name the issue
   each case comes from (#1022, #948, #947, #508, #1035).
3. **The view is rebuilt on the hook.** A view task may change markup,
   components, layout and wording; it may not change a hook's
   behaviour. A behaviour change (the four items of #1035, #1016's undo
   step) is its own commit with its own failing test first.
4. **Journeys stay green throughout**, on roles and labels (Task 1).

## Layers

Every layer is a package layer (`Modal` through the app's
`useConfirmation`, `Flyout` through `GuardedFlyout`, `Popover`,
`DropdownMenu`), so the inert-outside rule, focus return and event
containment hold. No native `<dialog>` stays.

- **Show on screens**: `ShowOnScreensFlyout` with the Studio's dashboard
  (id and the saved name). New prop `notice?: string`: a quiet line
  under the flyout's description; the Studio passes "Screens show the
  saved version. Unsaved changes appear after you save." while dirty.
  Its behaviour (scoped screens lose their limit and say so first,
  "Connect a TV", partial failures) is the Build area's. `onSaved`
  re-reads the devices in the browser so the live indicator and the
  screens markers follow. Opened from the bar, not by URL (the Studio
  has no list it belongs to; my call).
- **Goal**: `GoalFlyout` with `goal="new"` or the bound goal. New prop
  `trackSave?: <T>(work: Promise<T>) => Promise<T>`: the Studio passes
  its `useTrackEdit()`, so a goal being created is a pending edit. On
  save the Studio adds the goal to its list and binds the widget, only
  while that widget still exists and is still a gauge (a liveness check
  separate from the creation, #1035's third item). Creating needs
  `dashboards:create`, as New goal does today. "Edit goal" opens the
  same flyout in place on the bound goal (my call 29); it replaces
  today's "Edit goal", which is a link to the Goals page, and it is
  offered to everyone who has that link today: the flyout gets
  `can.edit` from `dashboards:update`, the Goals page's rule, which every
  Studio user has. Delete is not offered from the Studio (`can.remove`
  false); deleting a goal stays on the Goals page.
- **Choose image**: a `GuardedFlyout` "Choose image" (my call) opened by
  an `ImageField`'s "Change": a `FileDrop` at the top ("Drop an image
  here or choose a file", PNG, JPEG or WebP, up to 1 MiB; the refusal as
  the drop's error), "App icons" (the resource icons, #226) as a row of
  tiles, then "Library" as a grid of selectable tiles (thumbnail, name,
  size; the current one selected); each library tile has a `trash`
  `IconButton` "Delete image" (asks: "Delete Logo.png from the library?";
  disabled with "Used on this dashboard." while in use). Choosing a tile
  sets it and closes the flyout. The upload's currentness check
  (`applyWhileCurrent`, `liveTargets`) is kept and gets a generation that
  advances on every change of target (#1035's first item: A → B → A no
  longer applies a discarded upload).
- **Questions** (`useConfirmation`): Discard ("Discard your changes?",
  "Everything since the last save is lost.", "Discard changes"), Load
  theirs over unsaved changes, Make primary, delete an image, hide a
  review, the rows personal-field consent (today's
  question), and the leave guard's.
- **Popovers**: the add-widget list (compact rail), the keyboard
  shortcuts, a filter's values in the filter bar.
- **Play** (below) is a full-screen layer of its own.

### Play

`se/play/play-mode.tsx`. The full-screen layer is a chrome element
(`role="dialog"`, `aria-modal`, named "Playing Sales"; my call) that
holds two siblings: an element with the class `play-mode` around the
untouched `SlidePlayer` (so the player renders in exactly the context it
has today: the `.play-mode` root, its dark colour scheme and font), and
the controls bar, outside `.play-mode`, so no `tv.css` rule reaches it.
`requestFullscreen` on the dialog element as today.

The controls: a floating bar at the bottom centre, `bg-surface` at
90 %, `shadow-layer`, `rounded-full`, 48 px: "Slide 2 of 5" (and
"· paused"; `aria-live="polite"`), `IconButton`s `chevron-left`
"Previous slide", `pause`/`play` "Pause"/"Resume", `chevron-right` "Next
slide" (disabled with "Only one slide is shown." when one), and a
`Button` "Exit" with `Kbd` Esc. It shows on open for 3 s, on any pointer
move and while it holds the focus, and fades out otherwise
(`duration-base`; with reduced motion it stays). Keys unchanged: arrows
step, Space pauses, Escape exits. "All slides are hidden" keeps its
surface text inside the player, with its `.play-empty` class. The
`.play-stage` element and its class stay around `SlidePlayer` inside
`.play-mode`, as today: they are part of the player (`position:
absolute; inset: 0`). Only `.play-controls` goes unread in `tv.css`
(stage 6).

## Small screens

### Tablet, 720 to 1,019 px: the full editor

- The frame's bar as above, with Play, Show on screens and the live line
  in the overflow menu; Undo, Redo and Save stay.
- The compact rail (88 px): thumbnails with numbers, the add button at
  its foot (popover, no drag).
- The stage: the format tabs are one line (the name and glyph; the state
  only in the name: a tablet's stage has no height to spare, and the
  state shows where it matters, on the custom format's own head and in
  "All formats"), and the stage head is one 48 px row with the clipboard
  group at its end. The canvas has no line above it and no status line
  below it (the slide's name is the sheet's title, its "Check" and "cut
  off" marks are the rail row's dot and name, the theme and the header
  the Dashboard tab's), so it fits above the sheet at its full width.
- The inspector is the bottom sheet. Selecting a widget on the canvas
  moves a peeking sheet to `half`; it never moves a sheet the person
  put at `full` down, and never opens one they collapsed to `peek`
  within the last selection (a person who collapses it means it).
  Deselecting (Escape, a press on the canvas's empty area) leaves the
  sheet where it is and shows the slide inspector in it.
- Worked example at 768 × 1,024 (measured, Task 20): the frame below
  the shell's 74 px top bar is 950 px high and 700 px wide beside the
  shell's minimized menu; at `half` the sheet takes 475 px (half the
  frame), so the stage is 612 × 419 px (below the Studio's 56 px bar,
  beside the 88 px rail); less its padding (32 px), the stage head (48
  px) and the gap under it (8 px), a 16:9 canvas of 580 × 326 px is
  whole and live above the sheet. (Before Task 20 the line above the
  canvas, the status line and the head's second line took 79 px of
  that height: 448 × 252 px.) Turned to 1,024 × 768 the inspector is
  docked (304 px) and the canvas 532 × 299 px.
- Touch: move and resize on the canvas by touch (pointer events,
  `touch-action: none` on the overlay, 24 px hit areas on the handles);
  the rail reorders by touch on each row's grip strip above its
  thumbnail (a touch elsewhere on a row scrolls the rail, so no row as
  a whole sets `touch-action: none`), and each row's menu shows at the
  strip's end on a coarse pointer; the add palette is click to add only
  (my call).
- Keyboard and a pointer work as on the desktop (an iPad with a
  keyboard).

### Phone, below 720 px: review mode

The same route renders `se/phone/review-mode.tsx` instead of the frame
below the `phone` breakpoint and also for a window lower than 540 px (my
call). Which of the two shows is CSS, the package's `review:` variant
(`not all and (min-width: 720px) and (min-height: 540px)`; its window
is `EDITING_QUERY` in `src/lib/breakpoints.ts`), so the first paint is
right: the server and the hydrating client render both, and from then on
the client keeps only the one shown (decided once per Studio, read with
`useReviewMode()`; it also decides behaviour: no widget clipboard in
review mode, problem links to the slide rows). The width rule is
immediate; the height rule waits while a text field has the focus (an
on-screen keyboard or a window made short while someone types keeps the
editor) and applies once the focus leaves it: in a wide but low window
review mode comes when the focus leaves a typing field, also when it
moves on to another control of the editor. A guarded layer opened from
the tree shown that holds typed work (a dirty flyout, such as a goal
being written) holds the switch, either way, until it is clean or
closed, so it is never unmounted without its discard question; when it
turns clean while a field that takes typing still has the focus (its
text cleared to retype it), the switch waits until the focus leaves that
field, so nothing unmounts under the person's fingers. The draft, the history and
the unfinished-text registry live above both, so crossing the line
mid-edit loses nothing, and the focus does not vanish: it goes to the
same field in the new tree when there is one (by its id, as a slide's
duration), else to the new tree's heading. The loading skeleton has the
review mode's shape by the same variant.

What is on the screen, in one column:

1. **Bar** (sticky, 56 px): Back `IconButton` "Dashboards"; the name
   (`h1`, `Truncate`); the state chip (its icon only, words in the
   name); Save (primary, small) when dirty; More (`DropdownMenu`): Play,
   Show on screens, Undo, Redo, Discard changes, Open dashboard page.
2. **Note** (a quiet line with the `info` icon, not a Banner, not
   dismissible): "To arrange widgets, open the Studio on a larger
   screen. Here you can preview, rename and set up slides." The banner
   slot (priorities 1 to 5) sits under it when needed.
3. **Filter bar**: the rebuilt bar in its phone form (one "Filters"
   button, below); in a window that is wide but lower than 540 px it
   keeps its row of buttons (its form follows the width only).
4. **Format**: `Select` "Format" (TV, Portrait, …, Phone; Phone is the
   scroll view), and a page stepper when the format pages the slide.
5. **Preview**: the selected slide in the chosen format, read-only,
   fitted to the width (the `DeviceFrame` without bezel at this size,
   `frame="none"`), or the `ScrollView`.
6. **Slides**: a list of rows (thumbnail, number, name, seconds, marks);
   tapping a row selects the slide for the preview; its trailing
   `IconButton` `pencil` "Edit slide 3" opens the slide sheet.

The slide sheet (a `GuardedFlyout`, a bottom sheet on phones): "Slide
3", the Slide tab's fields (name, duration, show on screens, background
and dim, logo, scope), then a section "Widget titles": per widget its
type icon and name and a `Field` with its title `Input` (placeholder the
default label, the fit warning under it). "Done" closes it; the changes
are in the draft (not saved until Save, as on the desktop), so the
flyout is not dirty on its own: the Studio's leave guard covers them.
"Edit slide 3" also selects the slide, so the preview shows it. Without
shared filters the Scope says "Shared filters are set up on a larger
screen."

Save's refusal in review mode: a problem or a held text whose field the
slide sheet has leads to the slide's row. A text held in a field review
mode does not have (a widget's data, format or layout field, a filter
formula, the Dashboard tab) says what and where it is and that it can be
finished on a larger screen ("Column of “Sales” is not finished. You can
finish it on a larger screen."; "The filter formula of “Sales” is not
applied. …"; "Name in the dashboard's settings is not finished. …"),
with a button "Discard this text", which drops only that text (the field
returns to its stored value; announced, not in the history, so not
undone by Undo), so Save is never blocked on a phone without a way out.

Not on a phone (each says why where a person would look for it): adding,
removing, duplicating and reordering slides; adding, moving, resizing,
deleting widgets and every widget field but the title; custom formats;
the Filters and Dashboard tabs. The note says it once; the slide list
has no add button and no menu.

Entry points: every link to the Studio (the dashboard page's "Open in
Studio", the Dashboards list's card menu, the palette's "Open Studio",
New dashboard's and a template install's last step) keeps its URL; on a
phone that URL opens review mode. Nothing redirects.

## States

- **Loading** (`dash/studio/loading.tsx`): the frame's skeleton, not the
  tile grid: the bar with a `Skeleton` name and the buttons' shapes
  disabled, a rail of three thumbnail skeletons, a 16:9 `Skeleton` in
  the stage, an inspector with a title and four field skeletons; below
  720 px the review mode's shape. `aria-busy` on the region, "Loading
  the Studio" as its name.
- **The page's reads** (my call). Essential, because the canvas draws
  from them or the editor cannot start: the workspaces (membership and
  role), the dashboard, the workspace (time zone, display currency),
  the themes (a custom theme's tokens), the metrics, the connections, the
  images (the canvas draws images and measures logos). Any of these
  failing is the error state. Degradable, read with `.catch(() => null)`
  each, the control that needs it showing its load error with "Try
  again" (which reads it again in the browser): projects (the Project
  `Select` shows only the current project and the error), devices (no live indicator and no screens markers; "Show on screens"
  still opens and reads its own), currency conversion (the Currency
  `Select` offers "display" and "exact" only, with the error), goals (the
  Goal `Combobox`'s load error), template installs (no update note),
  connectors (no logos, as today). No banner for a degraded list. The
  dashboards list is no longer read (Task 19): the Show on screens
  flyout reads the names it shows itself.
- **Error** (`dash/studio/error.tsx`, #1396): `PageState kind="error"`
  inside the shell's content: "The Studio could not be opened", "Try
  again" (Next's `retry`, the focus to the title after a failed retry as
  the README says), secondary "Back to the dashboard" (or "Back to
  dashboards" when the dashboard itself could not be read).
- **Unknown dashboard** (the Studio's half of #1390):
  `dash/studio/layout.tsx` reads the membership and the dashboard and
  calls `notFound()` before `studio/loading.tsx` streams, so the answer
  is 404. The read is done once per request: a new server module
  `dash/studio/load.ts` wraps the workspaces and dashboard reads
  (`listWorkspaces`, `getDashboard`, plain fetches today) in React's
  `cache()`, and both the layout and the page call it, so the page's
  first wave reuses the layout's answers instead of reading again. The
  Studio's not-found is `PageState kind="not-found"`: "This dashboard
  does not exist", "It may have been deleted.", "Back to dashboards".
  TV mode is not changed (call 27): a layout read in `tv/` would delay
  or remove its loading state on a wall, and `notFound()` from the
  page's own read still comes after the loading state has streamed,
  which is the cause of the 200. No clean way was found, so TV's half of
  #1390 stays open (stage 6 or later).
- **Conflict**: banner priority 1. Nothing is polled.
- **Read-only roles**: a viewer never reaches the Studio (the redirect
  stays). Inside, rights narrow what is offered: without
  `devices:manage` Show on screens is disabled with its reason; without
  `dashboards:create` the Goal `Combobox` has no create option ("Edit
  goal" needs `dashboards:update`, which every Studio user has); without
  `data:publish` "Save as measure" is disabled with "Your role cannot
  publish measures.". An archived original stays a redirect to its
  read-only path.
- **Empty dashboard**: a dashboard always has a slide (the last cannot
  be deleted); a new one is one empty slide: the rail shows it, the
  canvas the empty-slide state with "Add widget", the inspector the
  slide inspector.
- **Empty slide**: the overlay's `EmptyState` (above); the slide's row
  says "Empty" as its second line.
- **Offline or unreachable**: the state chip "Offline" (from the
  browser's `online` and `offline` events), Save disabled with its
  reason; a save that fails for the network is banner priority 3 with
  "Try again"; the canvas's widgets keep their own offline marks
  (surface, unchanged); nothing is lost while the tab stays open, and
  the leave guard asks.

## Consistency rules

Written into `packages/ui/README.md` ("Stage editor") where they are
general, and held by the Studio:

- **Removal.** An edit to the draft never asks: deleting a widget, a
  slide, a filter, a column, a page, hiding in a format, Back to auto
  (the reducer records it as one undo step; decided by the owner, call 31). It happens at
  once, the focus moves to the next sensible place (the next row, the
  canvas group), and a notice says what went with "Undo", which undoes
  exactly that step while it is the last one (the notice's action is
  disabled after another edit). What leaves the draft and cannot be
  undone asks through `useConfirmation`, its title naming the thing and
  the change, its button repeating the verb: Discard, Load theirs over
  unsaved changes, Make primary (it saves), delete an image (the library is the server's),
  hide a review (the server's). The inline "Delete slide n? Delete /
  Cancel" goes.
- **Questions** only through `useConfirmation`; destructive ones with
  `tone="danger"`.
- **Shortcuts (#848).** One hook, `se/session/use-studio-shortcuts.ts`,
  registers the Studio's modifier shortcuts (Save, Undo, Redo, Copy,
  Paste, Duplicate) on the document, as today's two window listeners
  do, and does nothing while a layer is open (the package's layer stack
  says so; a new `isAnyLayerOpen()` in `#lib/layer-stack` if it does not
  exist), while the focus is in a text field (for Undo, Redo and the
  clipboard; Save works from a field, as today) and while Play runs. The
  window listeners of `studio-editor.tsx` and `canvas-extras.tsx` go.
  Keys without a modifier stay on the elements that own them, as today:
  arrows, Delete and Escape on the stage region (Escape deselects only
  there; my call 30), Alt+Arrow and Delete on the rail's rows, Escape in
  the tablet sheet (to peek). No key without a modifier is handled on
  the document, so none fires behind a layer. The list, shown in the
  shortcuts popover: Save ⌘S; Undo ⌘Z; Redo ⇧⌘Z, Ctrl Y; Copy, Paste,
  Duplicate widget ⌘C, ⌘V, ⌘D; Move ←↑→↓; Resize ⇧←↑→↓; Delete ⌫;
  Deselect Esc (on the canvas); Move slide ⌥↑↓. The shell's Cmd/Ctrl+B
  does nothing in the Studio (the menu is forced minimized), and a
  journey proves it.
- **Tooltips**: the package's `Tooltip` on every `IconButton` and on
  every control whose label is cut; no `title` attribute anywhere in
  `se/`.
- **Icons**: the package's `Icon` set only; new names are added to it
  (see the components table). No Unicode glyph as an icon (↶ ↷ ▶ ← → ⚠
  ✓ ℹ go).
- **Selects**: `Select` for a short fixed list, `Combobox` for a long or
  searched one, `SegmentedControl` for two to four choices shown at
  once; never a native `<select>`.
- **Dialogs**: never a native `<dialog>`; a form in a layer is a
  `GuardedFlyout` with the lifecycle of `web/components/form-flyout.tsx`.
- **Disabled controls** say why (`disabledReason`), except Undo and
  Redo with nothing to undo (an empty history needs no explanation).
- **Copy**: sentences, no exclamation marks, the product's name
  lowercase, German "du" ("Deine Änderungen sind noch da."). New strings
  go into `messages/studio`. The format names have one source,
  `dashboards.formatNames` in `messages/dashboards` (today New
  dashboard's; it gains `scroll`), which New dashboard and the Studio
  both read; `studio.formats.names` in `messages/studio` is deleted
  (my call 12). The preview's device names (`studio.formats.device`:
  "Portrait TV", "Tablet", …) name devices, not formats, and stay.

## The dashboard page's chrome

### The filter bar (#1302)

`DashboardFilters` (in `web/components/studio/shared-filters.tsx`, drawn
by `tv.css`) is used only by the dashboard page and the Studio; no TV or
kiosk renders it. It is rebuilt as chrome: `web/components/filters/`
(`dashboard-filter-bar.tsx`, `filter-value-input.tsx`), on the package,
and both pages use the new one; the old component and
`DashboardFilterInput` go from `components/studio/shared-filters.tsx`
(with their cases in `shared-filters.test.tsx`, and
`lib/viewer-zone-dates.test.tsx`, which renders `DashboardFilters`,
moves to the new bar). The helpers `hasValueLabels` and
`filterValueText` stay where they are: the new parts import them from
`web/lib/filter-values.ts`, as `components/build/use-filter-values.ts`
does; the copies in `components/studio/shared-filters.tsx` stay with
that file (removing the duplicate is stage 6's). `.dashboard-filter*` in
`tv.css` stays, unread (stage 6).

- From 720 px: a `Toolbar` ("Filters") flush with the page's content
  edge (no inset): per filter a secondary `Button` with the filter's
  label and its value ("Region: All", "Region: 3 values", cut with
  `Truncate`), opening a `Popover` with the `FilterValueInput` (a
  `Combobox multiple` on `useFilterValues` for values, two `Input`s for
  a range) and "Done"; at the end a ghost "Reset filters" while a value
  is set. One row; more filters than fit scroll sideways with the Tabs'
  edge fade.
- Below 720 px: one secondary `Button` "Filters" with the count of set
  filters, opening a `Flyout` (bottom sheet) with every filter as a
  `Field`, "Reset filters" and "Done" (my call).
- Admin tokens, light and dark, so the dark contrast of #1302 is
  solved; axe no longer excludes `[data-testid="dashboard-filters"]` in
  `build.visual.spec.ts`.
- The values are preview values (they change what the canvas and the
  dashboard page show, not what is saved), as today.

### The slide tabs

`dash/slide-viewer.tsx`'s bar (`.slide-tabs`, `.slide-tab`,
`.slide-viewer-bar`, `.slide-fullscreen`, `.slide-frame`,
`.studio-slide-enter` in `globals.css`) is rebuilt: the package's
`Tabs` (one `TabsTrigger` per slide and page, "(hidden)" in the
quieter second line for a hidden slide), a ghost `Button` with
`fullscreen`/`fullscreen-exit` icons "Full screen" / "Exit full screen"
(`aria-pressed`), and the frame around `SlideCanvas` a `div` with
`rounded-card border border-line overflow-hidden` and the screen's
aspect ratio (full screen: no corner, no border). The slide's fade uses
a new `animate-fade-in` (`duration-slow`, nothing with reduced motion)
on the frame's child wrapper, not on `SlideCanvas`'s own root (the
canvas's markup stays as it is; the class moves to a wrapper). "This
slide has no widgets" is a quiet line. The dashboard page's Scroll view
/ Screen view switch takes `SegmentedControl width="full"` on phones
(#1303).

### ThemePreview

Left as it is (call 7, #1256 stays open): a surface type-scale question.

## New and extended components (`packages/ui`)

Each with unit tests, `NativeAttributes` (`native-attributes.test.tsx`),
the prop naming of the README (`prop-naming.test.ts`), a gallery
section with long English and German text in both themes, axe. New
sections are snapped at phone, tablet and laptop (`WITHOUT_WIDE`).

| Component                     | Props                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Gallery                                                                                         | Why nothing existing fits                                                                                                                                  |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `StageFrame`                  | As in "The editor frame"; `useStageFrameLayout()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | Its own page `/gallery/stage-frame`                                                             | `SplitPane` has two panes and stacks them behind tabs below 1,020 px; the Studio needs three regions and the picture in sight at every width above a phone |
| `PaneDivider` (internal)      | The divider of `SplitPane`, shared                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | through `split-pane` and `stage-frame`                                                          | one divider, one behaviour                                                                                                                                 |
| `InspectorPanel`              | `title`, `description`, `icon`, `actions`, `notes`, `children`, `footer`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              | section `inspector`: a short and a long panel, with tabs, with a footer, 304 px and 480 px wide | a narrow column with a pinned footer and a head is not a `Card` or a `Section`                                                                             |
| `InspectorSection`            | `title`, `description`, `actions`, `collapsible`, `open` + `onOpenChange` or `defaultOpen`                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | section `inspector`                                                                             | `Section` is a page section; `Disclosure` has no head actions                                                                                              |
| `NumberField`                 | `Input`'s props for a number, `min`, `max`, `step`, `unit` (a suffix inside the field: "s", "%"), `value: number \| null` + `onValueChange`, `onTextChange` for an unfinished text; stepper buttons (`IconButton`s inside, `labels.increment`/`decrement`), ArrowUp/Down by `step`, PageUp/Down by 10 × `step`                                                                                                                                                                                                                                                        | section `inspector-controls`: empty, with unit, at the limits, invalid, disabled                | `Input type="number"` has no unit, no labelled steppers, and loses unfinished text                                                                         |
| `Slider`                      | Base UI Slider; `label`, `value` + `onValueChange`, `min`, `max`, `step`, `valueText`, `disabled`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | section `inspector-controls`                                                                    | none in the package                                                                                                                                        |
| `SegmentedControl` (extended) | `width="full"` below the phone breakpoint (#1303); options may carry an `icon` with the label hidden (`labelHidden` per option, the label as the tooltip)                                                                                                                                                                                                                                                                                                                                                                                                             | section `inspector-controls`                                                                    | the align and view choices are icon segments                                                                                                               |
| `Select` (extended)           | `SelectOption.group?: string`: consecutive options with the same group under a group label                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | the form section's example gains a grouped select (retaken)                                     | built-in and custom themes                                                                                                                                 |
| `FileDrop`                    | `label`, `description`, `accept`, `maxBytes`, `onFiles`, `error`, `disabled`, `buttonLabel`; a drop zone that is also a button opening the file chooser; refuses a type or size with `error`                                                                                                                                                                                                                                                                                                                                                                          | section `editor-parts`: idle, dragging over, refused, disabled                                  | none in the package                                                                                                                                        |
| `DeviceFrame`                 | `kind`: `tv`, `monitor`, `tablet`, `phone`; `orientation`; `frame`: `"bezel"` (default) or `"none"`; `label`; `children` (the screen, passed in as it is: the app's `.device-screen` element); only the bezel and stand, drawn in tokens, light and dark                                                                                                                                                                                                                                                                                                              | section `editor-parts`: each kind and orientation with a placeholder screen                     | today's bezels are `globals.css` rules of the old look; they are chrome and must follow the theme. The screen's own rules are not the frame's (call 28)    |
| `Icon` (extended)             | New names: `undo`, `redo`, `play`, `pause`, `grip`, `paste`, `duplicate`, `reset`, `grid`, `upload`, `image`, `panel-start`, `panel-end`, `fullscreen`, `fullscreen-exit`, `arrow-up`, `arrow-down`, `align-start`, `align-center`, `align-end`, `filter`, and one per widget type (`widget-metric`, `widget-line`, `widget-bar`, `widget-image`, `widget-text`, `widget-clock`, `widget-table`, `widget-status`, `widget-compare`, `widget-countdown`, `widget-gauge`, `widget-review`, `widget-measure`, `widget-items`, `widget-state`, `widget-rows`), all Lucide | the icons section (retaken)                                                                     | the chrome's glyphs go                                                                                                                                     |
| `Tooltip`, `Kbd`              | unchanged; the Studio's tooltips show `Kbd`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | –                                                                                               | –                                                                                                                                                          |
| `tokens.css`                  | `--canvas-grid`, `--canvas-grid-strong` (today's values, both themes; the overlay's resting grid lines); `animate-fade-in`                                                                                                                                                                                                                                                                                                                                                                                                                                            | tokens section (retaken)                                                                        | the overlay's resting values and the slide fade                                                                                                            |

Not added, on purpose: a "property row" (a `Field` at the panel's width
is the pattern), a colour swatch list (the `ColorField` exists), a zoom
control, an undo-redo pair component (two `IconButton`s), a save-state
component (`StatusChip`), a canvas or overlay component (app: it knows
the grid), an image library (app: `ImageField` composes `FileDrop` and
tiles), a sortable list (nothing reorders that does not today, and the
slide rail keeps its own code; call 32).

## Architecture

### Target module layout of `components/studio-editor`

The oversized files split by responsibility. Every file under 400 lines;
a view file holds markup and calls hooks; a hook file holds state and
effects; pure functions stay in `web/lib/studio-*.ts`.

```
se/
  studio-editor.tsx          the providers and the StageFrame; no state of its own (≈200 lines)
  context/
    studio-context.tsx       StudioContext: ids, rights, dispatch, the catalogs (below)
    use-studio-catalogs.ts   models, tables, metrics (pickable), connections, images, goals,
                             devices, currency, projects, themes, product apps; their load
                             errors and retries
    use-canvas-environment.ts  theme tokens, StudioEnv, draft layouts, readability per format
                             (today's 90-line useMemo, as a hook), preview context
  session/
    use-studio-save.ts       save, save as copy, reload, discard, conflict, the personal-field
                             refusal, freeze; the banner state
    use-unsaved-work.ts      dirty (draft, formula drafts, unfinished texts, pending edits,
                             saving) and the leave guard with its messages
    unfinished-texts.ts      the registry (formula drafts and partial values, per widget and
                             field), with the IssueList items it yields
    use-studio-shortcuts.ts  every key of the Studio, one listener, layer- and field-aware
    studio-banner.tsx        the one banner, by priority
  bar/
    studio-bar.tsx           the top bar
    live-indicator.tsx       (from studio-status.tsx)
    format-attention.tsx     (kept, rebuilt)
  rail/
    slide-rail.tsx           head, rows
    use-slide-reorder.ts     today's pointer and Alt+Arrow reorder (moved unchanged)
    slide-row.tsx            full and compact row, row menu
    add-widget.tsx           palette tiles and popover list
    use-add-widget-drag.ts   the drag-to-place logic (from add-widget-menu.tsx)
  stage/
    stage.tsx                head, picture, status line
    format-tabs.tsx          (from format-switcher.tsx; FormatGlyph goes)
    use-stage-fit.ts         the canvas box
    editor-canvas.tsx        canvas box: .editor-canvas + overlay (pointer logic kept)
    editor-overlay.tsx       the overlay's parts in tokens
    canvas-keys.ts           canvasKeyAction, clipboardKey (pure, from editor-canvas and
                             canvas-extras)
    use-widget-clipboard.ts  (from canvas-extras.tsx)
    use-unreadable-labels.ts (from canvas-extras.tsx)
    custom-format.tsx        head, pages, hidden list, review line
    make-primary.tsx         button, blockers, move overflow
    format-preview.tsx       device preview, pages, warnings
    format-overview.tsx      all formats
    status-line.tsx          (from studio-status.tsx)
  inspector/
    inspector.tsx            switches on the selection
    widget-inspector.tsx     head, title, tabs, footer
    widget-tabs.ts           type -> field groups per tab (pure, tested)
    type-field.tsx           the Type Combobox
    use-type-change.ts       sequence token, rows consent, proposed mappings (from TypeField)
    layout-tab.tsx           position, size, page, hide, looks good, fit check
    studio-problems.tsx      the one problems list
    slide-inspector.tsx      head and tabs
    slide-tab.tsx            (from slide-settings.tsx)
    filters-tab.tsx          (from se/shared-filters.tsx)
    dashboard-tab.tsx        (from inspector.tsx)
    image-field.tsx          the field and the Choose image flyout
    use-image-upload.ts      upload, currentness with a generation, delete, app icons
                             (from image-picker.tsx)
    fields/
      metric-fields.tsx      metric, line, bar, table (from DataFields)
      use-metric-choices.ts  (moved, unchanged; GoalFlyout imports it from here)
      compare-fields.tsx     (from CompareFields)
      compare-measure.tsx    the Save as measure views (from compare-measure-fields.tsx)
      use-compare-measure.ts the flow's state (from compare-measure-fields.tsx's containers)
      measure-fields.tsx     model-bound (split: source, query, view)
      table-measure-fields.tsx  table-bound (split into table-source.tsx, table-values.tsx,
                             table-mappings.tsx)
      use-table-pick.ts      choosing a table, pins, proposed mappings, field types
      rows-fields.tsx        (split into rows-source.tsx, rows-columns.tsx)
      use-rows-consent.ts    useRowsWidgetConsent and the column checks (moved, unchanged)
      items-fields.tsx, state-fields.tsx, gauge-fields.tsx, review-fields.tsx,
      status-fields.tsx, text-fields.tsx, clock-fields.tsx, countdown-fields.tsx,
      image-widget-fields.tsx, filter-exclusions.tsx, measure-formats.tsx
  play/
    play-mode.tsx            the layer, the player's wrapper, the controls
  phone/
    review-mode.tsx          the phone's page
    slide-sheet.tsx          the slide flyout with widget titles
  studio-types.ts            StudioCurrency and the other types other modules import
```

Deleted: `widget-panel.tsx`, `inspector.tsx` (old), `slide-settings.tsx`,
`se/shared-filters.tsx`, `canvas-extras.tsx`, `studio-status.tsx`,
`format-switcher.tsx`, `add-widget-menu.tsx`, `image-picker.tsx`,
`goal-fields.tsx`, `assign-tvs.tsx`, `measure-format-fields.tsx` (into
`measure-formats.tsx`), once their content has moved. Their tests move
with the code they test.

`ws/goals/goal-flyout.tsx` imports `use-metric-choices` and
`StudioCurrency`; both keep a stable home (`se/inspector/fields/` and
`se/studio-types.ts`), and the goal flyout's imports change in the task
that moves them.

### What moves into the package, what stays in the app

Into the package: what lays out or is a general control
(`StageFrame`, `InspectorPanel`, `InspectorSection`,
`NumberField`, `Slider`, `FileDrop`, `DeviceFrame`, the icons, the
`SegmentedControl` and `Select` extensions, the canvas tokens). In the
app: everything that knows dashboards, widgets, formats or the API: the
overlay and its pointer code, the format tabs, the inspector's content,
`ImageField`, the filter bar, Play, the review mode.

### The state model: kept, regrouped

The reducer stays as it is (`createStudioReducer`, its 36 actions, its
history, its tests): it is UI-free, it is what the journeys and the
canvas logic rely on, and nothing in this design needs a new action
except two small ones made in their own commits with tests first:
`placeWidget` is already there for the Layout tab's number fields;
#1016's single undo step for a table with proposed mappings changes one
action to carry both. `formatViewReducer` stays.

What changes is around it:

- **A context instead of thirty props.** `StudioContext` carries the
  ids, the rights, `dispatch`, the catalogs with their load errors and
  retries, the canvas environment, `useTrackEdit` and the unfinished-text
  registry. Fields read what they need from it. `WidgetPanel`'s thirty
  props go.
- **Session state in one hook.** Saving, conflict, copy, reload,
  discard, the personal-field refusal and the banner state move from
  `StudioEditor`'s twenty `useState`s into `use-studio-save.ts`;
  `use-unsaved-work.ts` derives dirty and owns the leave guard.
- **Validation by state.** The unfinished-text registry replaces
  `reportInvalidFormat(document)` (my call): a field that holds a text
  that is not a value yet reports it with its widget, tab and field id;
  Save and Done refuse while the registry is not empty and show its items
  in the `IssueList`, which focuses the field. Formula drafts move into
  the same registry (their key stays `formulaDraftKey`).
- **Pending edits** (`web/lib/studio-pending.ts`) stay as they are, with
  one change: `track` notifies subscribers when work starts (#1035).
- **The catalogs** that change in the Studio (images, goals, devices)
  stay client state, now inside `use-studio-catalogs.ts`.

Why not a store library or a rewrite into slices: the reducer is tested
and correct, the journeys exercise it, and the problem was the
component around it, not the model.

### Where the legacy data helpers go

Before the legacy files are deleted, their pure helpers that the rebuilt
fields import move, unchanged, with their tests:

- From `web/components/data/format-editor.tsx`: `formatChoice`,
  `currencyDraft`, `syncCurrencyDraft`, `currencyDraftInvalid`,
  `typeCurrencyDraft`, `CurrencyDraft` to `web/lib/field-format.ts`;
  `format-field.tsx` imports them from there and stops re-exporting
  them; `reportInvalidFormat` is deleted (no caller after the registry).
- From `web/components/data/formula-input.tsx`: `formulaKeyAction`,
  `opensByItself`, `FormulaKey` to
  `web/components/data/fields/formula-keys.ts`, imported by
  `fields/formula-input.tsx`.

Then deleted: `components/data/calculation-builder.tsx`,
`condition-builder.tsx`, `expression-editor.tsx`, `format-editor.tsx`,
`formula-input.tsx`, `literal-field.tsx`,
`components/goals/goal-form.tsx`, `components/sources/connector-icon.tsx`,
`components/project-select.tsx` (with `project-select.test.tsx`; the
second importer, `apps/web/src/project-navigation.test.tsx`, has its
"project selects (#573)" cases rewritten against the Dashboard tab's
Project `Select`, with the same three cases: projects that are not
archived are offered, an archived current project is kept, it is named
as archived).

### What is deleted at the end of the stage, and the guards

- `apps/web/src/app/styles/studio.css` (1,301 lines) and its import; the
  folder `app/styles/` goes with it (the test that lists the CSS files of
  `apps/web` is updated).
- From `globals.css`: "Boolean settings" (138–180), "A status board's
  chosen sources" (181–278), "Studio slides" (533–613), "Display modes
  and scroll view" with the format switcher, custom layouts, the device
  bezels and the format warnings (614–1017; except the three device
  screen rules, which move unchanged into a kept section "Device
  screens", call 28), the help line's colour and the contrast hint
  (1018–1059), "Use app icon" (1060–1102), "Studio inspector" with
  `.studio-dialog` and `.assign-list` (1103–1172), the measure fields
  (1204–1223), the store-template note (1224–1234). Before a rule goes,
  a fresh search for its class as a `className` (whole and in templates)
  across `apps/web/src` and `packages/ui/src` (stage 3's rule). What
  stays (Signal tokens, the bare shared classes other readers name,
  `.tile*`, `.sparkline`, the theme preview, `a.button`, "Device
  screens") is stage 6's.
- `LEGACY_WEB` ends empty: `dash/error.tsx` and `dash/loading.tsx` (they
  move into `tv/` and `studio/`), `dash/studio/page.tsx`, the six data
  editor files, the goal form, the connector icon, the project select.
  The constant stays, empty, with its test (stage 6 removes it).
- `DASHBOARD_SURFACES_WEB` loses `apps/web/src/components/studio-editor/**`
  and gains `dash/tv/loading.tsx` and `dash/tv/error.tsx` (TV mode's
  boundaries, moved unchanged, my call).
- `tv.css`: the overlay's rules out (change 1, Task 9; the
  `.editor-canvas` frame rule and variable block stay), `.studio-page`
  out of the root lists and the header comment's list of roots (change
  2, Task 21). Nothing else.
- `globals-css.test.ts` (#1405): redesigned around what it guards after
  this stage: the removed Studio sections stay removed (a list of
  sections by their heading, not a count of every token), the kept
  sections each still have a reader, `LEGACY_WEB` is empty, no file
  under `se/` names a class of `globals.css` or `studio.css`, no element
  in `apps/web/src` carries `studio-page`.
- New guards: a lint rule (or a test beside `eslint.layering.test.ts`)
  that fails on `title=` and on the glyphs ↶ ↷ ▶ ⚠ ✓ ℹ ← → in
  `se/**/*.tsx`; a test that `tv.css` has no `.studio-page` and no
  `.editor-overlay`; `tokens.test.ts` for the canvas tokens.

## Testing

### The safety net, before the chrome is rebuilt

In this order; no chrome task starts before 1 to 3 are merged.

1. **Journeys onto roles and labels (Task 1).** Every journey that
   opens the Studio is moved off chrome selectors (the class and id
   selectors listed under "What is weak") onto roles, labels and test
   ids, against today's Studio, and runs green (`.editor-canvas` as the
   scope of a surface selector such as `.studio-logo` may stay: it is a
   surface root). A helper
   `e2e/support/studio.ts` holds the locators every journey shares (the
   rail's rows by name, the canvas group, a widget by its accessible
   name, the inspector by its landmark, a field by label, Save, the
   state). Test ids where roles cannot tell parts apart are added to
   today's markup and kept by the rebuild: `studio-rail`,
   `studio-stage`, `studio-inspector`, `studio-bar`. Surface selectors
   (`.sw-*`, `.studio-header*`, `.slide-screen`, `.studio-offline`)
   stay. New journeys written against today's Studio:
   - `studio-keyboard-journey`: without a pointer, select a widget
     (Tab), move it (arrows), resize it (Shift+arrows), delete it and
     undo, reorder a slide (Alt+Down), save (Ctrl/Cmd+S); the
     announcements.
   - `studio-conflict-journey`: two contexts save the same dashboard;
     the second sees the conflict, "Save mine as a copy" opens the
     copy's Studio with the draft; again with "Load theirs" over
     unsaved changes, which asks.
   - the Cmd/Ctrl+B check made real (the shell's menu stays minimized
     and the key does nothing in the Studio).
2. **The canvas harness (Task 2).** `/gallery/studio-canvas` (my call):
   a gallery page that needs a session, takes `?workspace=`,
   `?dashboard=` and `?box=` (`empty`, `values`, `widgets`, each a
   constant of the box's left, top, width and height measured on
   today's build to 1/64 px), reads the dashboard as the Studio does
   (through the same server functions and the extracted
   `use-canvas-environment.ts`), and renders `EditorCanvas` with no
   selection, no drag and a no-op `dispatch`, at that box, on the colour
   today's stage shows at the canvas's rounded corners. No shell, no
   `.studio-page`. `noindex`. The three `studio-canvas-*` tests of
   `tv-safety` open it instead of the Studio (same seeds, clock, masks
   and file names). Done when the three images are byte-identical with
   the committed ones (two retaken once by the owner's decision, see
   "Hard constraints"). If they are not, the task
   finds what the canvas read from the Studio's page (an inherited
   property) and sets it on the harness's box; it never edits `tv.css`
   and never retakes an image. The harness page is in
   `DASHBOARD_SURFACES_WEB` for the length of the stage only if it
   cannot pass the token rules (it should: it only places a box).
   The same task first takes two new device-preview images from today's
   live Studio (the `values` board, 1,920 × 1,080: the 9:16 auto
   preview on "Portrait TV" and the Phone scroll view, each snapped on
   its `.device-screen` element, the bezel outside the picture), reviews
   and commits them into `tv-safety` (`studio-device-portrait-values`,
   `studio-device-scroll-values`), then renders the same previews on the
   harness (`?box=device-portrait`, `?box=device-scroll`: today's
   `FormatPreview` screen with its inline size and scale, without the
   bezel, through the same `DeviceScreen` the Studio's frame draws) and points the two tests at it. Done when all five harness
   images are byte-identical to those taken from today's Studio. From
   then on these two images are held like the nine (call 28).
3. **The editors' logic pinned (Task 3).** The hooks of "Target module
   layout" that hold logic are moved out by a pure move and get unit
   tests: `use-studio-save` (a 409 sets the conflict; a refusal for
   personal fields selects the slide and widget, asks, confirms only
   what was asked, only while the widget still shows the refused source
   and columns, for Save and for Save as a copy; the draft frozen and
   unfrozen; a check pending refuses Save, Discard, Load theirs and the
   copy), `use-type-change` (a newer choice or another widget drops the
   pending change; the inspector unmounting drops it; a rows type waits
   for its consent; mappings come along into the filters as they are
   then), `use-rows-consent`, `use-table-pick` (pins, proposed mappings,
   field types, the refusal `table_field_changed`), `use-compare-measure`
   (each step of the flow, the refusals), `use-image-upload` (an upload
   whose target changed is dropped; delete refused while in use; app
   icons join), the goal binding after creation, `canvas-keys`,
   `use-add-widget-drag`, `unfinished-texts`. And tests for the 13
   source files without one, for what of them stays as logic:
   `slide-rail` (reorder targets, totals, the limit), `inspector`
   (theme choice, contrast hint levels), `add-widget-menu` (blocked
   reasons per type), `image-picker` (as above), `play-mode` (keys,
   positions), `slide-settings` (duration bounds, dim), `shared-filters`
   (mapping rows, orphans), `format-switcher` (`tabKeyTarget`, names),
   `goal-fields` (binding), `state-fields`, `use-metric-choices`,
   `use-draft-product-apps`; `assign-tvs` gets none (it is replaced by
   the flyout, which has its tests).

### Unit tests of the new parts

Each package component: its states, keys, `NativeAttributes`, prop
naming. `StageFrame`: the regions at each breakpoint, the divider's
limits and its single `onInspectorWidthChange` per gesture, the sheet's
detents by key and by drag, the stage never under 360 px, nothing inert
behind the sheet. `NumberField`: the unit, steps,
limits, an unfinished text reported and not committed. `FileDrop`: type
and size refused with the error. `DeviceFrame`: each kind in both
themes. In the app: `widget-tabs.ts` (every field group in exactly one
tab per type), the banner's priority order, `use-unsaved-work` (each
dirty source, the messages), `use-studio-shortcuts` (nothing while a
layer is open, Undo not in a field, Save in a field, no key without a
modifier on the document), the stage's Escape (deselects from the
canvas and a widget, not from the Title field, the inspector or the
rail; in the sheet it moves the sheet to peek), the filter bar's
summary words, the review mode's choice of what is editable. Component
tests that assert old markup (`widget-panel.test.tsx`,
`studio-editor.test.tsx`, `studio-i18n.test.tsx`,
`editor-canvas.test.tsx`'s class counts, `canvas-extras.test.tsx`) are
rewritten on roles and names with their view.

### Journeys

Kept green through every task: the 24 that open the Studio, the
dashboard page's, the kiosk's and TV mode's. New with the task that
builds what they open:

- `studio-states-journey` (Task 7): an unknown dashboard answers 404 in
  the Studio, with the not-found state; TV mode's unknown dashboard still
  shows its bare line (its status is not asserted: TV's half of #1390
  stays open); a viewer is sent to the dashboard page.
- `studio-guard-journey` (Task 8): a held rows check (the request held
  by the test's route) shows "Checking…", disables Save with its
  reason, and leaving asks; a dirty draft and the browser's Back ask;
  Stay keeps everything; a held save and Back say the save finishes.
- `shell-layers-studio` extended (Tasks 8, 17, 19): Ctrl/Cmd+S, Z and
  the clipboard keys do nothing behind the Show on screens flyout, the
  goal flyout, the Choose image flyout and a question (#848).
- `studio-image-journey` (Task 13): upload by the file chooser, choose
  from the library, delete refused while in use; an upload started on
  slide A, then B, then A again is not applied (#1035).
- `studio-tablet-journey` (Task 20, 768 × 1,024): selecting a widget
  opens the sheet to half with the canvas whole above it; Escape to
  peek; the sheet's detents by key.
- `studio-phone-journey` (Task 20, 375 × 812): review mode, the note,
  change a slide's duration and a widget's title in the slide sheet,
  Save; no layout control; Play opens.
- `dashboard-filters.spec` and `dashboard-page-journey` rewritten on the
  new filter bar and tabs (Task 18).

Not covered by a journey, and why: the error state (a server read
cannot be failed from Playwright; a component test renders it and the
close-out forces it once by hand); offline (the browser's offline event
is unit-tested; the close-out checks it once with the network cut).

### Visual baselines

A new suite `studio` (`e2e/visual/studio*.visual.spec.ts`, a seed
`e2e/visual/studio-seed.ts` that reuses `values-dashboard.ts`, and the
clock and settle helpers of `tv-safety` moved into
`e2e/visual/surface-clock.ts` so both use one copy), one CI job per
engine (my call). Page states in the reduced set (10 each: Chromium at
four sizes in both themes in English, WebKit and Firefox at laptop
light), with German at laptop light for the states with the longest
strings. Live data in the canvas is the seed's fixed data; times are
masked as in `tv-safety`. The suite's four widths stay fixed; the panel
state each shows (call 2): phone 375 review mode; tablet 768 the
compact rail and the inspector sheet; laptop 1,280 the compact rail,
the 304 px inspector and the add-widget popover button; wide 1,920 the
208 px rail with the docked add palette and the 352 px inspector. No
width between 1,280 and 1,440 is snapped, so the count does not change.

The stage adds at most **380** new baselines (my call); each task has an
allowance and the sum is 339:

| Task | New baselines                                                                                                                                | Count |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 2    | `tv-safety`: the two device-preview images (`studio-device-portrait-values`, `studio-device-scroll-values`), Chromium only                   | 2     |
| 4    | `/gallery/stage-frame` in the reduced set (10)                                                                                               | 10    |
| 5    | gallery sections `inspector` and `inspector-controls` (36 each)                                                                              | 72    |
| 6    | gallery section `editor-parts` (36); icons and tokens sections retaken                                                                       | 36    |
| 7    | loading; error                                                                                                                               | 20    |
| 8    | nothing selected (the Slide tab); conflict banner; save refused with its problems                                                            | 30    |
| 11   | a widget selected (Data tab, selection on the canvas); an empty slide                                                                        | 20    |
| 12   | a device preview; the custom format editor; all formats; the Phone scroll view                                                               | 40    |
| 13   | the Layout tab; the Choose image flyout                                                                                                      | 20    |
| 14   | compare "Save as measure" preview                                                                                                            | 10    |
| 15   | a table-bound measure's Data tab                                                                                                             | 10    |
| 16   | a rows widget's Data tab with its columns, plus `laptop-de-light`                                                                            | 11    |
| 17   | the goal flyout over the Studio                                                                                                              | 10    |
| 18   | the Filters tab; the Dashboard tab, plus `laptop-de-light`; the filter bar's phone sheet (phone light and dark)                              | 23    |
| 19   | Play's controls; Show on screens with the unsaved note                                                                                       | 20    |
| 20   | the tablet sheet at full (tablet light and dark); review mode's slide sheet (phone light and dark, and `phone-de-light`)                     | 5     |
|      | Retaken, not new: the dashboard page's states in `build.visual.spec` (Task 18, the filter bar and tabs), the icons, tokens and form sections | –     |
|      | `tv-safety`: all 11 exact; retaken `studio-canvas-empty`, `-values` (Task 2), `kiosk-widgets`, `studio-canvas-empty` (#1418)                 | 0     |
|      | **Sum**                                                                                                                                      | 339   |

Every engine's job stays under the budget in `ci.yml` (about 15 of its
30 minutes); the Studio's page is heavy (live widgets), so the `studio`
suite's Chromium job is timed in Task 8 and split in two shards if it
passes 12 minutes.

### axe and sizes

axe on every page state at laptop in both themes and on the phone in
light (the `CHECK_VARIANTS`); the 320 px sideways-overflow check once per
state (review mode at 320 px must not overflow). The canvas is excluded
from axe as a surface (`[data-slot="canvas-box"] .editor-canvas`), the
overlay is not: its group, buttons and badges are checked.

### Manual, for the owner and the close-out

- Touch editing on a real tablet (an iPad in Safari): select, move,
  resize, the sheet's drag, the rail's reorder.
- The phone's slide sheet with the on-screen keyboard on a real iPhone
  (#1273's kind of check: the keyboard does not cover Done).
- Play full screen in Safari and Firefox (fullscreen API differences).
- Dragging a file from the desktop onto the Choose image flyout.
- VoiceOver once through the canvas: select, move, the announcements.
- A trackpad drag on a large dashboard for smoothness (no dropped
  frames visible on a 1,920 px window).
- The look in both themes and languages at the four widths, which is the
  owner's to adjust.

## Documents to amend

Task 1 makes these changes (the scope must be right when the work
starts); Task 22 makes the two marked "close-out".

1. **`docs/milestones/18-web-ui-redesign.md`**
   - "In scope", a new last bullet: "- The Studio editor's chrome (its
     frame, rail, stage controls, inspector and layers), rebuilt on the
     components in stage 5; its canvas stays a dashboard surface".
   - "Out of scope", the first bullet becomes: "- Anything rendered on
     TV, kiosk or the Studio canvas (the dashboard surfaces: `tv.css`,
     the `components/studio/*` renderers, the `--t-*` theme variables),
     except the Studio's editing overlay and its root entry in `tv.css`,
     which stage 5 moves out under the exception its design states".
   - "Stages", item 5 becomes two items: "5. **Studio.** The Studio's
     chrome rebuilt on the components, its legacy files and CSS removed;
     the canvas unchanged. Design:
     [Studio](../superpowers/specs/2026-12-23-web-ui-studio-design.md)."
     and "6. **Cleanup and merge.** The last old CSS removed, the
     leftovers of stages 1 to 5 closed or carried, the full checks run,
     the integration branch merged to `main`."
   - "Issues for stages 2 to 5 are filed when each stage is designed."
     becomes "Issues for stages 2 to 6 are filed when each stage is
     designed."
   - After the last "Stage 5:" line of stage 1's known gaps, a new
     paragraph: "Since the split of 2026-12-23 these lines belong to
     stage 6, except those the Studio's design takes (its section "Open
     issues this stage closes or touches")."
   - "Branch protection for `main`": "before stage 5 merges
     `redesign/web-ui`" becomes "before stage 6 merges
     `redesign/web-ui`"; the same in "Open for the owner" ("before stage
     5 merges" becomes "before stage 6 merges").
2. **`docs/decisions/0033-web-ui-foundation.md`**, Consequences: "- Out
   of scope here: the Studio editor panels, the activity feed behind the
   bell, search inside data, and the final logo, typeface and accent."
   becomes "- Out of scope here: the activity feed behind the bell,
   search inside data, and the final logo, typeface and accent. The
   Studio editor's chrome joined the scope on 2026-12-23 as stage 5 of
   milestone 18; its canvas stays a dashboard surface, with one stated
   exception for its editing overlay (the Studio's design)."
3. **`docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`**
   - Non-goals, the first bullet becomes: "- Anything rendered on TV,
     kiosk or the Studio canvas (`components/studio/*` widget renderers,
     `--t-*` theme variables, `/tv`, `/kiosk`). These stay in step with
     tvOS and are not touched. (Until 2026-12-23 this bullet also
     excluded the Studio editor's own panels; stage 5 rebuilds them, see
     `2026-12-23-web-ui-studio-design.md`.)"
   - The stage list: item 5 becomes "5. **Studio**: the Studio's chrome
     on the components." and a new "6. **Cleanup and merge**: remove
     what is left of the old CSS, run the full checks, merge to `main`."
   - "Separate later projects: the activity feed, and the Studio editor
     panels." becomes "Separate later project: the activity feed. (The
     Studio editor panels became stage 5 on 2026-12-23.)"
   - "Studio, viewer and chromeless routes": "The Studio's own UI is not
     restyled." becomes "The Studio's own UI is rebuilt in stage 5 (its
     design of 2026-12-23); the menu rule above stays."
4. **`CLAUDE.md`**, "Web UI": "TV mode, kiosks and the Studio canvas
   keep `tv.css` and are not touched." becomes "TV mode, kiosks and the
   Studio canvas keep `tv.css` and are not touched; the one exception,
   the Studio's editing overlay and its root entry (stage 5), is stated
   in `docs/superpowers/specs/2026-12-23-web-ui-studio-design.md`." In
   "Visual checks": "and of TV mode, a kiosk and the Studio canvas
   (Chromium)" becomes "and of TV mode, a kiosk and the Studio canvas
   (Chromium; the canvas on its fixed-size page `/gallery/studio-canvas`)".
   Close-out (Task 22): "Lint holds all of `apps/web/src` to the tokens
   except the folders listed in `LEGACY_WEB` (pages not rebuilt yet;
   each stage removes its own) and `DASHBOARD_SURFACES_WEB`" becomes
   "Lint holds all of `apps/web/src` to the tokens except the dashboard
   surfaces listed in `DASHBOARD_SURFACES_WEB` (`LEGACY_WEB` is empty
   since stage 5)"; the visual checks' list names the `studio` suite
   beside `gallery`, `build`, `admin` and `pages`.
5. **`docs/milestones/README.md`**: "`main` keeps the current UI until
   all five stages are done." becomes "`main` keeps the current UI until
   all six stages are done."
6. **`packages/ui/README.md`**: "TV mode, kiosks and the Studio canvas do
   not use this package." becomes "TV mode, kiosks and the Studio canvas
   do not use this package; the Studio's frame and its editing overlay
   around the canvas do." Close-out (Task 22): "Page patterns" gains the
   stage's additions and the pattern "Stage editor" (below).
7. **`app/tv.css`**'s header comment, as part of the exception's change
   2 (Task 21) and nothing more: the list of roots ".tv, .screen-rotation,
   …, .device-screen, and .studio-page: the Studio is not restyled in
   stage 1 (spec "Studio, viewer and chromeless routes"), and its canvas
   sits at a place its chrome decides." becomes ".tv, .screen-rotation,
   …, .theme-preview and .device-screen. The Studio's editing overlay
   left this file in stage 5 of the web UI redesign." The comment's list
   of surface classes (".editor-*" among them) is not changed.

The README's new page pattern, written in Task 22:

> **Stage editor.** An editor that works on a picture in place (the
> Studio): `StageFrame` inside a `Page width="full" fill`, its bar the
> page's header (back, the one `h1`, a state `StatusChip`, Undo and
> Redo, the primary action, an overflow menu), one `Banner` in its
> banner slot by a fixed priority, the rail at the start, the picture
> in the stage fitted to it, the inspector an `InspectorPanel` at the
> end (a bottom sheet below 1,020 px). Edits to the draft never ask and
> offer Undo in a notice; what cannot be undone asks. Shortcuts are
> registered once and stop at open layers and text fields. Phones get a
> review mode of the same route.

## Risks

- **The canvas harness does not reach byte identity.** A sub-pixel
  offset, an inherited font setting or the corner colour can differ.
  Mitigation: measure on today's build first, reproduce the box to
  1/64 px, set the corner ground, and stop with a report to the owner if
  it still differs; no chrome task starts without it.
- **A tv.css rule reaches the new chrome.** Unlayered rules under a
  surface root beat the package's utilities. Mitigation: no chrome sits
  under a surface root (the overlay leaves `.editor-canvas`'s subtree;
  Play's controls leave `.play-mode`; old regions keep `.studio-page`
  only until rebuilt), and Task 21 removes `.studio-page`.
- **A widget editor loses a guard.** ~5,000 lines of field files with
  race and refusal logic. Mitigation: the logic moves first by a pure
  move, its tests come before the view, a view task may not change a
  hook, and the journeys stay green.
- **Journeys break on every task.** Mitigation: Task 1 moves them to
  roles and labels against today's markup and adds four test ids the
  rebuild keeps.
- **The inspector's tabs hide a field the person looks for.** A field in
  the "wrong" tab costs a click. Mitigation: one table decides
  (`widget-tabs.ts`), problems mark their tab and lead to the field, and
  the owner adjusts the table on the running app; a change is a line.
- **The frame at 1,280 px.** Settled by the owner: the compact rail
  and the 304 px inspector up to 1,439 px give a canvas of about 790 px;
  the wide panels start at 1,440 px (about 764 px). Both panels can
  still be hidden for more room.
- **Touch on tablets.** The pointer code was written for a mouse.
  Mitigation: `touch-action: none` only on the overlay, larger hit
  areas, a journey at tablet size, and the close-out on a real iPad.
- **Unread tv.css rules.** The filter bar's and Play's controls' rules
  stay in `tv.css` unread until stage 6. Harmless (nothing matches
  them), listed so stage 6 removes them.
- **The goal flyout from the Studio.** It was built for the Goals page;
  tracking its save as a pending edit and binding after creation adds
  two props. Mitigation: its own tests for both, and the Goals page's
  journeys unchanged.
- **The `studio` suite's time.** Live widgets make each state slow.
  Mitigation: the timing check in Task 8 and a shard if needed.
- **The baseline cap.** 339 of 380 are spoken for.

## Order of building

Each task is one issue and one PR into `redesign/web-ui`. 22 tasks.

| #   | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | Depends on     | Lane |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- | ---- |
| 1   | Scope documents amended ("Documents to amend", items 1 to 5 and 6's first sentence); every Studio journey onto roles, labels and the four test ids; `e2e/support/studio.ts`; the keyboard and conflict journeys and the Cmd/Ctrl+B check against today's Studio; the whole journey suite as the baseline                                                                                                                                                                                                                                                | –              | –    |
| 2   | Canvas harness: `use-canvas-environment.ts` extracted by a pure move; the two device-preview images taken from today's Studio; `/gallery/studio-canvas` with the three canvas boxes and the two device boxes; the five `tv-safety` tests on it; byte-identical, without `.studio-page`; `surface-clock.ts`                                                                                                                                                                                                                                              | 1              | A    |
| 3   | Logic pinned: the hooks moved out by pure moves (`use-studio-save`, `use-type-change`, `use-rows-consent`, `use-table-pick`, `use-compare-measure`, `use-image-upload`, `use-add-widget-drag`, `canvas-keys`, `use-widget-clipboard`, `use-unreadable-labels`), their tests, the tests of the 13 untested files; `studio-types.ts`; `use-metric-choices` moved (goal flyout's imports)                                                                                                                                                                  | 1              | B    |
| 4   | Package: `StageFrame` with the sheet, `PaneDivider` shared with `SplitPane`, `useStageFrameLayout`; the `xwide` breakpoint token (1,440 px) and the regions of call 2; `/gallery/stage-frame`; README "Stage frame"                                                                                                                                                                                                                                                                                                                                     | 1              | A    |
| 5   | Package: `InspectorPanel`, `InspectorSection`, `NumberField`, `Slider`, `Select` groups, `SegmentedControl` icons and `width="full"` (#1303); gallery `inspector`, `inspector-controls`                                                                                                                                                                                                                                                                                                                                                                 | 1              | A    |
| 6   | Package: `FileDrop`, `DeviceFrame` (bezel only), the icons, the canvas tokens and `animate-fade-in`; gallery `editor-parts`                                                                                                                                                                                                                                                                                                                                                                                                                             | 1              | A    |
| 7   | Route and states: `studio/layout.tsx` (404, the Studio's half of #1390) with `studio/load.ts` (one cached read of the workspaces and the dashboard for layout and page), `studio/loading.tsx` (the frame's skeleton), `studio/error.tsx` (#1396), `studio/not-found.tsx`; `tv/loading.tsx` and `tv/error.tsx` moved unchanged (no `tv/layout.tsx`); `dash/loading.tsx` and `dash/error.tsx` deleted; the page's reads split into essential and degradable; `StudioContext` and `use-studio-catalogs.ts`; the `studio` visual suite, its seed and CI job | 3, 4           | C    |
| 8   | Frame and session: `StudioEditor` on `StageFrame`; the bar; the state chip; `use-unsaved-work` with pending edits, unfinished texts, the history guard and its messages (#1035 item 2); `track` notifies on start; `use-studio-shortcuts` (#848); the banner slot and its priorities; notices; `StudioProblems`; the old rail and inspector wrapped in `.studio-page` until rebuilt; the guard journey                                                                                                                                                  | 2, 4, 5, 7     | C    |
| 9   | The `tv.css` exception, change 1: the overlay's rules (`.editor-overlay` to `.editor-empty`) out of `tv.css`, the `.editor-canvas` frame rule and variable block kept; `editor-overlay.tsx` in tokens, light and dark; the canvas box wrapper with the unchanged `.editor-canvas` and the overlay as its sibling, clipped to the same corner; `tv-safety` byte-identical (eleven images)                                                                                                                                                                | 2, 6, 8        | C    |
| 10  | Rail: full and compact rows with today's reorder code (`use-slide-reorder.ts`), row menu, add slide, the add-widget palette (docked from 1,440 px) and popover (below) with per-type reasons, drag to place                                                                                                                                                                                                                                                                                                                                             | 6, 8           | C    |
| 11  | Stage: format tabs (names from the shared `dashboards.formatNames`, `studio.formats.names` deleted, #1220's naming item), `use-stage-fit` on the canvas box wrapper (the `.editor-canvas` inline sizing kept), the canvas line, status line and clipboard group, empty-slide state, the canvas keys and the stage-scoped Escape                                                                                                                                                                                                                         | 9, 10          | C    |
| 12  | Previews and custom formats: `DeviceFrame` bezels around today's `.device-screen` and `.device-viewport` markup, the three screen rules moved unchanged into the kept "Device screens" section of `globals.css`, device choice and pages, all formats, custom format head, pages, hidden list, review line, Back to auto with Undo, Make primary with blockers and Move overflow; the device images byte-identical                                                                                                                                      | 11             | C    |
| 13  | Inspector: `InspectorPanel` widget inspector (head, title, tabs, footer), `widget-tabs.ts`, Type `Combobox` with reasons, Layout tab, the slide inspector and Slide tab (scope with the per-filter parts), `ImageField` and the Choose image flyout (#1035 item 1), the removal pattern with Undo notices, the unfinished-text registry replacing `reportInvalidFormat`                                                                                                                                                                                 | 5, 8           | B    |
| 14  | Widget editors 1: metric, line, bar, table, compare with "Save as measure", filter exclusions                                                                                                                                                                                                                                                                                                                                                                                                                                                           | 3, 13          | B    |
| 15  | Widget editors 2: measure model-bound and table-bound (`ConnectorMark`, `FormatField` with `onTextChange`, `ExpressionField`), #1016's one undo step; `connector-icon.tsx` deleted                                                                                                                                                                                                                                                                                                                                                                      | 3, 13          | B    |
| 16  | Widget editors 3: rows (columns with Move up, Move down and Remove as today, `ExpressionField`, `FormatField`, consent), items, state; the helpers moved to `lib/field-format.ts` and `fields/formula-keys.ts`; the six legacy data files deleted                                                                                                                                                                                                                                                                                                       | 15             | B    |
| 17  | Widget editors 4: gauge with `GoalFlyout` (New goal with `trackSave` and the liveness check, #1035 item 3; Edit goal in place for `dashboards:update`, replacing the link), review (hide asks), status, text, clock, countdown, image; `goal-form.tsx` and `goal-fields.tsx` deleted                                                                                                                                                                                                                                                                    | 13             | B    |
| 18  | Filters and Dashboard tabs (theme groups, `ColorField` accent, Project `Select`, logo, rotation; `project-select.tsx` deleted, `project-navigation.test.tsx` rewritten on the new select); the filter bar rebuilt (#1302) in the Studio and on the dashboard page, its helpers from `lib/filter-values.ts`; the dashboard page's slide tabs; `build.visual.spec` retaken                                                                                                                                                                                | 13             | A    |
| 19  | Play (controls outside `.play-mode`, `.play-stage` and `.play-empty` kept); Show on screens through `ShowOnScreensFlyout` with `notice`, devices re-read; `assign-tvs.tsx` and `connectTvHref` deleted; #848's journey for the flyouts                                                                                                                                                                                                                                                                                                                  | 8              | A    |
| 20  | Tablet and phone: the sheet wired to selection, compact rail on touch, touch hit areas; review mode, slide sheet, entry points; their journeys                                                                                                                                                                                                                                                                                                                                                                                                          | 10, 11, 13, 18 | C    |
| 21  | Legacy deletion and guards: `studio.css`, the Studio's `globals.css` sections (the "Device screens" section kept), `LEGACY_WEB` empty, `studio-editor/**` out of `DASHBOARD_SURFACES_WEB`, the `tv.css` exception change 2 (`.studio-page` out of the root lists and the header comment's list), `globals-css.test.ts` redesigned (#1405), the glyph and `title` guard                                                                                                                                                                                  | 12, 14–20      | –    |
| 22  | Close-out: README ("Stage frame", "Stage editor", the components), `CLAUDE.md`'s close-out lines, the spec walk (both languages and themes, four widths, keyboard, the manual list), the milestone record and the hand-over list to stage 6                                                                                                                                                                                                                                                                                                             | all            | –    |

Lanes after the safety net (1 to 3):

- **Lane A (the package, then the edges):** 2, 4, 5, 6, then 18 and 19.
  The package first, since every view task stands on it.
- **Lane B (the inspector and the editors):** 3, then 13, 14, 15, 16, 17. 13 builds the frame of the inspector; the editor tasks fill it,
  15 before 16 (both touch the format and expression fields and the
  legacy files).
- **Lane C (the page, the frame, the stage):** 7, 8, 9, 10, 11, 12, 20.

Where lanes meet, the later task waits: 8 needs the frame (4), the
inspector parts (5) and the route (7); 9 needs the harness (2) and the
frame (8), because it moves the overlay out of `.editor-canvas`'s
subtree; 13 needs 8's session and registry; 18 and 19 need the inspector
(13) or the bar (8); 20 needs the rail, the stage, the inspector and the
filter bar; 21 needs every region rebuilt, because it removes
`.studio-page`. Tasks 14 to 17 all edit `se/inspector/fields/` but each
its own files; `widget-tabs.ts` is written whole in 13 and only read by
them.

## Decided in the owner's name

Each is a default built in; the cost is what changes if it is
overruled.

- **`StageFrame` in the package (calls list 1).** Overruled toward an
  app component: the same code in `web/components/`, no gallery page;
  small.
- **Region sizes (2).** Decided by the owner on 2026-12-23. The
  `xwide` token name at 1,440 px is mine; renaming it is one line.
- **Tabs, not stacked sections (3).** Reason: a 352 px column cannot
  hold a rows widget's thousand lines readably; tabs cut it into three
  and Title stays in sight. Overruled toward sections: the tabs become
  `InspectorSection`s in one scroll; about half a task.
- **Slide, Filters, Dashboard tabs with nothing selected (4).**
  Overruled toward one scroll: as above.
- **No zoom (5).** Overruled: a zoom control in the stage head and
  panning; about a task.
- **Format switcher in the stage head (6).** Overruled toward the bar:
  the tabs move; the bar wraps on laptops; small.
- **No question on delete, Undo instead (7).** Decided by the owner on
  2026-12-23.
- **No "still being checked" banner (8).** Overruled: banner priority 3
  again; small.
- **Banner priority (9).** Overruled: the order is one array.
- **Degradable reads (10).** Overruled toward "all or nothing": the
  `catch`es go; small.
- **Show on screens disabled with a reason without the right (11).**
  Overruled: hidden; one line.
- **One catalog for format names, 3:4 is "Tablet" (12).** Overruled
  toward "Tablet portrait": one string in `dashboards.formatNames`, and
  New dashboard's 3:4 card changes with it (its baselines retaken).
- **Docked add palette from 1,440 px and the popover below (13).**
  Reason: the docked tiles need the 208 px rail, which starts at
  1,440 px, and leave the canvas about 764 px there. Overruled toward a popover
  everywhere: the palette goes, drag to place goes with it.
- **The harness as a gallery page (14).** Overruled toward a workspace
  route: the page moves; the tests change their address.
- **The resting overlay and `.editor-canvas` keep their values and
  sizing (15).** Reason: they are in the wall's check. Overruled: the
  three `studio-canvas-*` images would have to be retaken, which the
  owner's decision 4 rules out.
- **Two-tone selection ring (16).** Overruled: one class list in the
  overlay.
- **Play's controls as chrome (17).** Overruled toward leaving Play as
  it is: the controls keep their glyphs and the old look; Task 19
  shrinks.
- **The filter bar's phone sheet (18).** Overruled toward a wrapping
  row: one layout in the bar.
- **Scope fields shared with the screen flyout (19).** Overruled: the
  slide gets its own parts; half a task.
- **The Choose image flyout (20).** Overruled toward an inline library:
  the grid sits in the inspector; the flyout goes.
- **What a phone may edit (21).** Overruled toward more (add or reorder
  slides on a phone): the rail's parts in the review mode; about half a
  task. Toward less (only "open on a larger screen"): review mode
  without the slide sheet.
- **Touch drag on tablets, no palette drag (22).** Overruled: the
  palette's drag gets touch handling; half a task.
- **The leave messages (23).** Overruled: two catalog lines.
- **State-based validation (24).** Overruled toward the DOM check: the
  registry stays for formula drafts only; the hook and attribute come
  back.
- **Unread `tv.css` rules left for stage 6 (25).** Overruled toward
  removing them now: the exception widens by those rules; the same proof.
- **The `studio` suite and its cap (26).** Overruled: the states move to
  `build`; the cap is a number in this document.
- **TV's boundaries moved unchanged, TV's 404 left open (27).**
  Overruled toward a 404 in TV mode now: a read before TV's loading
  state, which changes what a wall shows while loading; the owner's rule
  forbids that without a decision of its own.
- **The device screen's rules kept in `globals.css` (28).** Reason:
  `tv.css` may not gain rules in this stage and they are not chrome.
  Overruled toward moving them into `tv.css` now: a third `tv.css`
  change, proven by the two device images.
- **Edit goal in place (29).** Overruled toward today's link to the
  Goals page: one button becomes a link; the flyout's edit mode is not
  used from the Studio.
- **Escape only on the stage (30).** Overruled toward Escape anywhere:
  a document handler that must skip fields and layers; small but the
  risk #848 names.
- **Back to auto without a question (31).** Decided by the owner on
  2026-12-23.
- **No sortable list part (32).** Overruled toward a package part:
  about a task, and drag reorder for rows columns would be new.

## Open issues this stage closes or touches

Closes:

- #1396 (the Studio's render error): Task 7.
- #848 (shortcuts behind dialogs): Tasks 8 and 19.
- #1035 (four items): image generation (13), pending edits in the guard
  and the indicator (8), the goal whose gauge was deleted (17), the
  recovery message after a copy (8).
- #1302 (the filter bar): Task 18.
- #1303 (`SegmentedControl` full width): Tasks 5 and 18.

Touches, closing the named part:

- #1390: the Studio answers 404 for an unknown dashboard (Task 7); TV
  mode's half stays open (call 27), so the issue stays open with a
  comment that says so.
- #1016: "one undo step" for a table with mappings (15) and "deduplicate
  history requests" (18); the other four items (the implicit currency,
  the row budget on the server, shared filters from the pinned schema,
  scoped table choices) stay open, outside this milestone.
- #1220: one source for the format names, so 3:4 reads "Tablet" in
  New dashboard and the Studio (11); the rest stays for stage 6.
- #1405: `globals-css.test.ts` redesigned (21); the rest stays for
  stage 6.
- #1022's behaviour is kept and covered by Task 3's tests (closed
  already).

Left open, named so nobody expects them here: #1256 (ThemePreview,
call 7), #862 and #1054 (surface behaviour), #1232, #1372, #1393, #1404,
#1161, #1170, #1182, #1146, #1087, #1114, #1273, #1341 (stage 6 or
later), and stage 1's "Stage 5:" known-gap lines (stage 6).

## Left to the builder

- The exact Lucide glyph for each widget type icon, within the names
  above.
- Wording of the new strings in both languages within the rules above;
  quoted strings in this document are the intended English.
- Whether `isAnyLayerOpen()` is a new export of `#lib/layer-stack` or
  read from what it already offers.
- The split of `measure-fields.tsx` and `table-measure-fields.tsx` into
  files, within "under 400 lines, by responsibility".
- How the harness's box constants are measured (a one-off script in the
  task, not kept), as long as they are written with their run's commit.
- Whether `NumberField` builds on Base UI's number field or on `Input`.
- The order of commits inside a task.
