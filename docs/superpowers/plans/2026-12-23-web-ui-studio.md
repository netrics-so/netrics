# Web UI Studio (Stage 5) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Execution: subagent-driven, chosen by the owner** (three lanes in parallel, each task one issue, one pull request, one review, squash-merged into `redesign/web-ui`).

**Goal:** Rebuild the Studio's chrome (frame, bar, rail, stage controls, inspector, layers, the dashboard page's filter bar and slide tabs) on `@netrics/ui`, light and dark, for four widths, tablets editing and phones reviewing, with every function kept, the wall's eleven `tv-safety` images byte-identical (the exact comparison of Global Constraints, each picture drawn anew; all eleven exact since #1418), and the Studio's legacy CSS and `LEGACY_WEB` entries gone at the end.

**Architecture:** The canvas check first moves to a fixed-size page (`/gallery/studio-canvas`) and is proven byte-identical; only then may the chrome change size. A new package frame `StageFrame` (bar, banner, rail, stage, inspector; a bottom sheet from 720 to 1,019 px) holds the Studio; `StudioEditor` becomes providers plus the frame, its session state moves into hooks (`use-studio-save`, `use-unsaved-work`, `use-studio-shortcuts`), its catalogs into `StudioContext`. Logic leaves the views by pure moves and is pinned by tests before any view changes; each region and each family of widget editors is then rebuilt in its own files, so three lanes never edit one file at the same time. `tv.css` changes twice, in Tasks 9 and 21, exactly as the design words it.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 6, Tailwind CSS v4, Base UI through `@netrics/ui`, Lucide, Vitest, Playwright 1.65.1 (Chromium, WebKit, Firefox; baselines only from the pinned container), axe-core.

**Spec:** `docs/superpowers/specs/2026-12-23-web-ui-studio-design.md` (binding; approved by the owner on 2026-12-23; nothing in it is reopened), on top of `2026-12-06-web-ui-redesign-design.md`, `2026-12-08-web-ui-data-area-design.md`, `2026-12-13-web-ui-build-area-design.md` and `2026-12-21-web-ui-admin-auth-design.md`, ADR 0015 and ADR 0017. Read the spec, `packages/ui/README.md` and the root `CLAUDE.md` before any task. Paths: `W` is `apps/web/src`, `ws/` is `W/app/workspaces/[workspaceId]/`, `dash/` is `ws/dashboards/[dashboardId]/`, `se/` is `W/components/studio-editor/`, `UI` is `packages/ui/src`.

## Global Constraints

**Process**

- All work targets `redesign/web-ui`, never `main`. One GitHub issue per task under milestone "18 Web UI redesign" (title `Stage 5, Task N: <title>`), one PR per issue into `redesign/web-ui`, `Closes #N` in the body (plus the existing issues the task closes), reviewed before merge, squash-merged on green CI. Commits are signed. Work only in the worktree you were given, on its own ports (`NETRICS_E2E_WEB_PORT`, `NETRICS_E2E_API_PORT`, `NETRICS_VISUAL_PORT`, `NETRICS_E2E_MAIL_PORT`) and its own database. Never commit `apps/web/next-env.d.ts`.
- **Every push** passes the local check set first: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`, which includes the repository-root guard tests `eslint.layering.test.ts`, `globals-css.test.ts` and `app-boundaries.test.ts` (run them by name once more before the PR: `pnpm test eslint.layering.test.ts globals-css.test.ts app-boundaries.test.ts`), and `pnpm web:build-check` when the task touches `apps/web`. No server, API, contract or schema change in this stage: `pnpm openapi:check` must pass unchanged.
- **Dependencies are merges.** "Depends on" in a task means those tasks are MERGED into `redesign/web-ui` before this task's branch is cut; rebase on `redesign/web-ui` before the PR. A push to `redesign/web-ui` runs the `check` job: after each merge, watch that run. Two tasks that each pass alone can break a guard together; when the `check` run after a merge is red, the task that merged later fixes it first, before its lane merges anything else.
- **Shared files** (the usual collision points), with one rule each:
  - `tv.css`: Task 9 (change 1) and Task 21 (change 2) only.
  - `W/app/globals.css`: Task 12 (moves the three device screen rules into the kept section "Device screens") and Task 21 (deletes). No other task edits it; a rule whose last reader a task removes stays until Task 21 (Task 1 makes the guard allow that, see Task 1).
  - `globals-css.test.ts`: Task 1 and Task 21 only (and the one-line `STAGE_5_LEAVING` append below). `eslint.layering.test.ts`: Task 1 and Task 21 only. `app-boundaries.test.ts`: Task 7 only.
  - `eslint.config.mjs`: Task 1 (narrows the surface glob), Task 7 (route entries), Task 2 (only if the harness needs an entry), then each of Tasks 15, 16, 17, 18 removes exactly its own `LEGACY_WEB` lines and adds none; Task 21 the rest. Two such PRs that meet in a rebase keep both sides.
  - `se/studio-editor.tsx`: Tasks 1, 3, 7, 8 (in that order, never in parallel) and Task 20. From Task 8 on, the regions are files of their own (`se/rail/slide-rail.tsx`, `se/stage/stage.tsx`, `se/inspector/inspector.tsx`, `se/bar/studio-bar.tsx`); a region task edits its region's files only.
  - Message catalogs `W/messages/<area>/{en,de}.ts`: a task adds keys only under the sub-object its Files name (`studio.rail`, `studio.inspector`, `studio.fields.rows`, …) and deletes only keys whose last reader it removed; a rebase conflict keeps both sides. German says "du".
  - The gallery: `W/app/gallery/page.tsx` (index), `e2e/visual/gallery.visual.spec.ts` (`SECTIONS`, `WITHOUT_WIDE`, page tests) and `W/messages/gallery/{en,de}.ts`: Tasks 4, 5 and 6 only, each appending its own entries at the end of each list and its keys under `gallery.<its section id>`. Task 2's harness (`/gallery/studio-canvas`) and Task 7's states page (`/gallery/studio-states`) are folders of their own, not in the index, with no text of their own.
  - `UI/styles/styles.css`: Task 4 edits only the `--breakpoint-*` lines, Task 6 only the `--animate-*` lines. `UI/styles/tokens.css` and `UI/components/icon.tsx`: Task 6 only. `packages/ui/README.md`: Tasks 4, 5, 6 each add their own headed section, Task 1 and Task 22 the sentences of "Documents to amend".
  - The visual suite: `e2e/visual/suite.ts`, `suite.test.ts`, `ci.yml`'s matrix and `e2e/visual/studio-seed.ts`, `studio-page.ts`: Task 7 (a later task adds a shard only under the budget rule of "Visual checks"). Each later task writes its states in a spec file of its own, `e2e/visual/studio-<name>.visual.spec.ts`, and commits only the PNGs of its own spec; it never retakes another task's image (Task 22 is the one exception, below).
  - `e2e/support/studio.ts`: one function per region (Task 1); a task edits only the functions of the region it rebuilds and appends new helpers at the end under a comment with its task number.
  - `e2e/shell-layers-studio.spec.ts`: Tasks 1, 8, 13, 17 and 19 each append their own `test()` at the end.
  - `W/lib/api.ts`: Task 7 only (two browser reads).
  - `se/inspector/fields/legacy-fields.tsx` (Task 13): Tasks 14 to 18 each delete only their own family's entry (14 metric family and compare, 15 measures, 16 rows, items and state, 17 gauge, review, status, text, clock, countdown and image, 18 the Filters and Dashboard tabs); a rebase keeps both sides; the file is empty after the last and Task 21 deletes it. `se/inspector/widget-inspector.tsx`: Task 13, then Task 16 (the `reportInvalidFormat` call), never in parallel.
  - Catalog keys a journey reads (`tsc -p e2e` runs in `pnpm typecheck`; e.g. `table-picker-journey`, `goals-journey`, `rows-widget-save` read `studio.widgetPanel` and `studio.formats`) stay, or the task deletes them and moves the journey to the new key in the same PR.
  - A deleted module's importers: a task that deletes or moves a file also edits every file that still imports it (`git grep -n "<module path>" -- apps packages e2e`), tests included; the Files lists name the importers found at plan time.
  - `globals-css.test.ts`'s `STAGE_5_LEAVING` (Task 1): if a task's change leaves a class of `globals.css` that is not on the list without a reader, the reader check fails on that task; it then appends the class to `STAGE_5_LEAVING` with its task number (the only edit of `globals-css.test.ts` outside Tasks 1 and 21; a rebase keeps both sides) and names it in its PR. Task 21 deletes it with the list.
- The PR body lists every choice a person sees (wording in both languages, icons, the order of fields, which tab a field sits in) so the owner can adjust on the running app. Before the PR, look at the change in a real browser in both themes at 768, 1,280 and 1,920 px, in German once, and use it with the keyboard only.
- Dependencies pinned exactly; no new dependency is expected. Look up current documentation (Context7) before using a Base UI, Next.js or Playwright API from memory.

**What a wall screen renders never changes** (spec, "Hard constraints", verbatim where it binds)

- "Where tidying the Studio collides with "what a wall screen or the rendered canvas shows never changes", the constraint wins and the tidying moves to stage 6 or is dropped."
- "The nine `tv-safety` baselines (`e2e/visual/tv-safety.visual.spec.ts`: TV mode, kiosk and Studio canvas, each on the boards `empty`, `values` and `widgets`) are byte-identical at the end of every task of this stage. No task retakes them. A task whose run shows a difference in one of them stops and is fixed, never re-baselined. The same holds from Task 2 on for the two device-preview images the harness adds (below): eleven images in all." In this plan "byte-identical" for a `tv-safety` image means it passes the exact comparison Task 2 adds (`e2e/visual/surface-snap.ts`): every pixel within 1 level per channel of the committed baseline, anti-aliased pixels included, no share of pixels allowed to differ, masked areas (the clock) and their one-pixel edge left out; Playwright's comparison alone (threshold 0.2, anti-aliased pixels skipped) is not enough. Each picture is taken after the page is drawn anew (`surface-snap.ts`, `repaint`, #1418), so it shows the settled frame and not what the enter motion left in Chromium's tiles; all eleven are exact and the same in every run, and `EXACT_PENDING` (`e2e/visual/exact-pending.ts`) is empty. Retakes over the stage, each by the owner's consent: Task 2 retook `studio-canvas-empty` and `studio-canvas-values` once (2026-12-23); #1418 retook `kiosk-widgets` and `studio-canvas-empty` once more (2026-12-24), from the fresh drawing; no other retake.
- The surface inside the Studio, whose "markup, classes, inline styles and the CSS rules they read do not change": "the `.editor-canvas` element with `SlideCanvas` and its `LiveWidget`s inside: the element, its class, its frame rule in `tv.css` (`position: relative; flex: none; border-radius: 10px; overflow: hidden; box-shadow: var(--canvas-shadow)`), its inline theme style and its inline sizing (for formats other than 16:9 today's `width: 100%; max-width: calc(70vh × ratio); margin-inline: auto` stays on it; a 16:9 canvas has none and fills the width it is given). Its rendered box stays as today; new sizing logic goes on a wrapper outside it"; "Play's `.play-mode` element with `.play-stage` and `SlidePlayer` inside, and `.play-empty` on the "all slides are hidden" text"; "in a device preview, the `.device-screen` element and the `.device-viewport` (and `.device-viewport--scroll`) element inside it, with their inline sizes and scale, and the `SlideCanvas` or `ScrollView` they hold"; "TV mode's loading and error boundaries (moved, not changed)".
- "Each task that touches the canvas box, the overlay, the device preview or `tv.css` runs the whole `tv-safety` spec (all eleven images) and the kiosk and TV journeys": **the wall check** is `pnpm build && pnpm visual tv-safety -g "TV mode|kiosk|Studio"` (`scripts/visual.sh` passes `tv-safety` to Playwright as a spec-file filter, so exactly `tv-safety.visual.spec.ts` runs; the run must report 11 passed, each image through Playwright's comparison and the exact one; a run that finds no test fails), then `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` prints nothing (a passing run writes no image, so this alone proves nothing; it catches a baseline rewritten by an update run), and `pnpm e2e tv-mode kiosk-tabs live-screen-journey --project=en --project=de`. Since Task 8 a fourth: `NETRICS_VISUAL_SUITE=studio pnpm visual studio-canvas-inherit --project=chromium` (4 passed: the Studio's canvas computes as the harness's, light and dark, 1,280 and 1,920 px, and no ancestor transforms, filters, fades, blends, clips, masks, isolates or contains it). Every task below that says "the wall check" means these four commands.

**The `tv.css` exception, worded exactly** (spec)

- "`tv.css` is edited in this stage by exactly two changes and nothing else, after the harness exists."
- Before both: "**the harness (Task 2), with no `tv.css` edit.** … The task is done when all five harness images are byte-identical to the images taken from today's Studio (the two new ones reviewed and committed once; `empty` and `values` retaken once by the owner's decision). Only then may any task change the size of the rail, the inspector or the stage, or the device previews' frame."
- "**Change 1 (Task 9): the overlay's rules leave.** From the section "Canvas" (today lines 5246 to 5491), the rules from `.editor-overlay` to the end of `.editor-empty`: `.editor-overlay`, `.editor-gridlines`, `.editor-grid`, `.editor-gridline`, `.editor-grid-cell`, `.editor-widget*`, `.editor-handle*`, `.editor-outline*`, `.editor-readout`, `.editor-badge*`, `.editor-review`, `.editor-empty`. The section's heading and the `.editor-canvas` frame rule at its top stay, and so does the `.editor-canvas` variable block (today lines 284 to 294): the frame rule reads `--canvas-shadow` from it. Its other variables (`--canvas-grid`, `--canvas-grid-strong`, `--selection-ring-strong`) are unread afterwards and stay for stage 6."
- "**Change 2 (Task 21): the Studio's root entry leaves.** `.studio-page` in every root list (127 entries in today's file) and in the header comment, which names the roots: the comment's list loses `.studio-page` and its sentence about it ("and .studio-page: the Studio is not restyled in stage 1 …") becomes "The Studio's editing overlay left this file in stage 5 of the web UI redesign." This comment edit is part of change 2; no other comment changes (".editor-*" stays in the comment's list of surface classes: `.editor-canvas` is still one). Task 21 makes it once no element carries the class."
- "What does not change, whatever else this stage does: `.editor-canvas` as a root in every root list and its frame rule; every other root; the `@keyframes` after the overlay's rules (`studio-slide-progress`, `sw-*`); every rule on `.studio-*` classes that the slide header and the canvas draw (`.studio-header*`, `.studio-canvas`, `.studio-offline`, …); Play's rules (`.play-mode`, `.play-stage`, `.play-empty`, and `.play-controls`, which goes unread); `.device-viewport--scroll .scroll-view`; the filter bar's rules (unread). Rules nothing reads after this stage stay in the file and are listed for stage 6 (my call 25)."
- The overlay's resting state "keeps its exact computed values (my call 15) … They enter `packages/ui/src/styles/tokens.css` as `--canvas-grid` and `--canvas-grid-strong` with today's values, the same in both themes, and are read only by the overlay".

**Surface roots, task by task** (inside the two-change exception)

`.studio-page` is a `tv.css` surface root: under it `tv.css`'s `@layer base` reverts Tailwind's preflight (`all: revert-layer`) and the old Signal tokens apply, so nothing rebuilt may sit under it. Neither adding nor removing the wrappers below edits `tv.css`; change 2 (Task 21) then only deletes selectors that no element matches any more.

- Task 8 removes the page-level `<div className="studio-page">` (today `dash/studio/page.tsx:125`, in `(editor)/page.tsx` after Task 7) and `StudioEditor`'s `<div className="studio">` root. From then on the legacy wrapper `<div className="studio-page studio">` (`studio-page` for the old tokens, `studio` for `studio.css`'s scope) surrounds only old components that are not rebuilt yet, each inside the file that renders it:

| Wrapper around (old components)                                         | In file                                 | Created | Removed by |
| ----------------------------------------------------------------------- | --------------------------------------- | ------- | ---------- |
| the rail (`SlideRail`, `AddWidgetMenu`)                                 | `se/rail/slide-rail.tsx`                | 8       | 10         |
| the stage (`CanvasHead`, `StatusLine`, the clipboard bar, the switcher) | `se/stage/stage.tsx`                    | 8       | 11         |
| the preview, custom format and overview views                           | `se/stage/stage.tsx` (kept by 11 there) | 8       | 12         |
| the Studio's filter bar (`DashboardFilters`)                            | `se/stage/studio-filter-bar.tsx`        | 8       | 18         |
| the inspector (today's `WidgetPanel`, slide settings, dashboard panel)  | `se/inspector/inspector.tsx`            | 8       | 13         |
| each family's old fields                                                | `se/inspector/fields/legacy-fields.tsx` | 13      | 14 to 18   |
| Play and "Show on screens" (`PlayMode`, `AssignTvs`)                    | `se/bar/legacy-layers.tsx`              | 8       | 19         |

- No visible part of a `studio` state's target lies under a wrapper: Task 8's states mask the regions; a region state of Tasks 11 to 18 is taken after its task removed its own wrapper, with the inspector tabs of other families hidden (an inactive tab) and no shared filters in the seed unless `filters: true` (Task 18 only), so `studio-filter-bar.tsx` renders nothing in other tasks' states.
- After Tasks 17, 18 and 19 no element carries `studio-page`; Task 21 proves it (`git grep -n "studio-page" -- apps/web/src ':!*.css'` prints nothing) before change 2, and its full `pnpm visual` run changes no PNG.
- `.editor-canvas`, `.device-screen` and `.play-mode` are roots themselves. Without `.studio-page` above them they are the outermost root and take the Signal tokens themselves, the situation the harness proves for the canvas and the device screens (Task 2). Play's player is proven by Task 19 (a one-off picture of the player before and after, compared, not committed).

**Device screens, byte for byte** (spec, call 28)

- "The rules `.device-screen` (`position: relative; overflow: hidden; background: #000`), `.device-viewport` (`position: absolute; top: 0; left: 0; transform-origin: 0 0; overflow: hidden`) and `.device-viewport--scroll` (`overflow-y: auto; overscroll-behavior: contain; scrollbar-width: none`) … keep their values and class names, and the preview's markup keeps the classes. Their home in this stage is a kept section "Device screens" of `globals.css` (moved there unchanged when the rest of "Display modes" goes): not the package … and not `tv.css` … Only the frame around the screen (bezel, stand, label, the device choice, page controls) is chrome and becomes `DeviceFrame`." Today they are `globals.css` lines 878 to 896.

**No function lost; no new feature**

