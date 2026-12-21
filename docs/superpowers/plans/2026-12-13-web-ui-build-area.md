# Web UI Build Area Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild every page of the Build area (Overview, Dashboards, Templates, Goals, Themes, Screens) and the flows that hang off them (create a dashboard, install and update a template, pair and manage a screen, show a dashboard on screens) on `@netrics/ui`, close the six issues carried over from stage 2, and delete `dashboards.css`, `goals.css`, `screens.css` and the Build parts of `globals.css`.

**Architecture:** Missing components land in `packages/ui` first (`SlideThumbnail`, `MediaCard`, `CardGrid`, `ProgressBar`, `ColorField`, `RatioGlyph`, the secret fields, an asynchronous `Combobox`), each with unit tests, a gallery section and baselines. Pages stay server components that load data; each grid, table and flyout is a small client component beside its page. Every create or edit is a `GuardedFlyout` opened by a query parameter (`?new=`, `?goal=`, `?screen=`, `?pair=`, `?onscreens=`, `?product=`) through one hook, `useFlyoutParam`; long flows are a `WizardFrame`; an editor is a `Page fill` with a `SplitPane`. Request logic moves out of the old view files into hooks and `lib/` functions with their own tests; large files are split without behaviour change before they are re-clad. No API, contract or schema change.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 6, Tailwind CSS v4, Base UI 1.9.0 through `@netrics/ui`, Lucide, Vitest, Playwright 1.65.1 (Chromium, WebKit, Firefox), axe-core.

**Spec:** `docs/superpowers/specs/2026-12-13-web-ui-build-area-design.md` (binding for this stage), on top of `docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md` and `docs/superpowers/specs/2026-12-08-web-ui-data-area-design.md`. Read them, `packages/ui/README.md` and the root `CLAUDE.md` before any task. `ws/` below stands for `apps/web/src/app/workspaces/[workspaceId]/`, `W` for `apps/web/src`.

## Global Constraints

- All work targets `redesign/web-ui`, never `main`. One GitHub issue per task, one PR per issue into `redesign/web-ui`, `Closes #N` in the body, squash-merge on green CI. Commits are signed. Work only in the worktree you were given.
- Before every PR: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`; `pnpm web:build-check`; `pnpm openapi:check` when a route or contract changed.
- Pages are built only from `@netrics/ui` components, tokens and the Tailwind theme. No page CSS, no new stylesheet (`eslint.layering.test.ts` lists every CSS file), no `className` that changes a component's colour, radius, size or type. A missing component or variant is added to `packages/ui` and its gallery first.
- `packages/ui`: no Next.js, no message catalogs, no data fetching; text arrives as props or children; every component passes `NativeAttributes` (`data-*`, `aria-*`, `id`) to its interactive element or root and its family's test checks that; parts carry `data-slot`; tests sit beside the component (`<name>.test.tsx`, `// @vitest-environment jsdom` with `src/test/dom.tsx` for popups); imports inside the package are `#components/<name>` and `#lib/<name>`.
- Prop naming: `title` for a heading, `label` for a control's or landmark's accessible name, `description` for the line under either (`prop-naming.test.ts`).
- Tokens only: no raw colours, no ad-hoc breakpoints (720, 900, 1020, 1280 px as `phone`, `compact`, `narrow`, `wide`), no numeric durations, no shadow outside the shadow tokens. Controls 40 px, small 32 px, inputs 44 px, 14 px base text, tabular numerals for figures. Every animation respects `prefers-reduced-motion`. A card grid's columns come from `CardGrid`'s `minColumnWidth` alone.
- Width: list, detail and editor pages use `<Page width="full">`. Forms, settings tabs and wizard steps sit in a readable column of at most 720 px inside it. No Build page uses the 1180 px default.
- Dependencies pinned exactly (no `^`, no `~`), no release younger than a few days; look up current documentation (Context7) before using a Base UI, Next.js or Playwright API from memory. No new dependency is expected in this stage.
- No new `NEXT_PUBLIC_*`. CSP unchanged, no CDN.
- **No API change unless a task names it; none does.** No route, contract, schema or migration is touched. A page shows only what today's endpoints return.
- Every string comes from the typed catalogs `apps/web/src/messages/<area>/{en,de}.ts`, in English and German in the same PR. German addresses the reader with the informal "du" (du, dein, dich, dir, lower case). Keys nobody reads any more are deleted in the same PR.
- URLs stay. New query parameters are allowed; an existing path or parameter keeps working. The only new route is `…/templates`.
- **Surfaces untouched:** `apps/web/src/components/studio/*`, `components/studio-editor/*`, `components/scroll/*`, `components/theme-preview.tsx`, `--t-*` variables, `tv.css`, `/tv`, `/kiosk`, tvOS test vectors, and the `globals.css` section "A sample slide drawn with a theme's tokens". Two named exceptions: Task 15 changes `assign-tvs.tsx` to import and re-export `assignmentChanges`, send the change's body (`scope: null` for a scoped screen) and say on a scoped screen's row that its limit is removed, Task 16 adds `headingLevel` to `ScrollView` (`aria-level` only). A `loading`, `error` or `not-found` file at or above `ws/dashboards/[dashboardId]/` reaches `/tv` and the Studio (`…/tv`, `…/studio`) too: a page's own boundary files go into a route group beside them (`[dashboardId]/(page)/`), and TV mode and the Studio keep the boundaries they have (`[dashboardId]/loading.tsx` and `error.tsx`, no `not-found.tsx`). The nine baselines in `e2e/visual/__screenshots__/tv-safety.visual.spec/` stay byte-identical in every task: `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` prints nothing.
- Baselines come only from `pnpm build && pnpm visual:update …` in the pinned container (`scripts/visual.sh`), never from a local browser. Look at every new or changed image before committing it. Check `df -h` on the repository's volume before the first container run and stop under 30 GB free. `docker run --rm` only; never prune volumes.
- **Baseline cap: the stage adds at most 400.** Each task states its allowance and adds no more. The sum is 392: gallery 112 (Task 5: 36; Task 6: 72; Task 8: 4) and pages 280 (Tasks 10, 11, 14, 15, 16, 19, 20, 21, 23, 27: 10 each; Tasks 13, 17, 18, 24, 25, 28: 20 each; Tasks 12, 22: 30 each); every other task adds none; a task that needs another state drops one of its own. A new gallery section is snapped at phone, tablet and laptop, not wide, in both languages and themes and three engines (36). A page state uses the reduced set of `forEachPageVariant` (10). Empty states get no page baseline (the gallery covers them): they are asserted by the journey and by axe. Every page state and section passes `expectNoA11yViolations` and, at 320 px, `expectNoHorizontalOverflow`. Each engine's CI job stays under 20 minutes.
- Every dirty editor registers a leave guard (`useLeaveGuard`, `apps/web/src/lib/leave-guard.ts`); a flyout is a `GuardedFlyout` (`apps/web/src/components/guarded-flyout.tsx`), never the bare `Flyout`. Layers as in the redesign spec: flyout to create or edit from a list, modal for a short (mainly destructive) confirmation through `useConfirmation`, `useNotify` for the result of an action, dropdown menu for row and card actions.
- **Leave guard and URL state** (Task 2; `packages/ui/README.md`, "Page patterns"): (1) every URL change a page makes itself goes through the guard module (`useUrlState().shallow`, `ShallowLink`, `useFlyoutParam`, `pushPageState` / `replacePageState`), never a raw `history.pushState` / `replaceState` (lint reports the usual forms); Next links, `RouteTabs` and `router.push` / `replace` to the same path (`useUrlState().set`) are fine too. Create and edit happen in a `GuardedFlyout` opened by `useFlyoutParam`, its form keyed by the parameter; after a create that keeps the flyout open, move it to the new item by replacing its parameter (`shallow({ goal: id }, "replace")` or `set(…, "replace")`). (2) A dirty editor registers `useLeaveGuard(dirty, …, { history: true })` in the component that holds the work, and that component stays mounted across the states pushed above it (do not key it by tab or swap it for a loading skeleton): Back between states pushed after the entry it mounted on never asks, Back from that entry asks. Leave goes back past where the guard was mounted and past the earlier states of the same page that led there, so it may land before the tab or filter the reader came from (a whole-page editor leaves its page; a form on one tab leaves the form and lands on the tab before or on the page before; an item editor opened over a filtered list lands on the list without a filter that was pushed above it, while a filter written in place stays); a `GuardedFlyout` closes in place. Only a component that stays mounted while the URL changes what it holds passes `entryKey`: Data & measures' workspace (`?model=`), a wizard's `?step=`. (3) A save may navigate at once (`router.push`, `replace`, `refresh`): turning clean is enough; never step back or call `releaseHistoryGuard` after a save (that call is only for closing an editor in place, or for swapping what a still dirty editor shows by an in-place URL change). In three sentences: Put `useLeaveGuard(dirty, …, { history: true })` in the component that holds the work and keep that component mounted across every state the page pushes (no `key` by tab, no skeleton swap); change the URL only through the module's helpers or the router on the same path, never a raw `history.pushState` / `replaceState`. After a save, just turn clean and navigate as you like; never call `releaseHistoryGuard` or step back after a save, and use `entryKey` only for a component that stays mounted while the URL changes what it shows (a wizard's step, Data & measures' model). Leave from a page guard goes back past every state of the page that led to the form, so a test should expect the page or the list before it, not the previous tab or a pushed filter, and a `GuardedFlyout` always closes in place. The accepted limits are listed in `packages/ui/README.md`, "Known limits".
- Tests select by role, label or test id, never by CSS class. A selector a journey loses is replaced by a role/name query, not a new test id. Each journey a task names is run before the change and after it, in both projects: `pnpm e2e <file> --project=en --project=de`.
- `LEGACY_WEB` (`eslint.config.mjs`) only shrinks. Task 1 lists the Build files one by one; a task that replaces a listed file removes its entry. New files are never listed.
- Files both lanes append to (`e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`, the catalogs, `ws/workspace-i18n.test.tsx`): rebase on `redesign/web-ui` before the PR; each task adds its states as its own top-level `test.describe` at the end of `build.visual.spec.ts` and its keys in its own catalog object; such conflicts keep both sides.
- Shared with legacy callers: `components/goals/goal-form.tsx` (the Studio's gauge picker), `components/studio-editor/assign-tvs.tsx`, `components/project-select.tsx`, `lib/device-platform.ts` `connectTvHref` (the Studio's dialog, onboarding). Do not change their markup; the Build page gets a new component and the old file stays until its stage.
- The repository is public: no production details, no private repository content, no real names in fixtures.
- The PR body lists every choice a user sees (columns and their priorities, filter tiles, icons, wording, the order of a flyout's fields), so the owner can review it on the running app. Before the PR, look at the page in a real browser in both themes at 375 and 1280 px, in German once, and use it with the keyboard only.

## Review Focus

Input classes most likely to bite users that no page test would otherwise exercise. Each has a named test in the tasks listed.

1. **Unsaved work behind a flyout that is URL state.** A dirty flyout then browser Back, the palette, a tab link or a second flyout link; Back after a filter was typed (a shallow write) while dirty; a failed save keeps the input; a double click submits once; a save that meets a newer version. (Tasks 2, 11, 14, 15, 18, 19, 20, 24, 25)
2. **Scoped screens and half-done batches.** A screen with a fixed scope is moved to another dashboard, unticked, or has its dashboard changed in its flyout; one of five `updateDevice` requests fails; a screen is revoked by someone else while its flyout is open. (Tasks 11, 15)
3. **Restricted roles and the active project.** A viewer, a role with `devices:view` but not `devices:manage`, a role without `dashboards:view`: actions disabled with a reason, a direct URL to `?pair=1`, `?new=blank` or `?goal=new` opens nothing they may not use, a page they may not open says `no-access`. A project without dashboards in a workspace that has some; a screen that shows a dashboard of another project. (Tasks 10, 12, 13, 14, 17, 18, 19)
4. **URL state typed by hand, and things that are gone.** `?screen=` or `?goal=` of a deleted thing, `?show=nope`, `?new=nope`, `?tab=nope`, a `?step=` ahead of what is filled in, the old `#new-dashboard`, `?onscreens=` of an unknown dashboard; a pairing code in lower case, with spaces, incomplete, expired or already used. (Tasks 2, 10, 11, 12, 13, 14, 15, 18, 22, 23, 24, 25)
5. **Extreme and awkward data.** 0, 1 and 200 dashboards; a name of 200 characters without spaces in a card, a table and a flyout title; a goal with no data, over 100 %, an amount metric without a currency, ten dimension filters; a shared filter with 5,000 values and a slow search whose answers arrive out of order; an install list that cannot be read; a half-typed hex colour; a theme somebody else saved meanwhile. (Tasks 5, 6, 8, 11, 13, 18, 20, 21)

---

## File Structure

- `packages/ui/src/components/`: new `slide-thumbnail`, `media-card`, `card-grid`, `progress-bar`, `color-field`, `ratio-glyph`, `secret-input`; changed `button`, `icon-button`, `page-header`, `stat-tile`, `data-table`, `input`, `combobox`. Gallery sections in `W/app/gallery/sections/`: new `media-cards`, `progress`, `color-field`.
- `W/components/page/`: the helpers every area shares (moved from `components/data-area/` in Task 1) and `use-flyout-param.ts`. `W/lib/build-links.ts`: the Build area's URLs.
- `W/components/build/`: what Build pages share (`dashboard-card`, `screen-status-chip`, `show-on-screens-flyout`, `pairing-form`, `use-pairing`, `scope-fields`, `use-filter-values`). `W/lib/screens.ts`: screen state, thumbnail stubs, `assignmentChanges`.
- `ws/`: new route `templates/`; `page.tsx` (Overview), `dashboards/`, `goals/`, `screens/`, `settings/themes/` rebuilt in place; `W/app/(site)/devices/approve/` rebuilt in place.
- `e2e/visual/build.visual.spec.ts`, `build-seed.ts`, `build-page.ts`, `area-page.ts`; `e2e/support/pairing.ts`.
- Deleted by Task 29: `W/app/styles/goals.css` (`dashboards.css` went with Task 28, `screens.css` with Task 11).

Lanes: before the pages, lane A does Tasks 1, 2, 9 (9 after lane B's Task 3) and lane B Tasks 3 to 8 (3 first). Then lane A: 18, 13, 26, 14, 15, 16, 27, 28, 17; lane B: 10, 11, 12, 19, 20, 21, 22, 23, 24, 25. Across the lanes: 13 waits for 10; 14 and 15 for 12; 21 for 13, 14 and 15; 22 for 16; 17 for 11 and 12. Task 29 closes both. Each task's "Consumes" names what must be merged first.

---

### Task 1: Safety net: shared page helpers, visual harness, lint list

**Files:**

- Move (`git mv`, no content change but imports): from `W/components/data-area/` to `W/components/page/`: `use-url-state.ts`, `shallow-link.tsx`, `hash-redirect.tsx`, `hash-focus.tsx`, `query-banner.tsx`, `query-notice.tsx`, `relative-time.tsx`, `text-with-time.tsx`, `time-slot.ts`, `route-states.tsx`, `route-tabs.tsx`, `tab-param.ts`, `page-link.tsx`, `search-key.ts`, `load-error-banner.tsx`, each with its test where one exists. Stay: `connection-status-chip`, `connector-mark`, `sync-run-parts`.
- Create: `e2e/visual/area-page.ts`, `e2e/visual/build-seed.ts`, `e2e/visual/build-page.ts`, `e2e/visual/build.visual.spec.ts`, `e2e/visual/suite.ts`, `e2e/visual/suite.test.ts`
- Modify: every importer of the moved files (67 files, plus the moved files' own relative imports), `e2e/visual/data-page.ts`, `playwright.visual.config.ts`, `.github/workflows/ci.yml`, `eslint.config.mjs`, `CLAUDE.md` (the `NETRICS_VISUAL_SUITE` sentence)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  // W/components/page/route-states.tsx — renamed, props unchanged
  RouteError (was DataRouteError)   RouteNotFound (was DataRouteNotFound)   RouteNoAccess (was DataRouteNoAccess)
  // every other moved module keeps its exports: useUrlState, UrlStateProvider, ShallowLink, HashRedirect, HashFocus,
  // QueryBanner, QueryNotice, RelativeTime, TextWithTime, RouteTabs, tabFromParam, tabHref, PageLink, searchKey, LoadErrorBanner
  // e2e/visual/area-page.ts
  export type AreaSeed = { workspaceId: string; clock: Date };
  export async function openAreaPage<S extends AreaSeed>(page: Page, context: BrowserContext, v: Variant,
    seed: (page: Page, locale: Locale) => Promise<S>, path: (seed: S) => string): Promise<S>;
  // `path` is the path from the origin: (s) => `/workspaces/${s.workspaceId}/screens`, or `/devices/approve?code=…`
  export async function checkAreaPage(page: Page, name: string, v: Variant,
    options?: { unpinned?: boolean; window?: boolean; wizard?: boolean; mask?: Locator[];
      layer?: Locator;      // a flyout or modal, portalled outside the content: snap the viewport with it open; axe includes it
      target?: Locator;     // what is snapped and checked; default the shell's content (data-testid="content")
    }): Promise<void>;
  // e2e/visual/data-page.ts: openDataPage and checkDataPage stay, as wrappers (openDataPage keeps prefixing its callers'
  // paths with the workspace, so no snapshot is renamed or moved)
  // e2e/visual/build-seed.ts
  export type BuildSeedOptions = { locale?: Locale; project?: "filled" | "empty"; screens?: boolean; goals?: boolean;
    theme?: boolean; installs?: readonly ("stores" | "developer" | "update" | "updated")[];   // empty or missing: none
    // "update": an App Portfolio install that OFFERS an update (open, not started);
    // "updated": one whose update was carried through to the swap (its original dashboard archived)
    role?: "owner" | "viewer" };
  export type BuildWorkspace = AreaSeed & { projectId: string;
    dashboards: { lobby: string; sales: string; brand: string; archived: string | null };   // lobby is on two screens; archived only with "updated"
    screens: { online: string; offline: string; handheld: string; scoped: string; revoked: string } | null;
    goals: { reached: string; running: string; noData: string } | null; themeId: string | null;
    installs: { stores: string | null; developer: string | null;   // install request ids, not dashboard ids
      update: { installId: string; requestId: string } | null; updated: string | null }; names: Record<string, string> };
  export async function seedBuildWorkspace(page: Page, options?: BuildSeedOptions): Promise<BuildWorkspace>;
  // e2e/visual/build-page.ts
  export function openBuildPage(page: Page, context: BrowserContext, v: Variant, path: (seed: BuildWorkspace) => string,   // from the origin, as openAreaPage
    seed?: Omit<BuildSeedOptions, "locale">): Promise<BuildWorkspace>;
  export const checkBuildPage: typeof checkAreaPage;
  export function maskArchivedName(page: Page): Locator[];   // the archived original's name carries the swap's real date and cannot be renamed (409 dashboard_archived): mask it
  // e2e/visual/suite.ts — pure, read by playwright.visual.config.ts
  export type VisualSuite = "gallery" | "pages" | "build";
  export function suiteSpecs(suite: string | undefined): { testMatch: string; testIgnore: string[] };   // unset: every spec; unknown: throws
  ```
- `NETRICS_VISUAL_SUITE` accepts `gallery`, `pages` and `build`: `build` runs `build.visual.spec.ts` only, `pages` every spec but the gallery and `build`. CI gets three more matrix rows (`{ project, suite: build, shard: 1, shards: 1 }`); the required check `visual` is unchanged.
- `LEGACY_WEB`: the globs `dashboards/**`, `goals/**`, `screens/**`, `settings/**`, `app/(site)/**` and `components/goals/**` are replaced by the files that exist under them today, one per line, each with the stage that removes it (3, 4 or 5). No file is added that a glob did not cover.
- The seed uses fixed names and timestamps before the paused clock, pairs its screens through the API (as `e2e/support/store-template.ts` does), and takes template installs from that helper.

- [ ] **Step 1:** Record the baseline: run every journey the spec's "Testing" lists for the Build area, in both projects, and `pnpm visual` once. Note the result in the PR. All PASS.
- [ ] **Step 2:** Failing tests. `W/components/page/route-states.test.tsx` imports `RouteError`; `e2e/visual/build.visual.spec.ts` has one test without a snapshot, `the build seed is the same twice`: two `seedBuildWorkspace` calls, each read back through the API (dashboards with archived ones, devices, goals with progress, themes, installs with their update state; ids normalised), compare equal; `e2e/visual/suite.test.ts`: `"build" matches only build.visual.spec.ts`, `"pages" ignores gallery and build`, `unset matches every spec`, `an unknown suite throws`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Move, rename, rewrite the imports. `git diff --stat -M` shows renames; `grep -r "components/data-area/\(use-url-state\|route-states\|shallow-link\)" apps/web/src` prints nothing.
- [ ] **Step 4:** Harness, seed, suite, CI rows, the lint list. `pnpm lint` passes with no new disable comment and no new entry.
- [ ] **Step 5:** `pnpm test`, the journeys of Step 1, `pnpm build && pnpm visual`. Expected: PASS, no baseline changed or added (`git status --porcelain e2e/visual/__screenshots__` prints nothing). Commit, PR. Allowance: 0 baselines.

---

### Task 2: Shallow URL writes keep the Back guard (#1152); `useFlyoutParam`

**Files:**

- Modify: `W/components/page/use-url-state.ts`, `use-url-state.test.tsx`, `W/components/guarded-flyout.tsx`, `guarded-flyout.test.tsx`
- Create: `W/components/page/use-flyout-param.ts`, `use-flyout-param.test.tsx`, `W/lib/build-links.ts`, `build-links.test.ts`, `e2e/back-guard-shallow.spec.ts`
- Modify: `W/app/gallery/sections/layers-examples.tsx` (a flyout opened by `?galleryFlyout=`)

**Interfaces:**

- Consumes: Task 1 (`components/page`), `replacePageState`, `pushPageState` (`W/lib/leave-guard.ts`), `useNotify`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // use-url-state.ts: shallow() writes through replacePageState / pushPageState; its signature is unchanged
  // guarded-flyout.tsx: props unchanged; it now passes { history: true, onLeaveInPlace: () => props.onOpenChange(false) }
  //   to useLeaveGuard, so browser Back from a dirty flyout asks (today only links, the palette and sign-out do)
  // use-flyout-param.ts
  export type FlyoutParam = {
    value: string | null;                 // the parameter while the flyout is open; null when closed or invalid
    open(value: string, extra?: Record<string, string | null>): void;   // a shallow push
    close(): void;                        // history.back() when open() made the entry, else a shallow replace that drops `name` and `also`
    href(value: string, extra?: Record<string, string | null>): string; // for a ShallowLink
  };
  export function useFlyoutParam(name: string, options?: {
    also?: readonly string[];             // parameters dropped together with it (pair: dashboard, code)
    valid?: (value: string) => boolean;   // false: the value is dropped by replace and `invalidNotice` is told once
    invalidNotice?: string;
  }): FlyoutParam;
  // lib/build-links.ts — pure
  export type NewDashboardChoice = "blank" | "overview" | "brand";
  export function newDashboardHref(workspaceId: string, choice?: NewDashboardChoice): string;   // …/dashboards?new=blank
  export function onScreensHref(workspaceId: string, dashboardId: string, from: "list" | "page"): string;
  // list: …/dashboards?onscreens=<id>; page: …/dashboards/<id>?onscreens=1
  export function pairHref(workspaceId: string, options?: { dashboardId?: string; code?: string }): string;   // …/screens?pair=1&dashboard=&code=
  export function screenHref(workspaceId: string, deviceId: string): string;   // …/screens?screen=<id>
  export function goalHref(workspaceId: string, goal: string): string;         // …/goals?goal=<id>|new
  export function templatesHref(workspaceId: string): string;                  // …/templates
  ```

- [ ] **Step 1:** Failing unit tests. `use-url-state.test.tsx`: `shallow replace on the guard's entry keeps the guard's mark in history.state`; `shallow push on the guard's entry replaces it and leaves one entry`. `use-flyout-param.test.tsx`: `open pushes one entry and close goes back`; `close after a direct load replaces and drops the also-parameters`; `an invalid value reads null, is dropped by replace and notifies once` (Review Focus 4); `href keeps the page's other parameters`. `guarded-flyout.test.tsx`: `a dirty GuardedFlyout asks on Back; a clean one pushes no sentinel`; `Leave at Back with nothing below the page closes the flyout in place`. `build-links.test.ts`: each builder's URL, defaults leave no empty parameter.
- [ ] **Step 2:** `e2e/back-guard-shallow.spec.ts` on the gallery state and on Data & measures: `with window.navigation removed, a dirty editor, then a filter typed, then browser Back: the leave question shows` (Review Focus 1); `Stay keeps the URL and the input`; `a dirty flyout opened by a parameter, then Back: the question shows; Leave closes the flyout and stays on the page`; `a flyout opened by a direct load closes without leaving the page`. Expected: the first FAILS on today's code.
- [ ] **Step 3:** Implement. Run `pnpm test W/components/page W/lib/build-links.test.ts` and the spec. Expected: PASS.
- [ ] **Step 4:** `pnpm e2e back-guard-shallow data-journey shell-layers add-source-journey` and the Data area's flyout journeys, which now gain the Back question (`connection-tabs-journey custom-api-journey model-editor-journey`), both projects; where one of them walks Back out of a dirty flyout it now answers the question. Expected: PASS. Commit, PR. Allowance: 0 baselines.

---

### Task 3: 44 px on phones by default (#1185); `PageHeader` actions typed

**Files:**

- Modify: `packages/ui/src/components/{button,icon-button,actions,data-table-menu,editable-grid-row,page-header}.tsx` and tests, `packages/ui/README.md`
- Modify: `ws/custom-apis/[definitionId]/definition-header.tsx`, `W/components/custom-api/definition-actions.tsx` (`DefinitionPageActions` → `definitionPageActions(actions)`, a function returning `PageActionProps[]`), and any other `PageHeader` caller `pnpm typecheck` names; `e2e/shell-layers-targets.spec.ts`. No Button or IconButton in `apps/web/src` sets its own phone size today, so no caller override is left to remove.

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  Button, IconButton: add { phoneTarget?: "size" | "area" }
  // "size" (default): below 720 px the control is at least 44 px (IconButton 44 × 44; Button min-height 44, the small size too,
  //   inside and outside Actions). "area": the control keeps its visible size; a pseudo-element grows its tap area to 44 px.
  // DataTable's row menu button and EditableGrid's row buttons pass "area".
  // Actions are data (changed in review of #1224: elements built in a Server Component reach the client with a lazy type,
  // so no element check is reliable). PageAction is no longer exported; PageHeader renders each action itself.
  export type PageActionProps = { label: string; icon?: IconName; tone?: "default" | "danger"; onClick?: () => void;
    disabled?: boolean; disabledReason?: string; render?: ReactElement /* a link element, e.g. <Link href … /> */ } & NativeAttributes;
  export type PageActions = readonly (PageActionProps | false | null | undefined)[];   // false/null/undefined: a condition that does not hold
  PageHeader: actions?: PageActions; menuActions?: PageActions   // anything else is a type error; plain data, so a Server Component passes it
  //   (everything but `onClick`: a handler needs a Client Component)
  // Every later task passes PageHeader actions (and EditorFrame's, which hands them on) in this form.
  ```

- [ ] **Step 1:** Failing unit tests: `IconButton has the phone 44 px class by default and not with phoneTarget="area"`; `phoneTarget="area" renders the tap-area part and keeps the size class`; `a small Button outside Actions has the phone min-height`; `the row menu button of a DataTable uses the area target`; `PageHeader` takes a list of actions as data, leaving out `false`, `null` and `undefined`; an element or text is a type error; actions built in a Server Component (a link action's element a lazy client reference) render.
- [ ] **Step 2:** `shell-layers-targets.spec.ts` at 375 px: `every button and icon button of the gallery's buttons, icon-buttons and layers sections is hit at 44 × 44` (click at the corner of the 44 px box reaches the control); `a table row's menu is hit 44 px wide while its icon box keeps its size`; `two neighbouring tap areas in a dense row do not overlap`. Expected: FAIL.
- [ ] **Step 3:** Implement; turn the custom API header's wrapper component into the function, and every `PageHeader` caller's `<PageAction>` elements into `PageActionProps` data.
- [ ] **Step 4:** `pnpm build && pnpm visual:update gallery shell data -g phone`, family by family; look at every changed image (only phone sizes change, only by the controls' size). `pnpm visual` in three engines. `git status --porcelain e2e/visual/__screenshots__ | grep -v "^ M"` prints nothing.
- [ ] **Step 5:** `pnpm test`, `pnpm e2e shell-layers shell-layers-targets shell-page-header shell-table`. Commit, PR. Allowance: 0 new baselines (existing phone images change).

---

### Task 4: Filter tiles on phones (#1187), pressed state (#1192), chip under the name (#1180)

**Files:**

- Modify: `packages/ui/src/components/{stat-tile,data-table,data-table-parts}.tsx` and tests, `packages/ui/src/styles/{tokens,styles}.css`, `tokens.test.ts`, `packages/ui/README.md`
- Modify: `W/app/gallery/sections/{stat-tile-examples,tables-examples}.tsx`, `e2e/table-phone-names-journey.spec.ts`

**Interfaces:**

- Consumes: Task 3.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  StatTileGroup: adds { phoneLayout?: "auto" | "compact" | "stacked" }   (as built, PR #1231)
  // "compact": below 720 px two tiles per row, one per row while the group is narrower than 340 px (its own width),
  //   each one line of at least 44 px: the tone's dot, the label (wraps between words only; a word wider than the
  //   line is cut, its whole text the title), the figure; description and trend leave the sight and stay the
  //   button's description.
  // "auto" (default): "compact" when every tile is a filter tile, else "stacked". Pass "compact" for filters beside a
  //   plain figure (Sync health) and for a skeleton of filter tiles. "stacked": one full tile per row, as today.
  // tokens: --selected (a pressed toggle's fill: the ink), --on-selected (its text), --on-selected-muted (its muted
  //   line), --warn-on-ink (beside --ok-on-ink, --bad-on-ink) → bg-selected, text-on-selected, text-on-selected-muted
  // a pressed filter tile is inverted (owner decision, fix round 2): bg-selected, text in on-selected, the tone's dot
  //   in its on-ink shade, no line, no check mark; pressing moves nothing; focus stays the 2 px ring outside
  // DataTable: no new prop. A stacked row puts the status chip below the name when the frame is narrower than the
  //   table's narrow width: (a name 8 rem | a content primary its least width) + the status column's least width
  //   - 1.25 rem (+ 3.5 rem with a menu), rounded up to a rem (16 to 40; container name dt-n-<rem>). The header row
  //   stays one row, the Status header at its end.
  ```

- [ ] **Step 1:** Failing unit tests: `a group of filter tiles is compact on phones by default, a group with one plain tile is not`; `phoneLayout="stacked" never is`; `a compact tile keeps its description as aria-describedby text`; `a pressed tile has the selected surface and aria-pressed, an unpressed one neither`; `tokens.test.ts`: ink and ink-muted on `--selected` reach 4.5:1 in both themes, `--selected` against `--surface` and against `--subtle` (hover) differs by at least 1.25:1; `data-table`: `a status column of minWidth 6 keeps the chip beside the name at a 19 rem frame, one of minWidth 13 puts it below` (assert the container rule's width). Make `renders 500 rows` relative: `500 rows render in under 15 times the time of 50`.
- [ ] **Step 2:** `table-phone-names-journey.spec.ts`, extended to Sync health and the run tables inside cards at 375 px, both projects: `"Failed" sits beside the name in a source's recent runs`; `the German "Anmeldung fehlgeschlagen" sits below the name on Connected`; `the Status header is above the chips in both`. A journey in `shell-table.spec.ts`: `at 375 px five filter tiles and the toolbar are in the first 600 px`. Expected: FAIL.
- [ ] **Step 3:** Implement. Decide the two token values; list them in the PR.
- [ ] **Step 4:** `pnpm visual:update gallery -g "stat-tiles|tables"`, then `pnpm visual:update data -g "connected|sync-health|connection-"`; look at each image (tiles: pressed and phone only; tables: phone rows only). `pnpm visual`. Commit, PR. Allowance: 0 new baselines.

---

### Task 5: SlideThumbnail, MediaCard, CardGrid

**Files:**

- Create in `packages/ui/src/components/`: `slide-thumbnail.tsx`, `media-card.tsx`, `card-grid.tsx`, each with a test
- Create: `W/app/gallery/sections/media-cards.tsx`, `media-cards-examples.tsx`; `e2e/shell-cards.spec.ts`
- Modify: `W/app/gallery/page.tsx`, gallery catalogs, `e2e/visual/gallery.visual.spec.ts` (`SECTIONS` + `"media-cards"`, without the wide size), `e2e/visual/variants.ts`, `packages/ui/README.md`

**Interfaces:**

- Consumes: Task 3 (`phoneTarget`), `StatusChip`, `DropdownMenu*`, `IconButton`, `Skeleton`, `EmptyState`, `Truncate`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type SlideStub = { left: number; top: number; width: number; height: number;   // percent of the widget area: the slide less a built-in 5 % margin
    kind?: "plain" | "chart" | "bars" | "text"; quiet?: boolean };
  export type SlideColors = { background: string; surface: string; border: string; accent?: string };   // data, set as CSS variables; accent falls back to border
  export type SlideThumbnailProps = { aspectRatio: number; colors: SlideColors; stubs: readonly SlideStub[];
    badge?: ReactNode; overlayLabel?: string; size?: "fill" | "small" } & NativeAttributes;   // aria-hidden (badge and overlay too); letterboxed in a 16:9 box
  export type MediaCardProps = { media: ReactNode; title: string; render?: ReactElement;   // the link, without children
    description?: ReactNode; badges?: ReactNode; footer?: ReactNode;
    disabled?: boolean; disabledReason?: string;   // as CardLink: a reason without disabled is ignored
    headingLevel?: 2 | 3 | 4 }                    // default 3
    & ({ menu: ReactNode; menuLabel: string } | { menu?: undefined; menuLabel?: undefined })   // together or neither
    & NativeAttributes;                            // on the <article>, not the link
  // an <li>-ready <article> named by its title; the title (two lines at most, hyphenated, the rest cut and shown as the
  // link's title on hover and focus) is the only link, stretched over the card; the menu button (lazy RowMenu) sits above
  // it, a separate tab stop; the footer's buttons are 44 px on phones
  export type CardGridColumnWidth = "small" | "medium" | "large";   // 14, 18, 22 rem
  export type CardGridProps = { label: string; children: ReactNode; minColumnWidth?: CardGridColumnWidth;   // default medium
    loading?: boolean; loadingCards?: number; empty?: ReactNode } & NativeAttributes;   // loadingCards default 6
  // a <ul aria-label>; each top-level child in an <li> (a Fragment child becomes ONE <li>: pass an array);
  // grid-template-columns: repeat(auto-fill, minmax(min(<width>, 100%), 1fr)); loading replaces the children with
  // skeleton cards (aria-busy); no cards and `empty` set: <div data-slot="card-grid" data-empty="true"> with the native
  // attributes and no list; no cards and no `empty`: an empty <ul>
  // e2e/visual/variants.ts
  export function forEachSectionVariant(body: (v: Variant) => void): void;   // forEachVariant without the wide size
  // e2e/visual/gallery.visual.spec.ts: a section id listed in WITHOUT_WIDE is snapped only in forEachSectionVariant's
  // variants; a new section not listed there is snapped at wide too (12 more baselines)
  ```
- `data-slot`s: `slide-thumbnail`, `media-card`, `media-card-link` (the `<a>`, or the disabled title's `role="link"` span), `media-card-menu`, `card-grid`; also `slide-thumbnail-frame|stub|badge|overlay`, `media-card-media|title|badges|footer`, `card-grid-skeleton`.

- [ ] **Step 1:** Failing unit tests. `slide-thumbnail`: `sets the colours as CSS variables and no colour class`; `a 9:16 slide is letterboxed inside the 16:9 box`; `no stubs renders the empty surface`; `is aria-hidden`. `media-card`: `the title is the only anchor and its name is the title`; `the menu button is outside the anchor and named by menuLabel`; `nothing interactive is inside the anchor`; `without render the title is text and footer is the only control`; `disabled with a reason renders no anchor, stays a tab stop and describes the card`; `a 200-character title without spaces is cut after two lines with its title attribute` (Review Focus 5). `card-grid`: `0 cards with empty renders the empty node and no list`; `1 and 200 cards render that many items` (Review Focus 5); `loading renders loadingCards skeleton cards with aria-busy`; `the columns rule holds the minimum width and no breakpoint class`; native attributes for all three.
- [ ] **Step 2:** Implement. Gallery `media-cards`: thumbnails (16:9 mixed stubs, tall, empty, badge, overlay, small, a dark and a light dashboard theme), cards (long German title, 200 characters, three badges, menu, footer action, disabled), grids of 1, 5 and 12 cards, loading, empty.
- [ ] **Step 3:** `e2e/shell-cards.spec.ts` on the gallery: `Tab reaches a card's link, then its menu, then the next card`; `clicking anywhere on a card follows its link, clicking the menu does not`; `Escape in the menu returns focus to its button`; `at 320 px the grid is one column and nothing overflows sideways`; `at 1920 px the grid has more columns than at 1280 px`. Expected: PASS.
- [ ] **Step 4:** `pnpm build && NETRICS_VISUAL_SECTIONS=media-cards pnpm visual:update gallery`, look at each image, `pnpm visual gallery`. Browser check both themes at 375 and 1280 px. README: the three components. Commit, PR. Allowance: 36 baselines.

---

### Task 6: ProgressBar, ColorField, RatioGlyph, the pairing code input, checkbox rows

**Files:**

- Create in `packages/ui/src/components/`: `progress-bar.tsx`, `color-field.tsx`, `ratio-glyph.tsx`, each with a test; `packages/ui/src/lib/hex-color.ts`, `hex-color.test.ts`
- Create: `W/app/gallery/sections/progress.tsx`, `color-field.tsx`, `color-field-examples.tsx`
- Modify: `packages/ui/src/components/input.tsx` and test, `W/app/gallery/sections/{form,form-examples,cards-examples}.tsx`, gallery page and catalogs, `gallery.visual.spec.ts` (`"progress"`, `"color-field"`, through `forEachSectionVariant`, without the wide size), README

**Interfaces:**

- Consumes: Tasks 3 and 5 (`forEachSectionVariant`), `Field`, `FieldMessage`, `Input`, `FieldGroup`, `Checkbox`, `CardOption`.
- A section skips the wide size only when its id is in `WITHOUT_WIDE` in `gallery.visual.spec.ts` (Task 5): add `"progress"` and `"color-field"` to it beside `SECTIONS`, or each writes 12 wide baselines more.
- Produces (as built, PR #1230 after its first review round):
  <!-- prettier-ignore -->
  ```ts
  export type ProgressBarProps = { value: number | null; label: string;   // 0…1; null (or NaN): unknown
    tone?: "default" | "ok"; valueText?: string; size?: "small" | "medium" } & NativeAttributes;   // native attrs on the root
  // role="progressbar" 0–100; aria-valuenow = whole percent ROUNDED DOWN (floor(v*100+1e-9)), clamped 0–100, absent when unknown
  // (0.999 → 99); aria-valuetext = valueText. The fill draws the share clamped 0…1. tone "ok" is set by the CALLER (a value of 1
  // does not imply it): --ok fill and a tick before the text. Intrinsic width 12 rem (preferred), 1 rem (least): a DataTable
  // "content" column takes it (14 rem with the cell padding), a "fill" column needs minWidth 14. One layout per column (a size
  // container inside the bar decides), every
  // track the same length and place: from 10 rem the track + a slot of 7 tabular figures and the tick's room; valueText of up to
  // 7 characters right-aligned in it, longer text under the track ending with the slot, no text: the slot stays empty. Narrower
  // than 10 rem: full-width track, every text on its own line under it, at the start.
  export type ColorFieldTextChange = (text: string, value: string | null) => void;
  export type ColorFieldProps = { label: string; description?: string; error?: string; value: string;   // #rrggbb, lower case
    onValueChange: (value: string) => void; pickerLabel: string; invalidLabel?: string;
    disabled?: boolean; readOnly?: boolean; name?: string }
    & ({ text: string; onTextChange: ColorFieldTextChange } | { text?: undefined; onTextChange?: ColorFieldTextChange })
    & NativeAttributes;   // native attrs (and id) reach the TEXT input
  // onValueChange: a whole valid colour TAKEN: six digits as typed, the short form (#abc) only on paste, blur or Enter, the picker
  // (every input event while dragged). onTextChange(text, colour | null): EVERY change of the text (typing, paste, picker, the tidy
  // on blur, a new value from the page); null while the text names no colour ("#12", "rgb()", "" = empty is invalid) — the page
  // disables Save with its reason and counts the field dirty from it. A page that resets/discards (Reset to {base}, Cancel) passes
  // `text` and sets both text and value to the stored colour: setting the same `value` again alone does nothing. A new, DIFFERENT
  // `value` (Reload, a tidied save) replaces the text whether or not `text` is controlled (reported via onTextChange): the two
  // never disagree. While the text is no colour the swatch keeps `value`, the text input is aria-invalid with invalidLabel (unless
  // `error`) and natively invalid (setCustomValidity: a form is refused); the picker is marked only by `error`. `name` submits the
  // colour the text names (hidden input), nothing while disabled.
  export function parseHex(text: string): string | null;        // trims; "#abc", "abc", "#AABBCC", "aabbcc" → "#aabbcc"; else null
  export function isFullHex(text: string): boolean;             // six digits, with or without #
  export type RatioGlyphProps = ({ aspectRatio: number; scroll?: undefined } | { scroll: true; aspectRatio?: undefined })
    & { label?: string } & NativeAttributes;   // 20 px currentColor outline; `scroll`: the scroll view; aria-hidden without label
  Input: adds { variant?: "default" | "code" }
  // code: monospace, semibold, 0.14 em tracking, upper case shown AND in the value (before the caller's onChange), defaults
  // autoComplete="one-time-code", autoCapitalize="characters", autoCorrect="off", spellCheck={false}, dir="ltr" (each overridable),
  // data-variant="code"; no maxLength, inputMode text. Spaces, dashes and grouping are NOT touched: the caller normalises
  // (completePairingCode) and shows it grouped.
  Checkbox: adds { badges?: ReactNode; disabledReason?: string }
  // badges: StatusChips at the row's end, read after the description (aria-describedby), never focusable, a tap ticks the row;
  // never controls. disabled + disabledReason: the reason is the row's last line (after a lock), the box stays in the tab order
  // with aria-disabled (not announced read-only), keeps its state (click, Space), submits nothing; only the box dims.
  ```
- README pattern "Checkbox rows": a `FieldGroup` whose rows are `Checkbox`es with `description` (and `badges` for status chips); the group's `error` is the limit message; a row that cannot be ticked is `disabled` with `disabledReason`.

- [ ] **Step 1:** Failing unit tests. `progress-bar`: `0.37 → aria-valuenow 37 and a 37 % fill`; `1.4 → a full fill and aria-valuenow 100` and `-0.2 → an empty fill and aria-valuenow 0` (Review Focus 5); `null has no aria-valuenow and the unknown look`; `tone ok`. `hex-color`: the forms above, `"#12"`, `"#ggg"`, `""` → null. `color-field`: `typing "#12" keeps the swatch on the last colour, marks the input invalid and does not call onValueChange` (Review Focus 5); `finishing "#123456" calls it once`; `the swatch and the input share one label and one message`; `readOnly renders no colour input`. `ratio-glyph`: `9:16 is taller than wide; without label it is aria-hidden`. `input`: `variant code has the monospace class and uppercases what is typed`. Native attributes for all.
- [ ] **Step 2:** Implement. Gallery: `progress` (0, 37, 100, 140 %, unknown, in a table cell, a long value text), `color-field` (valid, invalid typing, error, disabled, read-only, long German label), the form section gains a pairing code (filled, with error) and the checkbox rows, the cards section `RatioGlyph`s inside `CardOption`s.
- [ ] **Step 3:** `NETRICS_VISUAL_SECTIONS=progress,color-field,form,cards pnpm visual:update gallery`; look at each image; `pnpm visual gallery`. Reduced motion: the fill does not animate (the token durations are 0). Commit, PR. Allowance: 72 baselines (two new sections of 36, without the wide size; `form` and `cards` change).

---

### Task 7: The secret field in the package (#1124)

**Files:**

- Create: `packages/ui/src/components/secret-input.tsx`, `secret-input.test.tsx` (the cases of `W/components/secret-input.test.tsx` move)
- Delete: `W/components/secret-input.tsx`, `secret-input.test.tsx`
- Modify: the importers of `W/components/secret-input.tsx` (`W/components/custom-api/{step-login,connection-login,connect-definition,connection-update-review}.tsx`, `ws/connections/token-field.tsx`) repoint to the package; `ws/connections/signed-key-fields.tsx`'s two private-key `Textarea`s become `SecretTextarea`; `W/app/gallery/sections/form.tsx`, README, the journeys that type a private key (selectors only)

**Interfaces:**

- Consumes: Task 3.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  SecretInput: Omit<InputProps, "type">       // behaviour of the app's SecretInput, unchanged: masked text, never saved or filled
                                              // by a password manager, copy and cut blocked, type="password" where the mask is missing
  SecretTextarea: TextareaProps                // the same mask where the browser has it, plain where not; autoComplete="off",
                                              // spellCheck={false}, autoCorrect="off", autoCapitalize="off", copy and cut blocked
  ```

- [ ] **Step 1:** Failing unit tests: the moved cases against the package component; `SecretTextarea is never spell-checked and blocks copy and cut`; `without the mask SecretTextarea stays a textarea, SecretInput becomes a password field`; a component test `both private key fields of the signed key form are SecretTextareas`. (The custom API login step and the connection update review already use `SecretInput`; they only change their import.)
- [ ] **Step 2:** Implement, move, repoint. Gallery form section: empty, filled, with error, the multi-line key.
- [ ] **Step 3:** `pnpm test`, `pnpm e2e custom-api-journey add-source-journey connection-tabs-journey` and every other journey that types a secret (search `e2e/` for the fields' labels), `pnpm visual:update gallery -g form`, `pnpm visual`. Commit, PR. Allowance: 0 new baselines.

---

### Task 8: Combobox with a caller's search and "more"; `useFilterValues`

**Files:**

- Modify: `packages/ui/src/components/combobox.tsx`, `combobox.test.tsx`, README
- Create: `W/components/build/use-filter-values.ts`, `use-filter-values.test.tsx`
- Modify: `W/app/gallery/sections/form-examples.tsx`, `e2e/visual/gallery.visual.spec.ts` (a layer state `combobox-async-open`, laptop, Chromium), `e2e/shell-layers.spec.ts`

**Interfaces:**

- As built (PR #1226): the gallery entry is a layer, not a section: `combobox-async-open` is in `LAYERS` of `gallery.visual.spec.ts` (Chromium, laptop, 4 images), its section sits last on the gallery page, so it needs no `WITHOUT_WIDE` entry; `shell-layers.spec.ts` checks it at 320 and 375 px.
- Consumes: Tasks 1 and 3; `loadDimensionValues`, `FilterValuesFrom` (`W/lib/dashboard-data-api.ts`; the mapping it reads through is `filter.mappings[0]`), `enteredValue` (`W/lib/data-editing.ts`), `filterValueText`, `hasValueLabels` (`W/lib/filter-values.ts`, copies of the Studio's two helpers; the Studio keeps its own until stage 5).
- Produces (as built after review round 1):
  <!-- prettier-ignore -->
  ```ts
  ComboboxProps adds:
    search?: { value: string; onValueChange: (value: string) => void };   // the caller filters; options are shown as given
    loading?: boolean; loadingLabel?: string;                              // a NEW SEARCH is read (its answer replaces the list); loadingLabel required with loading.
                                                                           // Until it is in, the old rows are shown (aria-hidden) but not offered: the listbox is empty, the status row
                                                                           // says loadingLabel (the only signal for assistive technology), Enter takes nothing, "Select all shown"/
                                                                           // "Clear shown" aria-disabled; on the answer nothing is highlighted
    statusLabel?: string;                                                  // the status row when not loading ("100 of 5,000 values"); a polite live region
    more?: { label: string; onLoad: () => void; loading?: boolean };       // a last row, a button: "Show 100 more"; loading = a PAGE is read (appends; highlight stays on its value)
    loadError?: { label: string; retryLabel: string; onRetry: () => void } // the status row says label; the last row retries
              | { label: string; retryLabel?: undefined; onRetry?: undefined }; // no retry (a 403)
    createOption?: (search: string) => ComboboxOption | null;              // the typed text as an option with the VALUE'S OWN label; offered last when no option's value equals it
    createLabel?: (label: string) => string;                               // required with createOption: the row's text as an action, `Use “${label}”`; the trigger shows the label
    labelOf?: (value: string) => string | null;                            // with or without search: a chosen value the options do not hold; null = it no longer exists
                                                                           // (single: unavailableLabel + data-unavailable). Multiple: not called; the caller's summary uses it
    valueDescription?: (value: string) => string | null;                   // single: a quiet text after the value on the trigger ("not in the data yet"), heard after a comma
  // without `search` (and `labelOf`, `valueDescription`) nothing changes. Chosen values that are not among the options are kept (as today).
  // W/components/build/use-filter-values.ts
  export const FILTER_VALUES_PAGE = 100;
  export function filterValueKey(value: unknown): string;                  // JSON.stringify: an option's value
  export function filterValueOfKey(key: string): unknown;                  // JSON.parse: back to the raw value
  export type FilterValues = { options: ComboboxOption[]; total: number; search: string; setSearch(text: string): void;
    loading: boolean;                                                      // a new search is read
    loadingMore: boolean;                                                  // a page is read
    error: string | null; canRetry: boolean;                               // a 403 (no data:query): "Your role can’t load these values.", canRetry false
    hasMore: boolean; loadMore(): void; retry(): void;
    labelOf(value: string): string | null;                                 // from pages seen and looked up; the value as it reads while unknown or not in the data (never JSON);
                                                                           // null only when a lookup found it is not in the data AND the field takes no typed values
    inData(value: string): boolean | null;                                 // true: in the data; false: a lookup answered it is not; null: unknown (not yet, failed, the bound, after a 403)
    typed(search: string): ComboboxOption | null };                        // enteredValue(filter.type, search, false) as an option, plain label; null when blank or it throws
  export function useFilterValues(workspaceId: string, filter: DashboardDataFilter, from: Omit<FilterValuesFrom, "filterId">,
    options?: { enabled?: boolean; chosen?: readonly string[]; typedValues?: boolean }): FilterValues;
  // typedValues: the field takes typed values (the caller passes createOption): a value not in the data reads its own text, never null;
  // every value `typed` offered is treated so too. Without it, a saved value not found reads null (unavailableLabel).
  // 150 ms debounce, pages of 100, an answer for an older search or offset is dropped (not aborted: loadDimensionValues takes no signal).
  // `chosen` (option values) not seen on the first page are looked up by their text after it, four at a time (the Studio's way). The API searches
  // by "contains" only: a lookup pages through the matches (100 a page, at most 5 pages) until it finds the value exactly or they end; at the
  // bound it stays unknown (no mark). No lookups after a 403.
  // enabled false reads nothing, lookups included. It needs a DashboardDataFilter with mode "values" and mappings[0]; else options is [].
  ```
- Wire-up (a values filter, multiple):
  <!-- prettier-ignore -->
  ```tsx
  const v = useFilterValues(workspaceId, filter, { dashboardId }, { enabled, chosen: keys, typedValues: true });   // keys = saved values.map(filterValueKey)
  <Combobox multiple value={keys} onValueChange={(next) => save(next.map(filterValueOfKey))}
    search={{ value: v.search, onValueChange: v.setSearch }} loading={v.loading} loadingLabel={t("loading")}
    statusLabel={t("shown", { shown: v.options.length, total: v.total })}   // the consumer's catalog: the hook gives no count text
    more={v.hasMore ? { label: t("more"), onLoad: v.loadMore, loading: v.loadingMore } : undefined}
    loadError={v.error ? (v.canRetry ? { label: v.error, retryLabel: t("retry"), onRetry: v.retry } : { label: v.error }) : undefined}
    createOption={v.typed} createLabel={(label) => t("use", { value: label })}
    summary={(chosen) => chosen.map((key) => v.inData(key) === false ? t("notInData", { value: v.labelOf(key) }) : v.labelOf(key)).join(", ")} … />
  // single: labelOf={v.labelOf} valueDescription={(key) => v.inData(key) === false ? t("notInDataYet") : null}
  ```
- Keyboard order in the open popup: the search (focus starts here; arrows move through the options, the created option last), Tab → "Select all shown", "Clear shown" (multiple), then "Show 100 more" or the retry; Tab past the popup closes it. Escape closes and returns the focus to the trigger.

- [ ] **Step 1:** Failing unit tests. `combobox`: `with search the options are not filtered by the component and typing calls onValueChange`; `loading shows the status row with loadingLabel`; `more renders a button after the options and Enter on it calls onLoad without closing`; `createOption's option is offered last and not when an option has that value`; `a chosen value missing from the current options stays chosen in multiple`; the stage 2 cases unchanged. `use-filter-values` (fake timers, a stubbed loader): `one request per 150 ms of typing`; `an answer that arrives after a newer search is dropped` (Review Focus 5); `loadMore appends offset 100 and hasMore ends at total`; `labels of chosen values survive a search that no longer lists them`; `a failed read sets error and retry reads again`; `enabled false reads nothing`.
- [ ] **Step 2:** Implement. Gallery: an "on the server" list of 5,000 invented values (a timer stands in for the request).
- [ ] **Step 3:** `shell-layers.spec.ts`: `typing in the async combobox shows Loading, then the matches; "Show 100 more" adds rows and keeps the scroll position; a typed value can be taken; all by keyboard`. `pnpm visual:update gallery -g "combobox"`; `pnpm visual gallery`. Commit, PR. Allowance: 4 baselines (laptop, English and German, light and dark, Chromium).

---

### Task 9: Publish impact on Modal for Build; StoreUpdateSummary and the OAuth outcome banner on components

**Files:**

- Move and modify: `W/components/data/editor/publish-impact.tsx` → `W/components/page/publish-impact.tsx` (shared by the Data and Build areas; now owns `publishAfterConfirmation`, `ImpactCheck`), its Data importers (`use-draft-record.ts`, `model-logic.ts`, `model-measures.tsx`, `dataset-settings.tsx`; imports only), `ws/dashboards/stores/updates/[requestId]/store-update-review.tsx` (`useImpactConfirmation` → `usePublishImpact`, nothing else), `ws/dashboards/developer/products/[requestId]/developer-products.tsx` (`ImpactList` import only)
- Rewrite: `W/components/store-update-summary.tsx`, `ws/connections/oauth-outcome.tsx`, each with a test
- Delete: `W/components/data/publish-impact-dialog.tsx` and its test
- Modify: `W/components/page/query-banner.tsx` (`once`), `eslint.config.mjs` (three entries leave), `globals.css` (`.publish-impact-list*`, `.publish-impact .actions`, `.data-badge`, `.page-alert` go), catalogs, `e2e/visual/data.visual.spec.ts` (retake only)

**Interfaces:**

- Consumes: Task 1 (`QueryBanner`), Task 3 (merged first: Task 9 retakes `data-workspace` on top of the 44 px phone images), `Modal`, `Banner`, `StatusChip`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // As built. Import from "@/components/page/publish-impact" (never components/data/editor/); copy in the `data.impact` catalog.
  usePublishImpact(name: string, options?: { requireImpact?: boolean; returnFocusTo?: RefObject<HTMLElement | null> })
    → { ask(load: () => Promise<ImpactCheck>): Promise<boolean>; dialog: ReactNode }   // render `dialog` in the page
  // Focus return by construction: ask() takes as opener returnFocusTo, else the focused control, else the control last
  //   pressed (pointerdown; Safari/Firefox on macOS focus nothing on click); the Modal closes (not unmounts) and gives the
  //   focus back to it on Cancel, Escape and Publish; after Publish the page may move it on. A second ask answers an open one "no".
  PublishImpactModal({ open?, returnFocusTo?, name, impact: DataImpact | "loading" | "failed", changedWidgetIds?: ReadonlySet<string>,
    onConfirm, onCancel, requireImpact?, onRetry? })
  ImpactList({ impact: DataImpact; changedWidgetIds: ReadonlySet<string> })   // the Set is required: new Set() for none
  publishAfterConfirmation<T>({ save, confirm, publish }): Promise<"published" | "cancelled">
  interface ImpactCheck { impact: DataImpact; changedWidgetIds?: readonly string[] }
  StoreUpdateSummary({ summary }): bare text (a fragment); the caller gives it its element, phrasing content
  parseOAuthOutcome: unchanged.
  OAuthOutcomeBanner({ outcome: OAuthCallbackOutcome | null })   // ws/connections/oauth-outcome.tsx, no provider prop
  // A QueryBanner on `oauth` with `once`; nothing for null and "connected"; errors tone error + alert, "reauthorized" tone info
  //   + status (Banner has no success tone); names no provider (what reaches the Overview does not reveal it); keys
  //   workspace.home.oauth.{failed, reconnected, dismiss, outcome.<outcome>}; keeps the last outcome it was given, so a
  //   server re-render without the parameter keeps the banner until Dismiss.
  QueryBannerProps.once?: boolean   // app-level: param and companions leave the URL (replace) once shown; stays until dismissed
  ```

- [ ] **Step 1:** Failing tests: `store-update-summary.test.tsx` by role and text for each summary shape, no class selector; `oauth-outcome.test.tsx`: `an error outcome is an alert with the provider's detail`, `a success is a status`, `the oauth parameter is removed after render`; `store-update-review.test.tsx` unchanged but for the confirmation now being a `dialog` named by the publish title. `grep -rn "publish-impact-dialog" apps/web/src` prints nothing.
- [ ] **Step 2:** Implement. Journeys before and after: `store-update-journey developer-products-journey data-journey custom-api-journey` and the OAuth journeys (`grep -ln "oauth=" e2e`).
- [ ] **Step 3:** `pnpm visual:update data -g "data-workspace"` if the summary shows in that state; look at it; `pnpm visual`. Commit, PR. Allowance: 0 new baselines.

---

### Task 10: Screens list, and the shared screen pieces

**Files:**

- Rewrite: `ws/screens/page.tsx`; create `ws/screens/{screens-table.tsx,screens-table.test.tsx,screen-rows.ts,screen-rows.test.ts,screen-filters.ts,screen-filters.test.ts,loading.tsx,error.tsx}`
- Create: `W/components/build/screen-status-chip.tsx` (+ test)
- Modify: `W/lib/screens.ts`, `screens.test.ts`; `W/lib/viewer-zone-dates.test.tsx` (renders the new table); catalogs `screens`, `workspace`; `e2e/screens-revoke.spec.ts`, `e2e/screen-journey.spec.ts` (selectors), `e2e/visual/build.visual.spec.ts`; `eslint.config.mjs`
- Delete: `ws/screens/screens-view.tsx` and its test (cases move to the two new tests)
- Until Task 11: `ws/device-controls.tsx` and `ws/device-scope.tsx` stay, rendered inside a plain `GuardedFlyout` (`ws/screens/screen-flyout.tsx`, rewritten in Task 11), so no function is lost between the tasks. Until Task 12: "Pair screen" keeps today's link (`connectTvHref`).

**Interfaces:**

- Consumes: Tasks 2 (`useFlyoutParam`, `screenHref`), 4 (tiles), 5 (`SlideThumbnail` types), `DataTable`, `Toolbar`, `StatTileGroup`, `RelativeTime`, `RouteNoAccess`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // lib/screens.ts (added; screenPreview's drawing half and the old PreviewStub go with their last caller)
  export type ScreenState = "online" | "offline" | "away" | "revoked";   // away: a handheld that is not open now
  export function screenState(device: Pick<Device, "platform" | "lastSeenAt" | "revokedAt" | "heartbeat">, now: number): ScreenState;
  export type SlideDrawing = { aspectRatio: number; colors: SlideColors; stubs: SlideStub[] };
  export function slideStubs(source: DashboardListResponse["dashboards"][number] | Dashboard, theme?: WorkspaceTheme | null): SlideDrawing | null;
  // one function for the list's `preview` and a full dashboard's first enabled slide; null without a slide
  // components/build/screen-status-chip.tsx
  ScreenStatusChip: { state: ScreenState; lastSeenAt: string | null; locale: string }   // Online ok, Offline error, "Last opened 2 h ago" neutral, Revoked neutral
  export function screenStatusLabels(t: WebTranslator<"screens">): string[];   // for chipLeastWidth
  // ws/screens/screen-rows.ts
  export type ScreenRow = { id: string; name: string; platform: string | null; state: ScreenState; lastSeenAt: string | null;
    revokedAt: string | null; dashboard: { id: string; name: string } | null; app: string | null; display: string | null;
    device: Device; drawing: SlideDrawing | null; filters: DashboardDataFilter[] };
  export function screenRows(input: { devices: Device[]; dashboards: …; shown: Map<string, Dashboard>; themes: …; now: number; t: … }): ScreenRow[];
  export function withRevoked(rows: ScreenRow[], revokedIds: ReadonlySet<string>, now: number): ScreenRow[];   // today's rule, kept
  // ws/screens/screen-filters.ts — pure
  export type ScreenShow = "all" | "online" | "offline" | "revoked";
  export function parseScreenQuery(query: Record<string, string | string[] | undefined>): { show: ScreenShow; q: string };
  export function filterScreens(rows: ScreenRow[], show: ScreenShow, q: string): ScreenRow[];   // all: not revoked; offline: offline and away
  export function screenCounts(rows: ScreenRow[]): Record<ScreenShow, number>;
  ```
- Page: `PageHeader` ("Screens", "3 of 5 online", primary "Pair screen", disabled with the reason without `devices:manage`). Tiles All, Online, Offline, Revoked (only while one exists), `?show=`. Toolbar: search over name and dashboard, count. Table: Screen (primary; name, platform as second line; row link a `ShallowLink` to `screenHref`), Status (`status`, `minWidth` from `screenStatusLabels`), Dashboard (fill; "No dashboard" muted), Last seen (`RelativeTime`, 8.75 rem), App (`low`), Display (`low`). Row menu: Edit (the row link's target), Open dashboard, Revoke (danger; `useConfirmation`, destructive, then `revokeDevice`, a notice, the row shows revoked at once). Sort: name (default), status, last seen. A role without `devices:view`: `RouteNoAccess` (today `notFound()`).

- [ ] **Step 1:** Failing unit tests. `screens.test.ts`: `screenState` for a TV seen now, one silent past the limit, a handheld away, a revoked one; `slideStubs` gives the same drawing for a dashboard's list preview and for the full dashboard, for every screen format (the cases of today's `thumbnailFrame` and `screenPreview` tests carry over), null without slides. `screen-filters.test.ts`: `{}`, `show=nope`, arrays (Review Focus 4); `all` hides revoked; `offline` includes away; search matches name and dashboard, case and accents folded; the counts add up. `screen-rows.test.ts`: a screen whose dashboard is not in the list has `dashboard` null and does not throw (Review Focus 3). `screens-table.test.tsx`: rows from fixtures; empty; filtered-empty with Clear filters; the disabled actions of a role without `devices:manage`.
- [ ] **Step 2:** Journeys, rewritten to fail for the right reason. `screens-revoke.spec.ts`: `Revoke in the row menu asks in a dialog that names the screen; Cancel keeps it; Revoke moves it under the Revoked tile and the count drops`. New `e2e/screens-list-journey.spec.ts` (en, de): `the Offline tile filters, is pressed, and the URL has show=offline; reload keeps it`; `?show=nope shows All` (Review Focus 4); `a search with no match offers Clear filters`; `a member without devices:manage sees a disabled Pair screen with its reason on focus and no Revoke` (Review Focus 3); `a role without devices:view gets the no-access state`; `no screens: the empty state with Pair screen`; `Tab reaches the row link, then its menu`; `at 375 px a row shows name, menu, and the status below the name`.
- [ ] **Step 3:** Implement. State `screens` in `build.visual.spec.ts` (`openBuildPage`, seed with screens).
- [ ] **Step 4:** `pnpm test`, the journeys above plus `screen-journey live-screen-journey shell-palette`, `pnpm build && pnpm visual:update build -g screens`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 11: Screen flyout: health, settings, scope, revoke

**Files:**

- Rewrite: `ws/screens/screen-flyout.tsx`; create `ws/screens/use-screen-form.ts`, `use-screen-form.test.ts`, `W/components/build/scope-fields.tsx` (+ test)
- Delete: `ws/device-controls.tsx`, `ws/device-scope.tsx` (`restricts` moves to `lib/screens.ts`), and `W/app/styles/screens.css` with its import in `screen-flyout.tsx` (Task 10 left only the device controls' block in it); modify `apps/web/src/project-navigation.test.tsx` and `ws/workspace-i18n.test.tsx` (their `DeviceControls` cases move to `use-screen-form.test.ts`)
- Modify: `ws/screens/screens-table.tsx` and `screens-table.test.tsx` (the flyout's call site: Task 10's interim `ScreenFlyout` takes `screen`, `open`, `scope` and the dashboards with `projectId`; its cases "opens the screen's flyout … health", "a revoked screen's flyout", "Revoke in the flyout's controls" and "closing the flyout with a changed name asks first" move to the new flyout's test or change with it), catalogs (`screens.flyout` holds Task 10's interim Health and discard strings), `e2e/slide-scope-journey.spec.ts` and any journey that sets a device scope (`grep -ln "scope" e2e/*.spec.ts`), `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 8 (`Combobox` search, `useFilterValues`), 10 (`ScreenRow`, which already carries `app`, `display`, `drawing`, `filters` and the whole `device`; `ScreenStatusChip`; `slideStubs`; `scopeSummary` from `lib/screens.ts`; `summarizeHeartbeat`/`shortenError`/`describeAppVersion` from `lib/device-heartbeat.ts` for Health; the interim flyout's `ScreenHealth` as a start), `GuardedFlyout`, `KeyValueList`, `updateDevice`, `revokeDevice`.
- From Task 8 as built (see its Produces and wire-up): option values are JSON keys: convert the saved scope's values in with `filterValueKey` and back with `filterValueOfKey` before saving. Pass the saved keys as `chosen` so their labels are looked up before any search, and `typedValues: true` (the field takes typed values): a value not in the data then reads its own text and `inData(key) === false` marks it quietly as "not in the data yet" / "noch nicht in den Daten" (the summary in multiple; `valueDescription` in single), never "gone" or `unavailableLabel` — the same after save and reopen. `inData` null (unknown, the lookup bound, after a 403) shows no mark. The hook has two flags: `loading` (a new search; pass to `loading`) and `loadingMore` (pass to `more.loading`). A role without `data:query` gets `error` "Your role can’t load these values." with `canRetry` false: pass `loadError` without a retry; typed values (`createOption={v.typed}` with `createLabel`) still work. `statusLabel` is built in this task's catalog from `v.options.length` and `v.total`. The hook needs the filter in `mode: "values"`; a range filter uses the two Inputs. Keyboard order and the 44 px rows come with the Combobox.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // use-screen-form.ts
  export type ScreenDraft = { name: string; dashboardId: string | null; rotation: DeviceRotation; displayMode: DisplayMode;
    scope: Record<string, DashboardFilterValue> };
  export function screenDraft(device: Device): ScreenDraft;
  export function screenPatch(device: Device, draft: ScreenDraft): UpdateDeviceRequest | null;
  // only what changed; null when nothing did. A changed dashboard always sends scope: null (and never the draft's scope).
  // An unchanged dashboard sends scope: { values } when it changed, null when every filter was unticked.
  export function useScreenForm(workspaceId: string, row: ScreenRow): { draft; set; dirty; saving; error; save(): Promise<boolean> };
  // components/build/scope-fields.tsx
  ScopeFields: { workspaceId: string; dashboardId: string; filters: DashboardDataFilter[];
    value: Record<string, DashboardFilterValue>; onChange: (value: Record<string, DashboardFilterValue>) => void; disabled?: boolean }
  // one Checkbox per filter; values: Combobox multiple on useFilterValues; range: two Inputs (type="date" for a date filter);
  // a key in `value` the dashboard no longer has stays listed, marked "No longer a filter", so it can be unticked
  ScreenFlyout: { workspaceId: string; row: ScreenRow | null; dashboards: { id: string; name: string; projectId: string | null }[];
    scope: ProjectScope; canManage: boolean; onOpenChange: (open: boolean) => void; onRevoked: (id: string) => void }
  // the Dashboard Combobox offers pickableDashboards(dashboards, scope, row.device.dashboardId): the active project's plus the current one
  ```
- The flyout's title is the screen's name, its description the status and platform, its `icon` a `SlideThumbnail size="small"` of what the screen shows, with `overlayLabel` "Offline" when it is. `SlideThumbnail` is `aria-hidden`, badge and overlay included (and `small` draws neither text): "Offline" must be said in words (the description's status does). `slideStubs()` maps the dashboard's grid to 0–100 % of the widget area: the thumbnail adds a 5 % margin itself, so no padding is added. Sections as in the spec: Health (`KeyValueList`), Settings (Mode for an Apple TV is a read-only field saying "Screen view", with the reason as its description), "Limit what this screen shows", footer Cancel / Save, `footerStart` "Revoke screen". While the Dashboard field differs from the saved one, the scope section is the line "Save the new dashboard first, then limit what it shows". A revoked screen and a role without `devices:manage`: read-only, no footer actions but Close.

- [ ] **Step 1:** Failing unit tests. `use-screen-form.test.ts`: `nothing changed → null`; `only the name → { name }`; `a changed dashboard on a scoped screen → { dashboardId, scope: null }` and `on an unscoped screen the same` (Review Focus 2); `a changed scope on the same dashboard → { scope: { values } }`; `every filter unticked → { scope: null }`; `rotation is never sent for an iPad`. `scope-fields.test.tsx`: `a ticked values filter shows its Combobox with the chosen labels`; `a date range uses date inputs, a number range number inputs`; `a filter that is gone can be unticked and then leaves the list`.
- [ ] **Step 2:** `e2e/screen-flyout-journey.spec.ts` (en, de), its screens from `seedScreens` / `SCREEN_NAMES` (`e2e/support/screens.ts`, written into the database: pairing through the API is limited per IP, #1250). That helper seeds no scope, heartbeat or reported screen yet: extend it with options for them (a `scope`, `app_version`, `screen`) for the scoped-screen cases. `a row opens the flyout and the URL has screen=<id>; reload opens it again; Back closes it`; `?screen=<unknown id> shows the list, an error notice, and no parameter` (Review Focus 4); `name, dashboard and mode are saved by one PATCH` (count the requests) `and the row shows them`; `a scope is saved together with a new name in one request`; `changing the dashboard of a scoped screen says the limit is removed and the request carries scope null` (Review Focus 2); `a filter with 250 values: searching finds one on the server, "Show 100 more" lists more, a typed value is taken` (Review Focus 5); `a dirty flyout, then Back: the leave question; Stay keeps the input` (Review Focus 1); `a save answered 404 because the screen was revoked elsewhere shows the error and keeps the input` (Review Focus 2); `Save twice quickly sends one request`; `Revoke asks, then closes with a notice`; `at 375 px the flyout is a sheet and the focused Name field is visible above the keyboard area` (`expectNoHorizontalOverflow`).
- [ ] **Step 3:** Implement. Check the sheet with a focused field on a real iPhone (milestone gap); if the field sits under the keyboard, fix it in `packages/ui` `Flyout` and say so in the PR.
- [ ] **Step 4:** State `screen-flyout` (a scoped screen, open; `layer`: the flyout). `pnpm test`, the journeys above plus `screens-revoke screens-list-journey slide-scope-journey`, `pnpm visual:update build -g screen-flyout`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 12: Pair a screen: flyout, `/devices/approve`, entry points, one pairing helper

**Files:**

- Create: `W/components/build/{pairing-form.tsx,use-pairing.ts,use-pairing.test.ts,pairing-form.test.tsx}`, `ws/screens/pair-flyout.tsx`, `e2e/support/pairing.ts`
- Rewrite: `W/app/(site)/devices/approve/page.tsx`; delete `approve-form.tsx`, `approve-form.test.tsx` (cases move)
- Modify: `ws/screens/page.tsx`, `screens-table.tsx` ("Pair screen" → `pairHref`, the flyout mounted on `?pair=1`; keep `data-testid="pair-screen"`, the revoke refocus queries it: it takes the copy outside `[inert]` and waits until the screen flyout has closed; the journeys' `hydrated(...)` waits on it too, #1272), `loading.tsx` (its disabled Pair screen) and `screens-table.test.tsx` (two cases assert `href="/devices/approve?workspace=w1"`), `e2e/screens-list-journey.spec.ts` ("no screens: the empty state with Pair screen" asserts both links go to `/devices/approve?workspace=…`), `W/lib/commands/built-in.ts` and test (`pairScreen` → `pairHref`), `apps/web/src/project-navigation.test.tsx` (`ApproveDeviceForm` → `PairingForm`), `ws/workspace-i18n.test.tsx` (its `ApproveDeviceForm` cases move to `pairing-form.test.tsx`), catalogs `workspace` (`devices`), `eslint.config.mjs`
- Modify (onto the helper): `e2e/screen-journey.spec.ts`, `live-screen-journey.spec.ts`, `items-widget-journey.spec.ts`, `field-format-journey.spec.ts`, `rows-widget-journey.spec.ts`, `state-widget-journey.spec.ts`, `table-picker-journey.spec.ts`; `e2e/shell-palette.spec.ts`; `e2e/visual/build.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 2 (`useFlyoutParam`, `pairHref`), 6 (`Input variant="code"`), 10 (the Screens page), `lookupPairing`, `approveDevice` (`W/lib/api.ts`), `completePairingCode`, `initialPairingTarget`, `approveQuery` (`W/lib/device-platform.ts`), `Combobox`.
- Task 6 as built: `Input variant="code"` upper-cases the value before `onChange` and defaults `autoComplete="one-time-code"`, `autoCapitalize="characters"`, `spellCheck={false}`, `dir="ltr"`; it does not group or strip: `usePairing` shows the code grouped and `completePairingCode` decides when it is whole. Set `maxLength` and the `XXXX-XXXX` placeholder yourself.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // use-pairing.ts
  export function usePairing(input: { workspaceId: string; initialCode?: string; initialDashboardId?: string | null }): {
    code: string; setCode(text: string): void;              // shown grouped; completePairingCode decides when it is whole
    dashboardId: string | null; setDashboardId(id: string | null): void;
    name: string; setName(text: string): void; suggestedName: string | null;   // looked up once per complete code
    dirty: boolean; submitting: boolean; codeError: string | null; error: string | null;
    submit(): Promise<{ deviceId: string; name: string } | null> };
  PairingForm: { pairing: ReturnType<typeof usePairing>; dashboards: { id: string; name: string }[];
    workspaces?: { id: string; name: string }[]; workspaceId: string; onWorkspaceChange?: (id: string) => void }
  PairFlyout: { workspaceId: string; open: boolean; onOpenChange: (open: boolean) => void;
    dashboards: { id: string; name: string }[]; initial: { code?: string; dashboardId?: string }; onPaired: () => void }
  // e2e/support/pairing.ts
  export async function approvePairing(page: Page, locale: Locale, options: { code: string; dashboardName?: string | null; name?: string }): Promise<void>;
  // on /devices/approve?code=: fills by label (read from the `workspace` catalog inside the helper), submits, waits for the done state
  export async function pairInWorkspace(page: Page, locale: Locale, options: { workspaceId: string; code: string; dashboardName?: string | null; name?: string }): Promise<void>;
  // opens …/screens?pair=1, fills, submits, waits for the row. A Combobox is picked by its visible name, so both take the dashboard's name
  ```
- `PairFlyout` is opened by `useFlyoutParam("pair", { also: ["dashboard", "code"] })` in the Screens page's client component.
- `/devices/approve`: the same `PairingForm` in a `Card` in the 720 px column, with the Workspace `Select` when the person can pair in more than one; done state with "Open Screens" and "Pair another"; nobody with `devices:manage` anywhere: `PageState kind="no-access"`. Its layout file is not touched.

- [ ] **Step 1:** Failing unit tests. `use-pairing.test.ts`: `"abcd efgh", "ABCD-EFGH" and "abcdefgh" are the same complete code` and `seven characters are not complete and look nothing up` (Review Focus 4); `the lookup runs once per complete code, again when the code changes`; `the suggested name fills an untouched Name and never overwrites a typed one`; `an expired or used code sets codeError and leaves the other fields` (Review Focus 4); `submit twice runs one request`. `pairing-form.test.tsx`: fields by label, the Workspace select only with more than one workspace.
- [ ] **Step 2:** Write `e2e/support/pairing.ts` and move the seven journeys onto it first; each passes the dashboard's name (the five widget journeys pick it by id today). They FAIL on the old form only where the helper uses labels the old form lacks: give the helper the new labels and run after Step 3. `screen-journey.spec.ts` rewritten: `Pair screen on Screens opens the flyout; a wrong code is the Code field's error with focus on it; a right one closes it with the notice and the new row is in the table`; `…/screens?pair=1&dashboard=<id>&code=<code> opens it filled`; `a member without devices:manage who opens ?pair=1 gets no flyout and a notice` (Review Focus 3; an editor, made with `becomeRole(workspaceId, "editor")` from `e2e/support/viewer.ts`: a viewer has no `devices:view` and gets no-access); `/devices/approve?code= pairs and ends on Open Screens`. `shell-palette.spec.ts`: `Pair a screen opens the Screens flyout`.
- [ ] **Step 3:** Implement. Entry points on the Overview and in "Show on screens" are theirs (Tasks 17, 15) and use `pairHref`.
- [ ] **Step 4:** States `pair-flyout` (`layer`: the flyout), `approve` and `approve-done` (`target`: `page.locator("main")`, since the slim layout has no content test id and is not touched). `pnpm test`, the seven journeys plus `shell-palette screens-list-journey tv-mode`, `pnpm visual:update build -g "pair-flyout|approve"`, `pnpm visual build`. Commit, PR. Allowance: 30 baselines.

---

### Task 13: Dashboards list

**Files:**

- Rewrite: `ws/dashboards/page.tsx`; create `ws/dashboards/{dashboards-grid.tsx,dashboards-grid.test.tsx,dashboard-filters.ts,dashboard-filters.test.ts,use-dashboard-actions.tsx,loading.tsx,error.tsx}`, `W/components/build/dashboard-card.tsx` (+ test)
- Delete: `ws/dashboards/dashboards-browser.tsx` and its test, except the describe blocks "create form preselection" and "new dashboards in the active project", which move unchanged to `ws/create-dashboard-form.test.tsx`; `dashboard-thumbnail.tsx`. `ws/create-dashboard-form.tsx` stays, opened for now by a plain `GuardedFlyout` on `?new=` (replaced in Task 14), with `HashRedirect` (`#new-dashboard` → `?new=blank`) mounted beside it, which Task 14 keeps
- Modify: `W/lib/commands/built-in.test.ts` (the `NEW_DASHBOARD_HASH` import and the equality assertion go; the hash case compares with the literal `"#new-dashboard"` until Task 14); catalogs `dashboards`, `workspace`; `e2e/dashboard-delete-journey.spec.ts`, `active-project-journey.spec.ts`, `projects-journey.spec.ts`, `viewer-hint.spec.ts`, `store-update-journey.spec.ts` (the archived section's selectors); `e2e/visual/build.visual.spec.ts`; `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 2, 4, 5, 10 (`slideStubs`; `dashboardHref(workspaceId, dashboardId)` from `lib/build-links.ts` for `DashboardCard`'s `href`: no task builds `/dashboards/<id>` by hand), `listDashboards` (project scope, `archived: "include"`), `listProjects`, `listTemplateInstalls`, `updateOfDashboard` (`W/lib/store-updates.ts`), `duplicateDashboard`, `deleteDashboard`, `useConfirmation`, `useNotify`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // dashboard-filters.ts — pure
  export type DashboardShow = "all" | "onscreens" | "notshown" | "update" | "archived";
  export type DashboardSort = "changed" | "name" | "screens";
  export type DashboardItem = DashboardCardData & { update: "available" | "copy" | null; updateHref: string | null };
  export function parseDashboardQuery(query: Record<string, string | string[] | undefined>):
    { show: DashboardShow; sort: DashboardSort; q: string };   // unknown values → all, changed, ""
  export function filterDashboards(items: DashboardItem[], show: DashboardShow, q: string, sort: DashboardSort, locale: string): DashboardItem[];
  export function dashboardCounts(items: DashboardItem[]): Record<DashboardShow, number>;   // tiles "update" and "archived" only when > 0
  // components/build/dashboard-card.tsx
  export type DashboardCardData = DashboardListResponse["dashboards"][number] & { update?: "available" | "copy" | null };
  DashboardCard: { dashboard: DashboardCardData; href: string; locale: string; menu?: ReactNode; menuLabel?: string; headingLevel?: 2 | 3 }
  // a MediaCard: SlideThumbnail from slideStubs with the slide count as badge; "Changed 5 minutes ago"; chips On N screens / Not shown,
  // the theme's name, Update available / Updated copy. The thumbnail (badge included) is aria-hidden: the slide count is also said
  // in words (e.g. in the description, "3 slides · Changed 5 minutes ago"). MediaCard's `menu` and `menuLabel` go together (the type
  // refuses `menuLabel` without a `menu` key): for a conditional menu pass `menu={cond ? items : undefined}` and always
  // `menuLabel`; no button renders without items. Native attributes (test ids) land on the <article>
  // use-dashboard-actions.tsx (shared with the dashboard page, Task 16)
  export function useDashboardActions(workspaceId: string): {
    duplicate(dashboard: { id: string; name: string }): Promise<void>;                        // progress notice → "Duplicated" with Open
    remove(dashboard: { id: string; name: string; screenCount: number }, options?: { after?: "refresh" | { navigate: string } }): Promise<boolean>;   // asks, counting the screens that go dark; "refresh" (default) for a list, { navigate } for a page of the dashboard (stays busy until it has left)
    dialog: ReactNode };
  ```
- `CardGrid` (Task 5): pass the cards as an array (a Fragment child becomes one `<li>`); with no cards and `empty` it renders `div[data-empty]` and no list; `loading` replaces the children with skeleton cards.
- Page as in the spec: header with the count and the active project, primary "New dashboard" (`newDashboardHref`; disabled with the viewer's reason; "Browse templates" is added by Task 21, with the page it opens); tiles `?show=`; toolbar search `?q=`, "Sort by" `?sort=`, count; `CardGrid` (`minColumnWidth="small"`: two columns on tablets, owner decision of 2026-12-20; four at laptop, six at wide); card menu Open in Studio, TV mode ("Show on screens" is added by Task 15), Review update, Duplicate, Delete; an archived original's menu only "Switch back"; the projects line under the grid. `show`, `q` and `sort` are written with `shallow` (replace).

- [ ] **Step 1:** Failing unit tests. `dashboard-filters.test.ts`: `{}`, `show=nope`, `sort=nope`, arrays (Review Focus 4); `onscreens` and `notshown` split by `screenCount`; `archived` shows only archived originals and every other filter hides them; sort by change, name (`"Board 10"` after `"Board 9"`, umlauts with `de`) and screens; `200 items filter and sort in one pass` (Review Focus 5); the counts. `dashboard-card.test.tsx`: the link's name is the dashboard's name; chips for 0, 1 and 2 screens; a 200-character name keeps one anchor and a title. `dashboards-grid.test.tsx`: cards from fixtures; empty; filtered-empty with Clear filters; the viewer's disabled New dashboard and a menu without Duplicate and Delete.
- [ ] **Step 2:** Journeys. `dashboard-delete-journey.spec.ts` gains `Delete in a card's menu asks, naming the two screens that will show nothing; the card leaves the grid`. New `e2e/dashboards-list-journey.spec.ts` (en, de): `the On screens tile, a search and a sort are in the URL and survive a reload`; `a search with no match offers Clear filters`; `Duplicate tells "Duplicated" with Open and the grid has one more card`; `an active project without dashboards names the project and offers New dashboard, while All projects lists the others` (Review Focus 3); `a viewer sees New dashboard disabled with its reason and a menu without Duplicate and Delete` (Review Focus 3); `Tab reaches a card's link, then its menu`; `an empty workspace shows the empty state with New dashboard`; `at 320 px nothing overflows`.
- [ ] **Step 3:** Implement. States `dashboards` and `dashboards-archived` (`?show=archived`, seed `installs: ["updated"]`, its archived name masked with `maskArchivedName`).
- [ ] **Step 4:** `pnpm test`, the journeys above plus `store-header shell-palette smoke`, `pnpm visual:update build -g dashboards`, `pnpm visual build`. Commit, PR. Allowance: 20 baselines.

---

### Task 14: Create dashboard flyout

**Files:**

- Create: `ws/dashboards/{create-dashboard-flyout.tsx,use-create-dashboard.ts,use-create-dashboard.test.ts,create-dashboard-flyout.test.tsx}`
- Delete: `ws/create-dashboard-form.tsx` and `ws/create-dashboard-form.test.tsx` (its cases move to `use-create-dashboard.test.ts`); modify `W/components/studio-editor/custom-format.test.tsx` (its `CreateDashboardForm` case moves to `create-dashboard-flyout.test.tsx`; the file's other cases stay)
- Modify: `ws/dashboards/dashboards-grid.tsx` (mount the flyout; Task 13's `HashRedirect` stays), `W/lib/commands/built-in.ts` and test (`CREATE_DASHBOARD_HASH` goes, `createDashboard` → `newDashboardHref`), every in-app link to `#new-dashboard`, catalogs, `e2e/shell-palette.spec.ts`, the journeys that create a dashboard through the panel (search `e2e/` for its button and field labels), `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 2, 6 (`ColorField`, `RatioGlyph`), 12 (merged first: both edit `built-in.ts`, its test and `shell-palette.spec.ts`), 13; `createDashboard`, `createDashboardFromTemplate`, `getDashboardTemplates`, `PREVIEW_FORMAT_ORDER`, `Combobox`, `CardOptionGroup`.
- Task 6 as built: `ColorField` reports the accent's text through `onTextChange(text, colour | null)`: "Create" is disabled with its reason while it is null; `onValueChange` hears only a colour taken (the short form on blur, Enter or paste). `RatioGlyph` takes `aspectRatio` (not `ratio`) or `scroll` for the scroll view; decorative unless `label`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // use-create-dashboard.ts — the requests, icon fetch and accent reading of create-dashboard-form.tsx, moved (as built, PR #1295)
  export function blankDashboardRequest(name: string, format: ScreenFormat, projectId: string | null): CreateDashboardRequest;
  export function resourceKey(resource: { connectionId: string; resourceId: string }): string;   // the Brand Combobox's value
  export function useCreateDashboard(input: { workspaceId: string; projectId: string | null; initial: NewDashboardChoice }): {
    choice; setChoice; format; setFormat; name; setName; target; setTarget;
    templates: { state: "loading" } | { state: "failed"; message: string } | { state: "ready"; sources: string[]; resources: BrandResource[] };
    retryTemplates(): void;
    icon: WorkspaceImage | null; iconState: "idle" | "loading" | "ready" | "missing" | "slow"; iconMissing: boolean; readingColour: boolean;
    accent: string; setAccent(hex: string): void; accentText: string; setAccentText(text: string, value: string | null): void;
    accentState: "fromIcon" | "chosen" | "tooLow" | "theme" | null; accentRatio: number | null; accentBelowAa: boolean;
    busyReason: string | null;                                              // every reason Create is disabled
    dirty: boolean; submitting: boolean; error: string | null; nameError: string | null; templateError: string | null;
    submit(): Promise<string | null>;                                       // the new dashboard's id
    created: { id: string; name: string } | null };                          // once made: no second create; the flyout offers "Open {name}"
  CreateDashboardFlyout: { workspaceId: string; projectId: string | null; projectName: string | null;
    choice: NewDashboardChoice | null; onOpenChange: (open: boolean) => void }   // reads its templates itself
  ```
- `?new=blank|overview|brand` opens it (`useFlyoutParam("new", { valid })`); `#new-dashboard` is replaced by `?new=blank` (`HashRedirect`). Success navigates to the new dashboard's Studio. Dirty once anything beyond the opening choice was typed or chosen.

- [ ] **Step 1:** Failing unit tests: the cases of `ws/create-dashboard-form.test.tsx` (preselection, the active project, `blankDashboardRequest`) and the custom-format case, moved; `Overview without sources disables Create with the reason and shows Add source`; `Brand: Create is disabled with its reason while the icon is read`; `an accent below the contrast limit is the ColorField's error`; `changing only the Start with choice is not dirty, typing a name is`.
- [ ] **Step 2:** `e2e/create-dashboard-journey.spec.ts` (en, de): `New dashboard opens the flyout and the URL has new=blank; a name and Create land in the Studio`; `…/dashboards#new-dashboard ends on ?new=blank with the flyout open` and `?new=nope opens nothing and drops the parameter` (Review Focus 4); `a viewer who opens ?new=blank gets no flyout` (Review Focus 3); `a typed name, then the palette's Go to Screens: the leave question; Stay keeps the name` (Review Focus 1); `a failed request shows the banner, keeps the input and takes the focus`; `Create clicked twice creates one dashboard` (Review Focus 1); `Brand at 375 px in German: nothing overflows`. `shell-palette.spec.ts`: `Create dashboard opens the flyout`.
- [ ] **Step 3:** Implement. State `dashboards-create-brand` (the flyout open on Brand with a read accent; `layer`: the flyout; the seed gives the Brand app an icon, stored, no network).
- [ ] **Step 4:** `pnpm test`, the journeys above plus every journey that search found, `pnpm visual:update build -g dashboards-create`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 15: Show on screens flyout

**Files:**

- Create: `W/components/build/show-on-screens-flyout.tsx` (+ test)
- Modify: `W/lib/screens.ts`, `screens.test.ts` (`assignmentChanges` arrives), `W/components/studio-editor/assign-tvs.tsx` (imports `assignmentChanges` from `lib/screens` and re-exports it, `export { assignmentChanges } from "@/lib/screens"`; sends the change's body, so a scoped screen's request carries `scope: null`; a scoped screen's row says its limit is removed (the flyout's `showOnScreens.limitRemoved`); nothing else; `studio-editor.test.tsx`, which imports it from there, stays untouched), `ws/dashboards/dashboards-grid.tsx` (the card menu's "Show on screens" item, a `ShallowLink` to `useFlyoutParam("onscreens").href(id)`, which keeps the list's `?show=`, `?q=` and `?sort=` and equals `onScreensHref(…, "list")` without them, and the flyout mounted on `?onscreens=<id>`), catalogs, `e2e/visual/build.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 2 (`useFlyoutParam`, `pairHref`), 10 (`ScreenStatusChip`, `screenState`; journeys take their screens from `seedScreens` / `SCREEN_NAMES` in `e2e/support/screens.ts`, written into the database because pairing is limited per IP, #1250; `seedScreens(page, id, { stores: true })` (Task 11) adds the Stores dashboard and `ids.scoped`, "Store wall" on Stores with the fixed scope `STORE_SCOPE`, and `ids.kiosk`, named in `STORE_SCREEN_NAMES`), 12 (the flyout its empty state links to; as built: a journey pairs through `pairInWorkspace(page, locale, { workspaceId, code, dashboardName, name })` with a code from `pendingPairing(page)` in `e2e/support/pairing.ts`; `PairFlyout`'s `onPaired` receives `{ deviceId, name }`; `PairingForm` also requires `id`, `onSubmit` and `workspaceName`), 13; `fetchDevices`, `fetchDashboards`, `updateDevice` (`W/lib/api.ts`), `FieldGroup`, `Checkbox`.
- Task 6 as built: a screen's row is `<Checkbox label description badges={<ScreenStatusChip …/>} />` (`badges`: status chips at the row's end, read after the description, not focusable).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // lib/screens.ts
  export type AssignmentChange = { deviceId: string; dashboardId: string | null; scope?: null };
  export function assignmentChanges(devices: ReadonlyArray<Pick<Device, "id" | "dashboardId"> & { scope?: Device["scope"] }>, dashboardId: string,
    checked: ReadonlySet<string>): AssignmentChange[];
  // as today, plus: a change for a device whose scope is not null carries scope: null; other changes have no `scope` key
  ShowOnScreensFlyout: { workspaceId: string; dashboard: { id: string; name: string } | null;   // null: closed
    onOpenChange: (open: boolean) => void; onSaved: () => void }                                 // onSaved: the page refreshes its chips
  ```
- It is opened by `useFlyoutParam("onscreens")` in the page's client component. It reads devices and dashboard names in the browser when it opens (skeleton rows; an error `Banner` with "Try again"). Rows: a `Checkbox` per active screen with `ScreenStatusChip`, description "Shows {other} now", and for a scoped screen whose tick changed "Its limit to {filters} is removed". Footer: Cancel, "Save" ("Show on 3 screens" once changed). Save: one `updateDevice` per change in order, a progress notice; after a failure the done ones are applied, the rest stay ticked, the banner says "2 of 5 screens changed". Needs `devices:manage`; without it the menu items that open it are absent and a typed URL opens nothing.

- [ ] **Step 1:** Failing unit tests. `screens.test.ts`: copies of the `assignmentChanges` cases of `studio-editor.test.tsx`, which stays untouched; `a device without a scope key is an unscoped one`; `a scoped screen that is ticked carries scope null`; `a scoped screen that is unticked carries scope null and dashboardId null`; `an unscoped screen has no scope key`; `a scoped screen that does not change is not in the list` (Review Focus 2). Component: `rows show what each screen shows now`; `Save is disabled until a tick changes and then names the count`; `the third of five requests failing leaves two applied, three ticked and says so` (Review Focus 2); `no screens shows the empty state linking to pairHref with this dashboard`.
- [ ] **Step 2:** `e2e/show-on-screens-journey.spec.ts` (en, de): `from a card's menu a screen is moved here; both dashboards' chips change`; `a scoped screen is moved: the row warns, the save succeeds and the screen has no scope` (Review Focus 2); `?onscreens=<unknown id> opens nothing and drops the parameter` (Review Focus 4); `ticks changed, then Back: the leave question` (Review Focus 1); `the second of three PATCHes answered 500 (route stubbed): "1 of 3 screens changed", two stay ticked` (Review Focus 2); `the Studio's "Show on screens" dialog still moves a screen, now a scoped one too`.
- [ ] **Step 3:** Implement. `git diff --stat apps/web/src/components/studio-editor` lists `assign-tvs.tsx` only: the function's body gone, one import and one re-export line, the request body the change's, and the limit line on a scoped screen's row. State `show-on-screens` (open, one screen on another dashboard, one scoped; `layer`: the flyout).
- [ ] **Step 4:** `pnpm test`, the journeys above plus `dashboards-list-journey screen-journey`, `pnpm visual tv-safety`, `pnpm visual:update build -g show-on-screens`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 16: Dashboard page: chrome, states, heading level

**Files:**

- Rewrite: `ws/dashboards/[dashboardId]/{dashboard-view.tsx,display-mode-switch.tsx}`; move `page.tsx` to `ws/dashboards/[dashboardId]/(page)/page.tsx` and create `(page)/{loading.tsx,error.tsx,not-found.tsx}` (the page's own boundaries); create `ws/dashboards/[dashboardId]/{dashboard-header.tsx,screen-count.ts}`. `[dashboardId]/loading.tsx` and `error.tsx` stay as they are: they are TV mode's and the Studio's (Global Constraints, "Surfaces untouched")
- Modify: `W/components/scroll/scroll-view.tsx` (the `headingLevel` prop only) and its test; catalogs; `e2e/dashboard-delete-journey.spec.ts`, `viewer-hint.spec.ts`, `store-scope-journey.spec.ts`, `store-header.spec.ts`, `freshness-journey.spec.ts`, `rows-widget-journey.spec.ts`, `dev-mode/build.dev.spec.ts` (selectors); `e2e/support/headings.ts` (new); `e2e/visual/build.visual.spec.ts`; `eslint.config.mjs`
- Not touched: `slide-viewer.tsx`, `metric-tile.tsx`, `use-server-refresh.ts`, the `studio/` and `tv/` folders

**Interfaces:**

- Consumes: Task 3 (`PageHeader` actions as data, `PageActions`), Task 10 (`dashboardHref` from `lib/build-links.ts` for every link to a dashboard), Tasks 13 (`useDashboardActions`), 15 (`ShowOnScreensFlyout`, `onScreensHref(…, "page")`; the page mounts the flyout with `useFlyoutParam("onscreens", { valid: (v) => v === "1" && can.manageScreens })`, and the header action may link to `onScreens.href("1")` as well as `onScreensHref(…, "page")`), `listDevices` (new on this page, only with `devices:view`), `SegmentedControl`, `RouteError`, `RouteNotFound`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  ScrollView: adds { headingLevel?: 1 | 2 }
  // default 1: the markup of today, byte for byte. 2: the name's <h1> gets aria-level={2} and each section <h2> aria-level={3};
  // no element, class or style changes. The kiosk and the Studio's format preview do not pass it.
  DashboardHeader: { workspaceId: string; dashboard: { id: string; name: string; archived: boolean }; screenCount: number | null;
    can: { edit: boolean; manageScreens: boolean; create: boolean; remove: boolean }; changeAppsHref: string | null }
  ```
- Header: breadcrumb "Dashboards"; chips "On 2 screens" / "Not shown" (only when `screenCount` is not null), "Archived"; primary "Open in Studio" (disabled with the viewer's reason); actions "Show on screens", "TV mode"; menu Change apps, Duplicate, Delete. One `Banner` (the archived note with its link, or the request's error). The view switch is a `SegmentedControl` in a row under the header, not a header action. The scroll view is rendered without `toolbar` and with `headingLevel={2}`. A dashboard without widgets: `EmptyState`. Missing: `RouteNotFound` back to Dashboards.

- [ ] **Step 1:** Failing unit tests: `ScrollView without headingLevel renders the same markup as before` (`renderToStaticMarkup` against a string taken from the unchanged component, three fixtures); `with headingLevel 2 the only difference is aria-level on the name and the section headings`; `DashboardHeader: one h1; the actions are links or buttons, never a button inside a link`; `no screen chip without devices:view`.
- [ ] **Step 2:** `e2e/dashboard-page-journey.spec.ts` (en, de): `the page has one level-1 heading in scroll view and in screen view` (accessibility tree); `Show on screens opens the flyout at ?onscreens=1 and the chip changes after a save`; `Delete asks, counts the screens that go dark and returns to Dashboards` (the page passes `remove(d, { after: { navigate: <the Dashboards list> } })`, never the default refresh); `a viewer sees Open in Studio disabled with its reason`; `an unknown id shows not-found with the way back`; `the view switch is remembered per browser and is not in the URL`; `at 375 px the primary action is in the pinned bar and the others in the overflow menu`.
- [ ] **Step 3:** Implement. `pnpm build && pnpm visual tv-safety` passes with `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` empty. State `dashboard-page` (screen view, the surface passed as `mask`).
- [ ] **Step 4:** `pnpm test`, the journeys above plus `freshness-journey locale-format-journey time-grain-journey viewer-scope-journey viewer-saved-widgets-journey dashboard-filters slide-scope-journey product-slide-journey tv-mode`, `pnpm visual:update build -g dashboard-page`, `pnpm visual`. Commit, PR. Allowance: 10 baselines.

---

### Task 17: Overview

**Files:**

- Rewrite: `ws/page.tsx`; create `ws/{overview-screens-table.tsx,get-started.tsx,loading.tsx,error.tsx}`, `W/lib/overview.ts`, `overview.test.ts`
- Delete: `ws/viewer-hint.tsx` once nothing imports it (the Dashboards and dashboard pages dropped it in Tasks 13 and 16); modify `ws/workspace-i18n.test.tsx`, catalogs `workspace`, `e2e/viewer-hint.spec.ts`, `active-project-journey.spec.ts`, `e2e/visual/build.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 2 (`newDashboardHref`, `pairHref`, `screenHref`), 9 (`OAuthOutcomeBanner({ outcome })` from `ws/connections/oauth-outcome.tsx`: a `QueryBanner` with `once`, provider-neutral copy in `workspace.home.oauth`, it keeps its outcome across a server re-render until dismissed; decide "at most one Banner" on the server from `parseOAuthOutcome(query.oauth)` being non-null and not `"connected"`), 10 (`ScreenStatusChip`, `screenState`, `dashboardHref` for links to a dashboard), 11 (the screen flyout a row opens), 12 (the pair flyout; as built: `pairInWorkspace` and `pendingPairing` in `e2e/support/pairing.ts` for journeys, `PairFlyout.onPaired` receives `{ deviceId, name }`, `PairingForm` requires `id`, `onSubmit` and `workspaceName`), 13 (`DashboardCard`), 14 (the create flyout), `listDashboards` and `listConnections` (project scope), `listDevices`, `sourcesNeedingAttention`, `CardLink`, `CardGrid`, `DataTable`, `Card`.
- `CardGrid` as built (Task 5): children as an array (a Fragment is one `<li>`); `empty` renders `div[data-empty]` without a list; `loading` replaces the children. `DashboardCard` without `menu` passes no `menuLabel` either.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // lib/overview.ts — pure
  export function projectScreens(devices: Device[], dashboardIds: ReadonlySet<string>, scoped: boolean): Device[];
  // scoped (a project is active): not revoked and showing one of these dashboards; else every screen that is not revoked
  export type StartStep = { id: "source" | "dashboard" | "screen"; done: boolean; href: string; disabledReason: string | null };
  export function getStartedSteps(input: { sources: number; dashboards: number; screens: number; can: { addSource: boolean;
    createDashboard: boolean; pair: boolean }; hrefs: Record<StartStep["id"], string>; reasons: Record<StartStep["id"], string> }): StartStep[];
  ```
- The page is scoped to the active project and makes no unscoped `listConnections` call any more. Layout as in the spec: header (workspace name; project and role as text), at most one `Banner` (OAuth outcome, else the project's sources needing attention → Connected with its tile), three `CardLink`s in a row (`compact:` three columns, not a `CardGrid`), "Recently changed" (six `DashboardCard`s without menu) beside "Screens" (five rows) from 1280 px, or "Get started" when the project has no dashboard. The redirect of old `?disconnected=`, `?revoked=` and `?keyRemoved=` links to Sources stays.

- [ ] **Step 1:** Failing unit tests. `overview.test.ts`: `with a project, a screen showing another project's dashboard and a screen showing nothing are left out; without a project both are in` (Review Focus 3); `revoked screens are never in`; `getStartedSteps marks done from the counts and gives the reason for a role that may not`. `workspace-i18n.test.tsx` on roles and names.
- [ ] **Step 2:** `e2e/overview-journey.spec.ts` (en, de): `a project with dashboards shows its counts, its six newest dashboards and only the screens that show them`; `a project without dashboards shows Get started while the workspace has dashboards in another project` (Review Focus 3); `All projects counts the workspace`; `a viewer has no actions and reads the hint with its Team link`; `?oauth=error shows the alert and the parameter is gone after it`; `Pair a screen opens the Screens flyout`; `a screen row opens that screen's flyout`; `…/?disconnected=revoked&provider=google ends on Sources with its notice`; `dark theme: every action is readable` (axe contrast).
- [ ] **Step 3:** Implement. States `overview` and `overview-get-started` (seed `project: "empty"`).
- [ ] **Step 4:** `pnpm test`, the journeys above plus `smoke shell-navigation projects-journey` and the OAuth journeys, `pnpm visual:update build -g overview`, `pnpm visual build`. Commit, PR. Allowance: 20 baselines.

---

### Task 18: Goals

**Files:**

- Rewrite: `ws/goals/page.tsx`; create `ws/goals/{goals-table.tsx,goals-table.test.tsx,goal-filters.ts,goal-filters.test.ts,goal-flyout.tsx,goal-flyout.test.tsx,use-goal-form.ts,use-goal-form.test.ts,loading.tsx,error.tsx}`
- Delete: `ws/goals/goals-view.tsx` and test
- Modify: `W/lib/goals.ts` and test (`initialBinding` moves in from `components/goals/goal-form.tsx`, which imports it back; no other change to that file), `W/app/styles/studio.css` (the rules of `goals.css` "The form" appended unchanged), `W/app/styles/goals.css` (those rules removed; the file is deleted in Task 29), catalogs `goals`, `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs` (`components/goals/**` is already one file since Task 1)

**Interfaces:**

- Dimension filter values (from Task 8's review): a goal's dimension filter is `dimensions: Record<string, string>` on the binding (`packages/contracts/src/goals.ts`), a metric breakdown group key, not a `DashboardDataFilter`; `useFilterValues` does not apply (no adapter: its routes read dashboard filters and table fields). Use `useDimensionValues` (the top 10 groups of `queryMetricBreakdown`, `{ key, label }`) with the stage 2 `Combobox` (no `search`; it filters the ten itself), option values the raw group keys (not JSON). A saved value not among the ten: pass `labelOf={(key) => key}` so it reads as itself instead of `unavailableLabel`. To let a value outside the ten be typed, use `search` with the caller filtering the ten, `createOption={(text) => text.trim() ? { value: text.trim(), label: text.trim() } : null}` and `createLabel`.
- Consumes: Tasks 2 (`useFlyoutParam`, `goalHref`), 4, 6 (`ProgressBar`); `listGoals`, `createGoal`, `updateGoal`, `deleteGoal`; `goalMetrics`, `targetUnit`, `targetToDisplay`, `targetFromDisplay`, `progressPercent`, `goalNumbers` (`W/lib/goals.ts`); `bindMetricPatch`, `metricsForType`, `connectionsForType`, `resourcePatch`, `currencyPatch`, `dimensionPatch`, `filterDimensions`, `findMetric` (`W/lib/studio-inspector.ts`); `useResources`, `useCurrencies`, `useDimensionValues` (`W/components/studio-editor/use-metric-choices.ts`, imported in place); `GOAL_PERIODS`, `isGoalAggregation` (`@netrics/domain`).
- Task 6 as built: `ProgressBar`'s `aria-valuenow` is the whole percent rounded down (as `progressPercent`), clamped 0–100; pass `tone="ok"` yourself when the goal is reached (a value of 1 alone does not). The spec's Progress column is "a `ProgressBar` with the percent beside it"; a goal with no data is `value={null}` (the dashed unknown track), and the spec's "No data" is the Status chip. The bar keeps one track length and place in a column whatever its `valueText` (a percent, a long text, or none), so the Progress column compares in both languages; only a cell narrower than 10 rem puts every text under its track. Column width: give Progress the default `"content"` width (the bar is 12 rem, the column 14 rem with its padding) or, as `"fill"`, `minWidth: 14`; a narrower column drops the slot. In the stacked phone row the bar keeps its 12 rem and its slot.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // goal-filters.ts — pure
  export type GoalShow = "all" | "reached" | "running" | "nodata";
  export type GoalState = "reached" | "running" | "nodata" | "unavailable";
  export function goalState(goal: Goal): GoalState;
  export function parseGoalQuery(query: Record<string, string | string[] | undefined>): { show: GoalShow; q: string };
  export function filterGoals(goals: Goal[], show: GoalShow, q: string): Goal[];   // nodata includes unavailable
  // use-goal-form.ts
  export function goalRequest(input: { name: string; binding: Binding; targetText: string; unit: TargetUnit }):
    { ok: true; body: CreateGoalRequest } | { ok: false; field: "name" | "currency" | "target" | "filters"; message: "required" | "range" | "tooMany" };
  // an amount metric without displayCurrency → field "currency"; more than 10 dimensions → "filters"; dimensions are sent whole
  export function useGoalForm(input: { workspaceId: string; goal: Goal | null; metrics: readonly WorkspaceMetric[] }): {
    name; setName; binding; patch(patch: Partial<Binding>): void; targetText; setTargetText; unit: TargetUnit;
    dirty: boolean; saving: boolean; errors: Partial<Record<"name" | "currency" | "target" | "filters", string>>;
    conflict: boolean; error: string | null; save(): Promise<Goal | null>; reload(): void };
  GoalFlyout: { workspaceId: string; goal: Goal | "new" | null; metrics: readonly WorkspaceMetric[];
    can: { edit: boolean; remove: boolean }; onOpenChange: (open: boolean) => void; onSaved: () => void; onDelete: (goal: Goal) => void }
  ```
- Page: header ("Goals", "6 goals, 2 reached", primary "New goal", disabled with the reason when no metric can carry a goal); tiles All, Reached, In progress, No data (`?show=`); toolbar search, count; table Goal (primary; second line metric · app or site · source), Period, Progress (`ProgressBar size="small"`, sortable), Value (end-aligned, "≈" kept), Status (`status`; below the name on phones), Used on (`low`); `phoneDetail` the bar with the value; row menu Edit, Delete. Row link: `ShallowLink` to `goalHref`. Flyout fields in the spec's order: Name, Source, Metric, App or site, Aggregation, Currency, Filters (rows with "Add filter", at most ten), Period, Target. Update sends `version`; a 409 sets `conflict`. Delete: `useConfirmation`, destructive, text names `goal.dashboards` or "No dashboard uses it". A role without `dashboards:view`: `RouteNoAccess`.

- [ ] **Step 1:** Failing unit tests. `goal-filters.test.ts`: states for reached, 37 %, no data, unavailable; garbage queries. `use-goal-form.test.ts`: `an amount metric without a currency is refused at the Currency field and sends nothing`, `with a currency the body has displayCurrency` (Review Focus 5); `a goal with three dimension filters, edited in its name only, sends the three unchanged`; `an eleventh filter is refused`; `a ratio target of 250 % and a target of 0 are out of range`; `a 409 sets conflict and keeps the input` (Review Focus 1). `goal-flyout.test.tsx`: `changing the metric from a count to an amount shows Currency`; `a viewer's flyout has no Save and every field read-only`; `a progress of 1.4 renders a full bar and "140 %"`, `no data renders the unknown bar` (Review Focus 5). `goals-table.test.tsx`: rows from fixtures; empty; filtered-empty with Clear filters; the viewer's disabled New goal and a row menu without Edit and Delete.
- [ ] **Step 2:** `e2e/goals-journey.spec.ts` (en, de): `New goal for a revenue metric needs a currency; with one it is created and its row shows the value of the target`; `a row opens the flyout at ?goal=<id>; reload opens it; Back closes it`; `?goal=<deleted id> shows the list and an error notice` (Review Focus 4); `a viewer opens ?goal=new and gets nothing; a row opens read-only` (Review Focus 3); `?show=reached, then a row opens its flyout; a changed target, then browser Back: the question; Leave closes the flyout and the URL keeps show=reached; then the palette with a changed target: the question` (Review Focus 1); `Delete names the dashboards whose gauges use it`; `the Reached tile and a search are in the URL`; `the Studio's gauge picker still opens the old goal form, styled` (open the Studio directly, without visiting Goals first); `at 375 px a row shows name, status below it, the bar and the value`.
- [ ] **Step 3:** Implement. States `goals` and `goal-flyout` (an amount goal with a filter, open; `layer`: the flyout).
- [ ] **Step 4:** `pnpm test`, the journeys above and the Studio journeys that use a gauge (`grep -ln "gauge\|goal" e2e`), `pnpm visual tv-safety`, `pnpm visual:update build -g goal`, `pnpm visual build`. Commit, PR. Allowance: 20 baselines.

---

### Task 19: Themes list and the "New theme" flyout

**Files:**

- Rewrite: `ws/settings/themes/page.tsx`; create `ws/settings/themes/{themes-grid.tsx,themes-grid.test.tsx,new-theme-flyout.tsx,theme-rows.ts,theme-rows.test.ts,loading.tsx,error.tsx}`
- Delete: `ws/settings/themes/copy-builtin-button.tsx`
- Modify: catalogs `settings`, `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 2, 5; `listThemes`, `createTheme`, `deleteTheme`; `ThemePreview` (as it is); the contrast functions the page uses today (`@netrics/domain`); `CardOptionGroup`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // theme-rows.ts — pure
  export type ThemeCard = { id: string; name: string; kind: "custom" | "builtin"; base: string; failingPairs: number; tokens: … };
  export function themeCards(themes: WorkspaceTheme[], builtins: …): { custom: ThemeCard[]; builtin: ThemeCard[] };
  export function contrastChip(failingPairs: number, t: WebTranslator<"settings">): { tone: StatusTone; text: string };   // "AA" ok; "2 pairs below AA" warning
  NewThemeFlyout: { workspaceId: string; open: boolean; builtins: ThemeCard[]; onOpenChange: (open: boolean) => void }   // ?new=1
  ```
- `MediaCard` as built (Task 5): `menu` and `menuLabel` together or neither; native attributes (test ids) on the `<article>`; `disabled` + `disabledReason` as on `CardLink` (a reason without `disabled` is ignored); the footer's buttons are 44 px on phones by the card's own rule. `CardGrid`: cards as an array; with no cards `empty` renders `div[data-empty]` without a list.
- `NewThemeFlyout` is opened by `useFlyoutParam("new")` in `themes-grid.tsx`. Two sections ("Your themes", "Built-in"), each a `CardGrid` of `MediaCard`s with `ThemePreview` as media. Custom: link to the editor, "Based on {built-in}", the contrast chip, menu Edit, Duplicate, Delete (in use: the informing Modal of Task 20 is reused once it exists; until then the server's message as an error notice). Built-in: no link and no menu, footer action "Customize". No "Back to settings". Without `dashboards:view`: `RouteNoAccess`; without `dashboards:update`: "New theme" and "Customize" disabled with the reason (Review Focus 3).

- [ ] **Step 1:** Failing unit tests: `themeCards` splits and orders; `contrastChip` for 0, 1 and 2 failing pairs in both languages (no joined fragments); `the theme preview's wrapper carries no @netrics/ui colour class` (the surface is used as it is). `themes-grid.test.tsx`: cards from fixtures; no custom theme (the empty state); the disabled New theme and Customize of a role without `dashboards:update`.
- [ ] **Step 2:** `e2e/themes-journey.spec.ts` (en, de): `Customize on a built-in creates a copy and opens its editor`; `New theme opens the flyout at ?new=1, a name and a base create a theme`; `a typed name, then Back: the leave question` (Review Focus 1); `a member without dashboards:update sees both actions disabled with the reason` (Review Focus 3); `no custom theme: the empty state`; `Tab reaches a card's link, then its menu; a built-in card's only stop is Customize`.
- [ ] **Step 3:** Implement. `pnpm visual tv-safety` unchanged. State `themes`.
- [ ] **Step 4:** `pnpm test`, the journey, `pnpm visual:update build -g themes`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 20: Theme editor

**Files:**

- Rewrite: `ws/settings/themes/[themeId]/{page.tsx,theme-editor.tsx}`; create `[themeId]/{use-theme-editor.ts,use-theme-editor.test.ts,theme-in-use-modal.tsx,not-found.tsx,error.tsx,loading.tsx}`
- Modify: `ws/settings/themes/themes-grid.tsx` (Delete uses `ThemeInUseModal`), catalogs, `e2e/themes-journey.spec.ts`, `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 6 (`ColorField`, `parseHex`), 19; `getTheme`, `updateTheme`, `deleteTheme`; `THEME_COLOR_TOKENS` and the contrast functions (`@netrics/domain`); `SplitPane`, `Page fill`, `DataTable`, `Modal`, `useLeaveGuard`.
- Task 6 as built: per token, keep the field's text in the page: `<ColorField value={tokens[t]} text={drafts[t]} onTextChange={(text, colour) => …} onValueChange={…} />`. `onTextChange` reports every change with the colour or null: Save is disabled with `saveBlockedReason` while any is null, and a differing text counts as dirty. "Reset to {base}" and a discard set both `text` and `value` (the same `value` alone does not clear an unfinished text); a Reload or a tidied save that sets only a new, different `value` makes the field report the new text through `onTextChange` (the two never disagree), but set both anyway. The README's ColorField entry has the four lines (Save blocked, dirty, Reset, Discard). `invalidLabel` is the field's own message; `error` (the pair's contrast) replaces it and also marks the picker.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export function useThemeEditor(workspaceId: string, theme: WorkspaceTheme): {
    stored: WorkspaceTheme;                                  // as last saved or loaded
    draft: { name: string; tokens: ThemeTokens; texts: Record<ThemeColorToken, string> };
    setName(name: string): void; setToken(token: ThemeColorToken, hex: string): void;
    setText(token: ThemeColorToken, text: string, colour: string | null): void;   // takes only a whole 6-digit colour
    setTextSize(size: ThemeFontScale): void;
    pairs: { id: string; label: string; ratio: number; passes: boolean; level: "pass" | "warn" | "fail" }[];
    failing: number; tooLow: number;                         // pairs below AA; pairs below 3:1
    fieldErrors: { name?: string; tokens: Partial<Record<ThemeColorToken, string>> };
    fieldWarnings: Partial<Record<ThemeColorToken, string>>; // a pair below AA, at its colours
    dirty: boolean; saveBlockedReason: string | null;        // an invalid colour, an empty name, a pair below 3:1
    saving: boolean; reloading: boolean; conflict: boolean; error: string | null;
    save(): Promise<boolean>; reset(): void; reload(): Promise<void> };   // reload: discard and load the server's version
  ThemeInUseModal: { open: boolean; themeName: string; dashboards: readonly string[]; onOpenChange: (open: boolean) => void }
  inUseBy(cause: unknown): string[] | null                   // the names of a 409 theme_in_use, beside the modal
  // built on Modal directly: title, the dashboards named, one footer button "Close"; not useConfirmation
  ```
- Task 19 as built: the preview goes in `ThemePreviewFrame` (`components/theme-preview-frame.tsx`, the size container its `cqw` spacing needs), as on the Themes cards; never a bare `ThemePreview`. Delete on the Themes list shows a 409 `theme_in_use` as an error notice in the `catch` of `remove()` in `themes-grid.tsx`: this task replaces that `catch` with `ThemeInUseModal`.
- Editor frame: header (back to Themes, the name, the contrast chip live, primary "Save" disabled with `saveBlockedReason`, menu "Reset to {base}", Delete, as `PageActions` data); `SplitPane` (its ratio remembered per browser, as the Data editors) with the form (Name, one `ColorField` per token, Text size) and `ThemePreview` above the "Contrast" table in a polite live region; stacked behind "Edit" and "Preview" tabs below 1020 px. `useLeaveGuard(dirty)`. A 409 on save: error `Banner` "Someone else saved this theme" with "Reload". Delete: `useConfirmation`, then on 409 `theme_in_use` the `ThemeInUseModal`. Without `dashboards:update`: read-only, no Save. `generateMetadata` with the theme's name. Missing theme: `RouteNotFound`.

- [ ] **Step 1:** Failing unit tests: `a half-typed hex keeps the last colour, blocks Save with its reason and is not sent` (Review Focus 5); `a pair that falls below AA appears in pairs; one below 3:1 blocks Save` (as built: the server refuses only below 3:1); `typing #1a2b3c key by key takes no colour before it is whole`; `save sends version and only the draft`; `a 409 sets conflict and keeps the draft; reload replaces it and clears dirty` (Review Focus 5); `reset returns to the base and is dirty`; `ThemeInUseModal has exactly one button and names two dashboards with "and"`.
- [ ] **Step 2:** `themes-journey.spec.ts` gains: `a changed colour, then a link in the menu: the leave question; Stay keeps the colour` (Review Focus 1); `a save while a newer version exists shows the banner; Reload shows the other person's colours`; `Delete of a theme a dashboard uses shows the informing dialog with only Close, and the theme is still there`; `Delete of an unused theme asks and returns to Themes`; `the divider moves by keyboard and the preview follows a colour as it is typed`; `at 375 px the Edit and Preview tabs switch and nothing overflows`.
- [ ] **Step 3:** Implement. State `theme-editor` (`window: true`).
- [ ] **Step 4:** `pnpm test`, the journey, `pnpm visual tv-safety`, `pnpm visual:update build -g theme-editor`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 21: Templates index, the new route and the menu

**Files:**

- Create: `ws/templates/{page.tsx,template-cards.tsx,installs-table.tsx,installs-table.test.tsx,install-rows.ts,install-rows.test.ts,loading.tsx,error.tsx}`, `W/lib/api-template-installs.test.ts`, `e2e/templates-journey.spec.ts`
- Modify: `ws/dashboards/page.tsx` and `dashboards-grid.tsx` (the header's menu action, a `PageActionProps` with a `render` link, and the empty state's secondary action "Browse templates" → `templatesHref`; "Browse templates" replaces Task 13's interim menu actions App portfolio and Developer portfolio, `appPortfolioHref`/`developerPortfolioHref`, and `developer-portfolio-journey` then reaches the template from the Templates index), `W/lib/api.ts` (`loadTemplateInstalls`), `W/lib/app-nav.ts`, `app-nav.test.ts`, catalogs `dashboards`, `shell`, `e2e/shell-navigation.spec.ts`, `e2e/store-header.spec.ts`, `e2e/visual/build.visual.spec.ts`; the update frame's `back` (`dashboards/stores/updates/[requestId]/store-update-review.tsx`, today `dashboardsHref`) → `templatesHref`, and `storeUpdate.back` "Back to dashboards" → "Back to templates" (de "Zurück zu den Vorlagen")

**Interfaces:**

- Consumes: Tasks 2 (`templatesHref`, `newDashboardHref`), 5 (`CardGrid`), 9, and 13, 14, 15 (merged first: all edit `dashboards-grid.tsx`); `listConnections` (which sources the workspace has); `stageOf`, `installUpdatePath`, `storeScopePath` (removed by Task 24: the installed page's href is `installedAppPortfolioHref` in `W/lib/build-links.ts`), `StoreInstall` (`W/lib/store-updates.ts`); `CardLink`, `DataTable`, `Banner`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // lib/api.ts
  export async function loadTemplateInstalls(forwarded: Headers, workspaceId: string):
    Promise<{ installs: StoreInstall[]; unread: ("stores" | "developer")[] }>;   // a list that cannot be read is named, not hidden
  // listTemplateInstalls stays, now `(await loadTemplateInstalls(…)).installs`
  // install-rows.ts — pure
  export type InstallStatus = "upToDate" | "update" | "progress" | "problem";
  export function installStatus(install: StoreInstall): InstallStatus;   // stageOf: review→update, progress→progress, unavailable→problem, finished|upToDate→upToDate
  export type InstallRow = { requestId: string; name: string; template: "stores" | "developer"; dashboards: number;
    status: InstallStatus; href: string; updateHref: string | null; dashboardHref: string | null };
  // dashboardHref filled from lib/build-links.ts dashboardHref(workspaceId, id) (Task 10)
  export function installRows(installs: StoreInstall[], workspaceId: string): InstallRow[];
  ```
- Nav: `templates` gets `route: "templates"`; `activeNav` marks it for `templates`, `dashboards/stores` and `dashboards/developer` (and their sub-routes). The redesign spec's navigation table already says so.
- The template cards are `CardLink`s, not `MediaCard`s (`MediaCard`'s `media` is required; a template has an icon, not a picture). `CardGrid` hosts them (each in an `<li>`, pass an array).
- Page: header; "Start from a template" (a `CardGrid` of `CardLink`s: App Portfolio, Developer Portfolio, Overview, Brand, Blank; `disabled` with `disabledReason` for a role that may not install; what each needs as its `badges` (`StatusChip`s); a template whose store or developer source is missing says so on the card, badge "Needs App Store Connect or Google Play", and its wizard's first step links into Add source); "Installed" (a `DataTable`: Name primary with link, Template, Dashboards, Status as `status`; row menu Review update, Change apps or Products, Open dashboard; empty: one line). For each entry of `unread` an info `Banner` with "Try again", and the empty line is not shown.

- [ ] **Step 1:** Failing unit tests. `api-template-installs.test.ts`: `one list failing gives the other's installs and names the failed one; both failing gives [] and both names` (Review Focus 5). `install-rows.test.ts`: each stage's status; a Developer Portfolio row links to its products, an App Portfolio row to `?install=`. `app-nav.test.ts`: `templates`, `dashboards/stores`, `dashboards/developer/products/x` → templates active; `dashboards/x` → dashboards; the spec-table test reads route `templates`. `installs-table.test.tsx`: rows from fixtures; empty (the one line); the row menu per template kind; a viewer's menu without Review update.
- [ ] **Step 2:** `templates-journey.spec.ts` (en, de): `the menu item opens …/templates and is marked current, also on dashboards/stores`; `App Portfolio opens its wizard; Blank opens the create flyout`; the Overview and Brand cards link to `newDashboardHref(ws, "overview" | "brand")` (the flyout opens on that choice, not on Blank); `an installed row opens its page; its menu's Review update opens the update`; `with the developer list failing (route stubbed to 500) the banner says so and "Nothing installed yet" is not shown` (Review Focus 5); `a viewer sees the install cards disabled with the reason`; `a workspace without a store source: the App Portfolio card says it needs one`; `Tab reaches each card, then each row link and its menu`.
- [ ] **Step 3:** Implement. State `templates` (seed `installs: ["stores", "developer", "update"]`: one install of each kind, one offering an update; add `"updated"` for a finished row and mask its archived name).
- [ ] **Step 4:** `pnpm test`, the journey plus `shell-navigation shell-menus store-header developer-portfolio-journey`, `pnpm visual:update build -g templates`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 22: App Portfolio install wizard

**Files:**

- Rewrite: `ws/dashboards/stores/page.tsx` (the branch without `?install=`); create `ws/dashboards/stores/{install-wizard.tsx,use-store-install.ts,use-store-install.test.ts,install-steps.ts,install-steps.test.ts}` and `stores/steps/{sources-step,scope-step,products-step,review-step,done-step}.tsx`
- Modify: `ws/dashboards/stores/store-template-form.tsx` (the wizard's parts leave it; `ScopeReview` and what `store-install-editor.tsx` still uses stay until Task 24; `wizardSuggestions` moves to `install-steps.ts`, pure, its cases into `install-steps.test.ts`, and `store-template-form.tsx` imports it from there), its test (the wizard's cases move), catalogs, `e2e/store-quick-setup-journey.spec.ts`, `store-scope-journey.spec.ts`, `store-app-slides-journey.spec.ts`, `store-header.spec.ts`, `e2e/visual/build.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 6 (checkbox rows), 16 (merged first: both edit `store-scope-journey.spec.ts` and `store-header.spec.ts`; Task 16 opens "Change apps" through the dashboard header's "More actions" menu and checks the dashboard name's heading levels `[1, 2]` with `axHeadings` (`e2e/support/headings.ts`): keep both. `DashboardHeader` takes optional `dashboard.slideCount` and `dashboard.updatedAt` beside the briefed props, and mounts the Show on screens flyout and the delete question itself), 21; `listStoreTemplateOptions`, `installStoreTemplate`, `readStoreTemplateOptions` (`W/lib/api.ts`); `WizardFrame`, `Stepper`, `ShallowLink`, `Combobox`, `KeyValueList`, `useLeaveGuard`.
- Task 6 as built: checkbox rows are `Checkbox` with `description`, `badges` for status chips, and `disabled` + `disabledReason` for a row that cannot be ticked (focusable, keeps its state, submits nothing); the limit is the `FieldGroup`'s `error`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // install-steps.ts — pure
  export const STORE_INSTALL_STEPS = ["sources", "scope", "products", "review", "done"] as const;
  export type StoreInstallStep = (typeof STORE_INSTALL_STEPS)[number];
  export function resolveStoreStep(param: string | undefined, state: { sources: number; scopeChosen: boolean; installed: boolean }): StoreInstallStep;
  // never ahead of what is filled in; "done" only once installed; unknown → "sources"
  export function wizardSuggestions(…): …;   // moved from store-template-form.tsx, signature as today
  export function useStoreInstall(input: { workspaceId: string; options: …; preselectedConnectionId: string | null }): {
    state; set…; dirty: boolean; submitting: boolean; error: string | null; result: { dashboardId: string; omitted: string[] } | null;
    refreshApps(): Promise<void>; install(): Promise<boolean> };
  ```
- Frame: `back` to Templates (`templatesHref`, `W/lib/build-links.ts`), the `Stepper` with `?step=`, the step in the 720 px column, footer Back / Continue ("Create dashboard" on Review). The app picker is a `Combobox` (`multiple` in a product group, single for the scope) whose options carry the account as `description`. `?connection=` preselects a source. No store source: the first step is an `EmptyState` with "Add source" linking to `addSourceHref` (the Templates card leads here whatever the sources, as Task 21 built it; today's page links to the Connected list instead). A source whose setup is unfinished is listed with its "Finish setup" link (the Templates card says "Finish setting up {source} first"). Without the permissions: `RouteNoAccess`. Dirty from the first change (`useLeaveGuard(dirty, …, { history: true })`).

- [ ] **Step 1:** Failing unit tests. `install-steps.test.ts`: `step=review with no source resolves to sources`, `step=nope → sources`, `step=done before the install → review` (Review Focus 4). `use-store-install.test.ts`: the request cases of today's `store-template-form.test.tsx`, moved; `more than 11 products sets the warning, not an error`; `install twice sends one request`.
- [ ] **Step 2:** Journeys rewritten on roles: `store-quick-setup-journey` walks Sources, Scope, Products, Review, Done by the footer and asserts `?step=` at each; `a reload on Products keeps the chosen sources or steps back, never ahead` (Review Focus 4); `a done step in the Stepper is a link back, an upcoming one is not`; `a changed name, then Back to Templates (`templatesHref`): the leave question`; `the German Stepper at 375 px shows "Schritt 2 von 5" without overflow`.
- [ ] **Step 3:** Implement. States `stores-wizard-sources`, `stores-wizard-products`, `stores-wizard-review` (`wizard: true`).
- [ ] **Step 4:** `pnpm test`, the four store journeys plus `templates-journey`, `pnpm visual:update build -g stores-wizard`, `pnpm visual build`. Commit, PR. Allowance: 30 baselines. (`templates-journey` exists only once Task 21 has landed: run it when it has, else name its absence in the report)

---

### Task 23: Developer Portfolio install wizard

**Files:**

- Rewrite: `ws/dashboards/developer/page.tsx`; create `ws/dashboards/developer/{install-wizard.tsx,use-developer-install.ts,use-developer-install.test.ts}`
- Delete: `ws/dashboards/developer/developer-template-form.tsx` and test (cases move)
- Modify: catalogs, `e2e/developer-portfolio-journey.spec.ts`, `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 6, 21; `readDeveloperTemplateOptions`, `installDeveloperTemplate`; `WizardFrame`, `Stepper`, `FieldGroup`, `Checkbox`.
- Task 6 as built: the source rows are `Checkbox` with `description` (connector · resources · project), `disabled` + `disabledReason` where a source cannot be chosen; the source limit is the `FieldGroup`'s `error`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export const DEVELOPER_INSTALL_STEPS = ["sources", "review", "done"] as const;
  export function resolveDeveloperStep(param: string | undefined, state: { sources: number; installed: boolean }): (typeof DEVELOPER_INSTALL_STEPS)[number];
  export function useDeveloperInstall(input: { workspaceId: string; options: DeveloperTemplateOptions | null; projectId: string | null }): {
    name; setName; chosen: ReadonlySet<string>; toggle(id: string): void; limitError: string | null;
    dirty: boolean; submitting: boolean; error: string | null;
    result: { requestId: string; dashboardId: string; omittedProjects: string[] } | null; install(): Promise<boolean>;
    // as built, besides: options, optionsState, reloadOptions, chosenConnections, confirmSources, sources, missing,
    // fieldError, checked, startOver
  };
  ```
- As built (Task 23): `options` is null when the page's read failed (read again in the browser, Try again). The session record and its check with the server are one module both wizards use, `W/lib/template-install-session.ts` (`readKeptInstall`, `writeKeptInstall`, `restoreKeptInstall`, `templateInstallKey`); the press gate's handlers are spread as `{...gate.buttonProps}`, and `deliberate`/`noRepeat` (Back) live beside it in `W/lib/press-gate.ts`.
- As Task 22 built (its fix round 1), inherited here: `resolveDeveloperStep` returns `done` for any `?step=` once installed; the install's result (ids and names only) is kept for the browser session (`sessionStorage`, by workspace and template), so a reload on Done, a link to any step and Back from the new dashboard show Done, with "Install another" to start again; the footer's presses ignore a double click's second click (`event.detail > 1`) and a held Enter's repeats, and "Create dashboard" (and the Continue that leads to Review) goes through `usePressGate(step)` (`W/lib/press-gate.ts`: a pointer press counts only 500 ms after the step showed; keyboard at once); the result is kept before the request is sent, so leaving while Create is pending never installs twice; a kept install is restored only while the server lists it, and the step waits for that check (no wrong step in the URL); Done marks the flow finished with `useFinishedPageStates(done)` (`W/lib/leave-guard.ts`), so one Back from Done leaves the wizard.
- Steps: Sources (name; the sources as checkbox rows with connector, resource count and project as `description`; the source limit as the group's `error`), Review, Done (omitted projects if any, "Open dashboard", "Add products" → the products page, `developerProductsHref(ws, requestId)`). The list of installs is gone from this page (it is the Templates index). No developer source: the Sources step is an `EmptyState` with "Add source" linking to `addSourceHref` (the Templates card leads here whatever the sources; today's page links to the Connected list); an unfinished source is listed with its "Finish setup" link. `back` is `templatesHref`.

- [ ] **Step 1:** Failing unit tests: the moved cases; `one source more than the limit sets limitError and blocks Continue`; `resolveDeveloperStep` garbage and ahead-of-state cases (Review Focus 4); `omitted projects reach the done step`.
- [ ] **Step 2:** `developer-portfolio-journey` rewritten on the steps; `Done links to the products page of the new install`; `the page no longer lists installs and the Templates index does` (the `templates(page, locale)` helper, moved to `e2e/support/templates-page.ts` with `templatesText`, so specs share it).
- [ ] **Step 3:** Implement. States `developer-wizard-sources`, `developer-wizard-review`, `developer-wizard-done`.
- [ ] **Step 4:** `pnpm test`, the journey plus `templates-journey developer-products-journey`, `pnpm visual:update build -g developer-wizard`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines. (`templates-journey` exists only once Task 21 has landed: run it when it has, else name its absence in the report)

---

### Task 24: Installed App Portfolio: tabs Apps, Products, Identity

**Files:**

- Rewrite: `ws/dashboards/stores/page.tsx` (the `?install=` branch); create `ws/dashboards/stores/installed/{installed-page.tsx,apps-tab.tsx,products-tab.tsx,identity-tab.tsx}` and one hook per tab (`use-install-scope.ts`, `use-product-links.ts`, `use-product-identity.ts`) with tests
- Delete: `ws/dashboards/stores/{store-install-editor.tsx,store-product-links.tsx,store-product-identity.tsx,store-template-form.tsx}` and their tests (cases move to the hooks' tests)
- Modify: catalogs, `e2e/store-identity-journey.spec.ts`, `store-quick-setup-journey.spec.ts`, `store-scope-journey.spec.ts`, `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 21, 22 (`AppPicker` from `ws/dashboards/stores/steps/app-picker.tsx`, single, in place of `MappingApps` on the Apps tab; `wizardSuggestions` and `pageOfApps` from `ws/dashboards/stores/install-steps.ts` if the Products tab suggests links); `readStoreTemplateScope`, `getStoreTemplateScopePlan`, `changeStoreTemplateScope`, `getStoreTemplateProducts`, `linkStoreTemplateProducts`, `saveStoreTemplateProducts`, `retryStoreTemplateIcons` (`W/lib/api.ts`), `scopeNeedsUpdateFirst`, `installUpdatePath`; `RouteTabs`, `tabFromParam`, `tabHref`, `PageState`, `useLeaveGuard`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type InstallTab = "apps" | "products" | "identity";   // ?install=<id>&tab=…; unknown or missing → apps
  // each hook: { …fields; dirty: boolean; saving: boolean; error: string | null; save(): Promise<boolean> }
  ```
- The Apps tab's review of a scope change is the update review's `ReviewView` with `scopeChange` (as Task 27 rebuilds it; from Task 27 on, today's `ScopeReview` in `store-template-form.tsx` already shows that rebuilt review), imported from `ws/dashboards/stores/updates/[requestId]/update/review-view.tsx`, with `withChoice` from `update/decisions.tsx`; not from `store-update-review.tsx` and not a copy. Deleting `store-template-form.tsx` removes the last production consumer of `ReviewView` outside the update page. `store-scope-journey` (detach per removed preparation, Apply, then the update page) stays green.
- One tab is mounted at a time, each one form with its own Save in `Actions` and its own `useLeaveGuard`. The cross-form coupling goes: no `IdentityGuard`, no in-page "save identity first" dialog, no "linking waits" state. Header: back to Templates (`templatesHref`), the install's name, the status chip (`installStatus(install)` from `ws/templates/install-rows.ts`, its words `templatesPage.status.*`, its tone `TONES` exported from `ws/templates/installs-table.tsx`, so it reads as the Templates table does), primary "Review update" while an update is available and not started, "Continue update" while one is in progress, none once it is finished (`updateAction(install)` in `W/lib/store-updates.ts`, its words `storeUpdate.actions.*`: Task 21's one rule, also on the Templates row and Banner and the Dashboards card); a `Banner` for "an update comes first". Identity failing to load is that tab's `PageState` with `headingLevel={2}`; the other tabs work.

- [ ] **Step 1:** Failing unit tests: the moved cases per hook; `tabFromParam` with `nope` → `apps` (Review Focus 4); `the scope hook does not know the identity hook` (no import between the three).
- [ ] **Step 2:** Journeys. Before deleting the old guard code, add to `store-identity-journey.spec.ts`: `unsaved identity choices, then the Apps tab: the leave question; Stay keeps the choices; Leave drops them and shows Apps` (Review Focus 1); `a saved identity survives a scope change made afterwards on the Apps tab`; `?tab=nope shows Apps`; `Identity failing to load shows its error under the tabs and Apps still saves`. The three journeys lose `section.store-product-*`, `[data-product=…]`, `selectOption` and the bare `select` for roles and names.
- [ ] **Step 3:** Implement; delete the old files. States `install-apps`, `install-identity`.
- [ ] **Step 4:** `pnpm test`, the three journeys plus `store-app-slides-journey product-slide-journey templates-journey`, `pnpm visual:update build -g install-`, `pnpm visual build`. Commit, PR. Allowance: 20 baselines. (`templates-journey` exists only once Task 21 has landed: run it when it has, else name its absence in the report)

---

### Task 25: Developer Portfolio products: table, flyouts, one publish Modal

**Files:**

- Rewrite: `ws/dashboards/developer/products/[requestId]/page.tsx`; create beside it `products-table.tsx`, `products-table.test.tsx`, `product-flyout.tsx`, `rename-flyout.tsx`, `publish-modal.tsx`, `use-products.ts`, `use-products.test.ts`
- Delete: `developer-products.tsx` and test (cases move)
- Modify: catalogs, `e2e/developer-products-journey.spec.ts`, `e2e/visual/build.visual.spec.ts`, `eslint.config.mjs`

**Interfaces:**

- Consumes: Tasks 2 (`useFlyoutParam`), 9 (`ImpactList({ impact, changedWidgetIds: ReadonlySet<string> })` from `@/components/page/publish-impact`: pass `new Set(changedWidgetIds)`; copy in `data.impact`; the `PublishModal` passes `returnFocusTo` to its `Modal`), 23 (the products page is reached from the Templates index row and from the wizard's Done "Add products", both `developerProductsHref`, no longer from the developer page; `developer-products-journey` enters from the Templates row through `e2e/support/templates-page.ts`; the `developerTemplate` catalog object holds only `title`, `defaultName` and `connectors`, which the products page reads; the wizard's words are in `developerInstall`); `productsOf`, `productChange`, `productUnlink`, `formSelection`, `activeForm` (`W/lib/developer-products.ts`); `Modal`, `DataTable`, `Combobox`, `useConfirmation`, `useNotify`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // As built (Task 25): the input also takes name, storeInstalls and canSwap (the update runs need them); no `error`
  // (a write's failure rejects to its flyout; Unlink's is a notice); impact is null for an update without data drafts.
  export function useProducts(input: { workspaceId: string; requestId: string; name: string; initial: DeveloperProducts;
    storeInstalls: readonly StoreInstallRef[]; canSwap: boolean }): {
    read: DeveloperProducts; products: Product[]; sources: Source[]; saving: boolean; rows: StatusRow[]; asking: boolean;
    save(change: ProductChange, options?: { reread?: boolean }): Promise<void>;
    rename(projectId: string, name: string, options?: { reread?: boolean }): Promise<void>; unlink(projectId: string): Promise<boolean>;
    reload(): Promise<void>;
    outcome: { needsDecision: { requestId: string; name: string; href: string }[]; ready: { requestId: string; name: string;
      impact: DataImpact | null; changedWidgetIds: string[] }[] } | null;
    publish(): Promise<void>; decline(): void; dismissOutcome(): void };
  PublishModal: { open: boolean; installs: { requestId: string; name: string; impact: DataImpact | null; changedWidgetIds: string[] }[];
    publishing: boolean; canSwap: boolean; returnFocusTo?: RefObject<HTMLElement | null>; onPublish: () => void;
    onOpenChange: (open: boolean) => void }
  // ONE Modal for all ready installs: a heading and an ImpactList per install, one "Publish and switch" button; built on Modal, not usePublishImpact
  ```
- Page: header (back to Templates, `templatesHref`; the install's name, primary "Add product"), a `DataTable` (Product primary, one column per source with the linked resource, `low` from the third on), row menu Change, Rename, Unlink (danger, `useConfirmation`). `?product=new|<projectId>` opens the product flyout (project: a new name or an existing project; per source a `Combobox` with the suggested resource first and "None"); `?rename=<projectId>` the rename flyout. After a save: a progress notice; a lasting `Banner` with the link (`installUpdatePath`) for each install that needs a decision; the `PublishModal` when installs are ready.

- [ ] **Step 1:** Failing unit tests: the moved cases; `two ready installs give one outcome with two entries, and PublishModal renders two impact lists and one publish button`; `publish runs once for all of them`; `Unlink is not sent when the question is cancelled`. `products-table.test.tsx`: rows from fixtures; no product (the empty state with Add product); the disabled actions of a role that may not change products.
- [ ] **Step 2:** `developer-products-journey.spec.ts` on roles: `Add product opens the flyout at ?product=new; saving links the resources and the table has the row`; `a change that needs publishing for two installs asks once, in one dialog that names both` (replaces `.developer-products-confirm`); `?product=<unknown> opens nothing and tells it` (Review Focus 4); `a half-filled flyout, then Back: the leave question` (Review Focus 1); `Rename by the row menu`; `Unlink asks and removes the row`.
- [ ] **Step 3:** Implement. States `products` and `product-flyout` (`layer`: the flyout).
- [ ] **Step 4:** `pnpm test`, the journey plus `developer-portfolio-journey templates-journey`, `pnpm visual:update build -g product`, `pnpm visual build`. Commit, PR. Allowance: 20 baselines. (`templates-journey` exists only once Task 21 has landed: run it when it has, else name its absence in the report)

---

### Task 26: Template update: split, no behaviour change

**Files:**

- Split `ws/dashboards/stores/updates/[requestId]/store-update-review.tsx` (1,568 lines) into `updates/[requestId]/update/{use-store-update.ts,review-view.tsx,record-card.tsx,decisions.tsx,progress-view.tsx,dashboard-steps.tsx,wording.tsx}`, none over 400 lines
- Keep: `store-update-review.tsx` as the entry that composes them and re-exports `Steps`, `ReviewView`, `withChoice`, `swapConfirmation`, `confirmSwap`, `ProgressView`, `DashboardSteps` (the route pages import only `StoreUpdateReview`; the re-exports are imported by `store-update-review.test.tsx`, `update-markup.test.tsx` and the `?install=` edit form `ws/dashboards/stores/store-template-form.tsx` (since Task 22 no longer the install form), whose `ScopeReview` renders `ReviewView` with `withChoice`)
- Tests: `store-update-review.test.tsx`, `W/lib/store-updates.test.ts`: not edited at all

**Interfaces:**

- Consumes: Task 9 (`usePublishImpact` from `@/components/page/publish-impact` already in place; its focus return needs no prop from the review).
- Produces: `useStoreUpdate(props: StoreUpdateReviewProps)`, its return type inferred, `StoreUpdateController = ReturnType<typeof useStoreUpdate>`. As built (#1249) it returns `t`; the resolved props `workspaceId`, `screens`, `dashboardNames`, `canCopy`, `canSwap`, `canPublish` (defaulted; `template` is not returned); `install`, `stage`, `update` (the open update, else the last), `plan`, `planError`, `loadPlan`, `decisions`, `setDecisions`, `notice`, `error`, one string-coded `pending` (`"apply"`, `"publishAll"` or `` `${action}:${key}` ``, not a flag per request), `problem`, `publishFailure`, `announcement`, `focusTarget`, `apply`; `actions` (`publishAll`, `copy`, `swap`, `swapBack`, `close`, `refresh`, `ask`); and `confirmation` and `impactConfirmation`, whose `.dialog`s the frame must render. The controller and `actions` are new objects on every render: never an effect's or memo's dependency. The exported components keep their props. No JSX attribute, class name, text key or effect order changes: this PR is moves and the hook boundary only.

- [ ] **Step 1:** Record the baseline: `pnpm test "apps/web/src/app/workspaces/[workspaceId]/dashboards/stores/updates" apps/web/src/lib/store-updates.test.ts` and `pnpm e2e store-update-journey store-quick-setup-journey developer-products-journey --project=en --project=de`. All PASS.
- [ ] **Step 2:** Add a characterisation test `update-markup.test.tsx`: `renderToStaticMarkup` of the review for four fixtures (a review with decisions, drafts stopped at an error, a copy ready to compare, a finished update with "Switch back") compared with stored strings taken from the unsplit code. It passes before and after the split and is deleted in Task 27.
- [ ] **Step 3:** Split. `git diff --color-moved=dimmed-zebra` shows moved blocks; `wc -l` shows no file over 400 lines; `pnpm lint` passes on the new files with no `LEGACY_WEB` entry for them.
- [ ] **Step 4:** Step 1's commands again. Expected: identical results, no test edited. Commit, PR. Allowance: 0 baselines.

---

### Task 27: Template update: frame, Stepper, Review step

**Files:**

- Rewrite: `updates/[requestId]/update/{review-view.tsx,record-card.tsx,decisions.tsx}`, `store-update-review.tsx` (the frame), both route pages (`stores/updates/[requestId]/page.tsx`, `developer/updates/[requestId]/page.tsx`); both keep `import "@/app/styles/dashboards.css"` (the steps after Review still render legacy classes), which Task 28 removes
- Keep: `update/wording.tsx`. It holds only `useDescribe` (with `STEP_TYPES`, `AGGREGATIONS`, `WIDGET_TYPES`), which `ProblemText` in Task 28's `dashboard-steps.tsx` also uses; its export and output stay. `swapConfirmation` and `confirmSwap` are not in it: they are in `update/dashboard-steps.tsx` (Task 28's file).
- Second consumer: the `?install=` edit form `ws/dashboards/stores/store-template-form.tsx` (kept until Task 24; since Task 22 it no longer installs) renders `ReviewView` with `scopeChange` in `ScopeReview` and uses `withChoice`. It takes the rebuilt review: this task owns its look there. Modify its import to `./updates/[requestId]/update/review-view` and `./updates/[requestId]/update/decisions` (one import, nothing else in the form). `ReviewView` keeps its props (`plan`, `decisions`, `onDecide`, `onApply`, `pending`, `notice`, `error`, `scopeChange`) and its own Apply button, because the form renders it without a frame footer; with `scopeChange` a removed connection's preparation stays one "Detach" `Checkbox`, not a `RadioGroup`.
- Create: `updates/[requestId]/update/update-steps.ts`, `update-steps.test.ts`
- Delete: `update-markup.test.tsx` and `__snapshots__/update-markup.test.tsx.snap` (with its folder); rewrite the Review cases of `store-update-review.test.tsx` and the `ScopeReview` cases of `store-template-form.test.tsx` (they match the old markup: "0 of 1 decided", `type="radio"` counts, the disabled button) on roles and names
- Modify: catalogs, `e2e/store-update-journey.spec.ts`, `e2e/visual/build.visual.spec.ts`

**Interfaces:**

- Consumes: Task 26: `useStoreUpdate` and the types `StoreUpdateReviewProps`, `StoreUpdateController`, `Screen` (`update/use-store-update.ts`); `StatusLine`, `Steps` and the type `Announcement` (`update/progress-view.tsx`, Task 28's file); `withChoice` (`update/decisions.tsx`); the types `Problem`, `PublishFailure`, `DashboardActions` (`update/dashboard-steps.tsx`); `useDescribe` (`update/wording.tsx`). The files in `update/` carry no `"use client"`: add it to one that a server file imports directly. Also `progressStep`, `stageOf`, `missingDecisions`, `groupItems`, `recordChanges`, `whyAsked` (`W/lib/store-updates.ts`); `WizardFrame` (`stepperWidth="full"`), `Stepper`, `Card`, `RadioGroup`, `Disclosure`, `IssueList`, `Actions`.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // update/update-steps.ts — pure
  export const UPDATE_STEPS = ["review", "publish", "copy", "compare", "switch"] as const;
  export function updateSteps(current: number, labels: Record<(typeof UPDATE_STEPS)[number], string>):
    { id: string; label: string; state: StepState }[];   // no `render`: a done step is not a link, the step is server state
  ```
- One client component for both routes. A `WizardFrame` without `?step=`: `back` to Templates, the `Stepper` from `progressStep`. Review: the summary line; "Remove all suggested" and "Keep all" in an `Actions` row; one `Card` per record (what changes in counts, each item that asks for a decision a `RadioGroup` with the item's text and why it is asked, details behind a `Disclosure`); an `IssueList` "Before you continue" that names every item without a decision, each a link to it; footer "Apply as drafts". A previous update "to swap again" stays behind a `Disclosure` above a new review. The steps after Review still render Task 26's components inside the frame until Task 28.

- [ ] **Step 1:** Failing tests: `updateSteps(2, …)` gives done, done, current, upcoming, upcoming and no link; `the frame's URL has no step parameter after Apply as drafts`; Review cases: `Apply as drafts is disabled with its reason while a decision is missing and the issue list links to each missing item`; `Keep all answers every suggested removal`; `a record without decisions shows no radio group`; `a change of apps (scopeChange) asks one Detach checkbox per removed preparation and enables Apply once all are ticked` (the `?install=` edit form's use).
- [ ] **Step 2:** `store-update-journey.spec.ts`: the Review part on roles (`details.store-update-details` → the Disclosure's button by name); `the Stepper marks Review current and has no links`; `a reload shows the same step, with no ?step=`; `a missing decision's link moves the focus to its radio group`; `the German Stepper spans the frame at 1280 px without cut labels`.
- [ ] **Step 3:** Implement. State `update-review` (seed `installs: ["update"]`, opened at `installs.update.requestId`'s update page; three records, of which two have something to show (the dashboard's conflict; the measures' change and, with the seed's `removals`, two measures proposed for removal: "Remove all suggested" and "Keep all"), three open decisions; `wizard: true`).
- [ ] **Step 4:** `pnpm test`, `pnpm e2e store-update-journey store-quick-setup-journey developer-products-journey store-scope-journey store-identity-journey --project=en --project=de` (the last two apply a scope change through the `?install=` edit form's `ReviewView`), `pnpm visual:update build -g update-review`, `pnpm visual build`. Commit, PR. Allowance: 10 baselines.

---

### Task 28: Template update: Publish, Copy, Compare, Switch screens

**Files:**

- Rewrite: `updates/[requestId]/update/{progress-view.tsx,dashboard-steps.tsx}`. They also hold what other files import: the types `Announcement` (`progress-view.tsx`) and `Problem`, `PublishFailure`, `DashboardActions` (`dashboard-steps.tsx`), which `use-store-update.ts` imports type-only, and `StatusLine` and `Steps`: the frame (Task 27) renders `StatusLine` in the review stage and only re-exports `Steps`, for the tests; `ProgressView` has `withSteps` (the frame passes `false`, so its own step list does not repeat the Stepper): keep it, or delete it together with `Steps`. Keep those exports in the same files, or move them to a new `update/types.ts` and repoint every import in the same PR; delete `Steps` or `StatusLine` only with their last importer. `useDescribe` stays in `wording.tsx`.
- `store-update-review.tsx` drops the re-exports nobody imports any more. After Task 27 the `?install=` edit form imports `ReviewView` and `withChoice` from `update/` directly, so the remaining importers are the tests (`store-update-review.test.tsx`; may import from `update/` instead). Both update route pages drop `import "@/app/styles/dashboards.css"` and its "until Task 28" comment; `LEGACY_WEB` has nothing left for this page (Task 27 removed its entries)
- Rewrite: the remaining cases of `store-update-review.test.tsx` on roles and names
- Modify: catalogs, `e2e/store-update-journey.spec.ts`, `e2e/visual/build.visual.spec.ts`

**Interfaces:**

- Consumes: Tasks 9 (`usePublishImpact` with `requireImpact`, from `@/components/page/publish-impact`; it returns the focus to "Publish all in order" by itself, or pass `returnFocusTo`; `StoreUpdateSummary` is bare text), 27; `swapState`, `screensOn` (`W/lib/store-updates.ts`); `swapConfirmation`, `confirmSwap` (in `update/dashboard-steps.tsx`, the file this task rewrites: both stay exported from it with their signatures and wording, `swapConfirmation` is the question the spec keeps, and their cases in `store-update-review.test.tsx` stay green); `DataTable`, `Card`, `Banner`, `useConfirmation`, `useNotify`.
- Produces: no new exports. The frame's footer (Task 27): `WizardFrame` leaves out its footer bar when `footer` and `footerStart` are both empty; in Publish, Copy and Switch screens it is empty, so hidden, unless this task puts an action there; in the finished state `footerStart` holds "Change apps" (App Portfolio, a role that may edit), else it is hidden. As built by Task 24, "Change apps" opens `installedAppPortfolioHref`, whose Apps tab is held only while the server would refuse a change of apps (`installNote`: no baseline, a newer template version first, or an open update with unpublished drafts); an open update whose drafts are all published leaves it editable. Publish: the drafts in order as a `DataTable` (Item primary, Kind, State as `status`), "Publish all in order" behind the publish-impact Modal, the draft it stopped at as that row's `rowDetail`. Copy, Compare, Switch screens: per dashboard of the update one `Card` with the step's action (Create copy; Open copy in Studio, Open original; Switch N screens) and its state; switching asks through `useConfirmation` with the screens named. A finished update: a done state with "Switch back" and "Close update". Every success is a notice; a failure is the card's `Banner` with what to do next (today's `ProblemText`).

- [ ] **Step 1:** Failing tests: `the drafts table lists them in publish order and marks the one publishing stopped at with its error as detail`; `Publish all asks through the impact dialog and does not publish when the impact cannot be loaded` (`requireImpact`); `Switch 2 screens names both screens in the question`; `a failed copy shows the card's banner and keeps the other dashboards' actions`; `a finished update offers Switch back and Close update`.
- [ ] **Step 2:** `store-update-journey.spec.ts` on roles for the four steps (`.store-update-progress` and the step classes are gone; `details.store-update-previous` and its `summary` were replaced in Task 27 by a text query; `details.dashboards-archived` already went in Task 13): `publish, create the copy, open both, switch the screens: the Stepper advances at each and the screens show the copy`; `Switch back returns the screens to the original`; keeps (Task 13 built it) `the archived original is under the Dashboards list's Archived tile, its menu Open and Switch back`; `Publish clicked twice publishes once`.
- [ ] **Step 3:** Implement. States `update-publish` (stopped at a draft) and `update-switch`, both from seed `installs: ["update"]`, carried through the API to their step (as `finishUpdate` in `e2e/support/store-template.ts` does, stopping before the step shown).
- [ ] **Step 4:** `pnpm test`, `pnpm e2e store-update-journey store-quick-setup-journey store-scope-journey dashboards-list-journey templates-journey --project=en --project=de` (`store-quick-setup-journey` publishes all in order on the update page, `store-scope-journey` lands on its Publish step), `pnpm visual:update build -g "update-publish|update-switch"`, `pnpm visual build`. Commit, PR. Allowance: 20 baselines. (`templates-journey` exists only once Task 21 has landed: run it when it has, else name its absence in the report)

---

### Task 29: Cleanup and stage close-out

**Files:**

- Delete: `W/app/styles/goals.css` and its import (`dashboards.css` and its `eslint.layering.test.ts` entry went with Task 28; `screens.css` goes with Task 11, its last reader)
- Modify: `W/app/globals.css`, `eslint.config.mjs`, `eslint.layering.test.ts` (the stylesheet list), `packages/ui/README.md`, `docs/milestones/18-web-ui-redesign.md`, `CLAUDE.md` (the `LEGACY_WEB` sentence if its examples changed)

**Interfaces:**

- Consumes: every task.
- `globals.css`, by the spec's lists ("How the legacy CSS shrinks"):
  - Removed: `.dashboard-header`, `.dashboard-name-input`, `.tile-grid`, `.tile-skeleton` (`.dashboard-header` already went with Task 16; `.tile-grid` and `.tile-skeleton` stay while `[dashboardId]/loading.tsx`, TV mode's and the Studio's, uses them, and go with it); `.device-mode-fixed` (`.pairing-*` went with Task 12); `.theme-*` except the preview, `.contrast-badge` (these and `.dashboard-name-input` already went with Task 20; the test still checks them); `.new-dashboard-*`, `.data-badge`, `.publish-impact-list`, `.page-actions`, `.overview-*`, `.quick-actions`, `.table-scroll`; `.checkbox-row`, `.store-template-*`, `.developer-products-list` (already went with Task 25), (Task 24 already removed `.app-picker`, `.app-picker-list`, `.store-template-group`, `.store-template-definitions`, `.store-product-head` and `.store-product-icon*`; `.store-template-form`, `.store-template-connection(s)` and `.checkbox-row` are read by `developer-template-form.tsx` and `developer-products.tsx` until Tasks 23 and 25 land, and `.store-product-links-list` is a class without a rule in `developer-products.tsx`), `.viewer-hint`, `.nowrap`; and the already unused `.tile-placeholder`, `.tile-unconverted`, `.device-list`, `.device-error`, `.new-dashboard-swatch`, `.workspace-list`, `.health-badge`, `.studio-link`.
  - Kept: the whole section "A sample slide drawn with a theme's tokens" (`.theme-preview*`, `.tp-*`: `ThemePreview`'s CSS, which is not in `tv.css`); `.tile`, `.sparkline`; `.device-screen`; `.studio-dialog`, `.assign-list`; `.measure-fields`, `.group-by-choice`; `.studio-update-note`; everything else the Studio uses; for stage 4 `.page-header`, `.page-meta`, `.role-badge`, `.section-label`, `.checkbox`, `.inline`, the shared bare classes, "Projects (#640)", the slim top bar's brand dot, "New deployment notice", the Signal tokens.

- [ ] **Step 1:** Add `globals-css.test.ts` beside `eslint.layering.test.ts`: it reads `globals.css` and fails when a class of the "Removed" list is still defined, and when `.theme-preview` or `.tp-` rules, `.tile`, `.sparkline`, `.device-screen`, `.studio-dialog`, `.assign-list`, `.measure-fields`, `.group-by-choice`, `.studio-update-note`, `.role-badge`, `.section-label` or `.page-header` are missing. Expected: FAIL on the first half.
- [ ] **Step 2:** Before deleting, prove each class of the "Removed" list has no reader: `grep -rn "<class>" apps/web/src` for each, outside `globals.css`. A class that still has one stays, is taken off the test's list and is named in the PR with its reader and stage. Delete the rules, the three files and their imports; `pnpm build`.
- [ ] **Step 3:** `LEGACY_WEB`: no file of `dashboards` but `[dashboardId]/studio/page.tsx` (stage 5) and `[dashboardId]/{loading.tsx,error.tsx}` (TV mode's and the Studio's boundaries: they go when `tv/` and `studio/` get their own), none of `goals`, `screens`, `settings/themes`, `app/(site)/devices`; no `device-controls.tsx`, `device-scope.tsx`, `connections/oauth-outcome.tsx`, `publish-impact-dialog.tsx`, `store-update-summary.tsx` (`create-dashboard-form.tsx` was removed in Task 14); `components/goals/goal-form.tsx` (stage 5) and the stage 4 files stay, each with its stage. The `tv` folder is listed under `DASHBOARD_SURFACES_WEB` if lint needs it, not under `LEGACY_WEB`. `pnpm lint` passes with no new disable comment.
- [ ] **Step 4:** Full run: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`, `pnpm web:build-check`, `pnpm openapi:check` (no diff: the stage changed no contract), `pnpm e2e` (both projects, no `test.fixme`), `pnpm visual` in all three engines. `git diff --stat <stage start>..HEAD -- e2e/visual/__screenshots__/tv-safety.visual.spec` prints nothing. Count the stage's new baselines: `git diff --diff-filter=A --name-only <stage start>..HEAD -- e2e/visual/__screenshots__ | wc -l` is at most 400.
- [ ] **Step 5:** Walk the stage 3 spec section by section in a browser: both themes, both languages, 320, 375, 768, 1280 and 1920 px, keyboard only once per page; the Studio's goal dialog and "Show on screens" dialog and the theme previews once each. Each deviation becomes an issue in the milestone.
- [ ] **Step 5b:** Tile figures and the search: the Build area's tiles count the whole list (spec "Page patterns", "Filter tiles and the search"); the Data area's Connected page (`ws/sources`, `sourceCounts(rows, search)`) counts under the search. Reconcile the two here, or record the difference for the owner in the close-out; do not change either page before.
- [ ] **Step 6:** `packages/ui/README.md`: "Page patterns" gains the card grid page and the flyout as URL state; check that the "Wizard" section and the wizard pattern hold the written exception (Task 27 wrote both: "a wizard whose step is server state, such as a template update, has no `?step=`: its Stepper shows progress and its done steps are not links"); the new components and props. Milestone document: an "Issues, stage 3" table (one row per task), a "Stage 3 close-out" section (baseline count against the cap of 400, minutes per engine job with the new `build` suite, the spec walk, known gaps with their owning stage, and "Open for the owner": every item of "Decided in the owner's name" and every visible choice of the tasks' PR bodies; among them Task 21's card badges: "Needs a source" / "Setup unfinished" / "N installed" with the line naming what it reads or what to add, in place of a "what it needs" chip that was cut at 14 rem; Task 21's update Banner above the Installed table (one Banner; the package's DataTable has no visible row action yet, #1307); and the Dashboards empty state on a phone stacking New dashboard and Browse templates at different widths, `EmptyState`'s layout of two actions; Task 24's installed App Portfolio: one Save per tab, so unlinking a product waits for Save links and its apps go back to their own pricing and website; Identity's save is last-write-wins per product (the endpoint keeps no version); the long automatic pricing label ("Automatic (now free: no proceeds in the last 90 days)") cut on the trigger in narrow layouts; the page's one Banner slot and its order; Task 25's "Last change" section on the products page (one line per install the last change touched; session memory only, gone on reload or with the next change), its notices (what was saved, then how many updates need you or are ready to publish, never "updated" before publishing), and its one client retry of an update's apply on 409 `version_conflict` (exactly once; a workaround for the server issue #1322, to be removed with it)). Remove the stage 3 lines from "Known gaps" that are done. Commit, PR. Allowance: 0 baselines.