- "A function is removed only by a line here that says so (none is)." Every one of the spec's 77 inventory items is carried by the task named in "Function inventory" at the end of this plan, with the test that proves it. A view task may change markup, components, layout and wording; it may not change a hook's behaviour. A behaviour change (the four items of #1035, #1016's undo step, #1390, #1396, #848, #1302, #1303, #1220's naming) is its own commit with its own failing test first.
- No new feature beyond the spec: no zoom, multi-select, autosave, polling, new reorder, new endpoint. The spec's non-goals bind.

**People and pages**

- Leave guard (spec): "The Studio is dirty, and leaving asks, while any of these holds: the draft differs from the saved version (`isDirty(state)`); a formula draft is not applied; an unfinished text is held …; a pending edit runs (`pending.count > 0` …) (#1035); a save or a copy is in flight." `useLeaveGuard(dirty, message, { history: true })`.
- "Every string in English and German, from the `studio.*` catalogs; German says "du". Keys no view reads any more are deleted in the task that drops their last reader." The product's name is lowercase. Format names have one source (Task 11).
- "Four widths are designed and snapped: phone 375, tablet 768, laptop 1,280, wide 1,920; the breakpoints are the package's (`phone` 720, `compact` 900, `narrow` 1,020, `wide` 1,280), never a page's own", plus the new `xwide` 1,440 (Task 4). The panel state each width shows: "phone 375 review mode; tablet 768 the compact rail and the inspector sheet; laptop 1,280 the compact rail, the 304 px inspector and the add-widget popover button; wide 1,920 the 208 px rail with the docked add palette and the 352 px inspector."
- "Light and dark admin themes; the canvas always in the dashboard's theme." Everything works by keyboard; every icon button has a name and a tooltip with its shortcut; no `title` attribute (the one exception: the package's `Truncate`, which sets a native `title` on cut text), no Unicode glyph as an icon, no native `<select>` or `<dialog>`, no `<details>` as a section in `se/`.
- Pages are built only from `@netrics/ui`; no page CSS, no new stylesheet (`eslint.layering.test.ts` lists every CSS file); a missing component or variant goes into the package and its gallery first. At most one `Banner` per page (the Studio's in its banner slot). A form in a layer is a `GuardedFlyout` with the lifecycle of `W/components/form-flyout.tsx`; questions only through `useConfirmation`.
- Nothing private or production-specific in this public repository: no real names, addresses, hosts or IDs in fixtures or docs.

**Tests**

- A test that proves a fix is seen failing on the old code before the fix (say in the PR which command showed the failure). A new guard or pinning test is seen failing once on a deliberate mutation (comment out the guarded line, run, restore).
- Journeys select by role and accessible name, label, or the four test ids `studio-bar`, `studio-rail`, `studio-stage`, `studio-inspector` (Task 1); never by CSS class or element id. Surface selectors (`.sw-*`, `.studio-header*`, `.slide-screen`, `.studio-offline`, `.device-viewport`, and `.editor-canvas` as the scope of a surface selector) stay. Wait for hydration with `gotoReady` and `hydrated` before the first key or click.
- No test that cannot fail. Named patterns that are refused in review: asserting text that is on the page anyway (a label the old and the new state both show, a catalog string present in a hidden region); `expect.poll` or a long `toHaveText` timeout that rides over a wrong first state (assert the first state, then the change); fixed waits (`waitForTimeout`, `sleep`); a mock that returns what the assertion expects whatever the code does; a snapshot of markup instead of roles.
- **A task that changes a shared component** names its Data, Build and Admin callers and how each is checked (listed in the task): their unit tests unchanged and green, their journeys green, and no PNG outside the task's own retakes changes (`git status --porcelain e2e/visual/__screenshots__` shows only the task's files).
- Each journey a task names is run before the change and after it, in both projects: `pnpm e2e <file> --project=en --project=de`; the 24 journeys that open the Studio, `dashboard-page-journey`, `kiosk-tabs`, `tv-mode` and `live-screen-journey` stay green after every task.

**Visual checks**

- Baselines come only from `pnpm build && pnpm visual:update …` in the pinned container (`scripts/visual.sh`), never from a local browser. Look at every new or changed image before committing it. Check `df -h /Volumes/Workspace` before the first container run and stop under 30 GB free. `docker run --rm` only; never prune volumes. A known unstable screenshot elsewhere: `settings-delete-question` (re-run once).
- **Baseline cap: the stage adds at most 380; planned 339.** Each task's allowance is in its header and in the table below; a task adds no more. A task that needs another state drops one of its own. 41 stay in reserve for the final review.
- **The `studio` suite** (Task 7): `e2e/visual/studio*.visual.spec.ts`. Run it locally with `NETRICS_VISUAL_SUITE=studio pnpm visual` (a path filter `studio` would also match a worktree whose path holds the word). **CI shape, owned by Task 7:** Chromium in three shards from the start, WebKit and Firefox in one job each; budget 12 minutes per job (`ci.yml`'s visual budget is 15 of 30). Every task that adds `studio` states reads its PR's `visual (… studio …)` job times; when one passes 12 minutes, that task adds one shard to that engine's rows in `ci.yml` (the only `ci.yml` edit a later task makes; two such edits meeting in a rebase keep the larger shard count). Variant sets:
  - `STUDIO_VARIANTS`, eight ids, ten images per state: Chromium `tablet`, `laptop`, `wide` in light and dark in English, `laptop-de-light` and `laptop-de-dark`; `laptop-en-light` is also taken in WebKit and Firefox (`PAGE_VARIANT_OTHER_ENGINES`). The phone is not in it: below 720 px the Studio is review mode, which Task 20 snaps. axe runs at `laptop-en-light` and `laptop-en-dark`; no phone check.
  - Page states that exist on a phone (Task 7's loading and error, Task 18's filter bar sheet, Task 20's review mode) use the stage 4 sets (`forEachPageVariant`, `pageVariants` with ids), with axe on the light English phone and the 320 px sideways-overflow check. A state that exists at one size only passes its own check variants (`pageVariants(ids, body, { checks })`, Task 7), so no check-only test opens it where it cannot exist.
  - **A state snaps the region its task built**: the stage (`studio-stage`), the inspector (`studio-inspector`, the sheet at tablet), a layer, or, for Task 7's two states, the real boundary component on a page of its own (`/gallery/studio-states`). Task 8's banner states snap the frame with `studio-rail`, `studio-stage` and `studio-inspector` masked. **A layer state** (Tasks 13, 17, 19) snaps the viewport (`checkAreaPage`'s `layer`), so it masks everything behind the layer that another task rebuilds: `RAIL`, `STAGE`, `INSPECTOR` and the bar (`[data-testid="studio-bar"]`). Task 22 lifts those masks and retakes exactly those 60 images (Task 8's 20, `studio-choose-image`, `studio-goal-flyout`, `studio-play-controls`, `studio-show-on-screens`: 40); a retake changes an image, it adds none, so the allowances and the sum stay as below. So no task's image changes when a parallel or later task rebuilds another region. No visible part of a state's target lies under a surface root other than the canvas, a device screen or Play's player (see "Surface roots, task by task").
  - At tablet the inspector is the sheet; its starting detent is decided once, in Task 8 (`nextSheet`): `peek` with nothing selected, `half` once a widget is selected. Every tablet state of Tasks 8 to 19 is taken under that rule, and Task 20 changes no earlier image.
  - The surfaces are excluded from axe in every `studio` state (`SURFACE_AXE_EXCLUDE`, Task 7: `.editor-canvas`, `.device-screen`, `.play-mode`); the overlay is not. A mask does not exclude from axe. Live data is the seed's fixed data; times are masked as in `tv-safety`.

| Task | New baselines                                                                                                                                           | Count |
| ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 2    | `tv-safety`: `studio-device-portrait-values`, `studio-device-scroll-values` (Chromium)                                                                  | 2     |
| 4    | `/gallery/stage-frame` (`forEachPageVariant`)                                                                                                           | 10    |
| 5    | gallery sections `inspector`, `inspector-controls` (36 each)                                                                                            | 72    |
| 6    | gallery section `editor-parts` (36); icons and tokens sections retaken                                                                                  | 36    |
| 7    | loading; error (`forEachPageVariant`, on `/gallery/studio-states`)                                                                                      | 20    |
| 8    | conflict banner; save refused with its problems (regions masked)                                                                                        | 20    |
| 11   | a widget selected on the canvas; an empty slide (target: stage)                                                                                         | 20    |
| 12   | a device preview; the custom format editor; all formats; the Phone scroll view (target: stage)                                                          | 40    |
| 13   | nothing selected (the Slide tab); the Layout tab; the Choose image flyout                                                                               | 30    |
| 14   | compare "Save as measure" preview                                                                                                                       | 10    |
| 15   | a table-bound measure's Data tab                                                                                                                        | 10    |
| 16   | a rows widget's Data tab with its columns, plus `tablet-de-light`                                                                                       | 11    |
| 17   | the goal flyout over the Studio                                                                                                                         | 10    |
| 18   | the Filters tab; the Dashboard tab, plus `tablet-de-light`; the filter bar's phone sheet (light, dark)                                                  | 23    |
| 19   | Play's controls; Show on screens with the unsaved note                                                                                                  | 20    |
| 20   | the tablet sheet at full (tablet light, dark); review mode's slide sheet (phone light, dark, `phone-de-light`)                                          | 5     |
|      | Retaken, not new: the form section (5), icons and tokens (6), the dashboard page's states in `build.visual.spec` (18), Task 8's 20 images unmasked (22) | –     |
|      | `tv-safety`: all 11 exact; retaken `studio-canvas-empty`, `-values` (Task 2), `kiosk-widgets`, `studio-canvas-empty` (#1418)                            | 0     |
|      | **Sum**                                                                                                                                                 | 339   |

## Review Focus

The five input classes most likely to bite a person using the rebuilt Studio that no task's tests would otherwise exercise, most likely first. Each has its test in the task named.

1. **A window that crosses a breakpoint mid-edit.** An iPad turned between landscape (1,024 px, docked inspector) and portrait (768 px, sheet) crosses 1,020; a laptop window snapped to half crosses 1,440; the window's height dropping under 540 px switches to review mode. A person expects the draft, the selection, a half-typed field and the dirty state to survive, and the focus not to vanish. (Task 4: "the inspector's subtree is not remounted between docked and sheet"; Task 20: `studio-tablet-journey` "turning the tablet keeps the selection, the typed Title and Unsaved changes", unit "review mode and back keep the unfinished-text registry".)
2. **Undo from a notice out of context.** Deleting never asks, so the notice's "Undo" carries the weight; notices live in the shell's search pill and outlive the Studio. Undo after another edit, a second press, Undo after Save, Undo after leaving the Studio for the dashboard page. A person expects Undo to undo exactly that deletion or to be visibly unavailable, never to act on another draft. (Task 8: `use-removal-notice.test.tsx`.)
3. **Late answers after a deletion, an Undo or a switch.** A rows check, a type change waiting for consent, an image upload or a goal being created that answers after its widget was deleted (no question now) and perhaps restored by Undo. A person expects no stale answer applied to the restored widget and Save not stuck on "Checking…". (Task 13: "a widget deleted while its upload runs, then restored by Undo: the upload is not applied and the pending count returns to 0"; Task 16: the same for a rows check; Task 17: the goal liveness check.)
4. **Long, unbroken and German text in the narrow places.** A 100-character dashboard name without spaces in the bar at 1,020 and 1,280 px, slide names in the 88 px compact rail, the format tabs' second line, the inspector at 304 px, the sheet's peek title, Play's "Folie 12 von 12 · pausiert". A person expects truncation with a tooltip, no sideways scroll, and Save and More never pushed out of the bar. (Task 8: `studio-bar.test.tsx` and the guard journey at 1,020 px in German; Task 10: rail tooltip names; Task 13: inspector head.)
5. **References that no longer resolve and lists that failed to load.** A widget bound to a goal deleted on the Goals page, an image deleted from the library, a connection or metric that is gone, a deleted custom theme, an archived project, and the degradable reads failing. A person expects the stored value shown as unavailable (not blank, not silently replaced) and Save not to drop it. (Task 7: "each degradable read failing renders the editor and that control's load error"; Task 13: "a background image missing from the library shows as unavailable with Remove"; Task 14: "a metric that is gone keeps its binding and says so"; Task 17: "a gauge bound to a deleted goal"; Task 18: "a deleted custom theme and an archived project".)

---

## File Structure

- `UI/components/`: new `stage-frame.tsx`, `pane-divider.tsx` (internal, blocked from `exports` like `field-message`), `inspector-panel.tsx`, `inspector-section.tsx`, `number-field.tsx`, `slider.tsx`, `file-drop.tsx`, `device-frame.tsx`; changed `split-pane.tsx`, `select.tsx`, `combobox.tsx`, `segmented-control.tsx`, `icon.tsx`; `UI/lib/breakpoints.ts`, `split-ratio.ts`, `layer-stack.ts`; `UI/styles/styles.css`, `tokens.css`.
- `W/app/gallery/`: `stage-frame/` (page), `studio-canvas/` (the harness), sections `inspector`, `inspector-controls`, `editor-parts`.
- `dash/studio/`: `load.ts`, `error.tsx`, `not-found.tsx`, `(editor)/layout.tsx`, `(editor)/loading.tsx`, `(editor)/page.tsx`. `dash/tv/`: `loading.tsx`, `error.tsx` (moved).
- `se/` as the spec's "Target module layout": `studio-editor.tsx`, `studio-types.ts`, `context/`, `session/`, `bar/`, `rail/`, `stage/`, `inspector/` (with `fields/`), `play/`, `phone/`. Deleted as the spec lists, each by the task that moves its content.
- `W/components/filters/`: `dashboard-filter-bar.tsx`, `filter-value-input.tsx`. `W/lib/field-format.ts`, `W/components/data/fields/formula-keys.ts`.
- `e2e/support/studio.ts`; journeys `studio-keyboard-journey`, `studio-conflict-journey`, `studio-states-journey`, `studio-guard-journey`, `studio-image-journey`, `studio-tablet-journey`, `studio-phone-journey`; `e2e/visual/surface-clock.ts`, `studio-seed.ts`, `studio-page.ts`, `studio-<name>.visual.spec.ts`.
- Deleted by the stage: `W/app/styles/studio.css` and the folder, the Studio's sections of `globals.css`, `components/data/{calculation-builder,condition-builder,expression-editor,format-editor,formula-input,literal-field}.tsx`, `components/goals/goal-form.tsx`, `components/sources/connector-icon.tsx`, `components/project-select.tsx`, `dash/loading.tsx`, `dash/error.tsx` (moved), and the old `se/` files.

### Changes against the design's order

The 22 tasks keep the design's numbers, titles and order constraints (Task 1, then the harness proven byte-identical and the logic pinned, before any chrome change). What changes, and why:

- **The pure move of `use-canvas-environment.ts` goes from Task 2 into Task 1.** Tasks 2 and 3 run in parallel and both had to cut code out of `se/studio-editor.tsx`. Task 1 already edits that file (the four test ids), so it takes the move; Task 2 only imports the hook.
- **Task 1 also makes three guard tests stage-proof.** The design defers every removal to Task 21, but `globals-css.test.ts` fails today as soon as a class's last reader goes ("defines no class that no code names"), compares `LEGACY_WEB` to an exact list, and proves its template rule on Studio code (`device-frame--tv`, `contrast-*`) that Tasks 12 and 18 delete; `eslint.layering.test.ts` lints three `LEGACY_WEB` paths that Tasks 7, 15 and 17 take off the list. Without this every view task would edit both guard files, in three lanes at once. Task 21 still redesigns `globals-css.test.ts` as the design says.
- **Task 1 narrows `components/studio-editor/**` to `components/studio-editor/*` in `DASHBOARD_SURFACES_WEB`**, so every new file in the region folders is held to the token rules from its first commit instead of from Task 21. Task 21 still removes the entry.
- **Task 3 also moves `use-slide-reorder.ts`, `formatRatio` and splits the test files that cover several regions** (`studio-editor.test.tsx`, `studio-i18n.test.tsx`, `canvas-extras.test.tsx`, `widget-panel.test.tsx`) into one file per region, cases unchanged, so parallel region tasks rewrite different test files.
- **Task 7's route has a group: `studio/(editor)/`.** See "Resolved while planning". Task 7 also waits for Task 2 (the `studio` seed uses `surface-clock.ts`) and rewrites `app-boundaries.test.ts`.
- **Task 8 builds the unfinished-text registry and Save's use of it; Task 13 makes fields report into it; Task 16 deletes `reportInvalidFormat`.** The design puts the registry "replacing `reportInvalidFormat`" in Task 13, but measure and rows formats keep the legacy `FormatEditor` (the DOM check's only source) until Tasks 15 and 16; removing the DOM check in 13 would lose function 11 for two tasks. Task 8 also creates the four region entry files, so `se/studio-editor.tsx` is final after it (Task 20 aside), and the one removal notice with Undo (`use-removal-notice.ts`), which the rail (10), the custom format (12), the inspector (13) and the filters (18) all use, so none of them waits for another.
- **Task 13 first splits `widget-panel.tsx` by a pure move** into one file per widget family (and `FilterExclusions` out of `se/shared-filters.tsx`), so Tasks 14, 15, 16 and 17 own disjoint files and can run in different lanes. Task 13 also waits for Task 6 (`FileDrop`, the widget type icons), Task 19 for Task 6 (`play`, `pause`), Task 20 for Task 12 (the phone's preview reuses the rebuilt `FormatPreview`).
- **Lanes are cut for three parallel lanes**, not as the design's A, B, C: see the table below. The design's lane B (13 to 17 in a row) would be the critical path; the split of Task 13 lets 14 and 17 move to other lanes.
- **Visual: a state snaps its own region**, and Studio states use `STUDIO_VARIANTS` (no phone; German at laptop in both themes) instead of the reduced set with a phone, because below 720 px every Studio state is review mode, which does not exist until Task 20 and would retake every earlier task's phone images. "Nothing selected (the Slide tab)" moves from Task 8 (which cannot show a rebuilt inspector) to Task 13; Task 11's "a widget selected" snaps the stage only (the Data tab is Tasks 14 to 17's). Tasks 16 and 18 take their extra German image at `tablet-de-light` (the narrowest editing width) since German laptop is in every state. The allowances still sum to 339.
- **Small package additions the design's fields need but its components table omits** (Task 5): `Select` gets `loadError` with `retryLabel`/`onRetry` (call 10 and "the page's reads" give a `Select` a load error); `ComboboxOption` gets `group` and a decorative `leading` node (the source pickers are "grouped Models and Tables", each with its `ConnectorMark`). `useStageFrameLayout()` reports `"stack"` below 720 px besides `"wide" | "narrow" | "sheet"` (the gallery's one-column fallback). `StageFrame` gets `busy` (function 9: the regions `inert` while a save runs, the bar live). `ScopeFields` (Build) gets an optional `valuesFrom` so the slide's scope reads values at the draft's pinned versions (Task 13).
- **From the pre-flight scan (2026-12-23):** the tablet sheet's rule (`nextSheet`) moves from Task 20 to Task 8, so no earlier tablet image changes when Task 20 lands; `useRemovalNotice` decides by a revision counter in the reducer, not by the history's length (capped at 100); the Studio's filter bar gets a file of its own (`se/stage/studio-filter-bar.tsx`, Task 8, owned by Task 18) and the old layers one (`se/bar/legacy-layers.tsx`, Task 8, owned by Task 19); "Surface roots, task by task" says which task removes which legacy wrapper; the deletion of `se/image-picker.tsx` moves from Task 13 to Task 17, which removes its last importer after Task 18 (merged first); Task 20 waits for Task 19 (review mode's More opens Play and Show on screens); every deleting task edits the importers of what it deletes; the `studio` suite's CI shape and budget are Task 7's.

| Task | Depends on (design) | Depends on (this plan) |
| ---- | ------------------- | ---------------------- |
| 7    | 3, 4                | 2, 3, 4                |
| 13   | 5, 8                | 5, 6, 8                |
| 17   | 13                  | 13, 18                 |
| 19   | 8                   | 6, 8                   |
| 20   | 10, 11, 13, 18      | 10, 11, 12, 13, 18, 19 |

### Resolved while planning

Places where the design cannot be built as written, or says something the code does not bear out. None reopens a decision.

- **`studio/not-found.tsx` cannot catch `notFound()` from `studio/layout.tsx`.** In Next 16 a segment's `not-found.js` and `error.js` wrap its page and nested layouts, not its own `layout.js`; the throw would reach `app/not-found.tsx`, outside the shell, which answers a Studio address with the bare `SurfaceNotFound`. Task 7 therefore reads in a layout one level down: `studio/(editor)/layout.tsx` (the read and `notFound()`), `studio/(editor)/loading.tsx`, `studio/(editor)/page.tsx`, with `studio/not-found.tsx` and `studio/error.tsx` above them, inside the workspace shell. The URL does not change; `SCREEN_SURFACE_FOLDERS.studio` stays `…/studio`. With no `loading.tsx` above `(editor)/layout.tsx` (the shared `dash/loading.tsx` moves to `tv/`), the answer is 404; the journey asserts the status.
- **`app-boundaries.test.ts` forbids every boundary file in the Studio's and TV mode's folders** and requires the two at `[dashboardId]/`. The design does not mention it; Task 7 rewrites its Studio and TV cases (named there).
- **`globals-css.test.ts` and `eslint.layering.test.ts` break on the first removal** (see "Changes against the design's order"); Task 1.
- **`dashboards.formatNames`** is `createDashboard.formatNames` in `W/messages/dashboards/{en,de}.ts` (read by `create-dashboard-flyout.tsx` through `useT("createDashboard")`). Task 11 moves it to a top-level `formatNames` in that catalog, read by both.
- **"One API client function … (devices)"**: the browser read of devices exists (`fetchDevices`, `W/lib/api.ts:1700`, as do `fetchGoals` and `fetchDashboards`). The retries of the degradable reads need two that do not: `fetchProjects` and `fetchCurrencyConversion`, on the same endpoints the server reads (Task 7). No endpoint changes.
- **`Combobox`'s `createOption` is a typed value, not an action row**, so "New goal…" cannot be a create option. Task 17 puts a secondary `Button` "New goal" beside "Edit goal" under the Goal `Combobox` (same right, same flyout).
- **`StatusChip` tones** are `ok | warning | error | neutral`: "no tone" is `neutral`, the "bad dot" of Offline is `error`.
- **`isAnyLayerOpen()`** does not exist; `layers.size` (`UI/lib/layer-stack.ts`) does. Task 8 adds `export function isAnyLayerOpen(): boolean { return layers.size > 0 }` there (left to the builder by the design).
- **The app already has a `DeviceFrame`** (`se/format-preview.tsx:58`). The package's (Task 6) has the same name until Task 12 deletes the app's; imports are by path, so they do not clash.
- **`formatRatio`** is imported by New dashboard (`ws/dashboards/create-dashboard-flyout.tsx:26`) from `se/format-attention.tsx`, which Task 8 rebuilds; Task 3 moves it to `W/lib/studio-formats.ts`.
- **`tv.css`'s header line 3** ("the Studio canvas and its editing overlay") is untrue after change 1, and the exception allows no other comment edit. It stays and is listed for stage 6 (Task 22).
- **The Studio's loading and error states cannot be produced from Playwright**: both come from the server's reads inside the document's own response, which `page.route` can only hold or fail as a whole (the design says so for the error). Task 7 snaps them as stage 4 snapped `/setup`: a page of its own, `/gallery/studio-states?state=loading|error` (not in the gallery's index, so it does not touch the gallery's shared files), renders the real `(editor)/loading.tsx` and `studio/error.tsx` exports. The 404 is proven by the journey.
- **The harness is a live, session-bound page under `/gallery`**, which is reachable in production. It shows only the reader's own data, but it exists for the test: Task 2 gates it behind `NETRICS_VISUAL_HARNESS=on`, read at request time, which only the visual stack sets.
- **The harness inherits the gallery layout's classes** (`bg-background font-sans text-sm text-ink antialiased`, `W/app/gallery/layout.tsx`); "no shell" still holds, but Task 2 measures these inherited values against today's.

### Lanes

Task 1 runs alone. Each lane then runs its tasks in this order; a task starts when its dependencies are merged. Tasks in the same row of the timeline run at the same time and share no file beyond the rules of "Shared files". Tasks 21 and 22 run alone at the end.

| Task | Title                                                    | Depends on                     | Lane | Runs beside | Allowance |
| ---- | -------------------------------------------------------- | ------------------------------ | ---- | ----------- | --------- |
| 1    | Safety net: journeys on roles, guards, scope documents   | –                              | –    | –           | 0         |
| 2    | Canvas harness, byte-identical                           | 1                              | A    | 3, 4, 6     | 2         |
| 3    | Logic pinned                                             | 1                              | B    | 2, 4, 6     | 0         |
| 4    | Package: `StageFrame`                                    | 1                              | C    | 2, 3        | 10        |
| 5    | Package: inspector parts and controls                    | 1                              | A    | 6, 7        | 72        |
| 6    | Package: `FileDrop`, `DeviceFrame`, icons, canvas tokens | 1                              | C    | 2, 3, 5     | 36        |
| 7    | Route, states, context, the `studio` suite               | 2, 3, 4                        | B    | 5, 6        | 20        |
| 8    | Frame and session                                        | 2, 4, 5, 7                     | C    | –           | 20        |
| 9    | Overlay out of `tv.css` (change 1)                       | 2, 6, 8                        | C    | 10, 13      | 0         |
| 10   | Rail                                                     | 6, 8                           | A    | 9, 13       | 0         |
| 11   | Stage                                                    | 9, 10                          | C    | 19, 15      | 20        |
| 12   | Previews and custom formats                              | 11                             | C    | 18, 16      | 40        |
| 13   | Inspector frame, Slide tab, images, removal              | 5, 6, 8                        | B    | 9, 10       | 30        |
| 14   | Editors 1: metric family, compare, exclusions            | 3, 13                          | A    | 20, 17      | 10        |
| 15   | Editors 2: measures                                      | 3, 13                          | B    | 11, 19      | 10        |
| 16   | Editors 3: rows, items, state; legacy data files         | 15                             | B    | 12, 18      | 11        |
| 17   | Editors 4: gauge and the rest; goal flyout               | 13, 18                         | B    | 20, 14      | 10        |
| 18   | Filters and Dashboard tabs; filter bar; slide tabs       | 13                             | A    | 12, 16      | 23        |
| 19   | Play; Show on screens                                    | 6, 8                           | A    | 11, 15      | 20        |
| 20   | Tablet and phone                                         | 10, 11, 12, 13, 18, 19         | C    | 14, 17      | 5         |
| 21   | Legacy deletion and guards; `tv.css` change 2            | 12, 14, 15, 16, 17, 18, 19, 20 | –    | –           | 0         |
| 22   | Close-out                                                | all                            | –    | –           | 0         |

Suggested timeline (one row is one round of three lanes):

| Round | Lane A | Lane B | Lane C    |
| ----- | ------ | ------ | --------- |
| 0     | 1      | –      | –         |
| 1     | 2      | 3      | 4, then 6 |
| 2     | 5      | 7      | (6)       |
| 3     | –      | –      | 8         |
| 4     | 10     | 13     | 9         |
| 5     | 19     | 15     | 11        |
| 6     | 18     | 16     | 12        |
| 7     | 14     | 17     | 20        |
| 8     | 21     |        |           |
| 9     | 22     |        |           |

---

### Task 1: Safety net: journeys on roles, test ids, guards made stage-proof, scope documents

Depends on: –. Lane: –. Allowance: 0. Closes: its own issue. Deletes: nothing.

**Files:**

- Create: `e2e/support/studio.ts`; `e2e/studio-keyboard-journey.spec.ts`, `e2e/studio-conflict-journey.spec.ts`; `se/context/use-canvas-environment.ts`, `se/context/use-canvas-environment.test.tsx`
- Modify: `se/studio-editor.tsx` (the move; the four test ids on today's wrappers); every journey the selector grep below lists, and every journey that opens the Studio by its address (24: `grep -l "/studio" e2e/*.spec.ts`); `e2e/shell-layers-studio.spec.ts` (the Cmd/Ctrl+B test, appended); `globals-css.test.ts`; `eslint.layering.test.ts`; `eslint.config.mjs` (`DASHBOARD_SURFACES_WEB`); `docs/milestones/18-web-ui-redesign.md`, `docs/decisions/0033-web-ui-foundation.md`, `docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, `docs/milestones/README.md`, `CLAUDE.md`, `packages/ui/README.md` (the spec's "Documents to amend" items 1 to 5, item 4's two non-close-out sentences, item 6's first sentence; wording exactly as there)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  // e2e/support/studio.ts — labels read from the studio catalogs inside the helpers; one function per region
  export async function openStudio(page: Page, workspaceId: string, dashboardId: string): Promise<void>;  // gotoReady, then hydrated(save button)
  export function studioBar(page: Page): Locator;                 // getByTestId("studio-bar")
  export function saveButton(page: Page, locale: Locale): Locator; // in the bar, role button, name "Save"
  export function stateText(page: Page, locale: Locale, state: "saved" | "unsaved" | "saving"): Locator;  // in the bar
  export function studioRail(page: Page): Locator;                // getByTestId("studio-rail")
  export function railSlide(page: Page, name: string | RegExp): Locator;   // the slide's row button by accessible name
  export function studioStage(page: Page): Locator;               // getByTestId("studio-stage")
  export function canvasGroup(page: Page, locale: Locale): Locator;   // role group named studio.canvas.label
  export function canvasWidget(page: Page, locale: Locale, name: string | RegExp): Locator;          // a widget button inside the group
  export function formatTab(page: Page, name: string | RegExp): Locator;   // role tab (or today's chip button) by name
  export function studioInspector(page: Page): Locator;           // getByTestId("studio-inspector")
  export function inspectorField(page: Page, label: string | RegExp): Locator;   // getByLabel inside the inspector
  // se/context/use-canvas-environment.ts — studio-editor.tsx's env, draftLayouts, draftWarnings and previewContext
  // (today lines 457 to 597), moved unchanged with the memo dependencies they have
  export type CanvasEnvironmentInput = { workspaceId: string; draft: StudioDocument; primaryFormat: ScreenFormat; theme: ResolvedTheme;
    timeZone: string; filterValues: Record<string, DashboardFilterValue>; scope: …as today; catalogs: …as today };   // exactly what the moved code reads
  export function useCanvasEnvironment(input: CanvasEnvironmentInput): { env: StudioEnv; draftLayouts: ReadonlyMap<string, SlideLayouts>;
    draftWarnings: …as today; previewContext: PreviewContext };
  ```
  Types marked "as today" keep the names the moved code uses.
- `DASHBOARD_SURFACES_WEB`: `"apps/web/src/components/studio-editor/**"` becomes `"apps/web/src/components/studio-editor/*"` (today's files, one level), with the comment "until each is rebuilt (stage 5); new files in its folders are held to the token rules". A file moved into a subfolder by a pure move that does not pass the rules is listed by its own path with the comment of the task that rebuilds it.
- `globals-css.test.ts`: a frozen list `STAGE_5_LEAVING` (every class `globals.css` defines today whose only readers, by the test's own `named()` rule, are files this stage rebuilds, moves or deletes: `se/**`, `dash/studio/page.tsx`, `dash/slide-viewer.tsx`, `dash/loading.tsx`, `dash/error.tsx`, the six legacy data files, `goal-form.tsx`, `connector-icon.tsx`, `project-select.tsx`, `W/components/studio/shared-filters.tsx`, and `W/components/data/fields/format-field.tsx`, which names `.format-editor` only through the import path `../format-editor` that Task 16 removes). At 7a562849 that is exactly these 76, written out by name in the test with a comment that Task 21 deletes them and the list (recompute with the same rule before the commit; a difference is named in the PR): `accent-row`, `assign-list`, `contrast-fail`, `contrast-warn`, `device-frame--monitor`, `device-frame--phone`, `device-frame--tablet`, `device-frame--tv`, `device-screen`, `device-viewport`, `device-viewport--scroll`, `format-blocked`, `format-chip`, `format-chip--custom`, `format-chip--primary`, `format-chip-badge--attention`, `format-chip-badge--review`, `format-chip-head`, `format-chip-layout`, `format-chip-name`, `format-chip-ratio`, `format-chip-screens`, `format-chip-state`, `format-chips`, `format-devices`, `format-editor`, `format-glyph`, `format-hidden`, `format-layout-actions`, `format-move-page`, `format-overview`, `format-overview-grid`, `format-overview-item`, `format-overview-open`, `format-overview-thumb`, `format-overview-toggle`, `format-pages`, `format-pages-group`, `format-preview`, `format-preview-bar`, `format-preview-stage`, `format-review`, `format-scope-note`, `format-switcher`, `format-warning`, `format-warning--attention`, `format-warning--info`, `format-warning-mark`, `format-warnings`, `format-widget-bar`, `group-by-choice`, `image-library`, `image-picker-icon`, `image-picker-preview`, `image-picker-row`, `image-picker-upload`, `image-picker-upload--drop`, `inspector-problems`, `inspector-section`, `label-preview`, `link-button`, `measure-fields`, `rail-slide`, `slide-frame`, `slide-fullscreen`, `slide-tab`, `slide-tab-off`, `slide-tabs`, `slide-viewer-bar`, `status-sources`, `studio-dialog`, `studio-slide-enter`, `studio-update-note`, `text-preview`, `tile-grid`, `tile-skeleton`. A class a later task orphans that is not on the list is appended by that task ("Shared files"). The reader check ("defines no class that no code names") skips exactly those names and no other. "holds stage 5's entries only" becomes `every LEGACY_WEB entry is one of today's twelve` (a subset check: removals need no test edit). "counts a class a className template builds as named" keeps its `templateParts` cases and proves `named()` on an inline fixture (``className={`fx-badge fx-badge--${kind}`}``) instead of Studio files.
- `eslint.layering.test.ts`, "leaves the legacy, dashboard and catalog file %s alone": the three `LEGACY_WEB` paths become "each path `LEGACY_WEB` lists (unescaped), when there is one", plus the dashboard and catalog cases as they are.

- [ ] **Step 1: Baseline.** `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`; the 24 Studio journeys, `dashboard-page-journey`, `kiosk-tabs`, `tv-mode`, `live-screen-journey` in both projects; the wall check. Record the result in the PR. Expected: PASS.
- [ ] **Step 2: The canvas environment, pinned then moved.** Write `use-canvas-environment.test.tsx` against a `renderHook` over today's code path (a seeded `StudioDocument` with a 16:9 primary, one custom 9:16 slide and one widget cut off on TVs): `env carries the dashboard's filters and the preview values`; `draftLayouts has the custom layout for the custom slide and auto for the rest`; `draftWarnings names the cut-off widget for 16x9 and nothing for scroll`; `previewContext is the same object while nothing it reads changes`. Move the block unchanged into the hook; `StudioEditor` calls it. `pnpm test se/` PASS with `studio-editor.test.tsx` unchanged; mutate one dependency (drop `draft` from a memo) and see the identity test fail; restore.
- [ ] **Step 3: Guards made stage-proof.** Change the two guard files as above. Prove each still fails: add `.fx-orphan {}` to `globals.css` → the reader check fails; add a fake path to `LEGACY_WEB` → the subset check fails; restore both. `pnpm test globals-css.test.ts eslint.layering.test.ts` PASS. Narrow the surface glob; `pnpm lint` PASS with no new disable comment.
- [ ] **Step 4: Test ids and the helper.** Add `data-testid` `studio-bar`, `studio-rail`, `studio-stage`, `studio-inspector` to today's toolbar, rail, stage and inspector wrappers (attributes only). Write `e2e/support/studio.ts`. Move every journey off chrome selectors onto the helper, roles and labels. Then `grep -nE '\.studio-rail|\.rail-select|\.rows-fields|\.measure-fields|\.measure-formats|\.items-fields|\.state-fields|\.studio-inspector|\.inspector-section|\.group-by-choice|\.format-chip|\.dashboard-filter-|\.editor-widget|\.slide-frame|#widget-type|#dashboard-name|#slide-name|#slide-logo-file' e2e -r` prints nothing. Each moved journey green three times in a row in both projects.
- [ ] **Step 5: New journeys against today's Studio** (en, de). `studio-keyboard-journey`: `without a pointer: Tab to a widget, arrows move it (the announcement says the new column), Shift+Arrow resizes, Delete removes it, Ctrl/Cmd+Z brings it back, Alt+ArrowDown moves the selected slide (announced "… moved to position 2 of 3"), Ctrl/Cmd+S saves (the state reads "Saved" after it read "Unsaved changes")`. `studio-conflict-journey`: `two contexts open the Studio; the first saves; the second's Save shows the conflict; "Save mine as a copy" opens the copy's Studio with the second's draft` and `"Load theirs" over unsaved changes asks; Cancel keeps the draft; confirming shows the first's version`. In `shell-layers-studio.spec.ts`: `Ctrl/Cmd+B in the Studio leaves the menu minimized` (assert the minimized state before the key and after it). Assert each first state before the change.
- [ ] **Step 6: Documents.** The spec's "Documents to amend", items 1 to 5 and the first sentence of 6, word for word (Task 22 makes the close-out lines).
- [ ] **Step 7: Verify and commit.** Local check set; the wall check; `git status --porcelain e2e/visual/__screenshots__` prints nothing. Commit, PR.

---

### Task 2: Canvas harness, byte-identical

Depends on: 1. Lane: A. Allowance: 2. Closes: its own issue. Deletes: nothing.

**Files:**

- Create: `W/app/gallery/studio-canvas/page.tsx` (server: `notFound()` unless `NETRICS_VISUAL_HARNESS` is `on`, read at request time (ADR 0013); then the session, the Studio's reads, `notFound()` for an unknown box or dashboard), `W/app/gallery/studio-canvas/studio-canvas-harness.tsx` (client), `W/app/gallery/studio-canvas/boxes.ts`, `boxes.test.ts`, `page.test.tsx`; `e2e/visual/surface-clock.ts`; the two new PNGs under `e2e/visual/__screenshots__/tv-safety.visual.spec/`
- Modify: `e2e/visual/tv-safety.visual.spec.ts` (the clock helpers move out; the three canvas tests and two new device tests open the harness); `playwright.visual.config.ts` (the web server's `env` sets `NETRICS_VISUAL_HARNESS: "on"`, so the page exists only on the visual stack; the hosted service and self-hosters never set it); `eslint.config.mjs` only if the measured ground colour cannot be a token (then `boxes.ts` alone joins `DASHBOARD_SURFACES_WEB` with the comment "the canvas harness (stage 5)")

**Interfaces:**

- Consumes: Task 1 (`useCanvasEnvironment`); `EditorCanvas` (`se/editor-canvas.tsx`), `PreviewScreen` (`se/format-preview.tsx:142`), the page's server reads: exactly those `useCanvasEnvironment`'s input needs (at least `getDashboard`, `listWorkspaces`, `listThemes`, `listImages`, `listWorkspaceMetrics`, `listConnections`, `getWorkspace`; add `getCurrencyConversion`, `listGoals`, `listConnectors` if the moved code reads them).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/app/gallery/studio-canvas/boxes.ts — pure
  export type HarnessBoxId = "empty" | "values" | "widgets" | "device-portrait" | "device-scroll";
  export type HarnessBox = { left: number; top: number; width: number; height: number;   // px, measured to 1/64 on today's build
    window: { width: number; height: number };                                            // 1920 × 1080, widgets 2520 × 1080
    ground: string };                                                                      // what today's stage shows at the canvas's corners
  export const HARNESS_BOXES: Record<HarnessBoxId, HarnessBox>;
  export function parseHarnessQuery(query: Record<string, string | string[] | undefined>):
    { workspaceId: string; dashboardId: string; box: HarnessBoxId } | null;
  // e2e/visual/surface-clock.ts — moved unchanged from tv-safety.visual.spec.ts (one copy for tv-safety and the studio suite)
  export const CLOCK: Date;  export type Tick;
  export async function stopClock(page: Page): Promise<Tick>;
  export async function settle(tick: Tick, ready: Locator, loaded: Locator[]): Promise<void>;
  ```
- The harness renders today's `EditorCanvas` with no selection, no drag, a no-op `dispatch`, at the box, on its ground, `noindex` (the gallery layout's metadata), no shell, no `.studio-page`; for the device boxes today's `PreviewScreen` (the `.device-screen` with its inline size and scale) without the bezel. The tests keep their names, seeds, clock, masks and file names; the canvas tests' target stays the overlay group (`role="group"` named `studio.canvas.label`); the device tests snap `.device-screen`.

- [ ] **Step 1: Measure (a one-off script in the PR, not kept).** On today's build, in the live Studio: the overlay group's `getBoundingClientRect()` for `empty`, `values` (1,920 × 1,080) and `widgets` (2,520 × 1,080), to 1/64 px (expected 1,364 × 768 and 1,764 × 757); the computed `font-family`, `font-size`, `line-height`, `color`, `letter-spacing`, `-webkit-font-smoothing`, `text-rendering`, `color-scheme` that `.editor-canvas` inherits; the colour behind its corners; the same for the 9:16 auto preview on "Portrait TV" and the Phone scroll view's `.device-screen` on `values`. Record the numbers with the commit they came from.
- [ ] **Step 2: Two new images from today's Studio.** Add tests `Studio device preview, portrait, values` and `Studio device preview, scroll, values` to `tv-safety` against the live Studio, snapped on `.device-screen`; `pnpm build && pnpm visual:update tv-safety -g "device preview"`; review both; commit them (`studio-device-portrait-values-chromium.png`, `studio-device-scroll-values-chromium.png`).
- [ ] **Step 3: Failing unit tests.** `boxes.test.ts`: `parseHarnessQuery` gives null for a missing workspace, a missing dashboard, an unknown box and an array value. `page.test.tsx`: `without NETRICS_VISUAL_HARNESS=on the page is not found`. FAIL (module missing). Implement `boxes.ts`, the page and the harness; PASS.
- [ ] **Step 4: Repoint and prove.** Move the clock helpers to `surface-clock.ts` unchanged; point the five tests at `/gallery/studio-canvas?workspace=…&dashboard=…&box=…`. The wall check: PASS (11 passed, the status prints nothing). If a picture differs: find the inherited property or the ground (Step 1's numbers) and set it on the harness box; never edit `tv.css`, never retake an image; if it still differs, stop and report to the owner. Prove the check can fail: shift one box by 1 px, see the comparison fail, restore.
- [ ] **Step 5: Verify and commit.** Local check set; `pnpm e2e tv-mode kiosk-tabs live-screen-journey --project=en --project=de`. Commit, PR (the measured numbers and the five green comparisons in the body).

---

### Task 3: Logic pinned

Depends on: 1. Lane: B. Allowance: 0. Closes: its own issue. Deletes: nothing (code moves).

**Files:**

- Create (each a pure move: same code, same names inside, the view calling it): `se/session/use-studio-save.ts` (from `studio-editor.tsx`: save, save as copy, reload, discard, conflict, the personal-field refusal, freeze); `se/inspector/use-type-change.ts` (from `widget-panel.tsx`'s `TypeField`, lines 454 to 569: the sequence token, the rows consent, the proposed mappings); `se/inspector/fields/use-rows-consent.ts` (`personalQuestion`, `usePersonalConfirmation`, `useRowsWidgetConsent` and the column checks, `rows-fields.tsx:91-181`); `se/inspector/fields/use-table-pick.ts` (from `table-measure-fields.tsx`: choosing a table, pins, proposed mappings, field types); `se/inspector/fields/use-compare-measure.ts` (the state of `CompareMeasureSave` and `CompareMeasureBound`, `compare-measure-fields.tsx`); `se/inspector/use-image-upload.ts` (`uploadProblem`, `useResourceIcons`, the upload, delete and app-icon flows from `image-picker.tsx` and `studio-editor.tsx`'s `onUploadImage`/`onIconImage`); `se/rail/use-add-widget-drag.ts` (`incomingLabel` and the drag from `add-widget-menu.tsx`); `se/rail/use-slide-reorder.ts` (the rail's pointer and Alt+Arrow reorder, on `insertionIndex` and `reorderTarget`); `se/stage/canvas-keys.ts` (`canvasKeyAction` from `editor-canvas.tsx:79`, `clipboardKey` from `canvas-extras.tsx:76`); `se/stage/use-widget-clipboard.ts`, `se/stage/use-unreadable-labels.ts` (from `canvas-extras.tsx`); `se/studio-types.ts` (`StudioCurrency`, `FormatPlacement`, `PickableImage`, `CanvasOutline`, `CanvasDrag`, `CanvasLayoutPage` and the other types other modules import); `se/stage/canvas-geometry.ts` (`freeCells`, `dragOutline` from `editor-canvas.tsx`, pure); `se/inspector/fields/use-metric-choices.ts` (moved from `se/use-metric-choices.ts`); each with its test file beside it
- Modify: the source files above (they import the moved code), and every other importer of a moved symbol (`git grep`): `ws/goals/goal-flyout.tsx`, `ws/goals/goals-table.tsx`, `W/components/goals/goal-form.tsx`, `se/goal-fields.tsx` (imports of `StudioCurrency` and `use-metric-choices`); `ws/goals/goal-flyout.test.tsx:21` and `goals-table.test.tsx:26` (their `vi.mock` path follows the hook to `@/components/studio-editor/inspector/fields/use-metric-choices`); `se/add-widget-menu.tsx`, `se/custom-format.tsx` (`CanvasOutline` from `studio-types.ts`); `W/lib/studio-formats.ts` (gains `formatRatio`, moved from `se/format-attention.tsx`) and its five importers: `ws/dashboards/create-dashboard-flyout.tsx`, `se/custom-format.tsx`, `se/format-preview.tsx`, `se/format-switcher.tsx`, `se/studio-status.tsx`, and `se/format-attention.tsx` itself and its test; the test files split below
- Test (new, for the 13 files without one, for what of them stays logic): `slide-rail` (reorder targets, totals, the 12-slide limit), `inspector` (`themeChoice`, `accentHint` levels), `add-widget-menu` (each blocked type's own reason), `image-picker` (in `use-image-upload.test.ts`), `play-mode` (keys, positions), `slide-settings` (duration bounds, dim), `shared-filters` (mapping rows, orphans), `format-switcher` (`tabKeyTarget`, names), `goal-fields` (the binding after creation), `state-fields`, `use-metric-choices`, `use-draft-product-apps`; `assign-tvs` none (replaced in Task 19)

**Interfaces:**

- Produces: each hook under the name and signature its code has today (the move adds no parameter and renames nothing inside); `useStudioSave` returns what `StudioEditor` used: `{ saving, error, conflict, frozen, save, saveAsCopy, loadTheirs, discard, … }` as today's names. Later tasks import from the new paths only.
- **The split test files and their owners** (cases unchanged, imports pointing at today's modules; the owner rewrites them with its view, an earlier task that moves or deletes a module they import repoints that import):

  | File (from)                                                                                                      | Owner |
  | ---------------------------------------------------------------------------------------------------------------- | ----- |
  | `se/session/studio-session.test.tsx` (session cases of `studio-editor.test.tsx`)                                 | 8     |
  | `se/bar/bar-i18n.test.tsx` (the toolbar's cases of `studio-i18n.test.tsx`)                                       | 8     |
  | `se/bar/live-indicator.test.tsx`, `se/session/store-update.test.tsx` (from `studio-status.test.tsx`)             | 8     |
  | `se/bar/format-attention.test.tsx` (from `se/format-attention.test.tsx`)                                         | 8     |
  | `se/rail/slide-rail.test.tsx`, `se/rail/rail-i18n.test.tsx`                                                      | 10    |
  | `se/stage/canvas.test.tsx` (`editor-canvas.test.tsx`, the canvas cases of `canvas-extras.test.tsx`)              | 9, 11 |
  | `se/stage/stage-status.test.tsx` (`CanvasHead`, `StatusLine`, `freeCells` cases), `se/stage/stage-i18n.test.tsx` | 11    |
  | `se/inspector/inspector.test.tsx`, `se/inspector/widget-panel.test.tsx`, `se/inspector/inspector-i18n.test.tsx`  | 13    |

  A case that renders modules of two regions goes to the file of the region rebuilt last (inspector, then stage, then rail, then session). The `assignmentChanges` case of `studio-editor.test.tsx` moves to `W/lib/screens.test.ts` (it tests `@/lib/screens`), so Task 19 can delete `assign-tvs.tsx`.

- [ ] **Step 1: Tests against today's code, then the move.** For each hook, write its tests first against the code where it is today (export it if needed), green; then move it and keep them green. The cases (each names its issue): `use-studio-save`: `a 409 version_conflict sets the conflict and keeps the draft` (#1022); `a refusal for personal fields selects the slide and the widget, asks, and confirms only the asked fields while the widget still shows the refused source and columns` for Save and for Save as a copy (#948); `the draft is frozen while saving and unfrozen after, on success and failure`; `a pending check refuses Save, Discard, Load theirs and the copy` (#1022). `use-type-change`: `a newer choice drops the pending change`; `another widget selected drops it`; `the inspector unmounting drops it`; `a rows type waits for its consent and is dropped on Cancel`; `proposed mappings come along into the filters as they are when the change lands` (#947). `use-rows-consent`: today's cases plus `a refused source is not confirmed for a changed column list` (#948). `use-table-pick`: `a pinned version stays pinned`; `proposed mappings are dispatched with the table`; `field types from the answer are recorded`; `table_field_changed refuses and says which field` (#947). `use-compare-measure`: each step of the flow (check, preview, create, open the model, check again, start over, bound) and each refusal (#508). `use-image-upload`: `an upload whose target changed is dropped`; `delete is refused while in use`; `an app icon joins the images` (#1035). Goal binding: `a created goal binds the widget`. `canvas-keys`: each key and modifier of today's tables. `use-add-widget-drag`: `a drop on an occupied cell is refused and announces "No room there"`. `resetFormat is one undo step` (reducer test, for Task 12's Back to auto).
- [ ] **Step 2: Prove they can fail.** For each hook, comment out its guard (the sequence token check, the `isCurrent` test, the freeze) and run its test: FAIL; restore. Note the mutation per hook in the PR.
- [ ] **Step 3: Split the test files** as the table says (cases unchanged; `pnpm test apps/web` runs the same number of cases plus the new ones), the type, geometry and `formatRatio` moves; `pnpm test ws/goals` green with the mocks at their new path.
- [ ] **Step 4: Verify and commit.** Local check set; the 24 Studio journeys and `goals-journey`, `create-dashboard-journey` in both projects; `git status --porcelain e2e/visual/__screenshots__` prints nothing. Commit, PR.

---

### Task 4: Package: `StageFrame`

Depends on: 1. Lane: C. Allowance: 10. Closes: its own issue. Deletes: nothing.

**Files:**

- Create: `UI/components/stage-frame.tsx`, `stage-frame.test.tsx`, `UI/components/pane-divider.tsx`, `pane-divider.test.tsx`; `W/app/gallery/stage-frame/page.tsx`, `stage-frame-demo.tsx`; `e2e/shell-stage-frame.spec.ts`
- Modify: `UI/components/split-pane.tsx` (its divider becomes `PaneDivider`), `UI/lib/split-ratio.ts` (+ px helpers), `UI/lib/breakpoints.ts` (+ `xwide: 1440`), `UI/styles/styles.css` (`--breakpoint-xwide: 1440px` only), `UI/styles/styles.test.ts` if it lists the breakpoints, `W/app/tailwind-theme.test.ts` ("has the four screens" becomes five, with `xwide:flex` at 1,440 px), `packages/ui/package.json` (`"./components/pane-divider": null`), `UI/lib/package-map.test.ts` (the key in its exact `exports` list, and a case "keeps the pane divider internal"), `packages/ui/README.md` (section "Stage frame"; the token table's `xwide`), `W/app/gallery/page.tsx` (index link, appended), `W/messages/gallery/{en,de}.ts` (`gallery.stageFrame`), `e2e/visual/gallery.visual.spec.ts` (the page's test, appended)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type StageSheet = "peek" | "half" | "full";
  export type StageFrameLayout = "wide" | "narrow" | "sheet" | "stack";   // ≥1440 | 1020–1439 | 720–1019 | <720
  export type StageFrameProps = NativeAttributes & {
    bar: ReactNode; banner?: ReactNode;
    rail: ReactNode; stage: ReactNode; inspector: ReactNode;
    railLabel: string; stageLabel: string; inspectorLabel: string;          // <nav>, <section>, <aside>
    railCollapsed: boolean; onRailCollapsedChange: (collapsed: boolean) => void;
    inspectorCollapsed: boolean; onInspectorCollapsedChange: (collapsed: boolean) => void;
    inspectorWidth: number; onInspectorWidthChange: (px: number) => void; inspectorWidthLimits: readonly [number, number];
    sheet: StageSheet; onSheetChange: (sheet: StageSheet) => void; sheetTitle: ReactNode;
    labels: { divider: string; sheetHandle: string; sheetExpand: string; sheetCollapse: string };
    busy?: boolean;                                // rail, stage and inspector `inert`; the bar and the banner stay live (a save in flight)
  };
  export function StageFrame(props: StageFrameProps): ReactElement;
  export function useStageFrameLayout(): { layout: StageFrameLayout; compactRail: boolean };   // inside a StageFrame; data-compact on the rail
  // UI/lib/split-ratio.ts
  export function clampWidth(px: number, limits: readonly [number, number]): number;
  export function widthAfterKey(px: number, key: string, limits: readonly [number, number], step?: number): number;  // arrows ±16, Home, End
  // UI/components/pane-divider.tsx (internal): role="separator", aria-valuenow, one onCommit per key, double click or finished drag
  ```
- Regions by width exactly as the spec's table (call 2): rail 208 px from 1,440 (collapsible to 0), compact 88 px from 720; inspector docked 352 px default, 304 to 480 by the divider from 1,440, 304 px without divider from 1,020, a sheet from 720 to 1,019 (`peek` 72 px, `half` 50 %, `full` the frame's height less 112 px, the stage `inert` at `full`); stage padding 24 px from 1,440, 16 px below; the stage never under 360 px (the inspector shrinks to its minimum, then the rail goes compact); below 720 px one column (`stack`). The sheet is not modal; Escape inside it moves it to `peek` and the focus to the handle; the handle cycles peek → half → full → half on Enter or Space and follows a vertical drag with a 4 px threshold; height animates with `duration-base ease-standard`, nothing under reduced motion.
- **The inspector keeps its place in the React tree at every layout** (sheet and docked differ by classes and attributes only), so nothing inside it remounts when the layout changes (Review Focus 1).
- Shared component callers: `SplitPane` is used by the Data editors' `EditorFrame` (`W/components/data/editor/editor-frame.tsx`) and the gallery's split-pane section. Checked by `split-pane.test.tsx` unchanged and green, `pnpm e2e shell-split-pane editor-frame data-journey --project=en --project=de`, and no `split-pane` or `editor-frame` gallery PNG changing.

- [ ] **Step 1: Failing unit tests** (jsdom, `matchMedia` mocked per width). `stage-frame.test.tsx`: `useStageFrameLayout at 719, 720, 1019, 1020, 1439, 1440 and 1920 px` (layout value, `compactRail`, inspector docked or sheet); `the divider keeps 304 to 480 and calls onInspectorWidthChange once per key, once per double click, once per finished drag, never per move`; `the sheet's detents by Enter and by a drag past 4 px, settling on the nearest`; `Escape in the sheet goes to peek and focuses the handle`; `nothing behind the sheet is inert at half; the stage is inert at full`; `a stateful child of inspector keeps its state from 1,439 to 1,440 and from 1,020 to 1,019` (a counter component; Review Focus 1); `busy makes rail, stage and inspector inert, not the bar`; the three landmarks with their labels; native attributes; prop naming. `pane-divider.test.tsx` and `split-ratio` px cases. FAIL (modules missing). In a browser, `e2e/shell-stage-frame.spec.ts` on the gallery page (en, de; `gotoReady`, `hydrated` on the divider): `at 1,920 px the rail is 208 and the inspector 352 px wide`; `at 1,280 px the rail is 88 and the inspector 304`; `in a 900 px wide container (the page's `?container=900`) at a 1,920 px window the stage keeps 360 px: the inspector is at its minimum and the rail compact`; `at 1,020 px nothing scrolls sideways`; `at 768 px the sheet at half ends the stage at its top edge`. FAIL (page missing).
- [ ] **Step 2: Implement**, `SplitPane` on `PaneDivider`. `pnpm test packages/ui` PASS, `split-pane.test.tsx` untouched.
- [ ] **Step 3: Gallery page** `/gallery/stage-frame`: long German labels in the bar, twelve rail rows, a 16:9 box that fits, a long inspector form with a pinned footer, a banner, both collapsed states, the sheet at each detent below 1,020 (the visual test shows `half` at tablet), and a `?container=900` variant for the journey. The visual test is titled `stage frame <variant id>`, as the gallery's other frame pages are. README section "Stage frame" and `xwide` in the token table.
- [ ] **Step 4: Visual and callers.** `pnpm build && NETRICS_VISUAL_SUITE=gallery pnpm visual:update -g "stage frame"`; look at each of the 10; `NETRICS_VISUAL_SUITE=gallery pnpm visual` (no other gallery PNG changes); the caller journeys above. Commit, PR.

---

### Task 5: Package: inspector parts and controls

Depends on: 1. Lane: A. Allowance: 72. Closes: #1303 (with Task 18's use). Deletes: nothing.

**Files:**

- Create: `UI/components/{inspector-panel,inspector-section,number-field,slider}.tsx` with tests; `W/app/gallery/sections/{inspector,inspector-examples,inspector-controls,inspector-controls-examples}.tsx`
- Modify: `UI/components/select.tsx` (+ `group`, `loadError`), `combobox.tsx` (+ option `group`, `leading`), `segmented-control.tsx` (+ `width`, option `icon` and `labelHidden`), their tests; `W/app/gallery/sections/form-examples.tsx` (a grouped `Select`, a `Select` with a load error, a grouped `Combobox` with marks); `W/app/gallery/page.tsx`, `W/messages/gallery/{en,de}.ts` (`gallery.inspector`, `gallery.inspectorControls`), `e2e/visual/gallery.visual.spec.ts` (`inspector`, `inspector-controls` appended to `SECTIONS` and `WITHOUT_WIDE`), `packages/ui/README.md` (their sections)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type InspectorPanelProps = NativeAttributes & { title: string; description?: ReactNode; icon?: IconName; actions?: ReactNode;
    notes?: ReactNode; children: ReactNode; footer?: ReactNode };      // head, notes, body (20 px sides, 16 px between fields), pinned footer
  export type InspectorSectionProps = NativeAttributes & { title: string; description?: ReactNode; actions?: ReactNode; children: ReactNode }
    & ({ collapsible?: false } | { collapsible: true; open: boolean; onOpenChange(open: boolean): void } | { collapsible: true; defaultOpen?: boolean });
  export type NumberFieldProps = Omit<InputProps, "type" | "value" | "onChange"> & { value: number | null; onValueChange(value: number | null): void;
    onTextChange?: (text: string, value: number | null) => void;      // an unfinished text, as ColorField's
    min?: number; max?: number; step?: number; unit?: string; labels: { increment: string; decrement: string } };
  // ArrowUp/Down by step, PageUp/Down by 10 × step; a text that is not a number in range is reported, never committed
  export type SliderProps = NativeAttributes & { label: string; value: number; onValueChange(value: number): void;
    min: number; max: number; step?: number; valueText?: (value: number) => string; disabled?: boolean };   // Base UI Slider
  SelectOption: + group?: string       // consecutive options with one group under its label
  SelectProps:  + loadError?: string; retryLabel?: string; onRetry?: () => void   // as Combobox's
  ComboboxOption: + group?: string; leading?: ReactNode   // leading: decorative, aria-hidden (a ConnectorMark)
  SegmentedControlProps: + width?: "auto" | "full"        // "full": every segment shares the width below the phone breakpoint (#1303)
  SegmentedOption: + icon?: IconName; labelHidden?: boolean   // labelHidden: the label is the segment's name and its tooltip
  ```
- Shared component callers: `Select` (41 files under `W`), `Combobox` (14), `SegmentedControl` (7 and the gallery's `form-examples.tsx`: `dash/display-mode-switch.tsx`, `components/custom-api/step-request.tsx`, `request-body.tsx`, `components/data/fields/expression-field.tsx`, `condition-builder.tsx`, `components/shell/theme-setting.tsx`, `language-setting.tsx`). Every addition is optional and changes nothing when absent: their unit tests unchanged and green; `pnpm visual` (all suites) changes no PNG but the form section's; `pnpm e2e custom-api-journey model-editor-journey settings-journey shell-menus --project=en --project=de`.

- [ ] **Step 1: Failing tests.** `number-field.test.tsx`: `shows the unit inside the field`; `ArrowUp adds step, PageUp 10 × step, both stop at max`; `the stepper buttons are named by labels and disabled at the limits`; `"1," and "abc" are reported by onTextChange with null and never reach onValueChange`; `a value outside min/max is reported, not committed`. `slider.test.tsx`: `valueText is the aria-valuetext`; keys. `inspector-panel.test.tsx`: `the footer is outside the scrolling body`; `title is the h2 and description its description`. `inspector-section.test.tsx`: `collapsible opens and closes by its head and keeps actions outside the toggle`. `select.test.tsx`: `options with one group render under its label`; `loadError replaces the options with the message and Try again calls onRetry`. `combobox.test.tsx`: `groups`; `leading is aria-hidden`. `segmented-control.test.tsx`: `width full below 720 px`; `an icon segment with labelHidden is named by its label and shows it as a tooltip`. Native attributes and prop naming for each new part. FAIL.
- [ ] **Step 2: Implement; gallery sections** with long English and German text in both themes: `inspector` (a short and a long panel, with tabs, with a footer, 304 and 480 px wide), `inspector-controls` (`NumberField` empty, with unit, at the limits, invalid, disabled; `Slider`; `SegmentedControl` icons with existing icon names and `width="full"`). README sections.
- [ ] **Step 3: Visual and callers.** `pnpm build && NETRICS_VISUAL_SECTIONS=inspector,inspector-controls,form NETRICS_VISUAL_SUITE=gallery pnpm visual:update`; look at each new image and each retaken form image; `pnpm visual` (all suites; `git status --porcelain e2e/visual/__screenshots__` lists only `gallery.visual.spec` files of these three sections); the caller journeys. Commit, PR.

---

### Task 6: Package: `FileDrop`, `DeviceFrame`, icons, canvas tokens

Depends on: 1. Lane: C. Allowance: 36. Closes: its own issue. Deletes: nothing.

**Files:**

- Create: `UI/components/{file-drop,device-frame}.tsx` with tests; `W/app/gallery/sections/{editor-parts,editor-parts-examples}.tsx`
- Modify: `UI/components/icon.tsx` (the spec's new names: `undo`, `redo`, `play`, `pause`, `grip`, `paste`, `duplicate`, `reset`, `grid`, `upload`, `image`, `panel-start`, `panel-end`, `fullscreen`, `fullscreen-exit`, `arrow-up`, `arrow-down`, `align-start`, `align-center`, `align-end`, `filter`, and `widget-metric`, `widget-line`, `widget-bar`, `widget-image`, `widget-text`, `widget-clock`, `widget-table`, `widget-status`, `widget-compare`, `widget-countdown`, `widget-gauge`, `widget-review`, `widget-measure`, `widget-items`, `widget-state`, `widget-rows`; all Lucide), `UI/styles/tokens.css` (`--canvas-grid: rgb(138 145 156 / 12%)`, `--canvas-grid-strong: rgb(138 145 156 / 40%)`, the same in both themes), `UI/styles/tokens.test.ts` (the two as non-text tokens), `UI/styles/styles.css` (`--animate-fade-in` only: `duration-slow`, nothing under reduced motion), `W/app/gallery/sections/icons.tsx` and `tokens.tsx`, `W/app/gallery/page.tsx`, `W/messages/gallery/{en,de}.ts` (`gallery.editorParts`), `e2e/visual/gallery.visual.spec.ts` (`editor-parts` appended to `SECTIONS` and `WITHOUT_WIDE`), `packages/ui/README.md`

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type FileDropProps = NativeAttributes & { label: string; description?: ReactNode; buttonLabel: string; accept: readonly string[];
    maxBytes: number; onFiles(files: File[]): void; error?: string; disabled?: boolean;
    labels: { wrongType: string; tooLarge: string } };     // the refusal shown as `error` when the caller passes none
  // a drop zone that is also a button opening the file chooser; a wrong type or size is refused, onFiles not called
  export type DeviceFrameProps = NativeAttributes & { kind: "tv" | "monitor" | "tablet" | "phone"; orientation: "landscape" | "portrait";
    frame?: "bezel" | "none"; label?: string; children: ReactNode };   // only the bezel, stand and label, in tokens, light and dark
  ```
- `DeviceFrame` passes `children` (the app's `.device-screen`) through untouched: no class, style or wrapper is added to the child.

- [ ] **Step 1: Failing tests.** `file-drop.test.tsx`: `a PNG of 1 MiB is accepted`; `a GIF is refused with wrongType and onFiles is not called`; `1 MiB + 1 byte is refused with tooLarge`; `Enter opens the chooser`; `disabled ignores a drop`. `device-frame.test.tsx`: `each kind and orientation renders its bezel`; `frame none renders the child alone`; `the child element is the same node with no attribute added`. `tokens.test.ts`: the two canvas tokens equal in both themes. Icons: `every new name renders`. FAIL.
- [ ] **Step 2: Implement; gallery section** `editor-parts` (`FileDrop` idle, dragging over, refused, disabled; `DeviceFrame` each kind and orientation with a placeholder screen); the icons and tokens sections show the additions.
- [ ] **Step 3: Visual.** `pnpm build && NETRICS_VISUAL_SECTIONS=editor-parts,icons,tokens NETRICS_VISUAL_SUITE=gallery pnpm visual:update`; look at each; `NETRICS_VISUAL_SUITE=gallery pnpm visual`. Commit, PR.

---

### Task 7: Route, states, context, the `studio` suite

Depends on: 2, 3, 4. Lane: B. Allowance: 20. Closes: #1396; touches #1390 (the Studio's half; comment on the issue that TV mode's half stays open). Deletes: `dash/loading.tsx`, `dash/error.tsx` (moved to `tv/`).

**Files:**

- Create: `dash/studio/load.ts`, `load.test.ts`; `dash/studio/error.tsx`, `error.test.tsx` (with the Studio case from `dash/error.test.tsx`); `dash/studio/not-found.tsx`; `dash/studio/(editor)/layout.tsx`, `(editor)/loading.tsx`, `(editor)/page.tsx` (moved from `dash/studio/page.tsx`, its reads split); `se/context/studio-context.tsx`, `se/context/use-studio-catalogs.ts` with tests; `e2e/studio-states-journey.spec.ts`; `W/app/gallery/studio-states/page.tsx` (renders the real loading and error exports, `?state=loading|error`); `e2e/visual/studio-seed.ts`, `studio-page.ts`, `studio-states.visual.spec.ts`
- Move unchanged (`git mv`): `dash/loading.tsx` → `dash/tv/loading.tsx`, `dash/error.tsx` → `dash/tv/error.tsx`, `dash/error.test.tsx` → `dash/tv/error.test.tsx` (its Studio case to `studio/error.test.tsx`)
- Modify: `app-boundaries.test.ts` (below); `ws/dashboards/route-boundaries.test.ts` ("puts no boundary file inside [dashboardId] but its own" asserts that `[dashboardId]/` holds none; `tv/` and `studio/` are the root guard's); `W/lib/screen-surface.ts` (its comment's file list only); `eslint.config.mjs` (`LEGACY_WEB` loses `dash/error.tsx`, `dash/loading.tsx`, `dash/studio/page.tsx`; `DASHBOARD_SURFACES_WEB` gains `dash/tv/loading.tsx`, `dash/tv/error.tsx`); `W/lib/api.ts` (`fetchProjects`, `fetchCurrencyConversion`); `se/studio-editor.tsx` (props → `StudioContext`); `W/messages/studio/{en,de}.ts` (`studio.states`); `e2e/visual/suite.ts`, `suite.test.ts`, `e2e/visual/variants.ts` (`pageVariants` gains `checks`), `.github/workflows/ci.yml` (five rows: `{ project: chromium, suite: studio, shard: 1..3, shards: 3 }`, and one each for WebKit and Firefox; the aggregate `visual` already reads the whole matrix). `CLAUDE.md` is not edited here (Task 22 writes the suite list); `suite.ts`'s doc comment names `studio`

**Interfaces:**

- Consumes: Task 2 (`surface-clock.ts`), Task 3 (the moved hooks), Task 4 (`StageFrame` for the skeleton).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // dash/studio/load.ts — server; React cache(), so layout and page read once per request
  export const loadStudioMembership: (workspaceId: string) => Promise<WorkspaceMembership | null>;
  export const loadStudioDashboard: (workspaceId: string, dashboardId: string) => Promise<DashboardResponse | null>;
  // W/lib/api.ts — browser reads of reads the page does on the server; no endpoint changes
  export function fetchProjects(workspaceId: string): Promise<ProjectListResponse>;
  export function fetchCurrencyConversion(workspaceId: string): Promise<CurrencyConversionResponse>;
  // se/context/studio-context.tsx
  export type StudioCatalog<T> = { value: T | null; loadError: string | null; retry(): void };   // value null: the read failed
  export type StudioContextValue = { workspaceId: string; dashboardId: string; locale: Locale; timeZone: string;
    can: { manageDevices: boolean; createGoals: boolean; publishData: boolean };
    dispatch: Dispatch<StudioAction>; catalogs: StudioCatalogs; trackEdit: ReturnType<typeof useTrackEdit> };
  export type StudioCatalogs = { metrics; connections; themes; images; models; tables; productApps;     // essential, as today
    projects: StudioCatalog<Project[]>; devices: StudioCatalog<Device[]>; currency: StudioCatalog<StudioCurrency>;
    goals: StudioCatalog<Goal[]>; storeUpdate: StoreUpdateNote | null; connectors: as today };
  export function StudioProvider(props: { value: StudioContextValue; children: ReactNode }): ReactElement;
  export function useStudio(): StudioContextValue;
  // e2e/visual/studio-page.ts
  export const STUDIO_VARIANTS: readonly string[];   // the eight ids of Global Constraints (ten images with the other engines)
  export function studioVariants(body: (v: Variant) => void, extra?: readonly string[]): void;
  // pageVariants([...STUDIO_VARIANTS, ...extra], body, { checks: ["laptop-en-light", "laptop-en-dark"] })
  // e2e/visual/variants.ts
  export function pageVariants(ids: readonly string[], body: (v: Variant) => void, options?: { checks?: readonly string[] }): void;
  // checks: the check variants that get a check-only test when not snapped (default CHECK_VARIANTS, as today)
  export async function openStudioState(page: Page, v: Variant, seed?: StudioSeedOptions): Promise<StudioSeed>;
  export const STAGE = '[data-testid="studio-stage"]', INSPECTOR = '[data-testid="studio-inspector"]', RAIL = '[data-testid="studio-rail"]';
  export const SURFACE_AXE_EXCLUDE = [".editor-canvas", ".device-screen", ".play-mode"];   // axeExclude of every studio state
  // e2e/visual/studio-seed.ts — on values-dashboard.ts; every option a state in this plan needs, so later tasks do not edit it
  export type StudioSeedOptions = { locale?: Locale; role?: "owner" | "editor"; slides?: "values" | "empty-slide" | "custom-9x16";
    widget?: "metric" | "compare" | "measure-table" | "rows" | "gauge" | null;   // selected on open
    problems?: boolean; conflict?: boolean; filters?: boolean; screens?: boolean; salt?: string };
  export type StudioSeed = AreaSeed & { dashboardId: string; names: Record<string, string> };
  // e2e/visual/suite.ts: VisualSuite gains "studio" = "**/studio*.visual.spec.ts"; "pages" ignores it
  ```
- Route: `studio/(editor)/layout.tsx` reads `loadStudioMembership` and `loadStudioDashboard`, calls `notFound()` for an unknown dashboard or non-member before anything streams, redirects without `dashboards:update` to the dashboard page and an archived original to `studioViewOnlyPath`, and sets the metadata title from `studio.editor.pageTitle`. `studio/not-found.tsx`: `PageState kind="not-found"` "This dashboard does not exist" / "It may have been deleted." / "Back to dashboards". `studio/error.tsx`: `PageState kind="error"` "The Studio could not be opened", "Try again" (Next's `reset`; the focus to the title after a failed retry), secondary "Back to the dashboard" (or "Back to dashboards" when the dashboard could not be read). `(editor)/loading.tsx`: the frame's skeleton (a `Skeleton` name in the bar, disabled button shapes, three thumbnail skeletons, a 16:9 `Skeleton`, an inspector title and four field skeletons; review mode's shape below 720 px), `aria-busy`, named "Loading the Studio". `(editor)/page.tsx`: the essential reads (workspace, themes, metrics, connections, images) as today; projects, devices (with `devices:manage`), currency conversion, goals, template installs and connectors each `.catch(() => null)`; the dashboards list stays until Task 19. TV mode gets no layout.
- `app-boundaries.test.ts`, rewritten cases: `ALLOWED_ON_SURFACE_PATHS` holds `not-found.tsx`, `global-error.tsx`, `…/tv/loading.tsx`, `…/tv/error.tsx`, `…/studio/not-found.tsx`, `…/studio/error.tsx`, `…/studio/(editor)/loading.tsx`; `[dashboardId]/` holds no boundary file; "puts none in … folders" keeps the kiosk and `(screen)/` and checks that `tv/` holds exactly its two and the Studio exactly its three; the first `it.each` compares the files found on each surface's path with that surface's own allowed set (TV: the root two and `tv/`'s two; the Studio: the root two and its three; the kiosk: the root two), not the whole set; `nearest()` for the Studio starts at `(editor)/`; the surface-boundary cases: `tv: its own error and loading, the app's not-found`, `studio: its own error, loading and not-found`; "`%s has a page`" finds the Studio's page under `(editor)/`.

- [ ] **Step 1: Failing tests (seen failing on today's code).** `studio-states-journey` (en, de): `an unknown dashboard in the Studio answers 404 and shows "This dashboard does not exist" with "Back to dashboards"` (assert `response.status()`; today 200); `TV mode's unknown dashboard still shows its one line` (status not asserted); `a viewer is sent to the dashboard page`; `the page title is "Studio" in English and German`; `one load of the Studio sends one GET for the dashboard` (the API requests counted with `page.on("request")` on the API origin). `studio/error.test.tsx`: `the error state offers Try again and the way back, and focuses the title after a failed retry`. `load.test.ts`: `loadStudioDashboard and loadStudioMembership are module-level cache() wrappers` (React's `cache` passes calls through outside `react-server`, so the once-per-request read is the journey's to prove). `use-studio-catalogs.test.ts`: `each degradable catalog failing gives null and its load error; retry reads it again in the browser` (Review Focus 5). FAIL.
- [ ] **Step 2: Implement** the route, the moves, the context (`StudioEditor` reads `useStudio()` instead of twenty props; behaviour unchanged), the two browser reads, the guard rewrite. `pnpm test app-boundaries.test.ts` PASS; mutate (put a `loading.tsx` back at `[dashboardId]/`) → FAIL; restore. A component test renders `(editor)/page.tsx`'s editor with each degradable read null: `the editor renders and the control shows its load error` (Review Focus 5).
- [ ] **Step 3: The suite.** `suite.ts` (`studio`), its test (`"studio" matches studio-states.visual.spec.ts and not tv-safety`; the existing `"pages" ignores gallery, build and admin` becomes `… build, admin and studio`), the CI rows, `pageVariants`' `checks`, seed and `studio-page.ts`. States in `studio-states.visual.spec.ts` (`forEachPageVariant`, on `/gallery/studio-states`, `checkAreaPage` with `viewport: true` and the state's root as `target`): `studio-loading` (the skeleton; review mode's shape on the phone) and `studio-error` (the `PageState` with both actions). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update`; look at all 20; `NETRICS_VISUAL_SUITE=studio pnpm visual`.
- [ ] **Step 4: Verify and commit.** Local check set; the 24 Studio journeys, `tv-mode`, `kiosk-tabs`, `live-screen-journey`; the wall check with the tv-safety check printing nothing. Commit, PR.

---

### Task 8: Frame and session

Depends on: 2, 4, 5, 7. Lane: C. Allowance: 20. Closes: #848 (with Task 19's flyouts), #1035 items 2 and 4. Deletes: `se/studio-status.tsx` (its `LiveIndicator` and `StoreUpdateNote` move into `bar/` and the banner; `CanvasHead` and `StatusLine` move unchanged to `se/stage/canvas-status.tsx` until Task 11), `se/format-attention.tsx` (to `bar/`), the two `Problems` components and `inspector-problems` (into `StudioProblems`), the window key listeners of `studio-editor.tsx` and of `use-widget-clipboard.ts`, the page-level `<div className="studio-page">` and `StudioEditor`'s `<div className="studio">` root ("Surface roots, task by task").

**Files:**

- Create: `se/bar/{studio-bar,live-indicator,format-attention}.tsx`; `se/session/{use-unsaved-work.ts,unfinished-texts.ts,use-studio-shortcuts.ts,studio-banner.tsx,use-online.ts,use-removal-notice.ts}` with tests; `se/session/use-sheet-follow.ts` with test; `se/inspector/studio-problems.tsx` with test; the region entries `se/rail/slide-rail.tsx`, `se/stage/stage.tsx`, `se/inspector/inspector.tsx`, plus `se/stage/studio-filter-bar.tsx` (today's `DashboardFilters` with today's `valuesFrom`, at the top of the stage region; Task 18 owns it) and `se/bar/legacy-layers.tsx` (today's `PlayMode` and `AssignTvs`; Task 19 owns it), each rendering today's component from context inside the legacy wrapper `<div className="studio-page studio">` and keeping its test id; `se/stage/canvas-status.tsx` (moved, unchanged); `e2e/studio-guard-journey.spec.ts`; `e2e/visual/studio-banner.visual.spec.ts`
- Modify: `se/studio-editor.tsx` (providers, `StageFrame`, nothing else; ≈200 lines), `se/session/use-studio-save.ts` (Save refuses on the registry; the banner state), `se/stage/use-widget-clipboard.ts` (its window listener goes; `useStudioShortcuts` calls `copy`, `paste` and `duplicate`), `W/lib/studio-document.ts` and its test (`StudioState.revision`), `W/lib/studio-pending.ts` (`track` notifies on start), Task 3's split tests whose modules move here: `se/bar/live-indicator.test.tsx`, `se/bar/format-attention.test.tsx`, `se/session/store-update.test.tsx` (its 11E cases join `studio-banner.test.tsx`), `se/stage/stage-status.test.tsx` (imports from `canvas-status.tsx`), `se/session/studio-session.test.tsx`, `se/bar/bar-i18n.test.tsx`, `UI/lib/layer-stack.ts` (`isAnyLayerOpen`), `dash/studio/(editor)/page.tsx` (`<Page width="full" fill>`, no `studio.css` import change yet), `W/messages/studio/{en,de}.ts` (`studio.bar`, `studio.banner`, `studio.session`), `e2e/support/studio.ts` (bar functions), `e2e/shell-layers-studio.spec.ts` (appended)

**Interfaces:**

- Consumes: Tasks 4 (`StageFrame`, `useStageFrameLayout`), 5 (the inspector entry wraps today's inspector in an `InspectorPanel`, so the tablet sheet has a head and a title), 7 (`useStudio`), 3 (`useStudioSave`).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // se/session/unfinished-texts.ts — pure store; formula drafts live here under formulaDraftKey(widgetId)
  export type UnfinishedText = { key: string; widgetId: string | null; slideId: string | null; tab: InspectorTab; fieldId: string; text: string; label: string };
  export type InspectorTab = "data" | "style" | "layout" | "slide" | "filters" | "dashboard";
  export function unfinishedTexts(): { set(entry: UnfinishedText): void; clear(key: string): void; clearWidget(widgetId: string): void;
    readonly items: readonly UnfinishedText[]; subscribe(listener: () => void): () => void };
  export function useUnfinishedText(key: string): { report(entry: Omit<UnfinishedText, "key"> | null): void };   // null clears
  export function unfinishedIssues(items: readonly UnfinishedText[], t: T): IssueListItem[];   // target = fieldId
  // se/session/use-unsaved-work.ts
  export type UnsavedReason = "draft" | "formula" | "unfinished" | "pending" | "saving";
  export function useUnsavedWork(): { dirty: boolean; reasons: UnsavedReason[]; chip: "saved" | "unsaved" | "saving" | "checking" | "offline" };
  // registers useLeaveGuard(dirty, message, { history: true }) with the spec's three messages (call 23)
  // se/session/use-studio-shortcuts.ts
  export function useStudioShortcuts(handlers: { save(): void; undo(): void; redo(): void; copy(): void; paste(): void; duplicate(): void },
    options: { playing: boolean }): void;   // one document keydown listener; nothing while isAnyLayerOpen() or playing;
                                            // undo, redo and the clipboard not from a text field; save from a field; no key without a modifier
  // se/session/studio-banner.tsx
  export type BannerKind = "conflict" | "refused" | "unreachable" | "lists" | "store-update";
  export const BANNER_PRIORITY: readonly BannerKind[];   // in that order (call 9)
  export function pickBanner(active: ReadonlySet<BannerKind>): BannerKind | null;
  // se/inspector/studio-problems.tsx
  export function StudioProblems(props: { problems: readonly StudioProblem[]; extra?: readonly IssueListItem[]; title: string }): ReactElement;
  // onReveal selects the slide and the widget, switches the inspector's tab, opens the sheet to half below 1,020; IssueList moves the focus
  // W/lib/studio-document.ts
  StudioState: + revision: number;   // advanced by every change of draft or history (edit, undo, redo, discard, reload, saved); never capped
  // se/session/use-removal-notice.ts — every "X deleted." notice with Undo (rail, stage, inspector, filters)
  export function useRemovalNotice(): (input: { text: string }) => void;
  // records state.revision right after the deletion; the notice's Undo dispatches undo only while the revision is still that one and
  // the Studio is mounted, else the action is disabled; one press only (not past.length: the history is capped at 100)
  // se/session/use-sheet-follow.ts — pure decision + hook; the tablet sheet's rule from this task on (Task 20 only adds touch and review mode)
  export function nextSheet(current: StageSheet, event: "open" | "select" | "deselect", collapsedSinceLastSelection: boolean): StageSheet;
  // open: peek, or half when the Studio opens with a widget selected; select: peek → half, unless the person collapsed it to peek
  // within the last selection; never moves full down; deselect: unchanged
  // context additions (studio-context.tsx): incoming outline, inspector tab and sheet, registry
  StudioContextValue: + incoming: CanvasOutline | null; setIncoming(o: CanvasOutline | null): void;
    + inspectorTab: InspectorTab; setInspectorTab(tab: InspectorTab): void; + sheet: StageSheet; setSheet(s: StageSheet): void;
    + unfinished: ReturnType<typeof unfinishedTexts>;
  // UI/lib/layer-stack.ts
  export function isAnyLayerOpen(): boolean;   // layers.size > 0
  ```
- The bar, from start to end, exactly as the spec's "The top bar" (rail toggle from 1,020; Back as a quiet link from 1,020 and an `IconButton` below; the name as the `h1` with `Truncate` and `tabIndex` -1; the state chip `StatusChip` `aria-live="polite"`: "Saved" `neutral`, "Unsaved changes" `warning`, "Saving…" and "Checking…" with a `Spinner`, "Offline" `error`; formats to check; the live indicator from 1,280 px; Undo and Redo with `Kbd` tooltips; Play and Show on screens from 1,020 (still opening today's layers until Task 19; without `devices:manage` disabled with "Your role cannot choose screens."); Save with its four reasons; More with Discard, Keyboard shortcuts (a `Popover` with the spec's list), Open dashboard page, the template update item, and below 1,020 Play, Show on screens and the live line; the inspector toggle). The "edits still being checked" banner goes.
- The banner slot by `BANNER_PRIORITY` with the spec's texts; priorities 1 to 3 take the focus (title, `tabIndex` -1). Results are notices ("Saved.", "Saved as a copy.", "Changes discarded.", "Loaded the saved version."); the personal-field refusal asks and then notifies "Confirmed. Save again." or "Confirmed. Choose Save mine as a copy again." (#1035 item 4).
- `StudioEditor` passes `busy={saving}` to `StageFrame` (#9: the rail, stage and inspector `inert` while a save runs, the bar live).
- The Studio's filter bar lives at the top of the stage region, above the stage head, in `se/stage/studio-filter-bar.tsx`; it renders nothing without shared filters, as today. Task 18 replaces its content with `DashboardFilterBar`.
- Save refuses while `unfinished.items` is not empty (the banner's `IssueList` lists them) **and** while `reportInvalidFormat(document)` finds a legacy format editor's partial code (kept beside the registry until Task 16).
- `pending.track` notifies subscribers when work starts as well as when it settles; the chip reads it (#1035 item 2).

- [ ] **Step 1: Failing tests (each fix seen failing first).** `studio-pending.test.ts`: `a subscriber hears the start of tracked work` (FAIL today: settle only). `use-unsaved-work.test.tsx`: each reason alone makes it dirty; `the message while saving says the save finishes on its own`; `while a check runs on a clean draft it says the result is lost`; `useLeaveGuard is registered with history` (FAIL today: `useLeaveGuard(dirty)`). `use-studio-shortcuts.test.tsx`: `nothing fires while a layer is open` (#848, FAIL today: window listener); `Ctrl/Cmd+Z in a text field is left to the field; Ctrl/Cmd+S in a field saves`; `no key without a modifier is handled on the document`; `nothing while playing`; `event.key decides, not event.code` (a German layout's Z). `studio-banner.test.tsx`: `pickBanner` for every pair; `conflict over refused over unreachable over lists over store-update`; `a server refusal in a German Studio shows the API's error in German` (#24, `apiErrorMessage`). `unfinished-texts.test.ts`: set, clear, `clearWidget`, `unfinishedIssues` targets. `studio-bar.test.tsx`: `Save's reason for clean, saving, pending and offline`; `Undo and Redo disabled without a reason when the history is empty`; `the name is the h1 inside the package's Truncate` (its native `title` on a cut name is the one allowed `title`, the package's; the truncation itself is the journey's, Review Focus 4); `without devices:manage Show on screens is disabled with its reason`; `while saving, the rail, stage and inspector are inert and the bar is not` (#9). `studio-problems.test.tsx`: `onReveal selects the slide and the widget and sets the tab`. `use-removal-notice.test.tsx` (Review Focus 2): `Undo undoes exactly the deletion`; `after another edit the action is disabled`; `a second press does nothing`; `after Save it still undoes and the draft is dirty again`; `after the Studio unmounts the action is disabled and dispatches nothing`; `with a full history (100 steps) another edit disables Undo` (FAIL with a `past.length` rule). `studio-document.test.ts`: `revision advances on edit, undo, redo, discard, reload and saved, also with a full history`. `use-sheet-follow.test.ts`: every row of `nextSheet`.
- [ ] **Step 1b: What the canvas inherits, pinned before the frame changes** (Task 2 review, I4). The harness has no Studio ancestors, so `tv-safety` cannot see what the Studio's frame passes down to the canvas. A journey (`studio-canvas-inherit`, en) opens the real Studio and the harness (`/gallery/studio-canvas`, `box=values`) on the same seed and asserts the real `.editor-canvas` element's computed style is equal in both: `font-family`, `font-size`, `font-weight`, `font-style`, `letter-spacing`, `word-spacing`, `line-height`, `font-feature-settings`, `font-variation-settings`, `font-kerning`, `font-optical-sizing`, `font-synthesis`, `color`, `color-scheme`, `text-rendering`, `-webkit-font-smoothing`, `text-transform`, `direction`, `writing-mode`, `zoom`, `image-rendering`; and that no ancestor of the Studio's `.editor-canvas` has a `transform`, `filter`, `backdrop-filter`, `zoom` other than none or 1, or a `will-change` other than auto. Run it on today's Studio before Step 2 (PASS), see it fail once on a mutation (`tracking-tight` on the stage wrapper), and keep it green after the frame is rebuilt.
- [ ] **Step 2: Implement** the frame, bar, session hooks, banner, problems, the region entries, `track`'s start notice, `isAnyLayerOpen`. The studio's old regions keep their test ids and render as today inside the frame.
- [ ] **Step 3: Journeys** (en, de). `studio-guard-journey`: `a held rows check (its request held by page.route) shows "Checking…", disables Save with its reason, and a menu link asks` (FAIL today); `a dirty draft and the browser's Back ask; Stay keeps everything` (FAIL today); `a held save and Back say the save finishes on its own`; `at 1,020 px in German with a 100-character name without spaces the name is cut, nothing scrolls sideways, and Save and More are in view` (Review Focus 4); `at 768 px selecting a widget moves the peeking sheet to half` (`nextSheet`). `shell-layers-studio` (appended): `Ctrl/Cmd+S, Z and the clipboard keys do nothing behind a question` (#848). `studio-keyboard-journey` and `studio-conflict-journey` green unedited.
- [ ] **Step 4: States** in `studio-banner.visual.spec.ts` (`studioVariants`; the frame with `RAIL`, `STAGE` and `INSPECTOR` masked): `studio-conflict` (seed `conflict: true`: the second save answers 409), `studio-save-refused` (seed `problems: true`, Save pressed). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "conflict|refused"`; look at each; read the `studio` jobs' times in the PR's run (the budget rule of "Visual checks"). The wall check.
- [ ] **Step 5: Verify and commit.** Local check set; the 24 Studio journeys. Commit, PR.

---

### Task 9: Overlay out of `tv.css` (change 1)

Depends on: 2, 6, 8. Lane: C. Allowance: 0. Closes: its own issue. Deletes: the overlay's rules in `tv.css` (`.editor-overlay` to the end of `.editor-empty`).

**Files:**

- Create: `se/stage/editor-overlay.tsx` with test
- Move and modify: `se/editor-canvas.tsx` → `se/stage/editor-canvas.tsx` (the canvas box wrapper; pointer code kept); every remaining importer of `./editor-canvas` (`git grep`; at plan time `se/custom-format.tsx`, `se/stage/stage.tsx`, `se/studio-editor.tsx` if it still names it, and Task 3's `se/stage/canvas.test.tsx`, `se/stage/stage-status.test.tsx`, `se/custom-format.test.tsx`; `CanvasOutline` and `freeCells` are imported from `studio-types.ts` and `canvas-geometry.ts` since Task 3, so the rail does not import it)
- Modify: `se/stage/stage.tsx` (the canvas box is placed outside the stage's legacy wrapper, which splits into the part above and the part below the canvas, so the restyled overlay is under no surface root), `W/app/tv.css` (change 1 only), `W/app/tv-css.test.ts`, `W/app/gallery/studio-canvas/studio-canvas-harness.tsx` (renders the moved component), `W/messages/studio/{en,de}.ts` (`studio.overlay`), `e2e/support/studio.ts` (canvas functions, if a name changed)

**Interfaces:**

- Consumes: Task 6 (`--canvas-grid`, `--canvas-grid-strong`), Task 8 (`incoming` in context).
- Produces: `EditorCanvas` (same props as today) renders `<div data-slot="canvas-box" class="relative">` holding two siblings: today's `.editor-canvas` element (class, inline theme style and inline sizing unchanged) with `SlideCanvas`, and the overlay group (`role="group"`, named and described as today, `tabIndex` -1) absolutely over it at exactly its box, clipped to a 10 px corner. `EditorOverlay` draws the parts of the spec's table in admin tokens: resting grid lines 1 px `--canvas-grid` with a 4 px corner (today's values); hover ring 1.5 px `ink` at 60 %; focus and selection the two-tone ring (2 px `ink` inside 1 px `surface`); 8 handles 10 px (`surface` fill, 1.5 px `ink` border; 24 × 24 px hit area under `pointer: coarse`); drag cells 1 px dashed `--canvas-grid-strong`; drop outline and readout (blocked in `warn`); problem a 1.5 px dashed `warn` ring; cut-off and review badges. The empty-slide `EmptyState` is Task 11's.

- [ ] **Step 1: Failing tests.** `tv-css.test.ts`: `defines no .editor-overlay, .editor-grid*, .editor-widget*, .editor-handle*, .editor-outline*, .editor-readout, .editor-badge*, .editor-review, .editor-empty rule`; `keeps the .editor-canvas frame rule and its variable block byte for byte` (the two blocks' text equals today's, pasted into the test). `editor-overlay.test.tsx`: `the overlay is a sibling of .editor-canvas, not a child`; `.editor-canvas keeps its inline style` (the exact `style` string for 16:9 and for 21:9); each part's state by role and attribute. FAIL.
- [ ] **Step 2: Implement**; delete the overlay's rules from `tv.css` (nothing else in the file changes: `git diff --stat apps/web/src/app/tv.css` shows only deletions in the Canvas section).
- [ ] **Step 3: Prove the wall.** The wall check: 11 passed, all 11 exact; never retaken. `pnpm e2e tv-mode kiosk-tabs live-screen-journey studio-keyboard-journey --project=en --project=de`; the canvas journeys (move, resize, drag to place) green.
- [ ] **Step 4: Verify and commit.** Local check set. Look at hover, selection, drag and a blocked drop in both themes in a browser. Commit, PR.

---

### Task 10: Rail

Depends on: 6, 8. Lane: A. Allowance: 0. Closes: its own issue. Deletes: the old `se/slide-rail.tsx` (content into `rail/`), `se/add-widget-menu.tsx`, the rail's own `SlideThumbnail`, the rail's legacy wrapper ("Surface roots, task by task").

**Files:**

- Create: `se/rail/{slide-row,add-widget}.tsx` with tests
- Modify: `se/rail/slide-rail.tsx` (from Task 8's entry to the rail), `se/rail/use-slide-reorder.ts` (used, not changed), `se/rail/use-add-widget-drag.ts` (used, not changed), `W/messages/studio/{en,de}.ts` (`studio.rail`; the old `slideRail` keys go with their last reader), `e2e/support/studio.ts` (rail functions), Task 3's `se/rail/slide-rail.test.tsx` and `se/rail/rail-i18n.test.tsx` (rewritten on roles), and every other importer of the two deleted files (`git grep`)

**Interfaces:**

- Consumes: Task 3 (`useSlideReorder`, `useAddWidgetDrag`), Task 6 (`grip`, widget icons), Task 8 (`useStageFrameLayout`, `setIncoming`, `useRemovalNotice`), the package's `SlideThumbnail` with `slideStubs()` (`W/lib/screens.ts:99`).
- Produces: the rail as the spec's "The slides rail": head ("Slides", "5 · 3 min 20 s", `IconButton` `plus` "Add slide", disabled with "A dashboard has at most 12 slides."); rows (one button, `aria-current`, thumbnail, number and name with `Truncate`, "12 s" and `StatusChip`s "Hidden", "Check", "2 cut off", handle, row menu Duplicate, Move up, Move down, Delete, disabled on the last with "A dashboard needs at least one slide."); compact rows (thumbnail with number, the rest in the accessible name and tooltip, a dot for marks; no handle or menu; Shift+F10 and the context menu key open the menu); keys (Up, Down, Home, End, Enter; Alt+Up/Down announced as today; Delete and Backspace delete with a notice "Slide deleted." and "Undo"); the add-widget palette (a `Disclosure` "Add widget", 16 tiles in two columns, click adds at the first free spot, pointer drag places, a blocked type a disabled tile with its own `disabledReason`) from `xwide`, and below it a secondary `Button` "Add widget" opening a `Popover` list (click to add, no drag); while a custom format is edited the foot says "Widgets are added in the primary format." with a link-button that switches to it.

- [ ] **Step 1: Failing tests.** `slide-row.test.tsx`: `the compact row's accessible name holds number, name, seconds and marks, and its tooltip the same` (Review Focus 4: a 60-character German name); `the last slide's Delete is disabled with its reason`. `slide-rail.test.tsx`: `Add slide is disabled with its reason at 12`; `Alt+ArrowUp on the first slide and Alt+ArrowDown on the last change nothing and announce nothing`; `Delete removes the slide, notifies with Undo, and moves the focus to the next row`. `add-widget.test.tsx`: `each blocked type shows its own reason, not a joined paragraph`; `the popover list adds at the first free spot`; `the palette shows from xwide, the button below`. FAIL.
- [ ] **Step 2: Implement.** Journeys using the rail (the rail functions of `e2e/support/studio.ts`) green in both projects; `studio-keyboard-journey` green unedited.
- [ ] **Step 3: Verify and commit.** Local check set; at 1,280 and 1,920 px in a browser, keyboard only once. Commit, PR.

---

### Task 11: Stage

Depends on: 9, 10. Lane: C. Allowance: 20. Closes: #1220's naming item (comment on the issue; the rest stays for stage 6). Deletes: `se/format-switcher.tsx` (`FormatGlyph` goes; `useTargetName` moves), `se/canvas-extras.tsx`, `se/stage/canvas-status.tsx`, `studio.formats.names` in `W/messages/studio`, the stage's legacy wrapper except around the preview, custom format and overview views (Task 12's).

**Files:**

- Create: `se/stage/{format-tabs,status-line,use-stage-fit}.ts(x)` with tests; `e2e/visual/studio-stage.visual.spec.ts`
- Modify: `se/stage/stage.tsx`, `se/stage/editor-canvas.tsx` (the box takes `use-stage-fit`'s size), `W/messages/dashboards/{en,de}.ts` (`createDashboard.formatNames` becomes a top-level `formatNames` and gains `scroll`: "Phone" / "Telefon"), `ws/dashboards/create-dashboard-flyout.tsx` (reads `formatNames`), `W/messages/studio/{en,de}.ts` (`studio.stage`; `formats.names` deleted; journeys that read it follow), `e2e/support/studio.ts` (stage functions); the importers of the deleted files that stay until Task 12: `se/format-preview.tsx` and `se/custom-format.tsx` (`useTargetName` from `./stage/format-tabs`), `se/format-preview.test.tsx` (its `FormatSwitcher` case moves to `format-tabs.test.tsx`), Task 3's `se/stage/canvas.test.tsx`, `stage-status.test.tsx` and `stage-i18n.test.tsx` (rewritten on roles)

**Interfaces:**

- Consumes: Task 3 (`canvas-keys`, `useWidgetClipboard`, `useUnreadableLabels`), Task 9 (`EditorCanvas`), the package's `Tabs`, `TabsTrigger` (`count`, `problem`), `RatioGlyph`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // se/stage/use-stage-fit.ts
  export function stageFit(available: { width: number; height: number }, ratio: { width: number; height: number },
    reference: { width: number }): { width: number; height: number };   // the largest box of the ratio inside, never above the reference width
  export function useStageFit(body: RefObject<HTMLElement | null>, ratio: …, reference: …): { width: number; height: number } | null;   // ResizeObserver, no transition
  // se/stage/format-tabs.tsx
  export function useTargetName(): (target: PreviewTarget) => { name: string; ratio: string };   // names from formatNames
  export function FormatTabs(props: { … as FormatSwitcher's today }): ReactElement;   // Tabs in previewTargets() order; second line Primary/Auto/Custom/Scroll view
  ```
- The stage head (one row of 48 px, two below 1,020): `FormatTabs` (keys as today's `tabKeyTarget`), "All formats" toggle (`aria-pressed`), and on a preview target the device `Select`, Customize, Make primary (built by Task 12; this task leaves today's preview controls in place below the head), a page stepper. The canvas line ("Slide 3 · Sales" with "Check" and "2 cut off" chips), the canvas box fitted by `useStageFit` (the `.editor-canvas` inside keeps its inline sizing), the status line (theme name and accent swatch, "Header on/off", the clipboard group with `Kbd` tooltips and reasons "Select a widget first.", "Nothing copied yet.", "Widgets are added in the primary format."), the empty slide's `EmptyState` over the canvas ("This slide is empty", "Add a widget from the list, or drag one here.", "Add widget" opening the add popover). Escape deselects only while the focus is in the stage (a key handler on the stage region; call 30).

- [ ] **Step 1: Failing tests.** `use-stage-fit.test.ts`: `1,244 × 700 for 16:9 gives 1,244 × 699.75`; `the reference width caps the box`; `a 9:16 box in a wide stage is height-bound`. `format-tabs.test.tsx`: `3:4 is named "Tablet"` (FAIL today: "Tablet portrait", #1220); `the primary is first and Phone last`; `"2 to review" is a count with words in the name`; `a screens marker names its screens`. `stage.test.tsx`: `Escape deselects from the canvas and from a widget, not from the inspector's Title field, the rail or the bar` (FAIL today for the window-wide behaviour); `the page stepper steps the format's pages`; `selecting another slide starts its formats on their first page` (`formatViewReducer` unchanged, #77). `status-line.test.tsx`: `each clipboard button's reason`. New dashboard: `create-dashboard-flyout` test `3:4 card still reads "Tablet"`.
- [ ] **Step 2: Implement.** Canvas journeys and `studio-keyboard-journey` green; `create-dashboard-journey` green.
- [ ] **Step 3: States** in `studio-stage.visual.spec.ts` (`studioVariants`, target `STAGE`, axe excludes `SURFACE_AXE_EXCLUDE`): `studio-widget-selected` (seed `widget: "metric"`, the selection ring and handles on the canvas), `studio-empty-slide` (seed `slides: "empty-slide"`). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "widget-selected|empty-slide"`; look at each. The wall check.
- [ ] **Step 4: Verify and commit.** Local check set. Commit, PR.

---

### Task 12: Previews and custom formats

Depends on: 11. Lane: C. Allowance: 40. Closes: its own issue. Deletes: the app's `DeviceFrame` and today's preview markup in `se/format-preview.tsx` (content into `stage/`), `se/custom-format.tsx` (into `stage/`), the stage's last legacy wrapper.

**Files:**

- Create: `se/stage/{format-preview,format-overview,custom-format,make-primary}.tsx` (from today's files) with tests moved and rewritten on roles; `e2e/visual/studio-previews.visual.spec.ts`
- Modify: `se/stage/stage.tsx`; `W/app/gallery/studio-canvas/studio-canvas-harness.tsx` (its `PreviewScreen` import follows the move; nothing else); every other importer of the two moved files (`git grep`, tests included); `W/app/globals.css` (a new section "Device screens" holding `.device-screen`, `.device-viewport`, `.device-viewport--scroll` moved unchanged from "Display modes"; nothing else in the file changes), `W/messages/studio/{en,de}.ts` (`studio.formats`, without `names`)

**Interfaces:**

- Consumes: Task 6 (`DeviceFrame`), Task 11 (`FormatTabs`, the stage head), Task 3 (`resetFormat` is one undo step), Task 8 (`useRemovalNotice` for Back to auto's Undo).
- Produces: the device preview (`DeviceFrame` around today's `.device-screen` > `.device-viewport` markup with `frameLayout()`'s inline sizes and scale, unchanged; the frame fitted to the stage; readability warnings as an `IssueList` whose items select the widget in the primary format); the device `Select` ("Shown on"), Customize, Make primary in the head; all formats (`CardGrid` `minColumnWidth` 280, a card per target, one button each); the custom format head ("9:16 arranged by hand for this slide", page `Tabs` with Add page and Remove page disabled with "Only an empty page can be removed.", Back to auto without a question and with the notice "9:16 is arranged automatically again." with Undo (call 31), "3 widgets were placed for you. Check them." with "Looks good for all"); the hidden list ("Hidden in 9:16", "Show in 9:16"); Make primary asks "Make 9:16 the primary format?" and saves, blocked with the blockers as its reason and an `IssueList` naming each slide, with "Move overflow to new slides".

- [ ] **Step 1: Failing tests.** `format-preview.test.tsx`: `the .device-screen and .device-viewport keep their classes and inline style` (exact strings for 9:16 on Portrait TV and for scroll); `a warning's item selects the widget in the primary format`. `custom-format.test.tsx`: `Back to auto asks nothing, notifies, and Undo restores the custom layout` (FAIL today: it asks); `Remove page is disabled with its reason while the page holds widgets`. `make-primary.test.tsx`: `blocked: disabled with each blocker as the reason and Move overflow offered`. `format-overview.test.tsx`: `one card per target, each a button that opens it, with its state and marks in the name`.
- [ ] **Step 2: Implement**; move the three screen rules into "Device screens" (`git diff apps/web/src/app/globals.css` shows the three rules removed in one place and added unchanged in the other, a heading comment, nothing more).
- [ ] **Step 3: Prove the wall and the previews.** The wall check: 11 passed, all 11 exact (the two device images are this task's proof). `pnpm e2e live-screen-journey store-app-slides-journey product-slide-journey --project=en --project=de`.
- [ ] **Step 4: States** in `studio-previews.visual.spec.ts` (`studioVariants`, target `STAGE`): `studio-device-preview` (9:16 auto on Portrait TV), `studio-custom-format` (seed `slides: "custom-9x16"`), `studio-all-formats`, `studio-scroll-view`. `NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "device-preview|custom-format|all-formats|scroll-view"`; look at each. Commit, PR.

---

### Task 13: Inspector frame, Slide tab, images, the removal pattern

Depends on: 5, 6, 8. Lane: B. Allowance: 30. Closes: #1035 item 1. Deletes: `se/widget-panel.tsx` (split, then its frame rebuilt; the per-family files keep the old field markup until Tasks 14 to 17), `se/slide-settings.tsx`, the inspector entry's legacy wrapper (the families not rebuilt yet keep theirs inside `legacy-fields.tsx`). `se/image-picker.tsx` stays (its old `ImagePicker` and `ImageLibrary` views still serve the dashboard logo and the image widget; Task 17 deletes it after Task 18). The old `se/inspector.tsx` moves to `se/inspector/dashboard-settings.tsx` with its imports repointed and its `WidgetPanel` re-export dropped (Task 18 rebuilds and deletes it).

**Files:**

- Create (first, by a pure move from `widget-panel.tsx`, each component unchanged, then the frame rebuilt): `se/inspector/fields/{metric-fields,compare-fields,review-fields,status-fields,gauge-fields,text-fields,clock-fields,countdown-fields,image-widget-fields}.tsx` (the Data part and the type's `case` of `StyleFields` each, as `<Family>DataFields` and `<Family>StyleFields`), `se/inspector/fields/filter-exclusions.tsx` (`FilterExclusions` from `se/shared-filters.tsx`, unchanged; its six importers repointed), `se/inspector/dashboard-settings.tsx` (the old `se/inspector.tsx`: imports repointed, the `WidgetPanel` re-export at its line 307 dropped, nothing else); then `se/inspector/{widget-inspector,widget-tabs,type-field,layout-tab,slide-inspector,slide-tab,image-field}.ts(x)` with tests; `se/inspector/fields/legacy-fields.tsx` (one entry per family not rebuilt yet, each rendering its old field components inside the legacy wrapper: the metric family and compare (14), measures through `se/measure-fields.tsx` and `se/table-measure-fields.tsx` (15), rows, items and state through `se/rows-fields.tsx`, `se/items-fields.tsx`, `se/state-fields.tsx` (16), gauge, review, status, text, clock, countdown and image (17), and the slide inspector's Filters and Dashboard tabs through `se/shared-filters.tsx` and `dashboard-settings.tsx` (18)); `e2e/studio-image-journey.spec.ts`; `e2e/visual/studio-inspector.visual.spec.ts`
- Modify: `se/inspector/inspector.tsx` (switches on the selection), `W/lib/studio-pending.ts` and `studio-pending.test.ts` (`liveTargets` and `applyWhileCurrent` gain the generation; #1035 item 1), `se/inspector/use-image-upload.ts` (uses it), `W/components/build/scope-fields.tsx` and its test (`ScopeFields` gains `valuesFrom?: Omit<FilterValuesFrom, "filterId">`, default `{ dashboardId }` as today, so the slide's scope reads values at the draft's pinned versions), the importers of the deleted and moved files (`git grep`): `W/components/goals/goal-form.tsx` (`DataFields` from `fields/metric-fields.tsx`), `se/compare-measure-fields.test.tsx` (renders `CompareDataFields` instead of `WidgetPanel`), `se/items-fields.tsx`, `measure-fields.tsx`, `rows-fields.tsx`, `state-fields.tsx`, `table-measure-fields.tsx` (`FilterExclusions`), Task 3's `se/inspector/inspector.test.tsx`, `widget-panel.test.tsx` and `inspector-i18n.test.tsx` (rewritten on roles), `W/messages/studio/{en,de}.ts` (`studio.inspector`, `studio.slideTab`, `studio.images`), `e2e/support/studio.ts` (inspector functions)

**Interfaces:**

- Consumes: Tasks 3, 5 (`InspectorPanel`, `InspectorSection`, `NumberField`, `Slider`, `Combobox`), 6 (`FileDrop`, widget icons), 8 (registry, `StudioProblems`, `useRemovalNotice`, tab and sheet in context).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // se/inspector/widget-tabs.ts — pure; the one table of which field group sits in which tab (owner-adjustable)
  export type FieldGroup = string;   // the names of today's WidgetPanel groups: "type", "source", "metric", "aggregation", "period", …
  export const WIDGET_TABS: Record<WidgetType, { first: "data" | "content"; data: readonly FieldGroup[]; style: readonly FieldGroup[] }>;
  // first: the first tab's label ("Data" or "Content"); its id is "data" either way
  export function tabOf(type: WidgetType, group: FieldGroup): "data" | "style" | "layout";
  // se/inspector/image-field.tsx
  export function ImageField(props: { label: string; value: string | null; onChange(id: string | null): void; allowNone?: boolean;
    option?: { label: string; value: "dashboard" } }): ReactElement;   // the chosen image with Change and Remove; Change opens "Choose image"
  // se/inspector/use-image-upload.ts: applyWhileCurrent gains a generation that advances on every change of target
  ```
- The widget inspector, the slide inspector (Slide, Filters, Dashboard tabs; the Filters and Dashboard tabs render today's `SharedFilterEditor` and `DashboardSettingsPanel` through `legacy-fields.tsx` until Task 18), the Slide tab, the Layout tab, the Type `Combobox` (a blocked type a disabled option whose `description` is its own reason), Done and Delete, the Choose image flyout, all as the spec's "The inspector" and "Layers". Deleting a widget never asks: it happens, the focus moves to the canvas group, and `useRemovalNotice` says "Widget deleted." with Undo. Fields that hold a text that is not a value yet (`NumberField`'s `onTextChange`, the Title's length) report to the registry; Done refuses while the widget has an entry, shows its tab and focuses the field.

- [ ] **Step 1: The pure split.** Move the components; `widget-panel.test.tsx`'s cases unchanged, imports repointed, green against the moved code; `pnpm test se/` PASS; journeys green. Commit this alone first.
- [ ] **Step 2: Failing tests.** `widget-tabs.test.ts`: `every field group of today's WidgetPanel appears in exactly one tab for its type` (the group list per type read from the pre-split code, pasted as a fixture). `type-field.test.tsx`: `each blocked type is a disabled option with its own reason`. `layout-tab.test.tsx`: `a column that would overlap shows "Another widget is there." and dispatches nothing`. `use-image-upload.test.ts` (#1035 item 1, FAIL today): `an upload started on slide A, then B, then A again is not applied`. `inspector.test.tsx` (Review Focus 3): `a widget deleted while its upload runs, then restored by Undo: the upload is not applied and pending.count returns to 0`. `image-field.test.tsx` (Review Focus 5): `an image id missing from the library shows as unavailable with Remove`. `slide-tab.test.tsx`: `duration 5 to 3,600 with the dashboard's default as placeholder`; `with a background image the Dim slider takes 0 to 80 in steps of 5 and reads "40 %"`; `the logo offers the slide's own image or "Dashboard's logo"`; `scope fields (ScopeFields) only with shared filters, else the line with a link to the Filters tab`; `the scope's values are read at the draft's pinned versions`. `slide-inspector.test.tsx`: `the menu's Move up and Move down move the slide and are disabled at the ends`; `Delete is disabled with its reason on the last slide`. `widget-inspector.test.tsx`: `Title shows "Shown as …" and the fit warning as a status line`; `the head's description is the position line ("Column 5, row 2 · 4 × 3", and the page in a custom format)`; `the widget's problems are listed under the head`; `in a custom format the note "Content changes apply in every format." shows`; `Done refuses while the widget holds an unfinished text, shows its tab and focuses the field`; `Delete removes the widget without a question, notifies with Undo and focuses the canvas group`. `layout-tab.test.tsx` also: `the fit check line for fits, cut and partial`. FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Journeys** (en, de). `pnpm e2e screen-flyout-journey --project=en --project=de` green (`ScopeFields`' Build caller, unchanged without `valuesFrom`). `studio-image-journey`: `upload by the file chooser shows "Image uploaded." and the image`; `choose from the library`; `delete is refused while in use with "Used on this dashboard."`; `an upload started on slide A, then B, then A is not applied` (#1035). `shell-layers-studio` (appended): `Ctrl/Cmd+S does nothing behind the Choose image flyout`. The Studio journeys green.
- [ ] **Step 5: States** in `studio-inspector.visual.spec.ts` (`studioVariants`, target `INSPECTOR`): `studio-slide-tab` (nothing selected), `studio-layout-tab` (seed `widget: "metric"`, Layout tab), `studio-choose-image` (layer; `RAIL`, `STAGE`, `INSPECTOR` and the bar masked behind it). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "slide-tab|layout-tab|choose-image"`; look at each. Commit, PR.

---

### Task 14: Editors 1: metric, line, bar, table, compare with "Save as measure", filter exclusions

Depends on: 3, 13. Lane: A. Allowance: 10. Closes: its own issue. Deletes: `se/compare-measure-fields.tsx` (into `fields/compare-measure.tsx`), the `legacy-fields.tsx` entries of these families.

**Files:**

- Modify/Create: `se/inspector/fields/{metric-fields,compare-fields,compare-measure,filter-exclusions}.tsx` with their tests rewritten on roles; `se/inspector/fields/legacy-fields.tsx` (this family's entry and its legacy wrapper go); `se/compare-measure-fields.test.tsx` (moves to `fields/compare-measure.test.tsx`); every other importer of `se/compare-measure-fields.tsx` (`git grep`); `W/messages/studio/{en,de}.ts` (`studio.fields.metric`, `studio.fields.compare`; keys of `studio.widgetPanel` only these read go); the journeys of these widgets (`time-grain-journey`, `freshness-journey`, `locale-format-journey` where they edit a metric); `e2e/visual/studio-compare.visual.spec.ts`

**Interfaces:**

- Consumes: Task 3 (`useCompareMeasure`, `useMetricChoices`), Task 13 (`WIDGET_TABS`, `useStudio`, the registry).
- Produces: the spec's "Widget editors" rows for metric, line, bar, table and compare, field by field (Source and Metric as `Combobox`es, Aggregation and Period `Select`s, App or site `Combobox`, Currency `Select` showing only "display" and "exact" with the load error when the conversion list failed, dimension filters as chips with "Add filter", Dashboard filters as a `FieldGroup` "Applies" of `Checkbox`es; the Style switches; compare's two `InspectorSection`s, Show as, Ratio label, and the "Save as measure" section with its steps; without `data:publish` "Save as measure" disabled with "Your role cannot publish measures.").

- [ ] **Step 1: Failing tests.** `metric-fields.test.tsx`: each field by label for each of the four types; `the Style tab holds Show change and Sparkline for metric` (from `WIDGET_TABS`); `a metric that is gone keeps its binding and the Metric combobox says it is unavailable` (Review Focus 5); `with the conversion list null the Currency select offers display and exact and shows its load error`. `compare-measure.test.tsx`: each step's view on `useCompareMeasure` (hook tests unchanged); `without data:publish the section is disabled with its reason`. `filter-exclusions.test.tsx`: `each dashboard filter is a checkbox; unticking excludes it`. FAIL.
- [ ] **Step 2: Implement.** The hook tests of Task 3 unchanged and green. Journeys green in both projects.
- [ ] **Step 3: State** `studio-compare-save-measure` (seed `widget: "compare"`, the flow at its preview step; target `INSPECTOR`). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "compare"`; look. Commit, PR.

---

### Task 15: Editors 2: measures, model-bound and table-bound

Depends on: 3, 13. Lane: B. Allowance: 10. Closes: #1016's undo item (comment on the issue; four items stay open). Deletes: `W/components/sources/connector-icon.tsx`, `connector-icon.test.ts`, its `LEGACY_WEB` line; `se/measure-format-fields.tsx` (into `fields/measure-formats.tsx`); `se/measure-fields.tsx` and `se/table-measure-fields.tsx` (split into `fields/`).

**Files:**

- Create: `se/inspector/fields/{measure-source,measure-query,measure-view,table-source,table-values,table-mappings,measure-formats}.tsx` (each under 400 lines) with tests; `e2e/visual/studio-table-measure.visual.spec.ts`
- Modify: `se/inspector/fields/legacy-fields.tsx` (this family's entry and its legacy wrapper go); every importer of the three deleted `se/` files (`git grep`, tests included: `measure-fields.test.tsx`, `table-measure-fields.test.tsx`, `measure-format-fields.test.tsx` move into `fields/`); `W/components/data/fields/format-field.tsx` and `format-field.test.tsx` (`onTextChange`), `W/lib/studio-document.ts` and its test (`updateWidget` gains `dataFilters`), `se/inspector/fields/use-table-pick.ts` (dispatches one action), `eslint.config.mjs` (its line), `W/messages/studio/{en,de}.ts` (`studio.fields.measure`), journeys `measure-fit-journey`, `table-picker-journey`, `table-filter-pin-journey`, `field-format-journey`, `time-grain-journey`

**Interfaces:**

- Consumes: Tasks 3 (`useTablePick`), 5 (`ComboboxOption.group`, `leading`), 13; `ConnectorMark` (`W/components/data-area/connector-mark.tsx`), `ExpressionField`, `FormatField`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/components/data/fields/format-field.tsx
  FormatFieldProps: + onTextChange?: (text: string, value: NumberFormat | null) => void;   // the ColorField contract; unset: as today
  // W/lib/studio-document.ts
  StudioAction "updateWidget": + dataFilters?: DashboardDataFilter[];   // applied in the same edit(): one undo step (#1016)
  ```
- The measure fields as the spec's rows (Source `Combobox` grouped "Models" and "Tables" with `ConnectorMark` as `leading`; Version `Select`; Measures `Combobox multiple`; Split by, Time grain; Limit `NumberField`; Filter `ExpressionField` whose unapplied draft is the registry's entry under `formulaDraftKey(widgetId)`; period filters; mappings; chart interaction; View `SegmentedControl` with icons; Number formats `FormatField` per measure reporting partial text to the registry). The table-bound fields keep pins, kind, values and proposed mappings.
- Shared component callers: `FormatField` in the Data area (`components/data/model/model-measures.tsx`, `measure-flyout.tsx`, `preparation/steps/format-step.tsx`, `reference/reference-field-options.tsx`) and the gallery's editor frame demo: `onTextChange` is optional; `format-field.test.tsx`'s existing cases unchanged; `pnpm e2e field-format-journey new-measure-journey model-editor-journey reference-editor-journey editor-frame --project=en --project=de`; no `data.visual.spec` or gallery PNG changes.

- [ ] **Step 1: Failing tests.** `studio-document.test.ts`: `choosing a table with proposed mappings is one undo step` (FAIL today: two). `format-field.test.tsx`: `"EU" reports onTextChange with null and keeps the last value`. `measure-formats.test.tsx`: `a partial currency code is an unfinished text and Save refuses with its IssueList item that focuses the field`. `table-source.test.tsx`: `models and tables are grouped, each with its mark`. Hook tests of Task 3 unchanged. FAIL.
- [ ] **Step 2: Implement; delete `connector-icon.tsx`** and its line. Journeys green.
- [ ] **Step 3: State** `studio-table-measure` (seed `widget: "measure-table"`, Data tab; target `INSPECTOR`). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "table-measure"`; look. Callers' journeys. Commit, PR.

---

### Task 16: Editors 3: rows, items, state; the legacy data files

Depends on: 15. Lane: B. Allowance: 11. Closes: its own issue. Deletes: `W/components/data/{calculation-builder,condition-builder,expression-editor,format-editor,formula-input,literal-field}.tsx` with their tests, their six `LEGACY_WEB` lines, `reportInvalidFormat` and the `data-format-editor` hook, `se/rows-fields.tsx`, `se/items-fields.tsx`, `se/state-fields.tsx` (into `fields/`).

**Files:**

- Create: `W/lib/field-format.ts` (`formatChoice`, `currencyDraft`, `syncCurrencyDraft`, `currencyDraftInvalid`, `typeCurrencyDraft`, `CurrencyDraft`, moved unchanged from `format-editor.tsx` with their tests), `W/components/data/fields/formula-keys.ts` (`formulaKeyAction`, `opensByItself`, `FormulaKey` from `components/data/formula-input.tsx`, with tests); `se/inspector/fields/{rows-source,rows-columns,items-fields,state-fields}.tsx` with tests; `e2e/visual/studio-rows.visual.spec.ts`
- Modify: `W/components/data/fields/format-field.tsx` (imports from `field-format.ts`, stops re-exporting; its `reportInvalidFormat` cases go), `fields/formula-input.tsx` (imports `formula-keys.ts`), `se/session/use-studio-save.ts` and `se/inspector/widget-inspector.tsx` (the `reportInvalidFormat` calls go: the registry alone refuses), `se/inspector/fields/legacy-fields.tsx` (this family's entry and its legacy wrapper go), every importer of the deleted files (`git grep`, tests included: `rows-fields.test.tsx`, `items-fields.test.tsx` move into `fields/`; `components/data/format-editor.test.tsx`, `formula-input.test.tsx`, `expression-editor.test.tsx` go with their modules, their helper cases to the new files), `W/lib/studio-state.test.ts` (its import path), `eslint.config.mjs` (six lines), `W/messages/studio/{en,de}.ts` (`studio.fields.rows`, `items`, `state`), journeys `rows-widget-journey`, `rows-widget-save`, `items-widget-journey`, `state-widget-journey`, `viewer-saved-widgets-journey`

**Interfaces:**

- Consumes: Task 15 (`FormatField.onTextChange`, the registry's formula entries with `ExpressionField`), Task 3 (`useRowsWidgetConsent`).
- Produces: rows (Source with `ConnectorMark`; a column per `InspectorSection` with Label, Format, Move up, Move down, Remove; "Add column" `Combobox`; Sort by and Direction; Limit; Filter `ExpressionField`; consent asks), items and state as the spec's rows. `reportInvalidFormat` no longer exists: `git grep -n "reportInvalidFormat\|data-format-editor" -- apps packages` prints nothing.
- Shared component callers: `FormatField` and `fields/formula-input.tsx` in the Data area (as Task 15, plus `components/data/preparation/step-form.tsx`, `steps/expression-step.tsx`); checked by their unit tests unchanged and green and `pnpm e2e field-format-journey new-measure-journey model-editor-journey data-journey editor-frame --project=en --project=de`.

- [ ] **Step 1: Failing tests.** `rows-columns.test.tsx`: `Move up on the first column and Move down on the last are disabled`; `Remove removes without a question and notifies with Undo`. `rows-source.test.tsx` (Review Focus 3): `a widget deleted while its rows check runs, then restored by Undo: the check's answer is not applied and pending.count returns to 0`. `use-studio-save.test.ts`: `a partial currency code in a rows column refuses Save through the registry` (the DOM check removed). Moved helpers' tests green at their new paths. FAIL where new.
- [ ] **Step 2: Implement; move the helpers; delete the six files** and their lines. Journeys green in both projects.
- [ ] **Step 3: State** `studio-rows` (seed `widget: "rows"`, Data tab with three columns; `studioVariants` plus `tablet-de-light`; target `INSPECTOR`). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "rows"`; look. Commit, PR.

---

### Task 17: Editors 4: gauge with the goal flyout, review, status, text, clock, countdown, image

Depends on: 13, 18. Lane: B. Allowance: 10. Closes: #1035 item 3. Deletes: `se/goal-fields.tsx`, `W/components/goals/goal-form.tsx` with `goal-form.test.tsx`, its `LEGACY_WEB` line; `se/image-picker.tsx` (its last importers: the image widget's fields, rebuilt here, and the dashboard logo, rebuilt by Task 18, merged first).

**Files:**

- Modify: `se/inspector/fields/{gauge-fields,review-fields,status-fields,text-fields,clock-fields,countdown-fields,image-widget-fields}.tsx` with tests on roles; `se/inspector/fields/legacy-fields.tsx` (this family's entry and its legacy wrapper go); every importer of the deleted files (`git grep`, tests included); `ws/goals/goal-flyout.tsx` and its test (`trackSave`); `eslint.config.mjs` (its line); `W/messages/studio/{en,de}.ts` (`studio.fields.*` of these); `e2e/goals-journey.spec.ts` (Studio part), `e2e/shell-layers-studio.spec.ts` (appended); `e2e/visual/studio-goal.visual.spec.ts`

**Interfaces:**

- Consumes: Task 13; `GoalFlyout` (`ws/goals/goal-flyout.tsx`), `useConfirmation`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  GoalFlyoutProps: + trackSave?: <T>(work: Promise<T>) => Promise<T>;   // the Studio passes trackEdit; unset: as today
  ```
- Gauge: Goal `Combobox` (progress as description; a bound goal that no longer exists shown as unavailable, Review Focus 5); a secondary `Button` "New goal" with `dashboards:create` and "Edit goal" (secondary) for `dashboards:update`, both opening `GoalFlyout` (`can: { edit: true, remove: false }`); on save the Studio adds the goal to its list and binds the widget only while that widget still exists and is still a gauge. Review: "Hide this review" asks "Hide this review on every screen?" then calls the API. Status, text (500 characters with the count and today's `TextPreview`), clock, countdown, image as the spec's rows.
- Shared component callers: `GoalFlyout` on the Goals page (`ws/goals/goals-table.tsx`) and the gallery's layers section: `trackSave` optional; `goal-flyout.test.tsx`'s existing cases unchanged; `pnpm e2e goals-journey --project=en --project=de`; no `build.visual.spec` goals PNG changes.

- [ ] **Step 1: Failing tests.** `gauge-fields.test.tsx`: `a goal created after its gauge was deleted is added to the list and binds nothing` (#1035 item 3, FAIL today); `a goal created after the widget changed type binds nothing`; `New goal is absent without dashboards:create`; `a gauge bound to a deleted goal shows it as unavailable and Save keeps the binding`. `goal-flyout.test.tsx`: `with trackSave the save is tracked from start to settle`. `review-fields.test.tsx`: `Hide this review asks first; Cancel calls nothing`. FAIL.
- [ ] **Step 2: Implement; delete** `goal-fields.tsx`, `goal-form.tsx` and its line. `shell-layers-studio` (appended): `Ctrl/Cmd+S does nothing behind the goal flyout` (#848). Journeys green.
- [ ] **Step 3: State** `studio-goal-flyout` (seed `widget: "gauge"`, New goal open; layer). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "goal"`; look. Commit, PR.

---

### Task 18: Filters and Dashboard tabs; the filter bar; the dashboard page's slide tabs

Depends on: 13. Lane: A. Allowance: 23. Closes: #1302, #1303 (with Task 5); touches #1016's history item (one history request per preparation and version). Deletes: `se/shared-filters.tsx` (into `filters-tab.tsx`), `se/inspector/dashboard-settings.tsx` (Task 13's move of the old inspector; into `dashboard-tab.tsx`), the legacy wrappers of `studio-filter-bar.tsx` and of the two tabs, `W/components/project-select.tsx` with `project-select.test.tsx` and its `LEGACY_WEB` line, `DashboardFilters` and `DashboardFilterInput` from `W/components/studio/shared-filters.tsx` with their cases.

**Files:**

- Create: `se/inspector/{filters-tab,dashboard-tab}.tsx` with tests; `W/components/filters/{dashboard-filter-bar,filter-value-input}.tsx` with tests; `e2e/visual/studio-filters.visual.spec.ts`
- Modify: `se/inspector/fields/legacy-fields.tsx` (this family's entry and its legacy wrapper go) and `se/inspector/slide-inspector.tsx` (the Filters and Dashboard tabs render the new tabs); `se/stage/studio-filter-bar.tsx` (Task 8's: `DashboardFilterBar` with `valuesFrom` at the draft's pinned versions, as today); every importer of the deleted files (`git grep`, tests included); `W/components/studio/shared-filters.tsx` and `shared-filters.test.tsx` (the two components and their cases go; `hasValueLabels` and `filterValueText` copies stay), `W/lib/viewer-zone-dates.test.tsx` (renders the new bar), `apps/web/src/project-navigation.test.tsx` ("project selects (#573)" rewritten on the Dashboard tab's Project `Select`, same three cases), `dash/dashboard-view.tsx` (the new bar), `dash/slide-viewer.tsx` (package `Tabs`, the full-screen `Button`, the frame `div`, `animate-fade-in` on a wrapper; `SlideCanvas` untouched), `dash/display-mode-switch.tsx` (`SegmentedControl width="full"`), `eslint.config.mjs` (its line), `W/messages/{studio,dashboards}/{en,de}.ts` (`studio.filtersTab`, `studio.dashboardTab`, `dashboards.filterBar`, `dashboards.slideTabs`), `e2e/visual/build.visual.spec.ts` (the axe exclusion of `[data-testid="dashboard-filters"]` goes; its dashboard page states retaken), `e2e/dashboard-filters.spec.ts`, `e2e/dashboard-page-journey.spec.ts`, `e2e/slide-scope-journey.spec.ts`, `e2e/viewer-scope-journey.spec.ts`, `e2e/themes-journey.spec.ts`

**Interfaces:**

- Consumes: Tasks 5 (`Select` `group` and `loadError`, `SegmentedControl` `width`), 6 (`animate-fade-in`, `fullscreen` icons), 7 (`catalogs.projects`), 13; `useFilterValues` (`W/components/build/use-filter-values.ts`), `hasValueLabels` and `filterValueText` (`W/lib/filter-values.ts`), `ColorField`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/components/filters/dashboard-filter-bar.tsx
  export function DashboardFilterBar(props: { workspaceId: string; filters: readonly DashboardDataFilter[]; values: Record<string, DashboardFilterValue>;
    onValuesChange(values: Record<string, DashboardFilterValue>): void;
    valuesFrom?: Omit<FilterValuesFrom, "filterId"> } & NativeAttributes): ReactElement;   // data-testid="dashboard-filters" kept;
  // valuesFrom as today's DashboardFilters: the dashboard page passes { dashboardId }, the Studio the pinned table versions
  export function filterSummary(filter: DashboardDataFilter, value: DashboardFilterValue | undefined, t: T): string;   // "Region: All", "Region: 3 values"
  // W/components/filters/filter-value-input.tsx
  export function FilterValueInput(props: { workspaceId: string; filter: DashboardDataFilter; value: DashboardFilterValue | undefined;
    onChange(value: DashboardFilterValue | undefined): void; label: string; valuesFrom?: Omit<FilterValuesFrom, "filterId"> }): ReactElement;   // Combobox multiple, or two Inputs for a range
  ```
- The Filters tab and the Dashboard tab as the spec's "The slide inspector" (theme `Select` grouped "Built-in" and "Custom", a deleted custom theme shown as unavailable; Accent `ColorField` with the #1327 hint and reset; Project `Select` with archived ones named, its load error when the list failed; Logo `ImageField`; rotation; the dashboard's `StudioProblems`); the filter bar from 720 px a `Toolbar` flush with the content edge, below 720 px one "Filters" button opening a bottom-sheet `Flyout`; the slide tabs as the spec's "The slide tabs". Task 13's legacy rendering of these two tabs goes.
- Shared component callers: the dashboard page (Build) takes the bar and tabs: `pnpm e2e dashboard-page-journey dashboard-filters viewer-hint --project=en --project=de`; `build.visual.spec`'s dashboard page states are retaken and nothing else in it changes; `ScrollView`'s and `SlideCanvas`'s markup untouched (`tv-safety` byte-identical).

- [ ] **Step 1: Failing tests (seen failing first).** `dashboard-filter-bar.test.tsx`: `filterSummary` for none, one, three values and a range; `below 720 px one "Filters" button with the count of set filters` (FAIL today: #1302); `Reset filters only while a value is set`; `the dashboard page reads values from the dashboard, the Studio at the pinned versions` (`valuesFrom`); `the preview values reset when the filters change` (#56). `filters-tab.test.tsx`: `one history request per preparation and version` (FAIL today, #1016); `Remove filter needs no question and notifies with Undo`; `an orphaned mapping is listed with Remove`. `dashboard-tab.test.tsx`: `an empty name is an unfinished text`; `a deleted custom theme and an archived project are shown as unavailable and kept` (Review Focus 5); `the projects list null: the current project and the load error`; `the accent's contrast hint in its warning and error wording, and "Use the theme's accent" clears it` (#1327); `Logo and Show header`; `Advance automatically off says only the first slide shows; Default duration; Transition Fade/None`; `the dashboard's problems at the top of the tab`. `display-mode-switch`: `full width below 720 px` (#1303). `project-navigation.test.tsx`: the three cases on the new `Select`. FAIL.
- [ ] **Step 2: Implement**; delete as listed. Journeys green in both projects.
- [ ] **Step 3: Visual.** `pnpm build && NETRICS_VISUAL_SUITE=build pnpm visual:update -g "dashboard"` (retaken: look at each, nothing but the bar and the tabs changes; axe no longer excludes the bar); states in `studio-filters.visual.spec.ts`: `studio-filters-tab` (seed `filters: true`; `studioVariants`; target `INSPECTOR`), `studio-dashboard-tab` (`studioVariants` plus `tablet-de-light`), `dashboard-filter-sheet` (the dashboard page at `phone-en-light` and `phone-en-dark`, the sheet open; layer; `pageVariants(ids, body, { checks: ["phone-en-light"] })`, since the sheet does not exist from 720 px). `NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "filters-tab|dashboard-tab|filter-sheet"`; look at each. The wall check. Commit, PR.

---

### Task 19: Play; Show on screens

Depends on: 6, 8. Lane: A. Allowance: 20. Closes: #848 (with Task 8). Deletes: `se/play-mode.tsx` (into `play/`), `se/assign-tvs.tsx`, `connectTvHref` in `W/lib/device-platform.ts` (and its mentions in the comments of `W/app/(site)/devices/approve/{page,approve-pairing}.tsx`), the Studio's read of the dashboards list, `se/bar/legacy-layers.tsx` and its legacy wrapper.

**Files:**

- Create: `se/play/play-mode.tsx` with test; `e2e/visual/studio-play.visual.spec.ts`
- Modify: `se/bar/studio-bar.tsx` (Play and Show on screens open the new layers; its look unchanged), `W/lib/device-platform.test.ts` (its `connectTvHref` cases go), every other importer of `se/play-mode.tsx`, `se/assign-tvs.tsx` and `connectTvHref` (`git grep`, tests included; the `assignmentChanges` case already left with Task 3), `W/components/build/show-on-screens-flyout.tsx` and its test (`notice`), `dash/studio/(editor)/page.tsx` (no `listDashboards`), `se/context/use-studio-catalogs.ts` (devices re-read through `fetchDevices` after `onSaved`), `W/messages/studio/{en,de}.ts` (`studio.play`), `e2e/show-on-screens-journey.spec.ts`, `e2e/live-screen-journey.spec.ts` (selectors only if they named the old dialog), `e2e/shell-layers-studio.spec.ts` (appended)

**Interfaces:**

- Consumes: Tasks 6 (`play`, `pause`, icons), 8 (the bar, `useStudioShortcuts`' `playing`); `ShowOnScreensFlyout`, `SlidePlayer`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  ShowOnScreensFlyoutProps: + notice?: string;   // a quiet line under the description; unset: as today
  ```
- Play as the spec's "Play": a chrome dialog (`role="dialog"`, `aria-modal`, "Playing Sales") holding two siblings, `.play-mode` around `.play-stage` and the untouched `SlidePlayer` (and `.play-empty` on "all slides are hidden"), and the controls bar outside `.play-mode` ("Slide 2 of 5", "· paused" polite; Previous, Pause/Resume, Next disabled with "Only one slide is shown." when one; Exit with `Kbd` Esc; shown 3 s on open, on pointer move and while focused; with reduced motion it stays). `requestFullscreen` on the dialog. Keys unchanged.
- Shared component callers: `ShowOnScreensFlyout` on the Dashboards list (`ws/dashboards/dashboards-grid.tsx`) and the dashboard page (`dash/dashboard-header.tsx`): `notice` optional; the flyout's existing tests unchanged; `pnpm e2e show-on-screens-journey screen-flyout-journey dashboards-list-journey --project=en --project=de`; no `build.visual.spec` PNG changes.

- [ ] **Step 1: Failing tests.** `play-mode.test.tsx`: `.play-mode holds .play-stage and the player, and the controls are outside .play-mode`; `arrows step, Space pauses, Escape exits` (today's cases); `Next is disabled with its reason when one slide shows`; `the controls stay with reduced motion`. `show-on-screens-flyout.test.tsx`: `notice shows under the description`. `use-studio-catalogs.test.ts`: `after onSaved the devices are read again and the live indicator follows`. FAIL.
- [ ] **Step 2: Implement; delete** as listed. `shell-layers-studio` (appended): `Ctrl/Cmd+S, Z and the clipboard keys do nothing behind Show on screens` (#848). Journeys green. Look at Play full screen in Chromium.
- [ ] **Step 3: States** in `studio-play.visual.spec.ts` (`studioVariants`; layers): `studio-play-controls` (controls shown, the player's live area masked as a surface), `studio-show-on-screens` (seed `screens: true`, dirty, the unsaved note); both mask `RAIL`, `STAGE`, `INSPECTOR` and the bar behind the layer. Before the change, take a one-off picture of Play's player on the `values` board and compare it after (not committed: `.play-mode` loses the `studio-page` ancestor here). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "play|show-on-screens"`; look. the wall check (tv-safety prints nothing). Commit, PR.

---

### Task 20: Tablet and phone

Depends on: 10, 11, 12, 13, 18, 19. Lane: C. Allowance: 5. Closes: its own issue. Deletes: nothing.

**Files:**

- Create: `se/phone/{review-mode,slide-sheet}.tsx`, `se/session/use-review-mode.ts`, with tests; `e2e/studio-tablet-journey.spec.ts`, `e2e/studio-phone-journey.spec.ts`; `e2e/visual/studio-small.visual.spec.ts`
- Modify: `se/studio-editor.tsx` (review mode below the `phone` breakpoint and below 540 px of height; the sheet already follows the selection since Task 8), `se/rail/slide-row.tsx` (touch: handle and menu always shown under `pointer: coarse`), `se/stage/editor-overlay.tsx` (`touch-action: none`; the 24 px hit areas), `dash/studio/(editor)/loading.tsx` (the review mode's shape below 720 px, if Task 7's approximation differs), `W/messages/studio/{en,de}.ts` (`studio.review`)

**Interfaces:**

- Consumes: Tasks 4 (`StageSheet`), 8 (`nextSheet`), 10, 11, 12 (`FormatPreview` with `DeviceFrame frame="none"`), 13 (the Slide tab's fields), 18 (the filter bar's phone form), 19 (Play and Show on screens in review mode's More).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // se/session/use-review-mode.ts
  export function useReviewMode(): boolean;   // below 720 px wide or 540 px high; the draft, history and registry are not remounted by the switch
  ```
- Review mode as the spec's "Phone, below 720 px": the bar (Back, the name, the chip as an icon with words in its name, Save when dirty, More with Play, Show on screens, Undo, Redo, Discard changes, Open dashboard page), the note, the banner slot, the filter bar's phone form, the Format `Select` and a page stepper, the read-only preview, the slide rows with "Edit slide 3"; the slide sheet (a `GuardedFlyout` bottom sheet: the Slide tab's fields and "Widget titles"; Done closes; not dirty on its own). Entry points keep their URLs; nothing redirects.

- [ ] **Step 1: Failing tests.** `review-mode.test.tsx`: `only slide settings and widget titles are editable; no add, remove, reorder or layout control is in the page`; `the switch to review mode and back keeps the draft, the history and the unfinished-text registry` (Review Focus 1). `slide-sheet.test.tsx`: `Done closes and the change is in the draft, not saved`. FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: Journeys** (en, de). `studio-tablet-journey` (768 × 1,024): `selecting a widget opens the sheet to half with the canvas whole above it` (assert the canvas box's bottom is above the sheet's top); `Escape in the sheet moves it to peek and does not deselect`; `the sheet's detents by key`; `turning the tablet to 1,024 × 768 and back keeps the selection, the typed Title and "Unsaved changes"` (Review Focus 1). `studio-phone-journey` (375 × 812): `review mode shows the note and no layout control`; `change a slide's duration and a widget's title in the slide sheet, Save, the chip reads Saved`; `Play opens`; `at a 500 px high window review mode shows`.
- [ ] **Step 4: States** in `studio-small.visual.spec.ts`: `studio-tablet-sheet-full` (`tablet-en-light`, `tablet-en-dark`; the sheet at full; `{ checks: ["tablet-en-light"] }`), `studio-review-slide-sheet` (`phone-en-light`, `phone-en-dark`, `phone-de-light`; layer; `{ checks: ["phone-en-light"] }`: axe and the 320 px check on the light English phone). No PNG of another task changes (`git status --porcelain e2e/visual/__screenshots__` lists only this task's spec), except Task 7's two `studio-loading` phone images if `(editor)/loading.tsx`'s phone shape is corrected here (retaken, named in the PR). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "tablet-sheet|review-slide-sheet"`; look. the wall check (tv-safety prints nothing). Commit, PR.

---

### Task 21: Legacy deletion and guards; `tv.css` change 2

Depends on: 12, 14, 15, 16, 17, 18, 19, 20. Lane: any (alone). Allowance: 0. Closes: touches #1405 (comment: the stage 5 part done). Deletes: `W/app/styles/studio.css` and the folder `W/app/styles/`; its import in `dash/studio/(editor)/page.tsx`; the Studio's sections of `globals.css`; every remaining `studio-page` and `studio` wrapper class in `se/`; `legacy-fields.tsx`; `STAGE_5_LEAVING`; `components/studio-editor/*` in `DASHBOARD_SURFACES_WEB`.

**Files:**

- Modify: `W/app/tv.css` (change 2 only), `W/app/tv-css.test.ts`, `W/app/globals.css`, `globals-css.test.ts` (redesigned), `eslint.config.mjs`, `eslint.layering.test.ts` (the stylesheet list without `app/styles/studio.css`), `dash/studio/(editor)/page.tsx`
- Create: `studio-chrome.test.ts` (repository root, beside `eslint.layering.test.ts`)

**Interfaces:**

- `globals.css` loses exactly the spec's list: "Boolean settings" (today 138–180), "A status board's chosen sources" (181–278), "Studio slides" (533–613), "Display modes and scroll view" with the format switcher, custom layouts, the device bezels and the format warnings (614–1017, the "Device screens" section that Task 12 made stays), the help line's colour and the contrast hint (1018–1059), "Use app icon" (1060–1102), "Studio inspector" with `.studio-dialog` and `.assign-list` (1103–1172), the measure fields (1204–1223), the store-template note (1224–1234). What stays (Signal tokens, the bare shared classes other readers name, `.tile*`, `.sparkline`, the theme preview, `a.button`, "Device screens") is stage 6's.
- `globals-css.test.ts` keeps stage 3 and 4's `removed` list and "the Signal tokens" block, and guards, as the spec words it: the removed Studio sections stay removed (a list of section headings); each kept section still has a reader; `LEGACY_WEB` is empty; no file under `se/` names a class of `globals.css` or `studio.css`; no element in `W` carries `studio-page`; the reader check covers every class again (no exemption list).
- `studio-chrome.test.ts`: no `title=` and none of ↶ ↷ ▶ ⚠ ✓ ℹ ← → in `se/**/*.tsx`. `tv-css.test.ts`: `no .studio-page anywhere`; the header comment's root list ends ".theme-preview and .device-screen. The Studio's editing overlay left this file in stage 5 of the web UI redesign."; ".editor-*" still in the comment's list of surface classes.

- [ ] **Step 1: Failing tests.** The redesigned `globals-css.test.ts`, `studio-chrome.test.ts` and the `tv-css.test.ts` cases. FAIL (sections and `.studio-page` still there).
- [ ] **Step 2: Prove no reader** before each rule goes: for each class, a fresh `git grep -nw "<class>" -- apps/web/src packages/ui/src` outside `globals.css`, as a `className` word and as a template prefix (`` `device-frame--${…}` ``); a class with a reader stays, is named in the PR with its reader, and is listed for stage 6. Delete the sections, `studio.css` and its import, the wrapper classes, `legacy-fields.tsx`, the surface entry. `LEGACY_WEB` is `[]`.
- [ ] **Step 3: `tv.css` change 2**: `.studio-page` out of every root list (127) and the header comment as the spec words it; nothing else (`git diff apps/web/src/app/tv.css` shows only those lines).
- [ ] **Step 4: Prove the wall and the stage.** `pnpm build && pnpm visual` (all suites, three engines): every `studio`, `build`, gallery and `tv-safety` comparison passes with no PNG changed; `git status --porcelain e2e/visual/__screenshots__` prints nothing. `pnpm e2e` (both projects). Local check set. Commit, PR.

---

### Task 22: Close-out

Depends on: all. Lane: any (alone). Allowance: 0 (60 images retaken unmasked: Task 8's 20 and the four layer states' 40). Closes: the stage's remaining task issues; comments on #1390, #1016, #1220, #1405 with what stays open.

**Files:**

- Modify: `e2e/visual/studio-banner.visual.spec.ts`, `studio-inspector.visual.spec.ts` (`studio-choose-image` only), `studio-goal.visual.spec.ts`, `studio-play.visual.spec.ts` (masks lifted) and those 60 PNGs; `W/app/workspaces/[workspaceId]/dashboards/[dashboardId]/(page)/{error,loading,page}.tsx`, `W/messages/shell/en.ts` and `globals.css`'s comment if they still name `[dashboardId]/error.tsx` or `loading.tsx` (comments only; else listed for stage 6); `packages/ui/README.md` ("Page patterns": the pattern "Stage editor" word for word from the spec; the new components and props; "Stage frame" checked against what was built); `CLAUDE.md` (the spec's close-out lines: the `LEGACY_WEB` sentence, the visual suites' list with `studio`, `app/styles/` no longer named); `docs/milestones/18-web-ui-redesign.md` (the record below)

- [ ] **Step 1: Full run.** Local check set; `pnpm web:build-check`; `pnpm openapi:check` (unchanged); `pnpm e2e` (both projects); `pnpm e2e:mail`; `pnpm build && pnpm visual` (both stacks, three engines). `grep -rn "test.fixme" e2e` prints nothing.
- [ ] **Step 2: Baselines by git.** `git diff --diff-filter=M --name-only <stage start>..HEAD -- e2e/visual/__screenshots__/tv-safety.visual.spec` lists exactly three paths for four retakes, each with the owner's consent and its commit: `studio-canvas-empty-chromium.png` (retaken twice: in Task 2's commit "tv-safety: retake studio-canvas-empty and -values from today's unchanged Studio", owner 2026-12-23, and in #1418's commit "tv-safety: retake kiosk-widgets and studio-canvas-empty from a fresh drawing", owner 2026-12-24), `studio-canvas-values-chromium.png` (Task 2's commit) and `kiosk-widgets-chromium.png` (#1418's commit); any other path listed is a defect; `--diff-filter=A` lists exactly the two device images. `git diff --diff-filter=A --name-only <stage start>..HEAD -- e2e/visual/__screenshots__ | wc -l` is at most 380 (planned 339). Lift the masks, `NETRICS_VISUAL_SUITE=studio pnpm visual:update -g "conflict|refused|choose-image|goal-flyout|play-controls|show-on-screens"`, look at each of the 60; `git status --porcelain e2e/visual/__screenshots__` lists only modified files, none added. Note each engine's `studio` job time against the budget in `ci.yml`.
- [ ] **Step 3: The walk.** The spec section by section in Chromium, light and dark, English and German, at 375, 768, 1,280 and 1,920 px (and 1,439 / 1,440 once), keyboard only once through the whole Studio; the panel state each width shows matches Global Constraints. The spec's manual list: touch editing on a real iPad in Safari (select, move, resize, the sheet's drag, the rail's reorder); the phone's slide sheet with the on-screen keyboard on a real iPhone (#1273's check); Play full screen in Safari and Firefox; a file dragged from the desktop onto Choose image; VoiceOver once through the canvas; a trackpad drag on a large dashboard at 1,920 px; the error state forced once by hand; offline once with the network cut. Each deviation becomes an issue in milestone 18.
- [ ] **Step 4: The milestone record.** An "Issues, stage 5" table (one row per task with its PR); "Stage 5 close-out": the baseline count against the cap of 380, minutes per engine job, the walk, known gaps with their owning stage; "What stage 6 takes": the spec's table, plus the unread `tv.css` rules (`.dashboard-filter*`, `.play-controls`, `--canvas-grid`, `--canvas-grid-strong`, `--selection-ring-strong` in the `.editor-canvas` variable block), `tv.css` header line 3 ("and its editing overlay"), the "Device screens" section, the duplicated `hasValueLabels`/`filterValueText`, TV mode's half of #1390, `LEGACY_WEB`'s removal, and every item of the spec's "Decided in the owner's name" under "Open for the owner" with the visible choices of the PR bodies. Commit, PR.

---

## Function inventory

Every item of the spec's "No function lost" table, the task that carries it and the test that proves it. An item without a task would be a defect of this plan; there is none.

| #   | Function (spec's words, short)                                 | Task      | Proven by                                                                       |
| --- | -------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------- |
| 1   | `dashboards:update` required; others to the dashboard page     | 7         | `studio-states-journey` "a viewer is sent to the dashboard page"                |
| 2   | Archived store-template original to its read-only path         | 7         | `store-update-journey` (green after the route move)                             |
| 3   | Unknown dashboard: not found, 404                              | 7         | `studio-states-journey` status 404                                              |
| 4   | Page title "Studio" in both languages                          | 7         | `studio-states-journey` title in en and de                                      |
| 5   | Menu forced minimized, given back on leaving                   | 1, 8      | `shell-layers-studio` Cmd/Ctrl+B; `shell-navigation`                            |
| 6   | Store-template update note, four kinds, link                   | 8         | `studio-banner.test.tsx` priority 5; `store-update-journey`                     |
| 7   | One draft; explicit Save; Ctrl/Cmd+S                           | 8         | `use-studio-shortcuts.test.tsx`; `studio-keyboard-journey`                      |
| 8   | Save sends the whole document; the answer replaces the draft   | 3, 8      | `use-studio-save.test.ts`                                                       |
| 9   | Draft frozen, editor inert while saving                        | 3, 4, 8   | `use-studio-save.test.ts` freeze; `studio-bar.test.tsx` inert while saving      |
| 10  | Save refused while a check is pending (#1022)                  | 8         | `studio-bar.test.tsx` reasons; `studio-guard-journey`                           |
| 11  | Save refused on a partial currency code                        | 8, 15, 16 | `measure-formats.test.tsx`; `use-studio-save.test.ts` (rows)                    |
| 12  | Save refused while a formula draft is not applied              | 8, 15     | `unfinished-texts.test.ts`; `measure-formats`/`measure-query` tests             |
| 13  | Save refused with problems, each selecting slide and widget    | 8         | `studio-problems.test.tsx`; state `studio-save-refused`                         |
| 14  | Conflict: Load theirs (asks when dirty), Save mine as a copy   | 1, 8      | `studio-conflict-journey`                                                       |
| 15  | Personal-field refusal on Save and copy                        | 3, 8      | `use-studio-save.test.ts`; `rows-widget-save`                                   |
| 16  | Make another format primary; blockers; Move overflow           | 12        | `make-primary.test.tsx`                                                         |
| 17  | Discard (asks), focus to the heading                           | 8         | `studio-discard-journey`                                                        |
| 18  | Undo and Redo, history of 100, keys outside text fields        | 8         | `use-studio-shortcuts.test.tsx`; `studio-keyboard-journey`                      |
| 19  | Saved / Unsaved changes / Saving…                              | 8         | `use-unsaved-work.test.tsx` chip                                                |
| 20  | "n formats to check" for the saved version                     | 8         | `format-attention.test.tsx` (moved)                                             |
| 21  | Live indicator                                                 | 8, 19     | `live-indicator.test.tsx`; `use-studio-catalogs.test.ts` re-read                |
| 22  | Leave guard while dirty or a formula draft is pending          | 8         | `use-unsaved-work.test.tsx`; `studio-guard-journey`                             |
| 23  | Polite announcements                                           | 8–13      | `studio-keyboard-journey` announcements; rail and overlay tests                 |
| 24  | API errors in the reader's language                            | 8         | `studio-banner.test.tsx` (German server message)                                |
| 25  | Add a slide, at most 12                                        | 10        | `slide-rail.test.tsx`                                                           |
| 26  | Select a slide; `aria-current`                                 | 10        | `slide-row.test.tsx`                                                            |
| 27  | Rename, duration, show on screens                              | 13        | `slide-tab.test.tsx`; `studio-phone-journey` (duration)                         |
| 28  | Background image with dim 0–80 %                               | 13        | `slide-tab.test.tsx`                                                            |
| 29  | Slide logo: own or the dashboard's                             | 13        | `slide-tab.test.tsx`; `store-app-slides-journey`                                |
| 30  | Scope per shared filter (#707)                                 | 13        | `slide-tab.test.tsx`; `slide-scope-journey`                                     |
| 31  | Reorder: Alt+Arrow, pointer, Move up / down                    | 3, 10, 13 | `use-slide-reorder.test.ts`; `slide-rail.test.tsx`; `studio-keyboard-journey`   |
| 32  | Duplicate; delete (not the last)                               | 10, 13    | `slide-row.test.tsx`; `slide-rail.test.tsx`                                     |
| 33  | Rail facts                                                     | 10        | `slide-row.test.tsx`                                                            |
| 34  | Add widget by click or drag; blocked types with reasons        | 3, 10     | `use-add-widget-drag.test.ts`; `add-widget.test.tsx`                            |
| 35  | Select, move, resize by pointer                                | 9         | `editor-overlay.test.tsx`; canvas journeys                                      |
| 36  | Arrows, Shift+Arrows, Delete, Escape                           | 3, 11     | `canvas-keys.test.ts`; `stage.test.tsx`; `studio-keyboard-journey`              |
| 37  | Copy, paste, duplicate (primary format only)                   | 3, 11     | `use-widget-clipboard.test.ts`; status line test                                |
| 38  | Done; Delete                                                   | 8, 13     | `widget-inspector.test.tsx`; `use-removal-notice.test.tsx`                      |
| 39  | Change type with reasons; rows consent; mappings               | 3, 13     | `use-type-change.test.ts`; `type-field.test.tsx`                                |
| 40  | Title with "shown as …" and its fit warning                    | 13        | `widget-inspector.test.tsx`                                                     |
| 41  | Position line                                                  | 13        | `widget-inspector.test.tsx` head description                                    |
| 42  | Problems of the widget                                         | 13        | `widget-inspector.test.tsx` (`StudioProblems`)                                  |
| 43  | Fit check                                                      | 13        | `layout-tab.test.tsx`                                                           |
| 44  | "Content changes apply in every format" note                   | 13        | `widget-inspector.test.tsx`                                                     |
| 45  | Per-type fields                                                | 14–17     | each family's test file; `widget-tabs.test.ts`                                  |
| 46  | Filter exclusions                                              | 14        | `filter-exclusions.test.tsx`                                                    |
| 47  | Readability marks and counts                                   | 9, 10     | `editor-overlay.test.tsx`; `slide-row.test.tsx`                                 |
| 48  | Review flags; Looks good                                       | 9, 12, 13 | `editor-overlay.test.tsx`; `custom-format.test.tsx`; `layout-tab.test.tsx`      |
| 49  | Name; project (archived shown)                                 | 18        | `dashboard-tab.test.tsx`; `project-navigation.test.tsx`                         |
| 50  | Theme groups; "Edit themes"                                    | 18        | `dashboard-tab.test.tsx`; `themes-journey`                                      |
| 51  | Accent: picker, hex, contrast hint (#1327)                     | 18        | `dashboard-tab.test.tsx`                                                        |
| 52  | Logo; show header                                              | 18        | `dashboard-tab.test.tsx`                                                        |
| 53  | Rotation                                                       | 18        | `dashboard-tab.test.tsx`                                                        |
| 54  | Dashboard-level problems                                       | 18        | `dashboard-tab.test.tsx`                                                        |
| 55  | Shared filters: define, map, remove; orphans                   | 18        | `filters-tab.test.tsx`; `dashboard-filters.spec`                                |
| 56  | Filter preview values, reset when filters change               | 8, 18     | `dashboard-filter-bar.test.tsx` (reset; `valuesFrom`); `dashboard-filters.spec` |
| 57  | Upload PNG/JPEG/WebP up to 1 MiB, button and drop              | 6, 13     | `file-drop.test.tsx`; `studio-image-journey`                                    |
| 58  | Library with sizes; delete refused while in use                | 13        | `studio-image-journey`                                                          |
| 59  | "Use app icon"; app icons join the library                     | 3, 13     | `use-image-upload.test.ts`                                                      |
| 60  | An upload that lands after its target changed is dropped       | 3, 13     | `use-image-upload.test.ts`; `studio-image-journey` A → B → A                    |
| 61  | Format switcher                                                | 11        | `format-tabs.test.tsx`                                                          |
| 62  | All formats overview                                           | 12        | `format-overview.test.tsx`; state `studio-all-formats`                          |
| 63  | Read-only device preview with device choice                    | 2, 12     | `format-preview.test.tsx`; the two `tv-safety` device images                    |
| 64  | Customize; Back to auto                                        | 3, 12     | `resetFormat is one undo step`; `custom-format.test.tsx`                        |
| 65  | Custom format editing (pages, move to page, hide, hidden list) | 12, 13    | `custom-format.test.tsx`; `layout-tab.test.tsx`                                 |
| 66  | Readability warnings per format with "show"                    | 11, 12    | `format-tabs.test.tsx`; `format-preview.test.tsx`                               |
| 67  | Screen markers                                                 | 11        | `format-tabs.test.tsx`                                                          |
| 68  | Page stepping                                                  | 11, 12    | `stage.test.tsx`; `format-preview.test.tsx`                                     |
| 69  | Play; keys; "all slides hidden"                                | 19        | `play-mode.test.tsx`                                                            |
| 70  | Show on screens                                                | 19        | `show-on-screens-journey`; `shell-layers-studio`                                |
| 71  | New goal; Edit goal in place (call 29)                         | 17        | `gauge-fields.test.tsx`; `goals-journey`                                        |
| 72  | Compare "Save as measure"                                      | 3, 14     | `use-compare-measure.test.ts`; `compare-measure.test.tsx`                       |
| 73  | Rows personal-field consent                                    | 3, 16     | `use-rows-consent.test.ts`; `rows-widget-journey`                               |
| 74  | Review: "Hide this review" (now asks)                          | 17        | `review-fields.test.tsx`                                                        |
| 75  | Discard, Load theirs, copy wait for pending checks             | 3, 8      | `use-studio-save.test.ts`; `studio-bar.test.tsx`                                |
| 76  | The canvas shows live data with preview values and scope       | 2, 9, 11  | `tv-safety` byte-identical; `slide-scope-journey`                               |
| 77  | Selecting a slide starts its formats on their first page       | 11        | `stage.test.tsx` (`formatViewReducer` unchanged)                                |
