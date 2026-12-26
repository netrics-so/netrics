# Web UI Cleanup and the Merge to `main` (Stage 6) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. **Execution: subagent-driven, as in stages 1 to 5** (each task one issue; each task or lettered part one pull request, one review; up to three lanes at once, each on its own worktree).

**Goal:** End the web UI redesign: remove the last old CSS (`globals.css`, `LEGACY_WEB`) with every `tv-safety` picture exact, pay the Studio's eight architecture debts (#1465 to #1472) without losing any of its 77 functions, close every open issue of milestone 18, make the suites green on first run, and merge `redesign/web-ui` into `main` by a merge commit, deployed with the API before the web app.

**Architecture:** Task 1 takes `main` into the branch by a merge-commit pull request, so the merge meets no conflict later. Then seven lanes run, at most three at a time: CSS (pin TV loading and error as two new exact pictures, then move what surfaces read into `tv.css` and delete `globals.css`), the package (busy `Button`, `InlineMessage`, the Studio's missing parts), the Studio's architecture in a strict order (one context and folder boundaries, typed family modules, one way to hold text and load lists, one Undo per action) followed by its behaviour leftovers, the pages, the server (logs, retention, idempotency, the data API; additive contracts, migrations from 0115), and CI with the unstable tests by cause. Owner findings feed a task of their own; a close-out proves the whole; the final pull request needs three consecutive clean full runs.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 6, Tailwind CSS v4, Base UI through `@netrics/ui`, Vitest, Playwright 1.65.1 (Chromium, WebKit, Firefox; baselines only from the pinned container), axe-core; Fastify, zod contracts with generated OpenAPI, drizzle with PostgreSQL row-level security; GitHub Actions.

**Spec:** `docs/superpowers/specs/2026-12-26-web-ui-cleanup-merge-design.md` (binding; approved by the owner on 2026-12-26; nothing in it is reopened). The designs of stages 2 to 5 (`docs/superpowers/specs/2026-12-08-web-ui-data-area-design.md`, `2026-12-13-web-ui-build-area-design.md`, `2026-12-21-web-ui-admin-auth-design.md`, `2026-12-23-web-ui-studio-design.md`), ADR 0033, ADR 0015 and ADR 0017 stay binding. The record is `docs/milestones/18-web-ui-redesign.md`. Read the spec, the root `CLAUDE.md` and `packages/ui/README.md` before any task. Short forms, as the spec's: `web/` = `apps/web/src/`, `ws/` = `web/app/workspaces/[workspaceId]/`, `dash/` = `ws/dashboards/[dashboardId]/`, `se/` = `web/components/studio-editor/`; and `ui/` = `packages/ui/src/`.

## Global Constraints

**Process**

- Every task has one GitHub issue in milestone "18 Web UI redesign", titled `Stage 6, Task N: <title>`, filed by its implementer (an existing issue is the task where the header says so). A task in lettered parts (6a, 6b, …) has one issue; each part is one pull request into `redesign/web-ui` whose body says `Part of #<task issue>`, and the last part's body says `Closes #<task issue>`. A body also carries `Closes #N` for each existing issue the pull request finishes. Into `redesign/web-ui` the keyword does not fire: the controller closes those issues by hand after the merge, each with a comment naming the pull request.
- **No closing keyword for an issue that must stay open after the merge to `main`** (one carried to a later milestone, #1260 when its count is not met, an `owner-review` issue marked "after the merge"): not in a commit title, a commit body, or a squash message. The merge commit brings every branch message into `main`, where the keyword would fire. The controller checks each squash message before it merges.
- Pull requests into `redesign/web-ui` are squash-merged by the controller after review and green CI, except Task 1's and Task 22's take-`main` pull requests (merged with **"Create a merge commit"**). Task 22's final pull request goes into `main` by merge commit; Task 23 is a normal squash-merged pull request on `main`. Commits are signed; a signing failure is reported, never bypassed.
- **Dependencies are merges.** "Depends on" means merged into `redesign/web-ui` before the task's branch is cut; rebase on `redesign/web-ui` before the pull request. After each merge the controller watches the `check` run of the push; if red, the task that merged later fixes it before its lane merges anything else.
- **Roles.** Steps marked **Owner only** are done by the owner; the engineer neither does them nor works around them. Steps marked **Controller** are done by the controller (closing issues, labels, milestones, merging, watching runs). Everything else is the engineer's.
- Work only in the worktree given, on its own ports (`NETRICS_E2E_WEB_PORT`, `NETRICS_E2E_API_PORT`, `NETRICS_VISUAL_PORT`, `NETRICS_E2E_MAIL_PORT`) and its own database. Never commit `apps/web/next-env.d.ts`. Check free disk space before the first container run; stop and report under 30 GB.
- The pull request body lists every choice a person sees (wording in both languages, order, placement) so the owner can adjust on the running app, and for server pull requests what the previous web app sees during the deploy window (Review Focus 4). Before the pull request, look at a UI change in a real browser in both themes at 375, 768, 1,280 and 1,920 px, in German once, and with the keyboard only.
- Dependencies pinned exactly; no new dependency is expected (one that is needed is named in the pull request with its reason). Look up current documentation (Context7) before using a Base UI, Next.js, Playwright, Fastify or drizzle API from memory.

**The local check set** (before every push): `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`; the guard tests by name, `pnpm test eslint.layering.test.ts studio-chrome.test.ts app-boundaries.test.ts apps/web/src/app/tv-css.test.ts` (and `globals-css.test.ts` until Task 4 deletes it); `pnpm web:build-check` when `apps/web` changes; `pnpm openapi:check` always (it must pass unchanged in every task but 15, 16 and 17, which regenerate with `pnpm openapi`).

**The wall check** (spec, constraint 2). Four commands, all passing:

1. `pnpm build && pnpm visual tv-safety -g "TV mode|kiosk|Studio"`: reports 11 passed until Task 3 merges and 13 after (each image through Playwright's comparison and the exact one); a run that finds fewer tests fails.
2. `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` prints nothing (a passing run writes nothing, so this alone proves nothing; it catches a baseline rewritten by an update run).
3. `pnpm e2e tv-mode kiosk-tabs live-screen-journey --project=en --project=de`.
4. `NETRICS_VISUAL_SUITE=studio pnpm visual studio-canvas-inherit --project=chromium` (4 passed).

A task that touches `tv.css`, `globals.css`, a file in `DASHBOARD_SURFACES_WEB`, the canvas box, a renderer's data or the device preview runs the wall check before its first change and after its last, and its pull request says both passed. No `tv-safety` baseline is retaken; `e2e/visual/exact-pending.ts` stays empty. A run that shows a difference stops the task: find the cause, never re-baseline.

**From the spec, binding on every task** (constraints 3 to 14, values exact)

- **Package first.** A missing component, variant, tone or part goes into `packages/ui` with its gallery entry and unit test before any page uses it. No page CSS, no `className` that restyles a package component, no new stylesheet (`eslint.layering.test.ts`, "knows every stylesheet in apps/web").
- **No function lost.** The Studio's 77-item inventory (stage 5 spec "No function lost"; the stage 5 plan's "Function inventory" names each item's test) keeps its tests. A refactor may move a test or change its imports or setup helper; it changes an assertion only where an issue it closes changes the behaviour on purpose, and its pull request lists each such assertion with the issue.
- **Both languages** ("du" in German), both themes, four widths, three browsers, keyboard. Catalog keys no view reads are deleted in the task that drops their last reader (journeys that read a key move with it; `tsc -p e2e` runs in `pnpm typecheck`).
- **`/gallery` stays reachable in production**, every example inert.
- **CI.** A push to `redesign/web-ui` runs only `check`; pull requests run every job; the final pull request into `main` runs every job, `netrics-tv` included.
- **Deploy order.** The API (with its migrations) deploys before the web app. Every contract change is additive: a web app of the previous release works on the new API.
- **Schema.** A migration only moves forward and is tried on data in the previous shape (a `packages/database/src/<name>-migration.test.ts` beside the others, which applies the migrations up to the one before, inserts rows in the old shape, applies the new one and asserts the rows). New migrations are numbered in the order they merge, from 0115, with their drizzle snapshot and journal entry. `main` stays free of schema changes until the merge (owner, blocking); if one lands there, a renumbering task comes before Task 22 (see Task 22).
- **Process residue.** New comments carry their reason, not a task or review id; files a task touches lose their "fix round", "review M5", "Task 17" references (the reason stays).
- **Shared files** (spec constraint 13): `eslint.config.mjs` (Tasks 4, 6b, 6c, 7b), `eslint.layering.test.ts` (Tasks 4, 6b, 7b, 14a), `packages/ui/README.md` (Tasks 4, 5, 6a, 6b, 6c, 13b), `CLAUDE.md` (Tasks 1, 3, 4, 21, 23), `studio-chrome.test.ts` (Tasks 4, 9c), `ui/lib/layer-stack.ts` (Tasks 6c, 13b), the `studio` suite's baselines (Tasks 4, 9b, 9c, 11b, 12b) and `se/session/` (Tasks 7a, 9a, 11a, 12b). Edits are additive (a new block, case or row, not a rewrite of a neighbour's); the later-merging task rebases and resolves; a baseline is retaken only by the task that owns its region at that time, after rebasing.
- **One restricted-imports list for `apps/web`** (flat config replaces a rule's options rather than merging them). `eslint.config.mjs` holds one constant, `WEB_RESTRICTED_IMPORT_PATHS` (the `paths` entries of `no-restricted-imports`: today `cnPackageImport` and the bare `Flyout` of `@netrics/ui/components/flyout`), and every block that sets `no-restricted-imports` for files under `apps/web` spreads it. Whichever of Tasks 6b and 7b merges first introduces the constant (each task first checks whether it exists; if not, it creates it from the existing block's two paths and makes that block spread it), then adds its own entries; the later one adds its entries to the same constant. No custom rule. `eslint.layering.test.ts` has one case per entry that the ban still holds in a file the other task's blocks cover (e.g. the bare `Flyout` and `FieldLabel` refused under `se/rail/`).
- **File size.** A file a task creates or splits stays under 400 lines; a view file holds markup and calls hooks; a hook file holds state and effects; pure functions live in `web/lib/studio-*.ts`. Files only edited are not split for the rule's sake, except `se/studio-editor.tsx` (435 lines), which Task 7b splits.

**Tests**

- A test that proves a fix is seen failing on the old code first (the pull request names the command that showed it). A new guard is seen failing once on a deliberate mutation (comment out the guarded line or add the forbidden thing, run, restore), named in the pull request.
- No flake is "fixed" by a retry, a longer timeout without a cause, `test.fixme` or a skip. No fixed waits (`waitForTimeout`, `sleep`); wait on a condition. Journeys select by role, accessible name, label or the four test ids `studio-bar`, `studio-rail`, `studio-stage`, `studio-inspector`; wait for hydration (`gotoReady`, `hydrated`) before the first key or click. A journey a task names runs before and after the change in both projects (`pnpm e2e <file> --project=en --project=de`).
- No test that cannot fail: no assertion on text that is on the page anyway, no `expect.poll` riding over a wrong first state (assert the first state, then the change), no mock that returns what the assertion expects whatever the code does.
- **A task that changes a shared component** names its callers in Data, Build, Admin and the Studio and how each is checked: their unit tests unchanged and green, their journeys green, no PNG outside the task's own retakes changed (`git status --porcelain e2e/visual/__screenshots__` lists only the task's files).

**Visual checks**

- Baselines come only from `pnpm build && pnpm visual:update …` in the pinned container (`scripts/visual.sh`). Look at every new or changed image before committing it, and list them in the pull request.
- Each task's header states its allowance: new images (by suite and name) and retakes (by suite and state). A task adds no more; a retake outside its list is a defect. `tv-safety`: Task 3's two additions, `tv-mode-loading-chromium.png` and `tv-mode-error-chromium.png`, and nothing else in the stage. **New baselines over the stage: at most 100, planned 79** (Task 3: 2; Task 5: 36; Task 6b: up to 4; Task 11b: up to 31; Task 13c: up to 6).
- The `studio` suite runs locally with `NETRICS_VISUAL_SUITE=studio pnpm visual`; editing states use `studioVariants` or `pageVariants(ids, body, { checks })` (`e2e/visual/studio-page.ts`, `variants.ts`); surfaces stay excluded from axe (`SURFACE_AXE_EXCLUDE`).

## Review Focus

The spec's five conditions no single task's own tests would catch (spec, "Review focus"), most likely first. Each line names the test that pins it and its task; the reviewer of every task checks the lines that apply.

1. **A CSS move or deletion that passes the wall check but changes a state the wall check does not picture** (the kiosk's pairing and message states, Play's empty state, the scroll view on a phone, other device previews, the theme preview, a renderer's error or empty tile, tone classes built from data). Task 2: `tv-css.test.ts` "keeps a rule for every class the surfaces build from data" (the list from Task 2's first step); Task 4: `tv-css.test.ts` "the moved section holds exactly the moved selectors", the one-off exact comparison of the `themes-*` and `theme-editor*` images before #1256, and `pnpm e2e freshness-journey kiosk-tabs` (the device viewport and the kiosk's states).
2. **A refactor that keeps the tests green but changes Undo or the saved version** (a moved dispatch joins two steps, records a no-op, or bumps `revision` so a removal notice's Undo stops working; "formats to check" stale after Load theirs). Task 7a: reducer test "`saved` and `reload` both refresh the formats to check"; Tasks 8a and 9a: `use-removal-notice.test.tsx` and the removal notice cases run after the move, unedited; Task 10: one "N actions, N Undos" test per editor of the table.
3. **The merge commit carries a `ci.yml` that behaves differently on `main`** (every job runs on a push, `netrics-tv` always, jobs that only ran on pull requests meet a push). Task 18b: `ci-workflow.test.ts` "no job reads a pull request's base without a push path"; Tasks 1 and 22: every job green on the take-`main` pull requests; Task 22: the first push to `main` watched to its end, `release.yml` included.
4. **The deploy window** (the API with 0110 to 0114 and stage 6's migrations live while the old web app serves). Task 15: "the token route answers as before below its limit"; Task 16: "a create without `Idempotency-Key` behaves as today"; Task 17a: "the previous web app's manual-table save shows the general error for the new codes"; Task 17b: "the preview without the per-step field still parses" (contract test with the old shape).
5. **A guard that passes by seeing nothing** (a glob matching no file, a reader parsing nothing). Task 4: the selector reader's self-test; Task 7b: one forbidden and one allowed import per boundary rule in `eslint.layering.test.ts`; Task 9c: each new chrome-guard rule with a self-test; Task 18b: the path-filter guard's self-test.

---

## File Structure

- `web/app/`: `globals.css` deleted (Task 4); `tv.css` gains a "Moved from globals.css" section at the top of its unlayered rules (Task 4) and loses unread rules (Task 2); `layout.tsx` imports `./admin.css` then `./tv.css`; `global-error.tsx` in two languages (Task 13a). `globals-css.test.ts` (repository root) deleted; its lasting guards in `web/app/tv-css.test.ts` and `studio-chrome.test.ts`.
- `ui/components/`: new `inline-message.tsx`, `media-field.tsx` (Task 5), `bar-title.tsx`, `add-tile.tsx`, `list-row.tsx` unless an existing row fits (Task 6a); changed `button.tsx`, `field.tsx`, `color-field.tsx` (Task 5), `icon-button.tsx` (Task 6a), others by #1220's groups (Task 6b, 6c).
- `se/`: `shared/` (new, Task 7b), `context/` (one `StudioContext`, `use-pointer-store.ts`, `use-stage-handle.ts`; Task 7a), `inspector/families/` (one file per `WidgetType` and `index.ts`; Task 8a), `inspector/fields/table/` (Task 8b), `session/use-held.ts`, `shared/use-option-list.ts` (Task 9a, 9b). Pure parts in `web/lib/studio-keys.ts`, `web/lib/studio-limits.ts` (Task 7b).
- Server: `apps/server/src/log-serializers.ts`, `mail/mailer.ts`, `routes/session.ts`, `routes/workspaces.ts`, `routes/data.ts`, `routes/custom-api.ts`, `routes/template-updates.ts`, `dashboards/data.ts`; `packages/database/src/idempotency-keys.ts`, `security-retention.ts`; migrations from `0115`.
- CI: `.github/workflows/ci.yml`; `ci-workflow.test.ts` (repository root, Task 18b); `scripts/` for the dev journeys' deadline (Task 18b) and the self-host walk (Task 18b).

### Changes against the spec's order

The 23 tasks keep the spec's numbers, titles, order and lanes. What changes, and why:

- **Lettered parts** where one task as specified is more than one reviewable pull request (the spec leaves the split of Tasks 6, 11, 14 and 19 to the builder; Tasks 7, 8, 9, 12, 13, 17 and 18 are split for the same reason): 6a/6b/6c, 7a/7b, 8a/8b, 9a/9b/9c, 11a/11b, 12a/12b/12c, 13a/13b/13c, 14a/14b/14c, 17a/17b, 18a/18b, 19a/19b/19c. 41 pull requests in all: 40 tasks and parts, and Task 22's take-`main` pull request besides its final one. Each part leaves the Studio and every page working at its merge.
- **Task 9's dependency on the package is narrowed**: 9a and 9b need only 8b; 9c needs 5 and 6a (the parts it uses). 6b and 6c touch no Studio file.
- **#1182's check moves to the server lane**: whether the per-step field is needed is settled in 17b (the count is computed on the server); 14a's #1182 item depends on 17b, the rest of 14a may merge first as its own pull request.
- **19a's #1282 and `slide-scope-journey` rows depend on 17b** (17b's #1322 fix may remove their cause).
- **Task 12a** (the spec's "first pull request" of Task 12: #1463, #1461, the gallery page's addresses) depends on 7b, since 7 is split and 7b moves the stage's helpers; 12b and 12c depend on 10.
- **#1405's package items** (the `Verbatim` gallery entry, `DataTableName`'s `verbatim`, one wording of "cannot be reached") are in 6a, so #1405 can close with Task 15 after 4, 6a and 13c.
- **#1455** closes with whichever of 11b, 12b and 12c merges last; **#1220** with whichever of 6b, 6c, 13b, 14b and 14c merges last.

### Resolved while planning

Places where the spec cannot be built as written, or a trap in the code. None reopens a decision.

- **ESLint flat config replaces a rule's options, it does not merge them** (`eslint.config.mjs`, the comment above the `no-restricted-syntax` blocks). The per-folder `no-restricted-imports` blocks of Task 7b and the `FieldLabel` guard of Task 6b would each silently drop the other's paths and the existing bare-`Flyout` and `cnPackageImport` paths. Both spread the one constant `WEB_RESTRICTED_IMPORT_PATHS` (Global Constraints), and each entry has a test that it still holds.
- **The `tvOS` app's comments name `globals.css`** (four Swift files under `apps/netrics-tv/`): the tvOS app is out of scope (spec non-goal), so Task 4 leaves them and excludes the folder from its grep.
- **No file under `se/` renders `ThemePreview`**; #1256's frame (`theme-preview-frame.tsx`) is drawn on the Themes list and in the theme editor, so Task 4's retakes are the Build suite's `themes-*` and `theme-editor*`.
- **The Studio's boundary needs more moves than the spec lists**: ten region crossings outside its move list (Task 7b names each with its destination).
- **`prune_security_records` changes its result columns** (Task 15). PostgreSQL cannot `CREATE OR REPLACE` a function with another return type: the migration drops and creates it (same argument list, one more result column `email_sends_deleted`), then repeats migration 0029's `REVOKE ALL … FROM PUBLIC` and `GRANT EXECUTE … TO netrics_scheduler`.
- **A workspace is created by `create_workspace()`** (`createWorkspaceInTransaction`, `packages/database/src/context.ts:231`, called by `createWorkspaceWithOwner`, `packages/database/src/workspaces.ts:60`), which takes the route's transaction; `bootstrap_workspace` (0003) is the installation's first-owner route (`routes/session.ts:276`), not this one. Task 16's first step checks which `app.user_id` / `app.workspace_id` settings it leaves set for the key row's insert.
- **`IconButton`'s link form is `asChild`**, the package's existing pattern (`Button`'s `asChild`), so the spec's "render or asChild" is settled.
- **The per-step rejected count (#1182)** has a natural home: `preparationPreviewResponseSchema.outputs[<step id>]` already holds per-step facts; the optional fields go there (Task 17b).
- **TV loading and error on the real route** cannot be caused from the browser alone: both come from the server's reads inside the document's response. Task 3's first step settles the method with both outcomes planned.
- **"The seven editors' tabs"** (record, stage 5 Known gaps) does not name the seven; the `studio` suite already pictures several editors. Task 11b names them by listing the widget families with no Data-tab or Content-tab state in `e2e/visual/studio-*.visual.spec.ts` (see Self-review).

### Lanes

At most three lanes run at once; the controller picks the next task whose dependencies are merged, lane C first (it is the critical path). Tasks 1, 20, 21, 22 and 23 run alone.

| Task | Title                                                       | Depends on                                   | Lane  | New images           | Retakes                                                                           |
| ---- | ----------------------------------------------------------- | -------------------------------------------- | ----- | -------------------- | --------------------------------------------------------------------------------- |
| 1    | Take `main`; bookkeeping                                    | –                                            | alone | 0                    | 0                                                                                 |
| 2    | `tv.css` unread rules; one copy of the filter helpers       | 1                                            | A     | 0                    | 0                                                                                 |
| 3    | TV loading and error pinned                                 | 2                                            | A     | 2 (`tv-safety`)      | 0                                                                                 |
| 4    | `globals.css` moved and deleted; `LEGACY_WEB`; #1256        | 3                                            | A     | 0                    | `themes-*` (10), `theme-editor*` (10)                                             |
| 5    | Package: busy `Button`, `InlineMessage`, `MediaField`       | 1                                            | B     | 36 (gallery)         | gallery `color-field`, `form`; other suites ≤ 40 (R)                              |
| 6a   | Package: #1469's parts; #1405's package items; README       | 5                                            | B     | 0                    | gallery `editor-parts`, `icon-buttons`, `tables`                                  |
| 6b   | Package: #1220's package items                              | 6a                                           | B     | ≤ 4 (forced colours) | gallery sections it edits; other suites ≤ 40 (R)                                  |
| 6c   | Package: stage 1's "Stage 5:" lines                         | 6b                                           | B     | 0                    | gallery sections it edits; other suites ≤ 20 (R)                                  |
| 7a   | Studio: one context, stores, handle, saved version, focus   | 1                                            | C     | 0                    | 0                                                                                 |
| 7b   | Studio: root split, `shared/`, boundary lint                | 7a                                           | C     | 0                    | 0                                                                                 |
| 8a   | Studio: family modules                                      | 7b                                           | C     | 0                    | 0                                                                                 |
| 8b   | Studio: shared table blocks                                 | 8a                                           | C     | 0                    | 0                                                                                 |
| 9a   | Studio: `useHeld`                                           | 8b                                           | C     | 0                    | 0                                                                                 |
| 9b   | Studio: `useOptionList`                                     | 9a                                           | C     | 0                    | `studio` states showing a load error                                              |
| 9c   | Studio: inline-message and chrome sweep                     | 9b, 5, 6a                                    | C     | 0                    | `studio` states whose lines or chrome change                                      |
| 10   | Studio: one Undo per action                                 | 9c                                           | C     | 0                    | 0                                                                                 |
| 11a  | Studio behaviour: images, layout, inspector                 | 10                                           | C     | 0                    | 0                                                                                 |
| 11b  | Studio behaviour: data editors, filters, goals, gaps        | 11a                                          | C     | ≤ 31 (`studio`)      | 0                                                                                 |
| 12a  | Studio: #1463, #1461, gallery states page                   | 7b                                           | D     | 0                    | 0                                                                                 |
| 12b  | Studio: bar, rail, review mode, #1462                       | 10, 12a                                      | D     | 0                    | German `studio` images showing the rail's label (≤ 45)                            |
| 12c  | Studio: Play on touch (#1456)                               | 12b                                          | D     | 0                    | 0                                                                                 |
| 13a  | Shell: #1458, #1393, the demo sentence                      | 1                                            | E     | 0                    | global error page images, if any                                                  |
| 13b  | Shell: #1404, #1232, leave-guard lines, stage 1 shell lines | 13a                                          | E     | 0                    | shell open-menu images; other suites ≤ 20 (R)                                     |
| 13c  | Entry and Admin: #1405's items                              | 13b                                          | E     | ≤ 6 (`admin`)        | `admin` states whose header line changes                                          |
| 14a  | Data: #1372, #1182                                          | 13c; 17b (#1182's display only)              | E     | 0                    | the preparation editor's states, if shown                                         |
| 14b  | Build: Themes, Goals, tables, thumbnails (#1220)            | 14a                                          | E     | 0                    | `build` states it changes; gallery `tables`, `media-cards`; other suites ≤ 20 (R) |
| 14c  | Build: wizards, portfolios, products, adoption (#1220)      | 14b                                          | E     | 0                    | `build` states it changes                                                         |
| 15   | Server: logs and retention                                  | 1                                            | F     | 0                    | 0                                                                                 |
| 16   | Server: idempotency, the demo                               | 15                                           | F     | 0                    | 0                                                                                 |
| 17a  | Server: #1170, #1161, #1306                                 | 16                                           | F     | 0                    | 0                                                                                 |
| 17b  | Server: #1322, #1054, #1146, #1182's field                  | 17a                                          | F     | 0                    | 0                                                                                 |
| 18a  | CI: build once (#1263)                                      | 1                                            | G     | 0                    | 0                                                                                 |
| 18b  | CI: #1373, #1383, #1260                                     | 18a                                          | G     | 0                    | 0                                                                                 |
| 19a  | Unstable journeys                                           | 18b; 17b (#1282, `slide-scope-journey` rows) | G     | 0                    | 0                                                                                 |
| 19b  | Unstable visual tests                                       | 19a                                          | G     | 0                    | only images whose instability is the cause, each named                            |
| 19c  | Unstable unit, server and CI steps                          | 19b                                          | G     | 0                    | 0                                                                                 |
| 20   | Owner findings                                              | 2–19                                         | alone | by finding, named    | by finding, named                                                                 |
| 21   | Close-out                                                   | 20                                           | alone | 0                    | 0                                                                                 |
| 22   | The merge                                                   | 21, owner                                    | alone | 0                    | 0                                                                                 |
| 23   | On `main`: integration branch out                           | 22                                           | alone | 0                    | 0                                                                                 |

`tv-safety` allowance for every task but Task 3: none. "(R)": retakes in the `studio`, `build` and `admin` suites caused only by the task's package change, found by a Chromium run of those suites before pushing (the task's header).

---

### Task 1: Take `main` by a merge-commit pull request; bookkeeping

Depends on: –. Lane: alone. Allowance: 0 new, 0 retakes; `tv-safety`: none. Closes: its own issue; #1039 to #1050 and #1390 (closed by hand, Controller).

**Files:**

- Modify (in the merge): `.github/workflows/ci.yml` (the one conflict); `main`'s other changes arrive without conflict (`release.yml`, `promote.yml`, `netrics-tv-release.yml`, the brand section of `CLAUDE.md`).
- Modify (a commit after the merge, on the same branch): `CLAUDE.md` ("Definition of done", item 6: the exception), `docs/milestones/18-web-ui-redesign.md` (a "Stage 6" heading).

**Interfaces:**

- Produces: `origin/main` an ancestor of `origin/redesign/web-ui`. In `ci.yml`: every job `main` moved runs on `ubuntu-26.04`, and so do the branch's new jobs (`e2e-shard`, `e2e-mail`, `e2e`, `visual-engine`, `visual`, `netrics-tv-changes`, and the branch's `check`, `web-build-env`, `migrations`, `selfhost`, `signing`); `docker`'s matrix keeps `ubuntu-24.04` and `ubuntu-24.04-arm`; `netrics-tv` keeps `xcode-27`; `signing`'s service is `main`'s pinned `registry:3@sha256:…` (digest copied from `main`). The label `owner-review` (description "A finding from the owner's hands-on review (stage 6 intake)"). Milestone "18 Web UI redesign" on #1220, #1232, #1306, #1312, #1322, #1282, #1290, #1313, #1323, #1324, #880, #1087, #1114, #1182, #1146, #1054.
- `CLAUDE.md`, appended to item 6 of "Definition of done", word for word: "Exception (owner, 2026-12-26): for the web UI redesign, the pull requests that take `main` into the integration branch `redesign/web-ui` and the final pull request that merges `redesign/web-ui` into `main` are merged with a merge commit, to keep `main` as an ancestor and the per-task history."
- The record: "## Stage 6" with the owner's six decisions of 2026-12-26 (spec, "Owner decisions, 2026-12-26", one line each) and a link to the spec.

- [ ] **Step 1: Branch and merge.** `git switch -c stage-6/take-main origin/redesign/web-ui && git merge --no-ff origin/main`; resolve `ci.yml` as Interfaces says (take `main`'s side for its six jobs and `registry:3`, then set `runs-on: ubuntu-26.04` on every branch job but `docker` and `netrics-tv`). `git diff origin/main -- .github/workflows/release.yml .github/workflows/promote.yml .github/workflows/netrics-tv-release.yml` prints nothing. Commit the merge (signed).
- [ ] **Step 2: The bookkeeping commit.** The `CLAUDE.md` exception and the record's heading. Local check set.
- [ ] **Step 3: The check the spec could not settle: do the new jobs work on `ubuntu-26.04`?** Open the pull request (base `redesign/web-ui`; body: the resolution, `Closes #<own issue>`; it runs full CI, `netrics-tv` included since `ci.yml` is in its path set). Outcome **green**: go on. Outcome **a job fails on the new image**: find the cause in the run (for example a package `playwright install --with-deps` expects under another name, a missing system library) and fix it inside that job on `ubuntu-26.04` (a later commit on the branch); a retry is not a fix. If a job cannot be made to work on `ubuntu-26.04` in this task, stop and report to the controller with the run's link: keeping `ubuntu-24.04` for the new jobs until Task 22 is the spec's named overturn and is the owner's call.
- [ ] **Step 4: Controller: merge with "Create a merge commit"** (not squash, not a direct push). Then `git fetch && git merge-base --is-ancestor origin/main origin/redesign/web-ui; echo $?` prints `0`.
- [ ] **Step 5: Controller: issues and labels.** `gh label create owner-review --description "…"`; `gh issue edit <n> --milestone "18 Web UI redesign"` for the 16; close #1039 to #1050, each with a comment naming its pull request (#1053 for #1040, #1061 for #1046, #1065 for #1050; the others found with `gh pr list --state merged --base redesign/web-ui --search "<issue number>"`); close #1390 with decision 5's reason, verbatim from the spec ("TV mode keeps status 200 with the not-found state, because a 404 needs a read before the loading state, which changes what a wall shows."). `gh issue list --milestone "18 Web UI redesign" --state open --limit 500 --json number --jq length` prints 51 plus the task issues filed so far.

---

### Task 2: `tv.css` unread rules; one copy of the filter helpers

Depends on: 1. Lane: A. Allowance: 0 new, 0 retakes; `tv-safety`: none. Closes: its own issue (the record's "What stage 6 takes" lines for `tv.css` are ticked in Task 21).

**Files:**

- Modify: `web/app/tv.css`, `web/app/tv-css.test.ts`, `web/components/studio/shared-filters.tsx` (imports the helpers), `web/lib/filter-values.ts` (keeps them)
- Test: `web/app/tv-css.test.ts`, `web/lib/filter-values.test.ts` (create if absent)

**Interfaces:**

- Consumes: `hasValueLabels`, `filterValueText` as `web/lib/filter-values.ts` exports them today (lines 19 and 27; their signatures stay).
- Produces: `tv.css` without `.play-controls` (with `:hover`, `:focus-within`, `button`, `button:hover`), `.dashboard-shared-filters`, every `.dashboard-filter-*` rule (`-browser`, `-chips`, `-control`, `-controls`, `-entry`, `-options`, `-popover`, `-popover-head`, `-range`, `-sheet`, `-sheet-slot`, `-trigger`), the surface-scoped `.freshness-list` and `.freshness-overdue`, and `--selection-ring-strong` in the `.editor-canvas` variable block; `--canvas-grid` and `--canvas-grid-strong` leave that block only with Step 4's proof. The header comment names what the file holds today: no "and its editing overlay" (line 3), no `app/styles/studio.css` (line 6), and the variable block's comment no `styles/studio.css`. `tv-css.test.ts` cases: "keeps the `.editor-canvas` frame rule and its variable block byte for byte" (updated to the reduced block; the frame rule's text unchanged), new "defines none of the rules stage 6 removed" (every removed selector, listed), new "keeps a rule for every class the surfaces build from data" (Review Focus 1; the list from Step 1).

- [ ] **Step 1: The check the spec could not settle: can a bare-class candidate be built from data?** Read every place in `DASHBOARD_SURFACES_WEB` (the 15 entries of `eslint.config.mjs`) that composes a class string: template literals, `cn(…)`, arrays joined with spaces, a prop or a state value used as a class (for example `web/components/studio/state-widget.tsx`'s `"up"`, `"down"`, `"warning"`; `slide-canvas.tsx`'s arrays). For each candidate (`.card`, `.nav`, `.subtitle`, `.value`, `.table`, `.meta`, `.choice`, `.label`, `.field`, `.help`, `.actions`, `.notice`, `.up`, `.down`, `.good`, `.bad`, `.warning`), write in the pull request every place that can produce it, or "none, read in <files>". Outcome **no place can produce it**: it is removed in Step 3 with its list. Outcome **a place can, or a place cannot be ruled out** (a value from the server, a translated string): it stays; it goes in the "kept, reader not ruled out" list for Task 21, and, when a place builds it, into "keeps a rule for every class the surfaces build from data".
- [ ] **Step 2: The wall check, before.** Record it in the pull request. Expected: 11 passed, status empty.
- [ ] **Step 3: Failing tests, then remove.** Write the two new `tv-css.test.ts` cases and update the byte-for-byte case to the reduced block (the expected text pasted into the test). `pnpm test apps/web/src/app/tv-css.test.ts`: FAIL (rules present). Before deleting each selector, `git grep -nw "<class>" -- apps/web/src packages/ui/src e2e ':!apps/web/src/app/tv.css' ':!apps/web/src/app/tv-css.test.ts'` lists no reader; a hit that is not a class reader (a test title or snapshot name such as `studio-play-controls`) is listed in the pull request with why it reads nothing. Delete the rules, the header lines and the variable; PASS. `git diff --stat apps/web/src/app/tv.css` shows deletions and the comment lines only.
- [ ] **Step 4: `--canvas-grid` and `--canvas-grid-strong`.** Remove both from the `.editor-canvas` block, then the wall check and `NETRICS_VISUAL_SUITE=studio pnpm visual` (no image changes; the overlay's resting grid reads the package tokens at `ui/styles/tokens.css` lines 109 and 110 with the same values). Outcome **all pass**: keep the removal. Outcome **any difference**: restore both with a comment "Read by the Studio's overlay through inheritance: <what the run showed>", and say so in the pull request.
- [ ] **Step 5: One copy of the helpers.** A unit test in `filter-values.test.ts` for both helpers if none exists (`filterValueText(filter, value, locale, timeZone)`: the text for a day, a timestamp in another zone than UTC, and a non-date value; `hasValueLabels` for a model mapping and a table mapping). Delete the copies from `shared-filters.tsx` (lines 21 and 29) and import from `@/lib/filter-values`; its markup does not change.
- [ ] **Step 6: Proof and pull request.** The wall check, after (11 passed); `NETRICS_VISUAL_SUITE=studio pnpm visual` with no retake; `pnpm e2e dashboard-filters dashboard-page-journey --project=en --project=de`; local check set. The pull request lists Step 1's readers and Step 4's outcome.

---

### Task 3: TV loading and error pinned (before anything moves)

Depends on: 2. Lane: A. Allowance: `tv-safety` +2: `tv-mode-loading-chromium.png`, `tv-mode-error-chromium.png` (owner's consent of 2026-12-26); nothing else. Closes: its own issue.

**Files:**

- Modify: `e2e/visual/tv-safety.visual.spec.ts` (two tests; the header comment's image count), `CLAUDE.md` ("Visual checks": "the wall check is 11 images" becomes 13), any comment in `e2e/visual/` that counts the images (`git grep -n "11 images\|eleven" -- e2e/visual`)
- Create: the two PNGs under `e2e/visual/__screenshots__/tv-safety.visual.spec/`; a test-only helper only if Step 1 needs one, inside `e2e/visual/` or `e2e/support/` (never in `apps/`)

**Interfaces:**

- Consumes: `stopClock`, `settle` (`e2e/visual/surface-clock.ts`), `snapSurface(page, name, target, mask)` (`e2e/visual/surface-snap.ts`), the boards' seeds of the spec file, `WALL` (1,920 × 1,080).
- Produces: tests `TV mode, loading` and `TV mode, error` (so `-g "TV mode|kiosk|Studio"` reports 13), snapped as `tv-mode-loading` and `tv-mode-error` with `snapSurface` (repaint, exact comparison), at 1,920 × 1,080, English, no theme preference, through the real route `/workspaces/<id>/dashboards/<id>/tv` in the real root layout with its three stylesheets in today's order. Loading: `dash/tv/loading.tsx` as shipped (`p.muted` and four `.tile.tile-skeleton`). Error: `dash/tv/error.tsx`'s TV branch (`SurfaceState`, `data-testid="surface-error"`).

- [ ] **Step 1: The check the spec could not settle: how to bring each state up on the real route.** Both states come from the server's reads inside the document's response, so `page.route` cannot hold one read. Try, in this order, and record what each showed:
  - Loading: (a) hold the TV page's first server read at the database: a transaction in the test (the spec file already uses `postgres`) that takes a lock the dashboard read waits on, the page opened, `snapSurface` once the loading markup is visible, then the lock released; (b) a client navigation into the TV address from a page of the same layout with the route's RSC request held by `page.route` (Next shows the segment's `loading.tsx` while it waits).
  - Error: (a) a server read that fails on the visual stack for this dashboard only (for example the dashboard's data made unreadable for the route's read by the test's database connection, restored afterwards); (b) a statement timeout forced by the same lock as loading's (a).
    Outcome **a method shows the shipped component in the shipped layout** at the TV address (for error: `getByTestId("surface-error")` visible, URL ends in `/tv`): use it. Outcome **no method does for one state**: stop and report to the controller with what was tried; a harness page is not acceptable (spec: the error's branch depends on the address), and the owner decides.
- [ ] **Step 2: The two tests.** Write them with Step 1's method, the clock stopped as the other TV tests, masks only where the state shows a time (none expected). `pnpm build && pnpm visual:update tv-safety -g "TV mode, (loading|error)"`; look at both images; they show today's look.
- [ ] **Step 3: Prove them.** `pnpm visual tv-safety -g "TV mode, (loading|error)"` twice in a row on the unchanged build: 2 passed each time with the exact comparison. The wall check: 13 passed; `git status --porcelain e2e/visual/__screenshots__/tv-safety.visual.spec` lists exactly the two new files before they are committed, and nothing after. Prove the exact check sees the loading picture: change one token value in `globals.css` (`--raised`), run, see `tv-mode-loading` fail; restore.
- [ ] **Step 4: Documents and pull request.** `CLAUDE.md` and the comments say 13. Local check set. Commit the two images once; the pull request says the owner consented on 2026-12-26 and how each state is caused.

---

### Task 4: `globals.css` moved and deleted; guards replaced; `LEGACY_WEB` gone; #1256

Depends on: 3. Lane: A. Allowance: 0 new; retakes only in step 8's commit: `build.visual.spec`'s `themes-*` (10) and `theme-editor*` (10); `studio`: none (no `ThemePreview` under `se/`); `tv-safety`: none. Closes: #1256, its own issue; comments on #1405 ("the test line: done, `globals-css.test.ts` removed with `globals.css`").

**Files:**

- Modify: `web/app/tv.css`, `web/app/layout.tsx` (line 18 goes), `web/app/tv-css.test.ts`, `studio-chrome.test.ts`, `eslint.config.mjs` (lines 335 to 346 and the spread at 386), `eslint.layering.test.ts` (import at line 7, comment at 245, the spread at 456 to 458; `app/globals.css` out of "knows every stylesheet"), `dash/tv/error.tsx` and `dash/tv/error.test.tsx` (the unreachable branch and its case "a dashboard's own address keeps the existing page"), `web/components/theme-preview-frame.tsx` (#1256's frame), `web/components/theme-preview.tsx` (#1256's label), with new tests `theme-preview-frame.test.tsx` and `theme-preview.test.tsx` beside them, `packages/ui/README.md` (lines 31 to 36: the legacy sentences go, the dashboard surfaces and the no-new-stylesheet rule stay), `CLAUDE.md` ("Web UI": the `globals.css` and `LEGACY_WEB` sentences), the record (the `LEGACY_WEB` paragraph under "Stages"); comments naming `globals.css`: `ui/styles/tokens.test.ts:201`, `packages/domain/src/theme.ts:57`, `packages/domain/src/theme.test.ts:123`, `packages/domain/src/studio-layout.ts:1108`, `e2e/visual/tv-safety.visual.spec.ts:24`, `web/app/gallery/studio-canvas/boxes.ts:114`, `web/components/studio/line-widget.tsx:287`, `web/fonts/fonts.ts:13`, `web/app/admin.css` (line 4), `packages/ui/src/styles/tokens.css` (line 13), `web/app/tv.css` (lines 5 and 20; a comment-only edit, under the wall check before and after like every `tv.css` edit). Not edited: the four comments in `apps/netrics-tv/` (the tvOS app is out of scope)
- Delete: `web/app/globals.css`, `globals-css.test.ts`

**Interfaces:**

- Produces: `tv.css`'s new section "Moved from globals.css (stage 6): not limited to a root", placed after the `@layer base` block, holding byte for byte and in `globals.css`'s order: the `:root` token block (reduced in step 3), `.visually-hidden`, `button.primary` with its hover, `.muted`, `.tile-grid`, `.tile`, `.tile-skeleton`, `.sparkline`, `.sparkline svg`, the theme preview's rules (`.theme-preview*`, `.tp-*`), `.device-screen`, `.device-viewport`, `.device-viewport--scroll` (`.error*` move in step 1 and go in step 4). `layout.tsx` imports exactly `./admin.css` then `./tv.css`.
- `tv-css.test.ts` gains, from the deleted guard: "globals.css does not exist"; "layout.tsx imports exactly ./admin.css then ./tv.css"; "the moved section holds exactly the moved selectors" (the list pinned); "defines no class of the old removed list and no heading of the old REMOVED_SECTIONS" (both lists copied from `globals-css.test.ts`'s `removed` and `REMOVED_SECTIONS`); "the selector reader finds a class where it is" (self-test on an inline fixture). `studio-chrome.test.ts` gains: "no file under se/ names a class of the old Studio CSS" (`STUDIO_CSS_CLASSES` copied), "no element in web/ carries studio-page" (with `carriesStudioPage` and its self-test "finds studio-page in a literal, not in comments or text"), "web/app/styles/ does not exist".
- `dash/tv/error.tsx` renders only `SurfaceState` (its two remaining cases stay).

- [ ] **Step 1: Failing guards and the wall check before.** Write the `tv-css.test.ts` and `studio-chrome.test.ts` cases above; FAIL ("globals.css does not exist", the section missing). The wall check: 13 passed. Then one commit per step below, the wall check (13) after steps 2, 4, 5 and 6 of this list.
- [ ] **Step 2 (spec step 1): Move unchanged.** The rules with a reader into the new section (and `.error`, `.error p`, `.error p + p`, `.error a`, which go in step 5 of this list), removed from `globals.css` in the same commit. The wall check: 13 passed; the two device images prove the device screens, the two TV images loading and error, the rest tiles and sparklines.
- [ ] **Step 3 (spec step 2): Delete what has no reader**: `.label`, `.field`, `.field label`, `.field .help`, `.help:empty`, `.field .field-error`, `a.button`, `a.button:hover`, `a.button.primary` and its hover. Before each, `git grep -nP "className=.*\b<class>\b|\`[^\`]*\b<class>\b" -- apps/web/src packages/ui/src`prints nothing (PCRE:`-P`; `\b`matches nothing in`git grep -E`); list the searches in the pull request.
- [ ] **Step 4 (spec step 3): Reduce the token block** to the properties a moved rule or a surface reads. Before each goes, `git grep -n "var(--<name>" -- apps/web/src packages/ui/src` (CSS, TS, TSX); a reader outside `tv.css` is listed in the pull request and either shown to resolve to a package token of the same name (`--surface`, `--accent`, `--radius-control`, `--radius-card` are package tokens on `:root[data-theme]`) or the property stays. The wall check.
- [ ] **Step 5 (spec step 4): TV error's unreachable branch.** Delete the second branch of `dash/tv/error.tsx` and its test case; then `.error*` have no reader and go; `.muted` stays. `pnpm test dash/tv` PASS; the wall check.
- [ ] **Step 6 (spec step 5): Delete `globals.css`**, its import, `globals-css.test.ts`, `LEGACY_WEB` (constant, comment, spread, test import and spread), the README and `CLAUDE.md` sentences, the record's paragraph; rewrite the eleven comments to name `tv.css` or what they mean now. `git grep -n "globals.css" -- ':!apps/netrics-tv'` finds only specs, plans, the record and `app-boundaries.test.ts:341` (which stays); the four comments in `apps/netrics-tv/` (history of the web's TV palette) stay unchanged and are listed in the pull request. The guards of Step 1: PASS. Prove the self-tests: point the selector reader at an empty string and see "the moved section holds exactly the moved selectors" fail; restore. The wall check.
- [ ] **Step 7: The one-off proof for the theme preview** (spec "Proof"): with steps 2 to 6 merged locally, `pnpm build && NETRICS_VISUAL_SUITE=build pnpm visual -g "themes|theme-editor"` passes in all three engines with no retake, and `exact-compare.ts`'s `compareExact` run once on each of those images against its baseline (a script in the pull request, not kept) reports no pixel beyond 1 level.
- [ ] **Step 8 (spec step 6): #1256.** Failing tests in `theme-preview-frame.test.tsx`: "draws the frame with the package's line token in light and dark"; in `theme-preview.test.tsx`: "the surface root carries no border" and "the High contrast label is not clipped at the preview's smallest size" (the label's box inside the preview's box). Implement: the frame drawn by `theme-preview-frame.tsx` with the line token; `.theme-preview`'s `border` removed from the moved rules; the label on the preview's own type scale. Retake in this commit only: `NETRICS_VISUAL_SUITE=build pnpm visual:update -g "themes|theme-editor"` (20); look at each. The wall check: 13 passed (no `tv-safety` image shows a theme preview).
- [ ] **Step 9: Verify and pull request.** Local check set (the guards by name: `tv-css`, `studio-chrome`, `eslint.layering`, `app-boundaries`); `pnpm e2e themes-journey freshness-journey kiosk-tabs tv-mode --project=en --project=de`. The pull request lists every removed selector with its searches (Review Focus 1), every token kept with its reader, and the retaken images.

---

### Task 5: Package: busy `Button`, `InlineMessage`, `Field` warning, `MediaField`

Depends on: 1. Lane: B. Allowance: 36 new (gallery section `inline-message`, in `WITHOUT_WIDE`); retakes of the gallery's `color-field` (36) and `form` (48) only where `MediaField` or the warning appears; Outside its own suite: before pushing, run the `studio`, `build` and `admin` suites in Chromium (`NETRICS_VISUAL_SUITE=<suite> pnpm visual --project=chromium`) and list every image that moved; an image that moved only because of this component change is retaken within an extra allowance of up to 40 retakes (not new images), each listed with the change, `studio` images only after rebasing on lane C's last baseline merge (constraint 13); otherwise the change is reworked so it does not move. `tv-safety`: none. Closes: #1443, its own issue; #1457's package half (comment; #1457 closes with Task 7a).

**Files:**

- Create: `ui/components/inline-message.tsx`, `inline-message.test.tsx`; `ui/components/media-field.tsx`, `media-field.test.tsx` (or a `Field` slot, whichever is smaller: Step 4); `web/app/gallery/sections/inline-message.tsx`, `inline-message-examples.tsx`
- Modify: `ui/components/button.tsx` (line 330 and the `DisabledReason` mount), `button.test.tsx`, `ui/components/field.tsx`, `field.test.tsx`, `ui/components/color-field.tsx`, `color-field.test.tsx`, `ui/components/field-message.tsx` (stays internal; the bad look moves into `InlineMessage`), `ui/lib/package-map.test.ts` (new exports), `web/app/gallery/page.tsx`, `web/messages/gallery/{en,de}.ts` (`gallery.inlineMessage`), `e2e/visual/gallery.visual.spec.ts` (`inline-message` appended to `SECTIONS` and `WITHOUT_WIDE`), `packages/ui/README.md` (sections "Inline message" and "Media field"; the busy rule under `Button`)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  // ui/components/button.tsx: busy (loading) keeps the focus
  //   loading → aria-disabled="true", aria-busy="true", no disabled attribute; click, Enter, Space and submit ignored while busy;
  //   the spinner's label announced once per busy period; DisabledReason's tooltip wrapper mounted only while a reason is active
  // ui/components/inline-message.tsx
  export type InlineMessageTone = "muted" | "warn" | "bad";
  export type InlineMessageProps = NativeAttributes & {
    tone: InlineMessageTone;
    icon?: boolean;                       // default: true for "warn" and "bad", false for "muted"
    live?: "status" | "alert";            // role="status" | role="alert"; absent: no role
    action?: { label: string; onAction: () => void };   // a small text button after the text ("Try again")
    children: ReactNode;
  };
  export function InlineMessage(props: InlineMessageProps): ReactElement;   // "bad" = today's field error look: 12 px, weight 540, the error icon
  // ui/components/field.tsx and color-field.tsx
  FieldProps:      + warning?: string     // drawn by InlineMessage tone "warn"; no aria-invalid; error wins when both are set
  ColorFieldProps: + warning?: string     // passed to its Field (#1443: the accent's warn level)
  // ui/components/media-field.tsx (if Step 4 picks it)
  export type MediaFieldProps = NativeAttributes & { label: string; description?: string; error?: string;
    preview: ReactNode; summary: ReactNode; actions: ReactNode };   // ImageField's summary row: preview, name and size, actions
  export function MediaField(props: MediaFieldProps): ReactElement;
  ```
- Shared component callers: `Button` with `loading` (every page that saves; `git grep -n "loading=" -- apps/web/src` lists them), `Field` and `ColorField` (Data, Build, Admin, the Studio's inspector). Checked by their unit tests unchanged and green, `pnpm e2e settings-journey goals-journey themes-journey studio-guard-journey --project=en --project=de`, and no PNG outside this task's allowance changed.

- [ ] **Step 1: Failing tests.** `button.test.tsx`: "a busy button keeps the focus while it saves" (focus it, set `loading`, `document.activeElement` is still it); "a busy button ignores clicks, Enter and Space and does not submit its form"; "a busy button is aria-disabled and aria-busy, without the disabled attribute"; "the spinner's label is announced once per busy period"; "DisabledReason's wrapper is not mounted while no reason is active" (render count of a child spy: one). `inline-message.test.tsx`: each tone's icon default; `live` gives `role="status"`, `role="alert"` or none; the action is a button named by its label and calls `onAction`; "bad has the field error's look" (the class string `FieldErrorText` renders today, copied into the test as a literal before Step 2, and the error icon); native attributes; prop naming. `field.test.tsx`: "a warning is described by the control and sets no aria-invalid"; "an error wins over a warning". `color-field.test.tsx`: "warning reaches its Field". FAIL.
- [ ] **Step 2: Implement** `Button`'s busy state, `InlineMessage`, `Field`'s and `ColorField`'s `warning`, and `FieldErrorText` drawn through `InlineMessage` tone `bad` (one look). `pnpm test packages/ui` PASS; `prop-naming.test.ts`, `package-map.test.ts` PASS.
- [ ] **Step 3: Callers.** The caller journeys above, before and after.
- [ ] **Step 4: `MediaField` or a slot.** Read `se/inspector/image-field.tsx`'s summary row; build the smaller of the two (a `MediaField` component, or a `Field` slot `media` taking preview, summary and actions); test "the summary row names the image, its size and its actions, and the error is the field's"; README.
- [ ] **Step 5: Gallery.** Section `inline-message`: every tone, with and without icon, with and without action, long German text; `Field` with a warning; `ColorField` with a warning; `MediaField` (or the slot) empty, filled, with an error. `pnpm build && NETRICS_VISUAL_SECTIONS=inline-message,color-field,form NETRICS_VISUAL_SUITE=gallery pnpm visual:update`; look at each; axe passes on the gallery.
- [ ] **Step 6: Verify and pull request.** Local check set; `NETRICS_VISUAL_SUITE=gallery pnpm visual` (only this task's images changed).

---

### Task 6a: Package: #1469's parts; #1405's package items; the prop contracts table

Depends on: 5. Lane: B. Allowance: 0 new; retakes of gallery `editor-parts` (36), `icon-buttons` (48), `tables` (48, the `Verbatim` example) only; `tv-safety`: none. Closes: part of its own task issue; #1469's package part (comment; closes with 9c); #1405's package items (comment).

**Files:**

- Create: `ui/components/bar-title.tsx` (or a `title` slot of `StageFrame`'s bar, Step 2), `ui/components/add-tile.tsx`, `ui/components/list-row.tsx` (unless an existing row fits, Step 3), each with a test
- Modify: `ui/components/icon-button.tsx`, `icon-button.test.tsx`; `web/app/gallery/sections/editor-parts*.tsx`, `icon-buttons` section, `tables` section (`Verbatim`); `ui/components/data-table-parts.tsx` (`DataTableName`'s `verbatim` on both lines); the catalogs with "cannot be reached" (`git grep -n "cannot be reached\|nicht erreichbar" -- apps/web/src/messages`); `packages/ui/README.md` ("Prop contracts": the rows #1220 names, below; the new parts)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  IconButtonProps: + asChild?: boolean      // the child (a Next Link) takes the look, name and tooltip, as Button's asChild
                   + description?: string   // a second tooltip line, as Button's
  export type BarTitleProps = NativeAttributes & { children: ReactNode; description?: ReactNode };   // the bar title's type (3 copies today)
  export type AddTileProps = NativeAttributes & { icon: IconName; label: string; disabledReason?: string;
    onSelect: () => void; draggable?: boolean };                       // the add-widget tile; token type size, no text-[11px]
  export type ListRowProps = NativeAttributes & { current?: boolean; leading?: ReactNode; children: ReactNode;
    trailing?: ReactNode; onSelect?: () => void };                     // hover and current states (review mode's list row)
  ```
  Names may follow an existing package pattern if one fits better; the pull request says which, and Task 9c's Interfaces consume what is merged.
- README "Prop contracts" brought up to date: `Banner.action`; `DataTable` `sort` and `defaultSort`; controlled-without-handler on `SplitPane` and `Popover`; the stage 5 components' rows (`StageFrame`, `InspectorPanel`, `InspectorSection`, `NumberField`, `Slider`, `FileDrop`, `DeviceFrame`); `valueText`'s two types; `railCollapsed`/`inspectorCollapsed` against `open`/`onOpenChange`; the parts above.

- [ ] **Step 1: Failing tests.** `icon-button.test.tsx`: "asChild renders the link with the button's name, tooltip and look"; "description is the tooltip's second line and describes the control". `bar-title.test.tsx`, `add-tile.test.tsx` ("a disabled tile is focusable with its own reason"; "no raw pixel type size": the class list holds a token size), `list-row.test.tsx` ("current sets aria-current"; hover by class). `data-table.test.tsx`: "DataTableName's verbatim covers both lines". FAIL.
- [ ] **Step 2: Implement.** For the bar title, read the three copies (`se/bar/studio-bar.tsx`, `se/phone/review-mode.tsx`, the third by `git grep -n "truncate.*font-" -- apps/web/src/components/studio-editor`) and pick a `BarTitle` or a `StageFrame` bar `title` slot; for the list row, check `ScrollRow`, `PopoverList` and `DataTable` rows first; an existing part that fits is used and named in the pull request.
- [ ] **Step 3: #1405's package items.** A gallery example of `Verbatim`'s line breaking (in `tables`); one wording of "cannot be reached" in English and German across the catalogs (the pull request lists each changed key; journeys that read one move with it).
- [ ] **Step 4: README and gallery.** The prop contracts table; the new parts in `editor-parts`; `IconButton` as a link in `icon-buttons`. `pnpm build && NETRICS_VISUAL_SECTIONS=editor-parts,icon-buttons,tables NETRICS_VISUAL_SUITE=gallery pnpm visual:update`; look at each.
- [ ] **Step 5: Verify and pull request.** Local check set; `prop-naming.test.ts`, `package-map.test.ts`; `NETRICS_VISUAL_SUITE=gallery pnpm visual`.

---

### Task 6b: Package: #1220's package items

Depends on: 6a. Lane: B. Allowance: up to 4 new (`forced-colours.visual.spec.ts`: `SegmentedControl` and `Tabs`, light and dark); retakes of the gallery sections whose components it changes (listed per section in the pull request); Outside its own suite: before pushing, run the `studio`, `build` and `admin` suites in Chromium (`NETRICS_VISUAL_SUITE=<suite> pnpm visual --project=chromium`) and list every image that moved; an image that moved only because of this component change is retaken within an extra allowance of up to 40 retakes (not new images), each listed with the change, `studio` images only after rebasing on lane C's last baseline merge (constraint 13); otherwise the change is reworked so it does not move. `tv-safety`: none. Closes: part of its own task issue; #1220 if it merges last of 6b, 6c, 13b, 14b, 14c (closing comment naming all five pull requests), else a comment ticking its items.

**Files:** the package components each item names, their tests, their gallery sections, `eslint.config.mjs` only for `FieldLabel`'s guard (an entry in `WEB_RESTRICTED_IMPORT_PATHS`, never a new block of an existing rule), `eslint.layering.test.ts` (its cases), `packages/ui/README.md` (rows touched).

**Interfaces:**

- Consumes: Task 6a's README table (rows are added, not rewritten).
- Produces: `FieldLabel` usable only inside the package and through `Field`: a path added to the one shared constant `WEB_RESTRICTED_IMPORT_PATHS` in `eslint.config.mjs` (with `cnPackageImport` and the bare `Flyout`), which every `no-restricted-imports` block of `apps/web` spreads. If the constant does not exist yet (Task 7b not merged), this task creates it from the existing flyout block's two paths and makes that block spread it; if it exists, it adds its entry. No custom rule, no new block of an existing rule. `eslint.layering.test.ts`: a forbidden `FieldLabel` import in an app page, a forbidden one under `se/rail/` (so it holds beside 7b's blocks once both merged), an allowed `Field`, and "the bare Flyout is still refused" in both places; `CardLink`, `Switch`, `Radio`, `CardOption` with `disabledReason` as `Button` has it; `Input` with a `suffix` slot (`suffix?: ReactNode`, a unit after the value); `PageHeaderSkeleton` exported from the package.

The items, by group (the issue lists each; the spec, section 4, Task 6). **Rule for every item:** it ends in one of three states: fixed with a test that fails on the old code; shown already fixed (the commit or test named); or, for a line that states a limit rather than a fault, recorded with its reason for Task 21's close-out.

| Group                              | Items                                                                                                                                                                                                           |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Field and labels                   | `FieldLabel`'s lint guard; `Field` `labelHidden` with `actions`; `Actions besideFields` misaligned; `valueDescription` with no caller                                                                           |
| Cards and choices                  | `CardLink`'s `disabledReason` without `disabled`, the reason read twice; `ColorField` (`reported` not cleared on follow, stacked percent, pasted-format hint); `Switch`, `Radio`, `CardOption` `disabledReason` |
| Tabs and segments                  | stacked tabs between 720 and 1,020 px; forced colours for `SegmentedControl` and `Tabs` (the 4 new images)                                                                                                      |
| Targets                            | 44 px: breadcrumb links, short tab triggers and segments                                                                                                                                                        |
| Combobox                           | cue overflow at 320 px; value lookups uncapped and not cancelled; `typedValues` against `createOption`; search-only props untyped                                                                               |
| Secret field (#1242)               | WebKit one-line paste; missing END hint; revealed value stays; drag-copy while masked; README note; gallery demo key                                                                                            |
| Inputs and skeletons               | `Input`'s suffix slot; `PageHeaderSkeleton`                                                                                                                                                                     |
| Gallery states (stage 5 close-out) | `DropdownMenuContent` `anchor`; a flush `Disclosure` option (the palette's `-ms-6.5`); the ghost danger `Button` focused and disabled; `MediaCard`'s title alignment; the `zoom` example (phone filter tile)    |

- [ ] **Step 1: Check each item against the tree** (`gh issue view 1220 --comments`); mark already-fixed ones with their commit.
- [ ] **Step 2: Per group, failing tests, then the fix** (one commit per group). For a caller-visible change, run the callers' unit tests and the journeys the pull request names.
- [ ] **Step 3: Gallery and README** for every changed component; `pnpm build && NETRICS_VISUAL_SECTIONS=<the sections> NETRICS_VISUAL_SUITE=gallery pnpm visual:update` and `pnpm visual forced-colours`; look at each.
- [ ] **Step 4: Verify and pull request.** Local check set; `NETRICS_VISUAL_SUITE=gallery pnpm visual`. The pull request holds the table to fill in:

| Item | State (fixed / already fixed / limit) | Test or commit or reason |
| ---- | ------------------------------------- | ------------------------ |

---

### Task 6c: Package: stage 1's "Stage 5:" lines

Depends on: 6b. Lane: B. Allowance: 0 new; retakes of the gallery sections whose look changes (listed); Outside its own suite: before pushing, run the `studio`, `build` and `admin` suites in Chromium (`NETRICS_VISUAL_SUITE=<suite> pnpm visual --project=chromium`) and list every image that moved; an image that moved only because of this component change is retaken within an extra allowance of up to 20 retakes (not new images), each listed with the change, `studio` images only after rebasing on lane C's last baseline merge (constraint 13); otherwise the change is reworked so it does not move. `tv-safety`: none. Closes: its own task issue (6 is done with this part); comment on #1220 if it merges last of 6b, 6c, 13b, 14b, 14c (then it closes #1220).

**Files:** the package components and libraries each line names (`ui/components/switch.tsx`, `select.tsx`, `field.tsx`, `segmented-control.tsx`, `tabs.tsx`, `tabs-observers.test.tsx`, `button.tsx` (lines 238 to 262), `spinner.tsx`, `ui/lib/layer-stack.ts`, the focus-containment helper, the notice timer, `eslint.config.mjs`'s raw-colour rule (additive) and its test, `packages/ui/tsconfig*.json`, the gallery layout and catalog loading), their tests.

**Interfaces:** none new; behaviour fixes inside existing components. A changed public prop is a row in the README table.

The lines (record, stage 1 "Known gaps"), by group, under the same three-state rule as Task 6b. Lines that state a limit, not a fault, are recorded: right-to-left (no locale uses it).

| Group                | Lines                                                                                                                                                                                                                     |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Form controls        | the off `Switch` thumb's contrast in dark; a click on a Field's label opening a Select's popup; `SegmentedControl`'s equal widths; unit-level interaction tests for the form components                                   |
| Tabs                 | the keyboard's unit test; the edge fade with tabs added after mount, a focused unselected tab, the jump after hydration on phones, right to left (limit)                                                                  |
| Buttons and spinners | the disabled `asChild` Button's inert span (attributes passed and dropped); a Spinner present at first render announced                                                                                                   |
| Layers and focus     | focus containment at the document; the layer stack (registration order with `defaultOpen`, one press dismissing one layer, outside presses after a close); shortcut marks on `<html>` (two providers clear each other's)  |
| Notices              | a notice replaced while focused losing its timer hold; a synthetic pointermove holding a timer                                                                                                                            |
| Lint and build       | the raw-colour lint's false positives (`"#add"`); an import naming a test file with its extension; `tsc -b` writing an unused `dist` for `packages/ui`                                                                    |
| Gallery              | the axe exclusion of Base UI focus guards for every check; the gallery's catalog shipped with every page; token labels wrapping; sections stretching; px values that repeat `tokens.css`; the form example's sample count |

- [ ] **Step 1: Check each line against the tree; mark the fixed ones.**
- [ ] **Step 2: Per group, failing tests, then the fix** (one commit per group); callers checked as Global Constraints says.
- [ ] **Step 3: Gallery retakes** for changed looks; look at each.
- [ ] **Step 4: Verify and pull request** with the same three-column table as 6b. Local check set; `NETRICS_VISUAL_SUITE=gallery pnpm visual`.

---

### Task 7a: Studio: one context, a pointer store, a stage handle, one saved version, focus across a save

Depends on: 1. Lane: C. Allowance: 0; `tv-safety`: none (the canvas box is not touched). Closes: part of its own task issue; #1457 (with Task 5's package half; Controller closes after this merges).

**Files:**

- Modify: `se/context/studio-context.tsx` (the one context), `se/context/use-studio-model.ts` (folded into the context's value), `se/studio-editor.tsx` (one provider), `web/lib/studio-document.ts` (`saved` holds the warnings), `se/session/use-studio-save.ts` (no hand updates; focus across a save), `se/session/use-unsaved-work.ts` (reads `isDirty` from the context), `se/bar/studio-bar.tsx`, `se/rail/use-add-widget-drag.ts` (line 178), `se/inspector/widget-inspector.tsx` (line 185), `se/stage/stage.tsx` (line 178), every reader of `useStudioModelContext` or `useOptionalStudioModel` (`git grep -ln "useStudioModelContext\|useOptionalStudioModel\|useStudio()" -- apps/web/src`)
- Create: `se/context/use-pointer-store.ts`, `se/context/use-stage-handle.ts`, `se/session/use-save-focus.ts`, each with a test
- Delete: `se/context/studio-model.tsx`, `se/context/use-studio-context-value.ts`
- Test: `web/lib/studio-document.test.ts`, `se/context/*.test.tsx`, `se/session/use-studio-save.test.tsx`, `e2e/studio-focus-journey.spec.ts` (a step appended)

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  // se/context/studio-context.tsx: the one model context, memoised on what it holds
  export type StudioContextValue = { /* ids, rights, dispatch, catalogs with errors and retries,
    the draft's derived model (today's StudioModel members that a reader outside context/ reads),
    the canvas environment, isDirty: boolean, inspectorTab, setInspectorTab, sheet, setSheet */ };
  export function useStudio(): StudioContextValue;        // the only context hook; useStudioModelContext and useOptionalStudioModel are gone
  // removed members: catalogs.metrics, .models, .tables, .productApps, .images, trackEdit (no reader outside context/)
  // se/context/use-pointer-store.ts: pointer-rate state outside React context
  export type IncomingDrop = /* today's `incoming` type, unchanged */;
  export function useIncoming<T>(select: (incoming: IncomingDrop | null) => T): T;   // useSyncExternalStore with a selector
  export function setIncoming(next: IncomingDrop | null): void;                       // no render when the selected value is equal
  // se/context/use-stage-handle.ts
  export type StageHandle = { focusCanvas(): void; canvasRect(): DOMRect | null };
  export function useStageHandle(): StageHandle;          // inert no-op handle until the stage registers
  export function useRegisterStageHandle(handle: StageHandle): void;   // called by se/stage/stage.tsx
  // web/lib/studio-document.ts
  StudioState.saved: StudioDocument & { slideWarnings: ReadonlyMap<string, readonly FormatWarning[]> }   // FormatWarning from @netrics/contracts,
    // filled from the saved/reload action's Dashboard["slides"] (today savedSlides in use-studio-model.ts)
  // `saved` and `reload` actions are the only ways the saved version changes
  // se/session/use-save-focus.ts
  export function useSaveFocus(frozen: boolean, fallback: () => void): void;   // remembers document.activeElement when frozen turns true;
    // when it turns false, focuses it if still connected and focusable, else calls fallback (the heading)
  ```
- `isDirty` is computed once per change of draft or saved version (`useMemo` on both) and read by the bar and `use-unsaved-work.ts`.

- [ ] **Step 1: Baseline.** The Studio's unit tests (`pnpm test apps/web/src/components/studio-editor apps/web/src/lib/studio-`), the Studio journeys (`pnpm e2e studio --project=en --project=de` plus `shell-layers-studio dashboard-page-journey rows-widget-save goals-journey`), `NETRICS_VISUAL_SUITE=studio pnpm visual`: green; record in the pull request.
- [ ] **Step 2: Failing tests.** `studio-document.test.ts`: "`saved` and `reload` both refresh the formats to check" (a save's answer and a Load theirs each set `saved.slideWarnings`; Review Focus 2). `use-pointer-store.test.tsx`: "a drag's pointer moves re-render only subscribers whose selected value changed" (render counters on an inspector-like subscriber and an outline subscriber). `use-stage-handle.test.tsx`: "focus after Delete from the inspector's menu lands on the canvas"; "focus after Delete from the canvas lands on the canvas"; "Escape on the stage"; "the palette drop reads canvasRect()". `use-save-focus.test.tsx`: "Cmd/Ctrl+S from a field gives the focus back to that field after the save"; "a field gone after the save falls back to the heading". In `studio-focus-journey.spec.ts`, a step: "type in the Title, press Cmd/Ctrl+S, type on: the text continues in the Title". FAIL.
- [ ] **Step 3: Implement.** One context and provider; the store; the handle (the three `document.querySelector("[data-editor-overlay]")` calls gone: `git grep -n '\[data-editor-overlay\]' -- apps/web/src/components/studio-editor ':!*.test.*'` prints nothing (3 lines before)); the saved version in the reducer (the two hand updates in `use-studio-save.ts` and `savedSlides` gone); `useSaveFocus` in the session. Reducer changes test first (spec: only Tasks 7 and 10 change reducer state).
- [ ] **Step 4: Proof.** Step 1's suites green with no assertion changed (moves and imports only; any changed assertion is listed with #1457 or #1465); `NETRICS_VISUAL_SUITE=studio pnpm visual` with no image changed; `git grep -n "useStudioModelContext\|useOptionalStudioModel\|use-studio-context-value" -- apps/web/src` prints nothing.
- [ ] **Step 5: Verify and pull request.** Local check set.

---

### Task 7b: Studio: the root split, `shared/`, the boundary lint

Depends on: 7a. Lane: C. Allowance: 0; `tv-safety`: none, and the wall check before and after (it moves the device preview's `DeviceScreen` and `PreviewScreen`). Closes: its own task issue; #1465 (Controller, after this merges).

**Files:**

- Create: `se/shared/` with the moved modules: `use-studio-images.ts` and the icon store (from `se/inspector/use-image-upload.ts`, which keeps the upload and delete flows), `use-rows-consent.ts` (from `se/inspector/fields/`, with `personalQuestion`), `use-unreadable-labels.ts` (from `se/stage/`), `use-target-name.ts` (`useTargetName` from `se/stage/format-tabs.tsx`), `problems.ts` (the problems list's model from `se/inspector/studio-problems.tsx`), `review-connections.ts` (`reviewConnectionIds` from `se/inspector/fields/review-fields.tsx`), `shortcut-list.tsx` (from `se/bar/`), `page-stepper.tsx` (the page count and stepper), `slide-row-content.tsx` (what the rail and review mode both draw, with `useRowLabel` from `se/rail/slide-row.tsx`), `device-screen.tsx` (`DeviceScreen`, `PreviewScreen` from `se/stage/format-preview.tsx`: drawn by the stage and review mode), and the root modules `studio-types.ts`, `studio-targets.ts`, `remove-widget.ts` (from `se/`); `se/context/` gains `use-format-view.ts` and `use-widget-clipboard.ts` (from `se/stage/`: the context holds both) and `use-draft-product-apps.ts` (from `se/`); `se/session/use-bar-state.ts` (`CHIP`, `useBarState` from `se/bar/studio-bar.tsx`: the bar and review mode both read them, and they read the context, so not `shared/`); `web/lib/studio-preview.ts` (pure: the `PreviewContext` type, `draftSlidePages`, `orientationOf` from `se/stage/format-preview.tsx`); `web/lib/studio-keys.ts` (`canvasKeyAction`, `clipboardKey` from `se/stage/canvas-keys.ts`, one `isTyping`), `web/lib/studio-limits.ts` (`DRAG_THRESHOLD`, `MAX_PAGES` = `CUSTOM_PAGES`, `ratioOf` = `formatRatio` in `web/lib/studio-formats.ts`); tests move with their modules
- Modify: `se/studio-editor.tsx` (providers and the frame only; under 400 lines; it mounts `PlayMode`, the slide sheet's `SlideTab`, the banner's `StudioProblems` and review mode's `StudioFilterBar` and hands each down as a slot: `se/bar/studio-bar.tsx` gets `play: ReactNode`, `se/phone/slide-sheet.tsx` gets `slideTab: ReactNode`, `se/session/studio-banner.tsx` gets `problems: ReactNode`, `se/phone/review-mode.tsx` gets `filterBar: ReactNode`), `se/context/` and `se/session/` hooks that take what the root computed, every importer of a moved module (`git grep`), `eslint.config.mjs` (one `no-restricted-imports` block per folder of `se/`, after the existing flyout block), `eslint.layering.test.ts` (the cases)
- Delete: the copies of `isTyping` (`se/stage/stage.tsx:34`, `se/session/use-studio-shortcuts.ts:24`; `web/components/shell/use-menu-state.ts:32` stays the shell's or imports the lib one), `DRAG_THRESHOLD` (`se/rail/use-add-widget-drag.ts:26`, `se/stage/editor-canvas.tsx:60`), `MAX_PAGES` (`se/stage/custom-format.tsx:43`), `CUSTOM_PAGES` (`web/lib/studio-document.ts:2318`), `ratioOf` (`studio-document.ts:2064`)

**Interfaces:**

- Consumes: Task 7a's `useStudio`, `useIncoming`, `useStageHandle`.
- The region crossings this task removes, each with its destination (checked against the tree at 5adbb7e3; the list in Create covers the rest): `context/use-canvas-environment.ts` → `PreviewContext` (to `web/lib/studio-preview.ts`); `context/` → `FormatView` and `useWidgetClipboard` (their files move into `context/`); `context/use-studio-model.ts` → `useStudioImages`, `useUnreadableLabels` (to `shared/`); `session/use-studio-save.ts` → `personalQuestion` (to `shared/`); `session/use-studio-shortcuts.ts` → `clipboardKey` (to `web/lib/studio-keys.ts`); `session/studio-banner.tsx` → `StudioProblems` (a slot from the root; it reads `session/`, so not `shared/`); `bar/studio-bar.tsx` → `PlayMode` (a slot from the root); `rail/slide-rail.tsx` → `useTargetName`, `reviewConnectionIds` and `rail/use-add-widget-drag.ts` → `useRowsWidgetConsent` (to `shared/`); `stage/status-line.tsx` → `useKeys` (with `shortcut-list.tsx` to `shared/`); `phone/review-mode.tsx` → `CHIP`, `useBarState` (to `session/use-bar-state.ts`), `useRowLabel` (to `shared/slide-row-content.tsx`), `DeviceScreen`, `PreviewScreen` (to `shared/device-screen.tsx`), `draftSlidePages`, `orientationOf` (to `web/lib/studio-preview.ts`), `useTargetName` (to `shared/`), `StudioFilterBar` (a slot from the root; it stays in `stage/`); `phone/slide-sheet.tsx` → `SlideTab` (a slot from the root). The boundary lint must pass with exactly these moves; a crossing `pnpm lint` reports beyond them is a defect of this list, reported to the controller, not silenced.
- Produces: the boundary, as lint (`no-restricted-imports` with `patterns`; each block spreads `WEB_RESTRICTED_IMPORT_PATHS`, Global Constraints: if the constant does not exist yet (Task 6b not merged), this task creates it from the existing flyout block's two paths and makes that block spread it; if it exists, the blocks spread it as it is). Test files (`**/*.test.{ts,tsx}`, `se/test-hook.tsx`, `se/inspector/test-studio.tsx`) are ignored by the boundary blocks, as the flyout block ignores tests:
  - `se/shared/**` imports from `@/lib/**`, `@netrics/ui/**`, `@/components/**` outside `studio-editor/`, and nothing else in `se/`;
  - `se/context/**` and `se/session/**` import `se/shared/`; `se/session/**` may import `se/context/`; neither imports a region;
  - the regions `se/bar/**`, `se/rail/**`, `se/stage/**`, `se/inspector/**`, `se/play/**`, `se/phone/**` import `shared/`, `context/`, `session/`, never another region;
  - `se/studio-editor.tsx` composes everything.
    `web/lib/studio-keys.ts`: `canvasKeyAction`, `clipboardKey`, `isTyping(target: EventTarget | null): boolean`. `web/lib/studio-limits.ts`: `DRAG_THRESHOLD = 4`, `CUSTOM_PAGES = 8`. `formatRatio(format: ScreenFormat): string` (existing, `web/lib/studio-formats.ts`) is the one ratio text.

- [ ] **Step 1: Failing lint cases.** In `eslint.layering.test.ts`, per rule one forbidden import that must error (`se/rail/x.tsx` importing `../stage/stage`; `se/context/x.ts` importing `../inspector/inspector`; `se/shared/x.ts` importing `../context/studio-context`; `se/session/x.ts` importing `../bar/studio-bar`) and one allowed import that must pass (`se/rail/x.tsx` importing `../shared/use-target-name`), plus, for each entry of `WEB_RESTRICTED_IMPORT_PATHS` (the bare `Flyout`, `cnPackageImport`, and `FieldLabel` once 6b has merged), a case that it is still refused under `se/rail/`. FAIL (no rule).
- [ ] **Step 2: Move** the shared modules and pure parts (pure moves: same code, same names, importers repointed); one commit per module group. The Studio's unit tests green after each. The wall check before the `device-screen.tsx` move and after it (13 passed once Task 3 has merged, else 11).
- [ ] **Step 3: Add the rules.** `pnpm lint` clean with no disable comment; the cases of Step 1 PASS. Prove each rule can fail: add a forbidden import to a real region file, run `pnpm lint`, see it fail; restore (Review Focus 5).
- [ ] **Step 4: The root split.** `se/studio-editor.tsx` keeps the providers and `StageFrame` with its regions; what it computes moves to `context/` and `session/` hooks. `wc -l` under 400. Process residue removed from every touched file.
- [ ] **Step 5: Proof and pull request.** Task 7a's Step 1 suites green, unchanged assertions; `NETRICS_VISUAL_SUITE=studio pnpm visual` with no image changed; local check set.

---

### Task 8a: Studio: one typed module per widget type

Depends on: 7b. Lane: C. Allowance: 0; `tv-safety`: none. Closes: part of its own task issue; #1472 (Controller, after this merges).

**Files:**

- Create: `se/inspector/families/` with one file per `WidgetType` (16, named by the type: `metric.tsx`, `line.tsx`, `bar.tsx`, `table.tsx`, `compare.tsx`, `measure.tsx`, `rows.tsx`, `items.tsx`, `state.tsx`, `gauge.tsx`, `review.tsx`, `status.tsx`, `text.tsx`, `clock.tsx`, `countdown.tsx`, `image.tsx`; share a module between types only where today's family is shared), `se/inspector/families/index.ts` (the registry), `families/types.ts`, `families/filter-exclusions.tsx` (the one shared group), `se/inspector/families/registry.test.ts`, `web/lib/studio-widget-completeness.test.ts`
- Modify: `se/inspector/widget-inspector.tsx` (keys the panel by widget id once; draws the Layout tab and the Type field itself), `se/inspector/widget-tabs.ts` (derived from the families), the family field files under `se/inspector/fields/` (their contracts read `FamilyContext<T>`), their tests (imports and setup only)
- Delete: `se/inspector/fields/widget-fields.tsx`, `se/inspector/fields/widget-fields-props.ts` (`WidgetPanelProps`, `useWidgetFieldsProps`), `tabOf`, `LAYOUT_GROUPS`, `FieldGroup`, the group names `"type"`, `"position"`, `"fitCheck"`, `se/inspector/widget-tabs.test.ts` (replaced)

**Interfaces:**

- Consumes: `useStudio()` (Task 7a); `WidgetType`, `WIDGET_TYPES` (`@netrics/domain`); `StudioAction`, `WidgetPatch` (`web/lib/studio-document.ts`).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // se/inspector/families/types.ts
  export type GroupId = "source" | "query" | "view" | "formats" | "filters" | "exclusions" | "appearance" | /* … one literal per group drawn today */;
  export type FamilyContext<T extends WidgetType> = {
    widget: Extract<DashboardWidget, { type: T }>;
    slideId: string;
    dispatch: Dispatch<StudioAction>;
    updateOptions(patch: WidgetOptionsPatch<T>, step?: "typing"): void;   // the one `updateWidgetOptions` dispatch (18 sites today)
    studio: StudioContextValue;                                           // what the context offers
  };
  export type WidgetOptionsPatch<T extends WidgetType> = Partial<Extract<DashboardWidget, { type: T }>["options"]>;   // the action's patch is `object` today
  export type Group<T extends WidgetType> = { id: GroupId; render(ctx: FamilyContext<T>): ReactNode };
  export type Family<T extends WidgetType> = { first: "data" | "content"; data: Group<T>[]; style: Group<T>[] };   // `first` as WIDGET_TABS has it today
  // se/inspector/families/index.ts
  export const FAMILIES: { [T in WidgetType]: Family<T> };   // a missing type does not compile
  // se/inspector/widget-tabs.ts
  export const WIDGET_TABS: Record<WidgetType, { first: "data" | "content"; data: GroupId[]; style: GroupId[] }>;   // derived from FAMILIES, no second table; widget-inspector.tsx:313 reads `first`
  ```

  `GroupId`'s literals are the groups drawn today (the pull request lists them); a misspelt id does not compile. The filter exclusions are one shared group every data family places in its `data` list (today: a group for metric, compare, gauge and review; inline for measure, rows, items and state). `updateOptions`'s `step` parameter exists now (Task 10 gives it its meaning); until Task 10 it is passed through unchanged.

- [ ] **Step 1: Failing tests.** `registry.test.ts`: "every WidgetType has a family" (iterates `WIDGET_TYPES`); "WIDGET_TABS equals today's table" (the literal of `widget-tabs.ts` at the base commit, minus `"type"`, `"position"` and `"fitCheck"`, pasted into the test); "the exclusions group is in every data family's data list". `studio-widget-completeness.test.ts`: "every WidgetType has convertWidget, documentProblems, STUDIO_MIN_WIDGET_SIZE, a widget-<type> icon and a canvas renderer". A `// @ts-expect-error` fixture in `registry.test.ts`: a registry missing one type, and a group with an id outside `GroupId`, each fail to compile. FAIL (module missing).
- [ ] **Step 2: Implement** family by family (one commit per family), each family's tests moved with it and green; then delete the adapters, the 22 `props.widget as` casts and the repeated keys (`git grep -n "props.widget as" -- apps/web/src` prints nothing).
- [ ] **Step 3: Proof.** Task 7a's Step 1 suites green; the removal notice cases (`use-removal-notice.test.tsx`) green unedited (Review Focus 2); `NETRICS_VISUAL_SUITE=studio pnpm visual` with no image changed; `pnpm typecheck`.
- [ ] **Step 4: Verify and pull request.** Local check set.

---

### Task 8b: Studio: one copy of the table blocks

Depends on: 8a. Lane: C. Allowance: 0; `tv-safety`: none. Closes: its own task issue; #1471 (Controller).

**Files:**

- Create: `se/inspector/fields/table/use-bound-table.ts`, `pin-status.tsx`, `use-table-edit.ts`, `dimension-options.ts`, `app-picker.tsx`, `period-field.tsx`, each with a test
- Modify: `se/inspector/fields/use-table-pick.ts`, `rows-source.tsx`, `table-source.tsx`, `table-version.tsx`, `table-mappings.tsx`, the families of measure, rows, items, state, metric (their pickers); messages `web/messages/studio/{en,de}.ts` (one set of app-picker words)
- Delete: `TablePickScope`, `noTable`, the rows editor's `StudioEnv` cast, the second copies (`git grep` per name)

**Interfaces:**

- Consumes: Task 8a's `FamilyContext<T>`; `useStudio()`'s canvas environment with the filter values the canvas uses.
- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type BoundTable = { listed: ListedTable | null; preparation: …; output: …; versions: …;
    pin: PinState; standIn: StandInOutput | null; unresolved: boolean };     // today's two resolutions' fields, one type
  export function useBoundTable(ref: TableRef | null, version: number | null): BoundTable;   // called unconditionally by a family
  export function PinStatus(props: { pin: PinState; onUnpin?: () => void }): ReactElement;
  export function useTableEdit(ctx: FamilyContext<"measure" | "rows">): (table: TableRef, mappings: ProposedMapping[]) => void;   // one dispatch
  export function dimensionOptions(fields: readonly DataFieldView[], locale: Locale): SelectOption[];
  export const ALL_APPS = "all" as const;   // the one sentinel
  export function AppPicker(props: { value: string | typeof ALL_APPS; onValueChange(v: string): void; apps: readonly ProductApp[] }): ReactElement;
  export function PeriodField(props: { value: Period; onValueChange(p: Period): void; label?: string }): ReactElement;
  ```

  The type names (`ListedTable`, `PinState`, `ProposedMapping`, `StandInOutput`, `DataFieldView`, `Period`, `TableRef`) are placeholders: `use-table-pick.ts` exports only `TablePickInput` and `useTablePick`. Name each type after the contract type it holds (from `@netrics/contracts` or `web/lib/studio-tables.ts`), or define it in `se/inspector/fields/table/types.ts`; the pull request lists them.

- [ ] **Step 1: Failing tests** for each block (`use-bound-table.test.tsx`: a pinned version stays pinned; a removed output gives the stand-in; unresolved when the table is gone. `use-table-edit.test.tsx`: "binding a table with its proposed mappings is one dispatch". `app-picker.test.tsx`: "one sentinel and one set of words". `period-field.test.tsx`). FAIL.
- [ ] **Step 2: Implement; move** the table measure and rows editors onto the blocks; the rows editor reads the canvas environment from `useStudio()`.
- [ ] **Step 3: Proof.** The rows editor's and table measure editor's tests (`rows-source.test.tsx`, `table-source.test.tsx`, `table-version.test.tsx`, `table-mappings.test.tsx`, `use-table-pick.test.tsx`) green against the shared hook, assertions unchanged; `pnpm e2e rows-widget-journey rows-widget-save table-picker-journey table-filter-pin-journey --project=en --project=de`; `NETRICS_VISUAL_SUITE=studio pnpm visual` with no image changed.
- [ ] **Step 4: Verify and pull request.** Local check set.

---

### Task 9a: Studio: one way to hold unfinished text

Depends on: 8b. Lane: C. Allowance: 0; `tv-safety`: none. Closes: part of its own task issue; #1467 (Controller).

**Files:**

- Create: `se/session/use-held.ts`, `use-held.test.tsx`; `se/inspector/fields/held-format-field.tsx` with test
- Modify: `se/session/unfinished-texts.ts`, `se/inspector/dashboard-tab.tsx` (its private `useHeldText` and `hold()` go), `se/inspector/fields/measure-formats.tsx`, `se/inspector/fields/rows-columns.tsx` (both `FormatField` adapters become `HeldFormatField`), the formula draft (the `onFilterDraftChange` prop goes; the draft goes through the registry), the 12 files with the `noItems`/`subscribeNone`/`useSyncExternalStore(registry…)` block (`git grep -ln "subscribeNone" -- apps/web/src/components/studio-editor`), messages (the held-empty words)
- Delete: `se/inspector/use-number-text.ts`, `se/inspector/use-held-text.ts`, `useUnfinishedText` (`unfinished-texts.ts:186`), `clearWidget`

**Interfaces:**

- Consumes: `UnfinishedText`, `UnfinishedTexts`, `unfinishedIssues`, `liveUnfinished` (`se/session/unfinished-texts.ts`).
- Produces:
  <!-- prettier-ignore -->
  ```ts
  // se/session/use-held.ts
  export function useHeld<T>(options: { key: string; value: T; at: Omit<UnfinishedText, "key" | "text">;
    parse(text: string): { ok: true; value: T } | { ok: false; issue: string } }):
    { text: string; onTextChange(text: string): void; held: boolean; issue: string | null };
  export function useRegistryEntry(key: string): UnfinishedText | null;
  export function useUnfinishedItems(): readonly UnfinishedText[];
  // se/inspector/fields/held-format-field.tsx
  export function HeldFormatField(props: { heldKey: string; value: FieldFormat | null; onValueChange(v: FieldFormat | null): void; label: string }): ReactElement;
  ```

  A held empty value has its own issue words where "Finish or clear" does not fit: the Name ("Enter a name." / "Gib einen Namen ein.") and the Default duration (wording in the pull request).

- [ ] **Step 1: Failing tests.** `use-held.test.tsx`: "holds an unfinished text and releases it when it parses"; "Undo restoring a dormant entry brings back its text"; "Save is refused while a text is held"; "an emptied Name says Enter a name." FAIL.
- [ ] **Step 2: Implement; move every holder** onto `useHeld` (one commit per file group); delete the old hooks and blocks (`git grep -n "subscribeNone\|useNumberText\|useHeldText\|useUnfinishedText" -- apps/web/src` prints nothing).
- [ ] **Step 3: Proof.** The unfinished-text tests (`unfinished-texts.test.ts`, `phone/review-held-text.test.tsx`, the field tests) green, changed assertions listed with #1467 (the new empty words); `pnpm e2e studio-guard-journey studio-phone-journey field-format-journey --project=en --project=de`; `NETRICS_VISUAL_SUITE=studio pnpm visual` with no image changed.
- [ ] **Step 4: Verify and pull request.** Local check set.

---

### Task 9b: Studio: one way to load an option list

Depends on: 9a. Lane: C. Allowance: 0 new; retakes of `studio` states that show a list's load error (listed; expected none); `tv-safety`: none. Closes: part of its own task issue; #1470 (Controller).

**Files:**

- Create: `se/shared/use-option-list.ts`, `use-option-list.test.tsx`
- Modify: the four files with `useLoaded` (`git grep -ln "useLoaded" -- apps/web/src/components/studio-editor`), `se/context/studio-context.tsx` (`useCatalogFailure`, `useCatalogLoadError` replaced), the two types with `modelsFailed`/`tablesFailed`, `usePreparationVersions`'s callers, the measure family (says when the published models failed), `web/messages/studio/{en,de}.ts` (one place for "could not be loaded" and "Try again")

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  export type OptionListStatus = "loading" | "ready" | "failed";
  export function useOptionList<T>(key: string, load: (signal: AbortSignal) => Promise<T[]>):
    { options: T[]; status: OptionListStatus; error: string | null; retry(): void };   // cached by key for the session
  ```

  Shown one way: the control's `loadError` with its retry (`Select`, `Combobox`); two retry buttons visible at once have distinct names ("Try again: metrics", wording in the pull request).

- [ ] **Step 1: Failing tests.** `use-option-list.test.tsx`: "loads, then ready"; "a failure gives failed and the error"; "retry loads again"; "a second caller with the same key reads the cache"; "an unmounted caller's answer is dropped". A test in the measure family: "says when the published models failed to load". A test: "two failed lists show retry buttons with distinct names". FAIL.
- [ ] **Step 2: Implement; move** every list onto it; delete `useLoaded`, the failure props and their two types.
- [ ] **Step 3: Proof.** `context/studio-degraded.test.tsx`, `context/studio-editor-degraded.test.tsx` green (assertions changed only for the new words, listed); `pnpm e2e studio-states-journey goals-journey --project=en --project=de`; `NETRICS_VISUAL_SUITE=studio pnpm visual`.
- [ ] **Step 4: Verify and pull request.** Local check set.

---

### Task 9c: Studio: the inline-message and chrome sweep

Depends on: 9b, 5, 6a. Lane: C. Allowance: 0 new; retakes of the `studio` states whose inspector lines or #1469 chrome change (each listed and looked at); `tv-safety`: none. Closes: its own task issue; #1468, #1469 (Controller).

**Files:**

- Modify: every file in `se/` with a hand-built note, warning or error line (`git grep -ln 'text-\[13px\]\|role="alert"\|role="status"' -- apps/web/src/components/studio-editor ':!*.test.tsx'`), `se/inspector/image-field.tsx` (on `MediaField` or the slot), `se/phone/review-mode.tsx` (bar title, list row), `se/bar/studio-bar.tsx` (bar title), the icon links (`IconButton asChild`), the rail's `aria-disabled` icon button and its `TextLink asChild` around a raw button, `se/rail/add-widget.tsx` (`TILE` becomes `AddTile`), `studio-chrome.test.ts`

**Interfaces:**

- Consumes: `InlineMessage`, `MediaField` (Task 5); `IconButton` `asChild`/`description`, `BarTitle`, `AddTile`, `ListRow` (Task 6a, as merged).
- Produces: `studio-chrome.test.ts` cases: "no hand-built paragraph with role alert or status in se/"; "no text-[13px] or text-[11px] in se/"; "iconButtonClasses is used only inside the package"; each with a self-test on an inline fixture.

- [ ] **Step 1: Failing guards** (the three cases and self-tests). FAIL on today's tree.
- [ ] **Step 2: The sweep**, region by region (one commit each: inspector, rail, bar, review mode, stage). Each line keeps its words and its live role (`live="status"` or `"alert"` where it had one).
- [ ] **Step 3: Pictures.** `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update`; look at each changed image (the inspector's lines in the package look); retake only those whose diff is a swept line or part; list them.
- [ ] **Step 4: Proof and pull request.** The guards PASS; the Studio's unit tests green; the Studio journeys; the wall check is not touched (no surface file changes: `git diff --stat` shows none under `DASHBOARD_SURFACES_WEB`). Local check set.

---

### Task 10: Studio: one Undo per action

Depends on: 9c. Lane: C. Allowance: 0; `tv-safety`: none. Closes: its own task issue; #1466; #1455's "step: own for other removals" line (comment).

**Files:**

- Modify: `web/lib/studio-document.ts` (`edit()`, the `step` field on `updateWidget`, `updateWidgetOptions`, `updateSettings`, `updateSlide` and the filter actions), `web/lib/studio-document.test.ts`, the families' dispatch points (`updateOptions(patch, "typing")` where a person types), `se/inspector/fields/metric-binding.tsx` (the effect that writes the scope's name moves to the event that picks the scope), the rows source switch (one action with its mappings), each family's test file, `se/bar/studio-bar.test.tsx` only if it pins the old grouping
- Create: `e2e/studio-undo-journey.spec.ts`

**Interfaces:**

- Consumes: `FamilyContext<T>.updateOptions(patch, step?)` (Task 8a).
- Produces: `step?: "typing"` on every draft-changing action (the old `step?: "own"` is gone). `edit(state, draft, join: { field: string; target: string } | null)`: joins with the step before only when both say `"typing"` for the same field of the same target; an edit whose draft equals the current one records no step and does not advance `revision`. A typing run ends when the field loses the focus or another action comes (the field dispatches a `{ type: "endTyping" }` on blur, or the reducer ends it on any other action; the pull request names which).

- [ ] **Step 1: Failing reducer tests.** "joins only typing on the same field of the same target"; "a typing run ends on blur and on another action"; "an edit equal to the current draft records no step and keeps revision"; "the rows source switch with proposed mappings is one step"; "a removal notice's Undo takes back exactly the removal after an unrelated edit" (Review Focus 2). FAIL.
- [ ] **Step 2: Failing editor tests, one per row of the spec's table** (section 5, "#1466"), each "N discrete actions need N Undos" with the spec's actions: measure (one measure picked, one removed, one group-by tick, the time grain, one filter, one exclusion, the click target, the View switch, one format); rows (source switch with mappings, sort, direction, limit, one column added, moved, removed, a heading toggle); items and state (source, dimension, limit, image fit); metric, compare, gauge, review (metric, period, app, goal, a filter row added, removed, a filter value); text, clock, countdown, status, image (each choice); the Slide tab (background image, a scope choice, show on screens, the logo; the dim slider joined while dragged); the Filters tab (a filter added, removed, one mapping, one orphaned mapping removed); the Dashboard tab (theme, accent, project, logo, each rotation choice); the Layout tab (Hide, Looks good, a page move). And per editor one "typing joins" case for the table's right column. FAIL where today joins.
- [ ] **Step 3: Implement.** The reducer first, then each dispatch point; the effect in `metric-binding.tsx` gone (an effect never writes to the draft: `git grep -n -A25 "useEffect(" -- apps/web/src/components/studio-editor ':!*.test.*' | grep "dispatch("` reviewed and listed; the `metric-binding.tsx` effect is gone).
- [ ] **Step 4: The journey.** `studio-undo-journey`: #1466's scenario: three measures, two groupings, the View switch; one Cmd/Ctrl+Z takes back the View switch only (assert the View and the measures before and after). Both projects.
- [ ] **Step 5: Proof and pull request.** The tests that pinned the old grouping are changed and listed in the pull request with #1466; the Studio's unit tests, journeys and `studio` suite (no image changed). Local check set.

---

### Task 11a: Studio behaviour: images, Layout, inspector

Depends on: 10. Lane: C. Allowance: 0; `tv-safety`: none. Closes: part of its own task issue; ticks #1455's lines (comment per line with the commit).

**Files:** `se/inspector/image-field.tsx`, `se/inspector/use-image-upload.ts`, `se/inspector/layout-tab.tsx`, `se/session/use-studio-save.ts` (Save as copy), `se/inspector/widget-inspector.tsx`, `se/inspector/studio-problems.tsx`, `se/inspector/filters-tab.tsx`, `se/inspector/fields/metric-filters.tsx`; their tests.

**Interfaces:** none new; each line is a behaviour fix in an existing module. Issue links find fields by unique ids: `inspector-layout-<edge>-<widgetId>`, `inspector-slide-duration-<slideId>` (or a ref through the stage handle; the pull request says which).

#1455's lines of this part, by group (spec, section 6, Task 11). **Rule:** first check each line against the tree; a line fixed by Tasks 7 to 10 is ticked in the issue with its commit; every other line ends fixed with a test that fails on the old code.

| Group     | Lines                                                                                                                                                                                                                                            |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Images    | a stale server message after a failed upload; Remove on an image field without an Undo notice; Undo bringing back a reference to a just-deleted library image                                                                                    |
| Layout    | a held number that becomes free still blocking Save; `pendingPage` not cleared when the shown slide changes; Save as copy checking only unfinished texts, not the draft's problems                                                               |
| Inspector | issue links finding fields by ids that are not unique; emptied Name and Default duration words (done in 9a if so: tick); a widget problem always leading to the Data tab; metric filter row and orphaned mapping removals without an Undo notice |

Stage 5 lines without an issue of these modules: the Layout tab's tests of `confirmPlacement` and the page Select; the "Saving…" reasons and Customize's description (app test).

- [ ] **Step 1: Check every line; tick the fixed ones.**
- [ ] **Step 2: Per group, failing tests, then the fix** (one commit per group).
- [ ] **Step 3: Proof and pull request.** The Studio's unit tests and journeys (`studio-image-journey`, `studio-guard-journey`, `studio-focus-journey`); `NETRICS_VISUAL_SUITE=studio pnpm visual` with no image changed; local check set. The pull request holds the table to fill in:

| Line | State (fixed / already fixed by <commit>) | Test |
| ---- | ----------------------------------------- | ---- |

---

### Task 11b: Studio behaviour: data editors, filters, goals and reviews, the re-review lines, gaps

Depends on: 11a. Lane: C. Allowance: up to 31 new `studio` images: the seven editors' tabs at `laptop-en-light` and `laptop-en-dark` (4 images each with the other engines' `laptop-en-light`: 28), the tablet peek strips and the German tablet rows picture: check first whether `studio-slide-tab-tablet-en-*` (studio-inspector spec) and `studio-rows-tablet-de-light` (studio-rows spec) already show them; add only what is missing (up to 3); 0 retakes; `tv-safety`: none. Closes: its own task issue; #1455 if it merges after 12b and 12c (else comment).

**Files:** `se/inspector/fields/metric-filters.tsx`, `compare-measure.tsx`, the number format code (`measure-formats.tsx`, `web/lib/field-format.ts`), `rows-source.tsx`, `se/shared/use-rows-consent.ts`, `web/components/filters/filter-value-input.tsx`, the shared confirmation (`useConfirmation`'s opener), `review-fields.tsx`, the goal flyout, `ScrollRow`'s caller, the filter labels; a new `e2e/visual/studio-editors.visual.spec.ts` for the pictures; their tests.

**Interfaces:** the new spec's states, named `studio-editor-<family>-<variant>`, `studio-slide-tab-peek-<variant>`, `studio-rows-tablet-de-light`; taken with `pageVariants(["laptop-en-light", "laptop-en-dark"], body)` (default checks) on the inspector (`INSPECTOR`); a missing tablet picture with `pageVariants(["tablet-en-light", "tablet-en-dark"], body)` or `pageVariants(["tablet-de-light"], body)`.

#1455's lines of this part and the rest, by group, under 11a's rule:

| Group                          | Lines                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Data editors                   | a metric filter's dimension Undo leaving an empty row and moving the filter to the end; a new widget's rows re-sorted at first Save; "Save as measure" moving the focus; a gone metric hiding stored filters; the number formats' four items (the live check judging the draft, an inactive entry never cleared, removing an earlier equal value shifting the format, Undo hiding the earlier currency code); the rows version field never setting the personal-field asker; "At most 20." repeating its label; a problem's link focusing nothing while a pinned version's fields load or failed |
| Filters                        | Reset leaving an invalid range text                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Goals and reviews              | the shared confirmation without an opener in Safari and Firefox; "Try again" disappearing with the focus on it; "Hide this review"'s `hiding` across a source change; a goal created during a save (check first: not verified)                                                                                                                                                                                                                                                                                                                                                                   |
| From the #1474 re-review       | a refused Alt+Arrow moving the focus once; Remove value's leftover focus; a custom format's problem link dropping held Layout texts; the focus wait after a save never cancelled; the four test gaps (Make primary blockers' link with the rail collapsed, held filter Label banner, `focusAt`'s other half, Remove value on a stand-in); focus after Delete widget in WebKit and Firefox                                                                                                                                                                                                        |
| Stage 5 lines without an issue | `ScrollRow`'s bound test; the filter labels' exactly-once test and their cost on phones; the number format code's stale comments and guards; the goal flyout's and filter rows' list structure for screen readers; the pictures                                                                                                                                                                                                                                                                                                                                                                  |

- [ ] **Step 1: Check every line; tick the fixed ones.** For "a goal created during a save": reproduce first; outcome **reproduced**: fix with a test; **not reproduced**: a test that shows it cannot happen (ids stable across a save), named in the issue.
- [ ] **Step 2: Per group, failing tests, then the fix.** Browser-only lines (Safari and Firefox opener, WebKit and Firefox focus after Delete) get a journey run in those engines (`pnpm exec playwright test <journey> --project=…` as the repository's config allows) or a unit test of the mechanism with the engine's behaviour named.
- [ ] **Step 3: The pictures.** Name the seven editors (families with no Data-tab or Content-tab state in `e2e/visual/studio-*.visual.spec.ts`, listed in the pull request; if fewer or more than seven qualify, the pull request says so and takes those that qualify, within 28 images). `pnpm build && NETRICS_VISUAL_SUITE=studio pnpm visual:update studio-editors`; look at each.
- [ ] **Step 4: Proof and pull request** with 11a's table for these lines. Local check set; the Studio's suites.

---

### Task 12a: Studio: #1463, #1461, the gallery states page

Depends on: 7b. Lane: D. Allowance: 0; `tv-safety`: none, and the wall check before and after (the canvas box). Closes: part of its own task issue; #1463, #1461 (Controller).

**Files:** `dash/studio/load.ts` (`loadStudioLists`, lines 138 to 170), `dash/studio/error.test.tsx`; `se/stage/editor-canvas.tsx` (the inert wrapper); `web/app/gallery/studio-states/page.tsx`, `studio-error-state.tsx`; `e2e/studio-keyboard-journey.spec.ts` (a step).

**Interfaces:**

- Produces: every failed list read of `loadStudioLists` (`load.ts` 138 to 170) throws with its own digest `` `studio-list-<read name>-<random>` `` (not `STUDIO_UNREAD_DIGEST`), so `dashboardUnread` (`unread.ts:11`, read by `studio/error.tsx` to offer "Back to dashboards") stays true only for the membership and dashboard reads; a chrome wrapper `<div inert data-slot="canvas-picture">` around `.editor-canvas` alone, inside the canvas box, beside the overlay (the `.editor-canvas` element, its classes, inline styles and `tv.css` unchanged); `/gallery/studio-states` stays reachable, its error state links to real addresses built from `web/lib/` link helpers with the session's first workspace or a neutral page, never `/workspaces/undefined/…`.

- [ ] **Step 1: The wall check, before.**
- [ ] **Step 2: Failing tests.** `dash/studio/load.test.ts`: "each failed list read gets its own reference"; `dash/studio/error.test.tsx`: "a failed list read offers Back to the dashboard"; `editor-canvas.test.tsx` or `canvas.test.tsx`: "nothing inside the canvas takes a tab stop or a pointer event" and "`.editor-canvas` keeps its classes and inline style" (the exact `style` string as Task 9 of stage 5 pinned it); `studio-states` page test: "the error state's links have no undefined". A step in `studio-keyboard-journey`: "Tab from the stage head reaches the overlay with no stop inside the canvas". FAIL.
- [ ] **Step 3: Implement.**
- [ ] **Step 4: Proof and pull request.** The wall check, after (13 passed; the `studio-canvas-*` images go through the harness, which renders the same canvas box: the harness renders the wrapper too, or the pull request shows it does not need to); `studio-canvas-inherit` 4 passed; local check set.

---

### Task 12b: Studio: bar, rail, review mode, #1462

Depends on: 10, 12a. Lane: D. Allowance: 0 new; retakes of German `studio` images showing the rail's "Widget hinzufügen" (at most 45: `studio-conflict-laptop-de-*`, `studio-save-refused-laptop-de-*` and every other German state with the 88 px rail, found by `ls e2e/visual/__screenshots__/studio-*/ | grep -- "-de-"` and the run, listed); `tv-safety`: none. Closes: part of its own task issue; #1462 (Controller); #1455's lines of this part (comment).

**Files:** `se/bar/studio-bar.tsx`, `se/bar/studio-bar.test.tsx` (pins the old disabled-without-reason behaviour: changed, listed), `web/lib/studio-pending.ts`, `se/session/studio-banner.tsx`, `se/session/use-review-mode.ts`, `se/phone/review-mode.tsx`, `se/rail/use-slide-reorder.ts`, `se/session/use-studio-save.ts` (personal-field question), `se/stage/editor-canvas.tsx` (Cmd/Ctrl+S during a drag), `e2e/studio-image-journey.spec.ts` ("next tile" step), the tablet sheet chevron, the "Open dashboard page" link and the four `` `/workspaces/${id}/data` `` links (`git grep -n '/workspaces/\${' -- apps/web/src/components/studio-editor`), `web/messages/studio/de.ts` (line 98, and lines 101 and 102 if they carry the same label).

**Interfaces:**

- Produces: Play, Undo and Redo disabled with a `disabledReason`; Make primary and the banner's "Try again" disabled offline with Save's reasons; a check's answer applied before its pending count settles (`studio-pending.ts`); review mode `inert` while saving; a server refusal banner dismissible and not hiding the others; the rail drag measuring rows during the drag (scroll during a drag, auto-scroll at the edges); the state not "Saving…" while the personal-field question is open; Cmd/Ctrl+S during a canvas drag ends the drag first or says why the drop was refused (announced); review mode's switch reads its hold during render, the hold written in a layout effect; review mode's `MutationObserver` limited to the wait's subtree; the chevron with `aria-expanded`; links from the links modules. German `addWidget`: `"Widget hinzu­fügen"`.

- [ ] **Step 1: Check every line against the tree; tick the fixed ones.**
- [ ] **Step 2: Per line, a failing test, then the fix** (one commit per region: bar, banner and pending, review mode, rail, links). The `studio-image-journey` "next tile" step tests the next tile, not the last.
- [ ] **Step 3: #1462.** A unit test: "the German Add widget label has a soft hyphen after hinzu". Retake the German images showing the rail's label; look at each; list them.
- [ ] **Step 4: Proof and pull request** with 11a's table for these lines. The Studio's suites; local check set.

---

### Task 12c: Studio: Play on touch (#1456) and the region gaps

Depends on: 12b. Lane: D. Allowance: 0; `tv-safety`: none (Play's player is a surface: its markup does not change). Closes: its own task issue; #1456 (Controller); #1455 if 12c merges last of 11b, 12b, 12c (else comment).

**Files:** `se/play/play-mode.tsx`, `play-mode.test.tsx`; a new `e2e/studio-play-touch.spec.ts`; `ui/components/stage-frame.test.tsx` (server render and focus); the keyboard journeys' per-stop checks (`studio-keyboard-journey`); `e2e/studio-sheet-scroll.spec.ts`.

**Interfaces:** none new.

- [ ] **Step 1: Failing tests.** `play-mode.test.tsx`: "a swipe clears the swallowed-tap flag"; "a tap during the fade is not swallowed"; "Try again shows a reading state"; "after a tap on Android the controls hide again" (focus moved off the controls). `studio-play-touch.spec.ts` (touch emulation): the touch path and the More menu below 1,280 px. `stage-frame.test.tsx`: "renders on the server" (`renderToString`) and the focus cases. The keyboard journeys assert each stop's name. FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: The tablet sheet's scroll behind Choose image.** Find the cause (run `studio-sheet-scroll` repeatedly, read the trace). Outcome **found**: fix and test. **Not found**: the spec file that pins the scroll says why in a comment, and the line is recorded for Task 21.
- [ ] **Step 4: Proof and pull request.** Local check set; the Studio's suites.

---

### Task 13a: Shell: #1458, #1393, the demo failure sentence

Depends on: 1. Lane: E. Allowance: 0 new; retakes only of images that show the global error page or the project switcher's error (listed; expected none); `tv-safety`: none. Closes: part of its own task issue; #1458, #1393 (Controller).

**Files:** `ws/layout.tsx` (line 40), the project switcher and the pickers that call `projectScope(activeProjectId, [])`, `web/app/global-error.tsx`, `web/app/global-error.test.tsx`, the demo data's failure line (its component and `web/messages/` key), their tests.

**Interfaces:**

- Produces: `listProjects` failing in `ws/layout.tsx` gives `projects: null` (unknown), not an error page; `AppShell`'s `projects` accepts `null` and the switcher shows its load error with a retry (`Combobox`/`Select` `loadError`); no caller passes an unknown list as `[]` (a type `ProjectList = readonly Project[] | null` where a list can be unknown). `global-error.tsx`: heading, line and button text in English then German, each block with its own `lang`, the reference once; no catalog provider. The demo's failure sentence names whether trying again can help, by the server's answer kind (a temporary failure: "Try again"; a refusal: what to do instead; wording in the pull request).

- [ ] **Step 1: Failing tests.** "a failed projects read renders the shell and the switcher's load error with a retry"; "no picker treats an unknown project list as empty". `global-error.test.tsx`: "shows both languages, English first, each with its lang, the reference once", in both orders of the document's language. The demo: one case per answer kind. FAIL.
- [ ] **Step 2: Implement.**
- [ ] **Step 3: The forced first-load failure** of #1393 in a production build (`pnpm build`, the failure the issue describes) shows both languages; a screenshot in the pull request.
- [ ] **Step 4: Proof and pull request.** `pnpm e2e shell-navigation shell-menus projects-journey first-run-journey --project=en --project=de`; local check set.

---

### Task 13b: Shell: #1404, #1232, the leave-guard lines, stage 1's shell lines

Depends on: 13a. Lane: E. Allowance: 0 new; retakes of the shell's open-menu images if they change to show the page behind (listed); Outside its own suite: before pushing, run the `studio`, `build` and `admin` suites in Chromium (`NETRICS_VISUAL_SUITE=<suite> pnpm visual --project=chromium`) and list every image that moved; an image that moved only because of this component change is retaken within an extra allowance of up to 20 retakes (not new images), each listed with the change, `studio` images only after rebasing on lane C's last baseline merge (constraint 13); otherwise the change is reworked so it does not move. `tv-safety`: none. Closes: part of its own task issue; #1404, #1232 (Controller); #1220's leave-guard lines (comment, or close if last).

**Files:** `web/lib/leave-guard.ts` (split; 1,879 lines today), the Data connection forms among `git grep -ln "useLeaveGuard(" -- apps/web/src/components/data` (nine by the review; named in the pull request), the products page's guard, the layer stack and inert exception (`ui/lib/layer-stack.ts`, the announcers), `packages/ui/README.md` (the notice bar's limit if kept), `web/components/shell/command-palette.tsx` (`ShellPalette`), `web/components/shell/app-shell.test.tsx`, `e2e/shell-navigation.spec.ts` (lines 276 and 314), `web/components/shell/workspace-switcher.test.tsx`, `web/lib/i18n/test-render.tsx`, `command-palette.test.tsx` (the 20 and 50 ms sleeps), the shell's raw px sizes and the 11 px `eyebrow`.

**Interfaces:**

- Produces: `useLeaveGuard(dirty, message, { history: true })` on the nine Data forms and the products page; the guard asks before a jump through the history list (the Navigation API's `navigate` event with `navigationType === "traverse"` re-armed after a refusal); `leave-guard.ts` split into as many modules as keep each under 400 lines (registry, history arm, router variant, …; names in the pull request).

Items by group, under the three-state rule (fixed with a test; already fixed; a stated limit recorded):

| Group                               | Items                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| #1404                               | a refresh already in flight when a URL-state flyout opens; the notice bar while a layer is open (usable, or the limit written in the README); the inert exception limited to the announcers, with a unit case of a button in a live region; `scrollable-region-focusable` checked on the layer only; the two risks fixed or shown not to happen                                                                                                                |
| #1232 and #1220's leave-guard lines | history-list jumps ask (browser test of the router variant); `leave-guard.ts` split; the "mark it again" effect; the nine forms with `{ history: true }`; the products page's guard                                                                                                                                                                                                                                                                            |
| Stage 1's shell lines               | raw px sizes and the 11 px `eyebrow`; `ShellPalette`'s unit test; the palette reading the phone size once per render and rebuilding its commands every render; `app-shell.test.tsx`'s fixed attribute order; the flyout footer journey checking height only; open-menu baselines showing the popover alone; scroll restoration without the Navigation API (limit, recorded); the two 300 ms waits and the 20 and 50 ms sleeps replaced by waits on a condition |

- [ ] **Step 1: Check each item; mark the fixed ones.**
- [ ] **Step 2: Per group, failing tests, then the fix.** For #1232: a journey "Back through the history list from a dirty form asks; Cancel stays; OK leaves" in Chromium (the Navigation API) and the router variant.
- [ ] **Step 3: Proof and pull request** with the three-column table. `pnpm e2e shell-navigation shell-layers shell-layers-trap back-guard-shallow connection-tabs-journey developer-products-journey --project=en --project=de`; local check set.

---

### Task 13c: Entry and Admin: #1405's items

Depends on: 13b. Lane: E. Allowance: up to 6 new `admin` images (the confirm flow in German with a long address on a phone: the confirm page, confirmed, failed, light and dark); retakes of the `admin` states whose header line or pending buttons change (listed); `tv-safety`: none. Closes: its own task issue; #1405's entry and Admin items (comment; #1405 closes with Task 15).

**Files:** the entry pages under `web/app/(entry)/` (`reset-password`, `invite`, `confirm-email`; on `web/components/entry/entry-shell.tsx`), the shared entry form lifecycle, the session-ended handling, the signed-out decision (today a path list), the entry muted line (three copies), the six refused-action handlers (Settings' 403 and 404 included), the Admin header lines (count, role; Projects' role line), `e2e/visual/admin*.visual.spec.ts`, their tests and catalogs.

**Interfaces:**

- Produces: `EntryMuted` (an entry part for the muted line, in the app's entry components, built on package tokens); `refusedAction(error: unknown, t: T): string | null` (one helper for the six handlers, in `web/lib/`); one header line pattern (count, role) used by Team, Projects, Settings.

| Group | Items                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Entry | states for a person signed in as another account (reset page; an invitation that closes after sign-up); the confirm landing on the shared entry form lifecycle; three pending buttons with labels; one way for a session that ends mid-form; signed-out pages decided by the session, not a path list; German confirm-flow screenshots with a long address on a phone; one entry part for the muted line |
| Admin | one helper for a refused action; one header line pattern (count, role), Projects with its role line. The single wide "Active" tile on Projects stays (owner's taste; "Open for the owner")                                                                                                                                                                                                               |

- [ ] **Step 1: Check each item; mark the fixed ones.**
- [ ] **Step 2: Per group, failing tests, then the fix.**
- [ ] **Step 3: Pictures.** `pnpm build && pnpm visual admin -g "confirm" --update-snapshots=missing` (only the new states; a bare `--update-snapshots` can rewrite existing images); look at each; retakes listed.
- [ ] **Step 4: Proof and pull request** with the three-column table. `pnpm e2e:mail`; `pnpm e2e sign-in-journey password-reset-journey invitation-journey settings-journey team-journey projects-journey --project=en --project=de`; local check set.

---

### Task 14a: Data: #1372 and #1182

Depends on: 13c and 17b (for #1182's display; the #1372 commit may merge first as its own pull request). Lane: E. Allowance: 0 new; retakes of the preparation editor's states in `data.visual.spec.ts` that show the cast step (listed); `tv-safety`: none. Closes: part of its own task issue; #1372, #1182 (Controller).

**Files:** `web/components/data/use-list-return.ts`, `web/components/data/model/use-item-flyout.tsx`, `eslint.layering.test.ts` (the `known` list of "no page reads DataTable's markup" becomes empty: lines 474 and 475 go), the preparation editor's preview (the cast step's panel; `git grep -ln "rejectedRows\|castStep" -- apps/web/src/components/data`), catalogs.

**Interfaces:**

- Consumes: `DataTableHandle` (`rowKeys`, `rowControl`), `useRowFocusAfterRemoval`; Task 17b's `preparationPreviewResponseSchema.outputs[<step id>].rejectedRows?: number` and `.rejectedExamples?: string[]` when Step 2's outcome needs them.
- Produces: the cast step shows "<n> rows could not be read" (wording in the pull request) and a disclosure with up to 5 example texts.

- [ ] **Step 1: #1372.** Failing: "no page reads DataTable's markup" with `known` emptied. Move both helpers to the table's API. PASS; `pnpm e2e data-journey data-workspace-journey model-editor-journey --project=en --project=de`.
- [ ] **Step 2: Read 17b's outcome on #1182** (its pull request and its comment on the issue) and show the count from the field it names: the per-step `outputs[<step id>].rejectedRows` and `rejectedExamples` when 17b added them, or the top-level `rejectedRows` at the one cast step 17b's mapping names.
- [ ] **Step 3: #1182's display.** Failing: "the cast step that rejected rows shows the count and the examples" (the examples only when 17b added them); "a step that rejected none shows nothing". Implement; PASS.
- [ ] **Step 4: Proof and pull request.** Local check set; the data area's visual states retaken only where the cast step shows; listed.

---

### Task 14b: Build pages: Themes, Goals, tables, thumbnails (#1220)

Depends on: 14a. Lane: E. Allowance: 0 new; retakes of the `build` states it changes (listed), and of the gallery's `tables` and `media-cards` where `DataTable`'s phone header or `SlideThumbnail` change (listed); Outside its own suite: before pushing, run the `studio`, `build` and `admin` suites in Chromium (`NETRICS_VISUAL_SUITE=<suite> pnpm visual --project=chromium`) and list every image that moved; an image that moved only because of this component change is retaken within an extra allowance of up to 20 retakes (not new images), each listed with the change, `studio` images only after rebasing on lane C's last baseline merge (constraint 13); otherwise the change is reworked so it does not move. `tv-safety`: none (`SlideThumbnail` is the package's, not a surface: confirm with `git grep -n "slide-thumbnail" eslint.config.mjs` printing nothing). Closes: part of its own task issue; #1220's items of these groups (comment, or close if last).

**Files:** `ws/settings/themes/…`, `ws/goals/…`, `ui/components/data-table.tsx` (the empty "Status" header on phones), the screen flyout, `ui/components/slide-thumbnail.tsx` and the Overview and Dashboards cards; their tests.

| Group                | Items (the issue lists each)                                                                                                                                                                                                  |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Themes list          | pending focus after delete; the notice tested on a mock; the discard question's Escape; empty wide slots; Back after deleting a dirty theme; the phone's below-AA warning scrolling away; "still in use" dashboards not links |
| Goals                | the metric and filter pickers' retry; the deleted id kept in the URL; `?goal=new` Back reopening an empty flyout; the `dimensions` message                                                                                    |
| Tables and screens   | `DataTable`'s empty "Status" header on phones; the screen flyout's items (tests, fixed state on load, long names)                                                                                                             |
| Thumbnails and cards | `SlideThumbnail`'s empty slide as a black block; archived cards that look live; the "1 slide" pill; the Overview's black thumbnails                                                                                           |

- [ ] **Step 1: Check each item; mark the fixed ones.**
- [ ] **Step 2: Per group, failing tests, then the fix.**
- [ ] **Step 3: Pictures.** `NETRICS_VISUAL_SUITE=build pnpm visual:update -g "<states>"`; look at each; list.
- [ ] **Step 4: Proof and pull request** with the three-column table. `pnpm e2e themes-journey goals-journey screen-flyout-journey overview-journey dashboards-list-journey --project=en --project=de`; local check set.

---

### Task 14c: Build pages: wizards, portfolios, products, templates, adoption (#1220)

Depends on: 14b. Lane: E. Allowance: 0 new; retakes of the `build` states it changes (listed); `tv-safety`: none. Closes: its own task issue; #1220 if last of 6b, 6c, 13b, 14b, 14c (else comment).

**Files:** the template install wizards, App Portfolio, developer products (`ws/dashboards/developer/products/[requestId]/…`), Templates index, the update flow, `web/lib/build-links.ts`, the stage 3 adoption targets, the record (the three stale mentions of #1327); their tests.

| Group                     | Items                                                                                                                                                                                                        |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Install wizards           | 409 banner without a new-setup action; the restored Done name; press-gate edges; layouts of "Install another"; lost Forward; Done URL pushed after leaving                                                   |
| App Portfolio             | two Banners for one frame; `phoneLabel` silently ignored; the reload line not announced; save in flight on Leave; loops (stage 3 M6); the long pricing label (wording: builder's best, listed for the owner) |
| Developer products        | count against Banner nouns; unused `developerProductRenameHref` and a duplicate import; missing assertions; column headers wrapping to three lines                                                           |
| Templates                 | cards on wide windows; up to four Banners                                                                                                                                                                    |
| Updates and 409           | "Use latest inputs" and Restore on 409; "No draft is published yet." after a manual publish; the update flow's wording (one wording per kind: builder's best, listed for the owner)                          |
| Adoption (stage 3 review) | `useUntilLeft`; one `useFocusAfterRemoval`; `TextLink`; `roleReason`; `useSaveConflict`; `codeIs`; hrefs in `build-links.ts`; `isPlainClick`                                                                 |
| Record and live pass      | the record's three stale mentions of #1327; the live pass's layout items                                                                                                                                     |

- [ ] **Step 1: Check each item; mark the fixed ones.**
- [ ] **Step 2: Per group, failing tests, then the fix.** The browser retry on the products page (#1321) stays until Task 17b removes it.
- [ ] **Step 3: Pictures** as 14b.
- [ ] **Step 4: Proof and pull request** with the three-column table and the copy choices listed for the owner. `pnpm e2e templates-journey store-quick-setup-journey developer-portfolio-journey developer-products-journey store-update-journey --project=en --project=de`; local check set.

---

### Task 15: Server: logs and retention

Depends on: 1 (closes #1405 only after 4, 6a and 13c have merged). Lane: F. Allowance: 0; `tv-safety`: none. Closes: its own task issue; #1341, #1367; #1405 (the last of its parts; closing comment names Tasks 4, 6a, 13c and 15).

**Files:**

- Modify: `apps/server/src/log-serializers.ts`, `log-serializers.test.ts`, `apps/server/src/app.ts` (the request serializer wired as `err` is), `apps/server/src/mail/mailer.ts` (lines 90 and 125), a mailer log test, `packages/database/src/security-retention.ts` (`SecurityPruneResult.emailSendsDeleted`), `apps/server/src/scheduler.ts` (logs the count), `apps/server/src/routes/session.ts` (`POST /v1/email-confirmation`'s limit), `apps/server/src/auth/email-budget.ts` (the limit's numbers), `packages/contracts/openapi.json` (the 429 answer, regenerated)
- Create: `packages/database/drizzle/0115_<name>.sql` (or the next free number at merge) with its snapshot and journal entry; `packages/database/src/email-sends-retention-migration.test.ts`

**Interfaces:**

- Produces: `logSerializers = { err: errorSerializer, req: requestSerializer }` with `requestSerializer(req): { method: string; url: string; … }` writing the path and the query's parameter names, every value replaced (`?token=…&next=…` becomes `?token=[redacted]&next=[redacted]`); neither mailer log line names the recipient (`{ kind }` only). `prune_security_records(timestamptz, interval, interval, integer)` returns one more column, `email_sends_deleted`, deleting `email_confirmation_sends` rows older than the expired-records interval (24 hours, as `EMAIL_SENDS_KEPT_MS`); dropped and created ("Resolved while planning"), its `REVOKE`/`GRANT` repeated. `POST /v1/email-confirmation` limited per client address (`request.clientIp`, trusted proxies included) by a per-process token bucket as `routes/device-rate-limit.ts` does (or a counter beside `email_confirmation_sends`; the pull request says which and why), answering 429 `{ error: "rate_limited" }` with no address named (the route's one-answer rule); numbers the builder's, stated in the pull request.

- [ ] **Step 1: Failing tests.** `log-serializers.test.ts`: "a request with a token in its query logs no value" (the logged line holds no substring of the token). Mailer: "SMTP not configured logs no recipient"; "a delivery failure logs no recipient" (capture the logger). `security-retention.test.ts`: "deletes email sends older than 24 hours and counts them; keeps younger ones". `email-sends-retention-migration.test.ts`: the migration applied on a database at 0114 with send rows of both ages; then the prune; then re-applied. `email-confirmation.test.ts` (server): "the token route answers 429 past its per-address limit"; "below the limit it answers as before" (Review Focus 4). FAIL.
- [ ] **Step 2: Implement.** `pnpm db:generate` for the snapshot; hand-edit the SQL for the drop and create.
- [ ] **Step 3: Contract.** `pnpm openapi` then `pnpm openapi:check` PASS; the diff only adds the 429.
- [ ] **Step 4: Proof and pull request.** `pnpm test apps/server packages/database`; the `migrations` job green on the pull request; the body says what the previous web app sees (a 429 shown as the general error on the confirm page). Local check set.

---

### Task 16: Server: idempotency keys (#1363, #1370) and one demo (#1397)

Depends on: 15. Lane: F. Allowance: 0; `tv-safety`: none. Closes: its own task issue; #1363, #1370, #1397 (Controller).

**Files:**

- Create: `packages/database/drizzle/01NN_idempotency_keys.sql` (next free number) with snapshot and journal; `packages/database/src/idempotency-keys.ts`, `idempotency-keys.test.ts`, `idempotency-keys-migration.test.ts`
- Modify: `packages/database/src/schema.ts` (the table), `packages/database/src/index.ts` (exports), `packages/database/src/context.ts` (only if Step 1's outcome needs `bootstrapWorkspace` to take the key), `apps/server/src/routes/workspaces.ts` (`POST /v1/workspaces`, `POST /v1/workspaces/:workspaceId/projects`, `POST /v1/workspaces/:workspaceId/demo`), `apps/server/src/scheduler.ts` (the prune), `packages/contracts/src/` (the header and the error code), `packages/contracts/openapi.json`, `web/lib/api.ts` (the header), `web/components/workspace/use-new-workspace.ts`, `web/components/shell/new-workspace-flyout.tsx`, `ws/settings/projects/project-flyout.tsx`, their tests

**Interfaces:**

- Produces:
  <!-- prettier-ignore -->
  ```ts
  // table idempotency_keys
  //   key uuid not null; route text not null ('workspaces.create' | 'projects.create'); fingerprint text not null (sha256 of the canonical body);
  //   resource_id uuid not null; user_id uuid not null; workspace_id uuid null; created_at timestamptz not null default now();
  //   unique (user_id, route, key); RLS: workspace_id set → visible under app.workspace_id as workspace rows;
  //   workspace_id null → visible under app.user_id as the user-scoped policies read it
  // packages/database/src/idempotency-keys.ts
  export type IdempotentRoute = "workspaces.create" | "projects.create";
  export async function claimIdempotencyKey(tx: Transaction, input: { key: string; route: IdempotentRoute; fingerprint: string;
    userId: string; workspaceId: string | null }): Promise<{ kind: "new" } | { kind: "repeat"; resourceId: string } | { kind: "reused" }>;
  export async function recordIdempotencyKey(tx: Transaction, input: { …same; resourceId: string }): Promise<void>;
  export function requestFingerprint(body: unknown): string;   // canonical JSON (sorted keys), sha256 hex
  // prune: rows older than 24 hours, by a migration-defined SECURITY DEFINER function called by the scheduler
  //   (prune_security_records extended with idempotency_keys_deleted, or a new prune_idempotency_keys; Step 1 picks)
  ```

  Header `Idempotency-Key` (a UUID; optional: absent means today's behaviour). A repeat with the same key and fingerprint answers the first result (same status, the resource read again); another fingerprint answers 422 `idempotency_key_reused`; two concurrent requests with one key make one resource (the second waits on the unique index, then answers the first result). The web forms send one key per form instance (`crypto.randomUUID()` when the form mounts) and drop the client re-read of #1360. `POST …/demo` answers with the existing demo when there is one, inside one transaction with a per-workspace lock (`pg_advisory_xact_lock` on the workspace id, or a row lock on the workspace; the pull request says which).

- [ ] **Step 1: The checks the spec could not settle.** (a) **What the first workspace create keys on, and how its key row joins the transaction**: read `createWorkspaceWithOwner` (`packages/database/src/workspaces.ts:60`) and `create_workspace()` (through `createWorkspaceInTransaction`, `packages/database/src/context.ts:231`), which runs in the route's transaction; write the key row in that same transaction (check which `app.user_id` / `app.workspace_id` settings it leaves set for the RLS insert). Outcome **the settings allow the insert under the user-scoped policy**: claim and record the key around the call. Outcome **they do not**: set `app.user_id` for the insert within the transaction, or (if the function resets it) the migration replaces `create_workspace()` with a version taking the key and fingerprint and writing the key row inside it (same grants). `bootstrap_workspace` (the installation's first owner) is not this route. (b) **The policies**: read the neighbouring tables' policies in `schema.ts` and the migrations (workspace-scoped and user-scoped); write the table's two policies the same way, and a test per policy under `netrics_app` ("a user sees only its own workspace-less keys"; "a workspace's keys are visible only under its workspace"). (c) **The prune**: extend `prune_security_records` (the drop-and-create of Task 15 again) or add `prune_idempotency_keys`; pick the one with the smaller migration and say why.
- [ ] **Step 2: Failing tests.** Server, per route: "a repeat with the same key answers the first result"; "another body with the key answers 422 idempotency_key_reused"; "two concurrent requests with one key make one resource"; "a create without Idempotency-Key behaves as today" (Review Focus 4); "keys older than 24 hours are pruned". Demo: "two concurrent demo requests make one demo; the second answers with it". Web: "the form sends one key per instance and the same key on a retry"; "a new form instance sends a new key". Migration test on data in the previous shape, re-applied. FAIL.
- [ ] **Step 3: Implement**; `pnpm openapi`; `pnpm openapi:check`.
- [ ] **Step 4: Proof and pull request.** `pnpm test apps/server packages/database apps/web`; `pnpm e2e first-run-journey projects-journey --project=en --project=de`; the `migrations` job; the body says what the previous web app sees (no header: today's behaviour). Local check set.

---

### Task 17a: Server: manual-table keys (#1170), a definition's connections (#1161), template installs (#1306)

Depends on: 16. Lane: F. Allowance: 0; `tv-safety`: none. Closes: part of its own task issue; #1170, #1161, #1306 (Controller).

**Files:** `apps/server/src/routes/data.ts` (the manual table routes, `/workspaces/:workspaceId/data/manual…`), the manual-table use case, `packages/contracts/src/data-processing.ts` or the manual-table contract (the two codes), `apps/server/src/routes/custom-api.ts` (a definition's connections under `BASE` = `/workspaces/:workspaceId/custom-api/definitions`), `apps/server/src/dashboards/store-template-updates.ts` (`updateView`), `apps/server/src/routes/template-updates.ts` (`${path}/installs`), `packages/contracts/openapi.json`, the web's manual-table editor and the definition's Connections tab, catalogs; tests.

**Interfaces:**

- Produces: manual tables refuse an empty or blank key value with 400 `data_key_invalid` and a duplicate key with 409 `data_key_not_unique`, the body naming the key and its value (`{ error, fieldId, value }` within `dataErrorResponseSchema`, adding an optional `value?: string`); `GET /v1/workspaces/:workspaceId/custom-api/definitions/:id/connections` returns `{ connections: Connection[] }` in the connections list's shape with each connection's state, and the definition's tab reads it; the installs list parses each row with `safeParse` and reports an unreadable row as one entry `{ requestId, unreadable: true }` (an optional field), the rest shown.

- [ ] **Step 1: Failing tests.** Contract tests (offline) for both codes; server: "a blank key is refused with data_key_invalid"; "a duplicate key names the key and value"; "a definition's connections come with their state, and only its own"; "one unreadable update row leaves the other installs readable". Web: "both errors show in the reader's language"; "the previous web app's manual-table save shows the general error for the new codes" (the old client code path against the new answer; Review Focus 4); "the tab reads the definition's endpoint". FAIL.
- [ ] **Step 2: Implement**; `pnpm openapi`; `pnpm openapi:check`.
- [ ] **Step 3: Proof and pull request.** `pnpm test apps/server packages/contracts apps/web`; `pnpm e2e custom-api-journey templates-journey data-journey --project=en --project=de`; local check set.

---

### Task 17b: Server: #1322, #1054, #1146, #1182's field

Depends on: 17a. Lane: F. Allowance: 0; `tv-safety`: none, and the wall check before and after (#1054 changes a renderer's data order). Closes: its own task issue; #1322, #1054, #1146; #1282 when Step 1 shows #1322 is its cause (Controller).

**Files:** the template update apply path (`apps/server/src/dashboards/store-template-updates.ts` and its route), the products page's browser retry (`ws/dashboards/developer/products/[requestId]/products-table.tsx`), `apps/server/src/dashboards/data.ts` (`readSourceConnections`, line 371), the model delete use case (route `DELETE /workspaces/:workspaceId/data/models/:id`), `packages/contracts/src/data-processing.ts` (`preparationPreviewResponseSchema`), the preview computation in `apps/server/src/data/`, `packages/contracts/openapi.json`; tests; a server load test for #1146.

**Interfaces:**

- Produces: `readSourceConnections` ordered by a stable key (the builder names it, e.g. connection name then id), so widget source notices come in a fixed order. Model delete takes no table-wide lock (the pull request starts with a design note: what is locked, for how long, what a concurrent sync sees). `preparationPreviewResponseSchema.outputs[<step id>]` gains `rejectedRows?: number` and `rejectedExamples?: string[]` (up to 5 raw texts), optional and additive, when Step 4's check says several cast steps can reject rows (the outputs' own entries, not the top-level `rejectedRows`, which stays).

- [ ] **Step 1: #1322's cause.** Reproduce the 409 `version_conflict` on a template update's apply (the `slide-scope-journey` setup's 409 is the same family); find the cause; failing test; fix; then remove the products page's browser retry (#1321) and its test. Outcome **#1282's remaining cause is this one** (the journey's stale status text came from the 409): close #1282 with this pull request. **Not**: #1282 stays for Task 19a, said in the issue.
- [ ] **Step 2: #1054.** The wall check, before. Failing: "source connections come in a fixed order whatever the insert order". Implement the `ORDER BY`. The wall check, after: 13 passed (the boards' notices are in their order today or the pictures show no notices; a difference stops the task and is reported, never re-baselined).
- [ ] **Step 3: #1146.** The design note first. A server load test: "deleting a model while syncs run answers without try again" (concurrent syncs and a delete; failing today). Implement; PASS three times in a row.
- [ ] **Step 4: #1182's field: the check the spec could not settle.** Read how `apps/server/src/data/service.ts` computes `rejectedRows`. Outcome **only one cast step can produce it, or it is already per step**: no contract change; write the mapping (which step the count belongs to) in the pull request and on #1182, for Task 14a. Outcome **several cast steps can reject rows**: add the per-step fields; contract test: "the preview without the per-step fields still parses" (Review Focus 4) and "a cast step that rejected rows reports its count and up to 5 examples". Implement; `pnpm openapi`; `pnpm openapi:check`.
- [ ] **Step 5: Proof and pull request.** `pnpm test apps/server packages/contracts packages/database`; `pnpm e2e developer-products-journey slide-scope-journey store-update-journey --project=en --project=de`; local check set.

---

### Task 18a: CI: build once (#1263)

Depends on: 1. Lane: G. Allowance: 0; `tv-safety`: none. Closes: part of its own task issue; #1263 (Controller).

**Files:** `.github/workflows/ci.yml`.

**Interfaces:**

- Produces: a job `build` (on `ubuntu-26.04`, with the integration-branch condition the other pull-request jobs carry, `github.ref != 'refs/heads/redesign/web-ui'`) that builds once and uploads the output as an artifact the `e2e-shard`, `e2e-mail` and `visual-engine` jobs download instead of building; the Playwright browser cache keyed by the installed Playwright version; every action pinned by SHA. Required check names unchanged: `check`, `docker (amd64)`, `docker (arm64)`, `e2e`, `migrations`, `selfhost`, `visual`, `web-build-env`, `netrics-tv`.

- [ ] **Step 1: Measure before.** The last three green full runs' durations per job (from `gh run list` and `gh run view`); in the pull request.
- [ ] **Step 2: Implement.** The artifact holds what `pnpm build` produces for the journeys and visual servers (the paths the e2e and visual configs start from); its name per commit.
- [ ] **Step 3: Proof.** The pull request's full run green; every required check name present (`gh pr checks`); durations after, per job, in the pull request; a job that built before shows no build step now.

---

### Task 18b: CI: the self-host walk (#1373), the path-filter guard (#1383), the dev journeys (#1260), the push guard

Depends on: 18a. Lane: G. Allowance: 0; `tv-safety`: none. Closes: its own task issue; #1373, #1383 (Controller); #1260 only when its count is met before Task 21 (else carried: no closing keyword anywhere, Global Constraints).

**Files:** `.github/workflows/ci.yml` (`selfhost`, `netrics-tv-changes`'s decision comment, the dev-journeys steps of `check`), a script for the self-host walk under `scripts/` with its test, the dev-journeys script (`pnpm web:dev-journeys`' script) with its test, `ci-workflow.test.ts` (repository root).

**Interfaces:**

- Produces: `selfhost` walks first setup through the web page headlessly (Playwright against the installed stack; the setup token read from the install's output into a masked variable, never printed: `::add-mask::` first). A check in `check` (a test in `ci-workflow.test.ts`) that fails when a file the Swift tests read is outside `netrics-tv-changes`'s path filter, with a self-test (a fake read path outside the filter fails it); the decision job's comment says so. `ci-workflow.test.ts` "no job reads a pull request's base without a push path" (a job whose steps read `github.base_ref`, `github.event.pull_request.*` or diff against a base handles `github.event_name == 'push'`; Review Focus 3), with a self-test. The dev-journeys script: the warm-up checks the session cookie and does not give up silently at 60 s; the `::warning` title is not cut at the comma; its own deadline of about 5 minutes, writing its result line and annotation when it stops; a signal before the first server starts is handled.

- [ ] **Step 1: Failing tests** for the two `ci-workflow.test.ts` guards and the dev-journeys script's four behaviours (unit tests of the script's functions). FAIL.
- [ ] **Step 2: Implement** the walk, the guards, the script fixes.
- [ ] **Step 3: Proof.** The pull request's full run green; the `selfhost` log shows the walk and no token (search the log for the token's first characters: none).
- [ ] **Step 4: Controller: #1260's count.** From this merge on, the controller counts the step's consecutive clean runs on stage 6's own pull requests into `redesign/web-ui` (the issue's criterion, unchanged), in the issue. **Met (20) before Task 21**: a follow-up commit in Task 21 makes the step blocking (`continue-on-error` and the outcome-based upload go) and #1260 closes. **Not met**: the step goes to `main` non-blocking; Task 21 restates the criterion on the issue (20 consecutive clean runs on pull requests against `main`) and moves it to the next milestone (owner line "–", spec).

---

### Task 19a: Unstable journeys, by cause

Depends on: 18b; its #1282 and `slide-scope-journey` rows also on 17b (the other rows may go first as their own commit; the pull request waits for 17b). Lane: G. Allowance: 0; `tv-safety`: none. Closes: part of its own task issue; #1290, #1323, #1324, #1282 (if Task 17b did not close it) (Controller); #1392's journey rows (comment).

**Files:** the journeys and the helpers each cause sits in; new issues filed for the flakes without one when picked up.

**Rule for every item:** the root cause found; a fix; a test that shows the fix (for a race: the race forced, e.g. the answer held with `page.route` until the step that raced has run); the forced reproduction fails before the fix and passes after. No retry, no wider timeout without a cause, no skip.

| Item                                                     | Where                                                                                                                                                                                                                                                                                                             |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The first run's pairing step (#1392 row 6, 11 sightings) | `e2e/first-run-journey.spec.ts`: wait on the pairing's own answer, not the Screens list                                                                                                                                                                                                                           |
| #1392's journey rows                                     | `data-workspace-journey` line 221; `step-error-journey`; `shell-page-header`'s overflow link; `vercel-projects-journey`; `connection-tabs-journey` line 200; `shell-layers.spec.ts` line 510                                                                                                                      |
| #1290                                                    | `data-workspace-journey` Back before the form is clean                                                                                                                                                                                                                                                            |
| #1323, #1324                                             | `show-on-screens-journey` dialog open after Save; `auto-preview-journey` column combobox                                                                                                                                                                                                                          |
| #1282 (if open)                                          | `developer-products-journey` stale status text                                                                                                                                                                                                                                                                    |
| Without an issue (file one each)                         | `custom-api-journey`'s file chooser timeout; `measure-fit-journey` pressing Home before the popup is ready (cause known); `slide-scope-journey`'s store install 409 (with #1322: closed by 17b, or its own cause); the first-run viewer journey making its viewer by demotion instead of an invitation (fidelity) |

- [ ] **Step 1: Per item, the forced reproduction** (failing), the fix, the reproduction passing; one commit per item.
- [ ] **Step 2: Proof and pull request.** Each touched journey 10 times in a row in both projects (`for i in $(seq 10); do pnpm e2e <file> --project=en --project=de || break; done`), all green; the table filled in:

| Item | Cause | Fix | Forced reproduction (test name) |
| ---- | ----- | --- | ------------------------------- |

---

### Task 19b: Unstable visual tests, by cause

Depends on: 19a. Lane: G. Allowance: 0 new; retakes only of an image whose committed baseline is itself the product of the instability (each named, with the cause, and looked at); `tv-safety`: none (`tv-mode-empty`'s 3 px is investigated, never retaken). Closes: part of its own task issue; #1424, #1312, #1313 (Controller); #1392's visual rows (comment).

**Files:** `e2e/visual/surface-clock.ts` (`stopClock`, lines 74 and 75), `e2e/support/clock.ts` (`pauseClockSoon`), `e2e/visual/admin.visual.spec.ts`, `e2e/visual/build.visual.spec.ts`, `e2e/visual/shell.visual.spec.ts`, `e2e/visual/gallery.visual.spec.ts`, `e2e/visual/exact-compare.ts` only if the shell's exact compare comes back (#1312).

| Item                                                                                    | Where                                                                            |
| --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| #1424's rest                                                                            | `stopClock` computes its target before the call: use `pauseClockSoon`'s pattern  |
| `settings-delete-question-*` (#1392 row 7; Chromium, WebKit; about 1 % across 2,000 px) | `admin.visual.spec.ts`                                                           |
| `dashboards-menu-phone-en-dark` (11 px)                                                 | `build.visual.spec.ts`                                                           |
| #1312                                                                                   | the phone top bar strip re-rendered after a layer closes; the exact compare back |
| #1313                                                                                   | shell popover snapshots depending on the page behind                             |
| The WebKit gallery screenshot timeout; the Firefox gallery crash (#1392)                | `gallery.visual.spec.ts`                                                         |
| `tv-mode-empty`'s 3 px under load (no issue: file one)                                  | cause only; the baseline stays                                                   |

- [ ] **Step 1: Per item, the forced reproduction, the fix, the reproduction passing.**
- [ ] **Step 2: Proof and pull request.** Each touched spec three times in a row in its engines; the wall check (13 passed) since `surface-clock.ts` is the wall's clock; the table as 19a.

---

### Task 19c: Unstable unit, server and CI steps, by cause

Depends on: 19b. Lane: G. Allowance: 0; `tv-safety`: none. Closes: its own task issue; #1392, #880, #1087, #1114 (Controller).

**Files:** `apps/server/src/connections.test.ts`, `apps/server/src/workspace-delete-fence.test.ts` (#880), the kiosk client test (`git grep -ln "kiosk-client" -- apps/web/src`), the wall-clock suites (#1114, found by `git grep -ln "new Date()\|Date.now()" -- '*.test.ts'` among the issue's list), the 16 server and database files under load (#1392), `apps/server/src/field-formats.test.ts`, `.github/workflows/ci.yml` (`selfhost`'s Caddy port).

| Item                                                                          | Where                                         |
| ----------------------------------------------------------------------------- | --------------------------------------------- |
| `connections.test.ts` "leaves out values of 0"                                | ordering dependence between cases (suspected) |
| #880                                                                          | an unhandled serialization rejection          |
| #1087                                                                         | the kiosk client test under parallel load     |
| #1114                                                                         | suites depending on the wall clock            |
| #1392's 16 server and database files under load; `field-formats`' 5 s timeout | `apps/server`, `packages/database`            |
| The `selfhost` job's Caddy port bind (no issue: file one)                     | `ci.yml`                                      |

- [ ] **Step 1: Per item, the forced reproduction** (for load: the suite run with the parallelism that showed it, e.g. `pnpm test --pool=threads --poolOptions.threads.maxThreads=<n>`; for the clock: a fake date at a boundary), the fix, passing.
- [ ] **Step 2: Proof and pull request.** `pnpm test` three times in a row; the table as 19a; the stage's flake ledger so far (failures seen on stage 6's pull requests, from the controller's notes) attached for Task 21.

---

### Task 20: Owner findings

Depends on: 2 to 19 (all parts). Lane: alone. Allowance: by finding, each image named in the pull request; `tv-safety`: none. Closes: its own task issue; #1273; every `owner-review` issue not marked "after the merge".

**Files:** by finding.

**Interfaces:** the intake (spec, section 10), as it runs through the whole stage:

- **Owner only:** the hands-on review (a real iPad: select, move, resize, the sheet, the rail; a real iPhone: the slide sheet with the keyboard, #1273, entry forms, the invite and screen flyouts; Play full screen in Safari and Firefox; a file dragged onto Choose image; VoiceOver once through the canvas; a trackpad drag at 1,920 px; the look in both themes and languages at the four widths). Each finding is an issue in milestone 18 with the label `owner-review`, titled by what the owner saw.
- **Controller,** within the day of a finding: a comment naming the task that takes it: the open task of its area if that task has not merged; otherwise Task 20. A finding that needs an owner decision is asked as a question with the recommended answer first.
- **Cut-off.** Task 21 starts when no `owner-review` issue is open, or the owner has marked the open ones "after the merge" (they move to the next milestone; no closing keyword anywhere). A finding filed during the close-out goes to Task 20 again or is marked "after the merge" by the owner.

- [ ] **Step 1: The open findings.** `gh issue list --label owner-review --state open --milestone "18 Web UI redesign"`; group by area; one pull request per area.
- [ ] **Step 2: Per finding,** a failing test where the finding is a fault, then the fix; a look the owner asked for is built with the builder's best default and listed.
- [ ] **Step 3: #1273.** Outcome **the iPhone check shows the keyboard covering the sheet's Done or a flyout's field**: the sheet sizes itself from `visualViewport` (a unit test with a mocked `visualViewport` resize; a journey with a reduced visual viewport). **Not covered**: closed with the owner's check named. Either way, the three texts about the Flyout's opening focus on touch (the issue's comment names them) are made to agree.
- [ ] **Step 4: If nothing came in:** the pull request holds only the record's line "Owner findings, stage 6: none open at the cut-off (<date>); #1273: <outcome>" and closes the task issue and #1273.

---

### Task 21: Close-out

Depends on: 20. Lane: alone. Allowance: 0; `tv-safety`: none. Closes: its own task issue; the stage's remaining task issues (Controller).

**Files:** `docs/milestones/18-web-ui-redesign.md` ("Stage 6 close-out"), `CLAUDE.md` ("Web UI", "Visual checks"), `packages/ui/README.md`, `docs/milestones/README.md` (status line), `docs/release.md` (the branch protection paragraph), `.github/workflows/ci.yml` (touched so `netrics-tv` runs on the pull request, or the job dispatched; and the dev-journeys step if #1260 was met).

- [ ] **Step 1: Full checks, locally.** Local check set; the guard tests by name; `pnpm web:build-check`; `pnpm openapi:check`; `pnpm e2e` (both projects); `pnpm e2e:mail`; `grep -rn "test.fixme" e2e` prints nothing.
- [ ] **Step 2: The wall.** The wall check: 13 passed; `cat e2e/visual/exact-pending.ts` shows the empty list; `git diff --name-status 5adbb7e3 -- e2e/visual/__screenshots__/tv-safety.visual.spec` shows exactly `A …/tv-mode-loading-chromium.png` and `A …/tv-mode-error-chromium.png` and no `M` line. New baselines over the stage: `git diff --diff-filter=A --name-only 5adbb7e3 -- e2e/visual/__screenshots__ | wc -l` at most 100.
- [ ] **Step 3: The spec walk.** Every "At the end" of the spec checked against the tree with its proof, both languages and themes, four widths, keyboard; one line per section in the record.
- [ ] **Step 4: The record's "Stage 6 close-out".** What was done; baselines and engine time per job; the stage's flake ledger (Task 19c's attachment and the controller's notes); the `tv.css` candidates kept with their reason (Task 2); every issue closed with its reason; the lines recorded as limits (Tasks 6b, 6c, 11a, 11b, 12c, 13b); the **migration list**, in order: `0110_sync_runs_workspace_index`, `0111_custom_api_definition_drafts`, `0112_failed_syncs`, `0113_email_confirmation`, `0114_terms_acceptance`, then stage 6's from 0115 (the retention function of Task 15, the idempotency table of Task 16, any other), each with what it does and whether it needs an order (all run with the API's release, before the web app).
- [ ] **Step 5: Documents.** `CLAUDE.md` ("Web UI": no `globals.css`, no `LEGACY_WEB`; "Visual checks": 13 images); `packages/ui/README.md` (new components, prop contracts, known limits); the milestone README's status line; `docs/release.md`'s branch protection paragraph (set or not, with the date). #1260: blocking now (if met) or restated and moved (if not), per Task 18b's Step 4.
- [ ] **Step 6: Owner only: the blocking lines** of "Open for the owner" answered, each with its date in the record: the Studio hands-on review; #1273's keyboard check; the exit gate's walk (the whole app in both themes and languages on a phone, a tablet and a desktop); the `main` ruleset (Task 22); `netrics-tv` required or not; the hosted release deploys the API before the web app; no migration on `main`. The engineer writes "open" for each unanswered line; Task 22 cannot start while one is open. **Controller:** when the owner answers, a one-commit pull request "record: owner answers" into `redesign/web-ui` dates each line; it merges before Task 22 Step 1.
- [ ] **Step 7: Pull request.** CI on it runs every job, every suite in every engine (gallery, `build`, `admin`, `studio`, `pages`, `tv-safety`) and `netrics-tv` on the `xcode-27` runner, and passes on its first run; a failed job is fixed at its cause, not re-run.

---

### Task 22: The merge

Depends on: 21; the owner's blocking lines. Lane: alone. Allowance: 0; `tv-safety`: none. Closes: its own task issue (Controller, after the merge to `main`; the keyword fires there).

**Files:** `.github/workflows/ci.yml` (only if `main` moved and conflicts again; resolved as in Task 1).

- [ ] **Step 1: Preconditions, checked one by one** (record each with its date in the pull request):
  - [ ] Task 21 merged.
  - [ ] No open pull request into `redesign/web-ui` (`gh pr list --base redesign/web-ui --state open` prints nothing).
  - [ ] No `owner-review` issue open unless marked "after the merge".
  - [ ] **Owner only:** every "B" line of "Open for the owner" answered (the Studio hands-on review; #1273; the exit gate; the owner's choices for the ruleset and `netrics-tv` given (the ruleset itself is set in Step 3); the hosted release deploys the API before the web app; no migration on `main`), and the "record: owner answers" pull request merged.
  - [ ] No migration landed on `main` since the merge base: `git diff --name-only $(git merge-base origin/main origin/redesign/web-ui) origin/main -- packages/database/drizzle` prints nothing. **If one did:** stop; a renumbering task comes first (stage 6's migrations from 0110 onward renumbered after `main`'s, with snapshots and the drizzle journal, the `migrations` job's re-apply check green), filed by the controller as its own pull request into `redesign/web-ui`.
- [ ] **Step 2: Take `main` again.** `git switch -c stage-6/take-main-2 origin/redesign/web-ui && git merge --no-ff origin/main`; on a `ci.yml` conflict take `main`'s side for its jobs and keep `runs-on: ubuntu-26.04` on every branch job but `docker` (matrix `ubuntu-24.04`, `ubuntu-24.04-arm`) and `netrics-tv` (`xcode-27`); signed merge commit; a pull request into `redesign/web-ui` with full CI (a failing job is fixed at its cause, never re-run to pass); **Controller** merges with "Create a merge commit". `git merge-base --is-ancestor origin/main origin/redesign/web-ui` exits 0.
- [ ] **Step 3: Owner only: the ruleset, before the final pull request is opened** (Settings, Rules, Rulesets, a branch ruleset on `main`): restrict deletions; block force pushes; require a pull request, 0 approvals; allowed merge methods **merge and squash** (rebase stays off); required checks `check`, `docker (amd64)`, `docker (arm64)`, `e2e`, `migrations`, `selfhost`, `visual`, `web-build-env`, and `netrics-tv` if the owner chose required; `signing` optional; `Proof` not required; require branches to be up to date; bypass: the owner only (the merge does not use it).
- [ ] **Step 4: The final pull request.** `redesign/web-ui` into `main`, titled "Web UI redesign (milestone 18)", its body naming the six stages with their specs, the migrations (Task 21's list), the deploy order and the owner's checks. No closing keyword for an issue that must stay open.
- [ ] **Step 5: Three consecutive clean full runs** on the final head, every job, every engine: run 1 is the pull request's own CI; runs 2 and 3 are **Controller**-started "Re-run all jobs" on the same head after run 1 passed (proof runs, not retries). Write the three run URLs in the final pull request's body and as one comment on it (no commit: a commit would make a new head and restart the count); Task 23 copies them into the record. Any failed job in any run blocks the merge until its cause is explained and fixed; the count restarts at 1 on the new head. If `main` moves during the count: Step 2 again (a new head), the count restarts at 1. A job waiting for a runner (`netrics-tv`, `xcode-27`) is waited for, not a failure.
- [ ] **Step 6: Controller: merge** with **"Create a merge commit"**, the commit titled "Web UI redesign (milestone 18) (#<number>)". GitHub deletes `redesign/web-ui` (`delete_branch_on_merge`). The engineer does not merge.
- [ ] **Step 7: Watch `main`** (Controller, with the owner for the hosted side): `ci.yml` on the push, every job to its end; `release.yml` (concurrency `release-production`): verify, build, check images, publish, sign and attest, dispatch. **Owner only** (the hosted service's addresses and the private release live outside this repository): the hosted release runs the migrations, deploys the API before the web app, health-gates and smoke-tests; the API's `/health/live` and the web's `/healthz` both report the merge commit (`X.Y.Z+<first 12 characters>` as the version, the commit as `commit`); the terms addresses set only after the new web app is live (record, "Stage 4 at the merge"); a sign-up and a TV wall looked at once. A failure is recorded with its run and fixed on `main` by a normal pull request.
- [ ] **Step 8: Owner only, after the merge:** the ruleset's allowed merge methods back to **squash only**. Optional (owner lines "–"): a version tag for self-hosters.

---

### Task 23: On `main`: the integration branch out

Depends on: 22. Lane: alone. Allowance: 0; `tv-safety`: none. Closes: its own task issue (a normal squash-merged pull request on `main`; the keyword fires).

**Files:** `.github/workflows/ci.yml`, `CLAUDE.md`, `docs/milestones/18-web-ui-redesign.md` ("Stage 6 close-out": Task 22's three run URLs).

- [ ] **Step 1: Find every trace.** `grep -n "redesign/web-ui" .github/workflows/*.yml`: at 5adbb7e3 the branch in `on.push.branches` and its comment, twelve job conditions `github.ref != 'refs/heads/redesign/web-ui'`, the dev-journeys comment; Task 18a's `build` job adds one. List them in the pull request.
- [ ] **Step 2: Remove them.** A condition with other terms keeps them (`netrics-tv`'s becomes `${{ !cancelled() && needs.netrics-tv-changes.outputs.run != 'false' }}`); a condition with none goes. `grep -n "redesign/web-ui" .github/workflows/*.yml` prints nothing. `CLAUDE.md`: the sentence about pushes to the integration branch goes ("a push to the integration branch `redesign/web-ui` (a squash merge) runs only `check`"); the merge-commit exception stays as history. The record gets the three run URLs of Task 22 (from the final pull request's body).
- [ ] **Step 3: Pull request on `main`**, full CI green, squash-merged by the Controller.
- [ ] **Step 4: Controller and owner, outside the repository:** worktrees and the preview deployment that follow `redesign/web-ui` move to `main`.
- [ ] **Step 5: Controller:** milestone 18 closed. Every "Open for the owner" line not answered becomes an issue in a follow-up milestone (one per open decision, the record's line linked), so none lives only in the record; carried issues (#1260 if not met, "after the merge" findings) are in that milestone.

---

## Review Focus tests, by owning task

| Review Focus | Test                                                                                                                                                                             | Task  |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| 1            | `tv-css.test.ts` "keeps a rule for every class the surfaces build from data"                                                                                                     | 2     |
| 1            | `tv-css.test.ts` "the moved section holds exactly the moved selectors"; the one-off exact comparison of `themes-*` and `theme-editor*` images; `freshness-journey`, `kiosk-tabs` | 4     |
| 2            | `studio-document.test.ts` "`saved` and `reload` both refresh the formats to check"                                                                                               | 7a    |
| 2            | `use-removal-notice.test.tsx` green unedited after the moves                                                                                                                     | 8a    |
| 2            | "a removal notice's Undo takes back exactly the removal after an unrelated edit"; one "N actions, N Undos" test per editor                                                       | 10    |
| 3            | `ci-workflow.test.ts` "no job reads a pull request's base without a push path"                                                                                                   | 18b   |
| 3            | every job green on the take-`main` pull requests; the first push to `main` watched                                                                                               | 1, 22 |
| 4            | "the token route answers as before below its limit"                                                                                                                              | 15    |
| 4            | "a create without Idempotency-Key behaves as today"                                                                                                                              | 16    |
| 4            | "the previous web app's manual-table save shows the general error for the new codes"                                                                                             | 17a   |
| 4            | "the preview without the per-step fields still parses"                                                                                                                           | 17b   |
| 5            | the selector reader's self-test; `carriesStudioPage`'s self-test                                                                                                                 | 4     |
| 5            | one forbidden and one allowed import per boundary rule; the bare `Flyout` still refused under `se/`                                                                              | 7b    |
| 5            | the chrome guard's three self-tests                                                                                                                                              | 9c    |
| 5            | the path-filter guard's and the push guard's self-tests                                                                                                                          | 18b   |

## Spec coverage

| Spec section or call                                                                                                      | Task                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Owner decisions 1 (scope), 2 (merge commit), 3 (hands-on now), 4 (pin first), 5 (#1390 TV half), 6 (#1393 both languages) | 1–23; 1, 22; 20; 3, 4; 1; 13a                                                             |
| Goals; Non-goals; Anti-goals                                                                                              | Global Constraints; 21 (the spec walk); 22 (the bar)                                      |
| Global constraints 1–14                                                                                                   | Global Constraints (each); 1 (constraint 1's exception), 22 (constraint 11's renumbering) |
| 1. Taking `main`, the bookkeeping                                                                                         | 1                                                                                         |
| 2. `tv.css`: rules nothing reads                                                                                          | 2                                                                                         |
| 3. `globals.css` removed: Task 3, Task 4 (steps 1–6), what replaces `globals-css.test.ts`, `LEGACY_WEB` removed           | 3, 4                                                                                      |
| 4. The package: Task 5, Task 6                                                                                            | 5; 6a, 6b, 6c                                                                             |
| 5. The Studio's architecture: rules; #1465; #1472 and #1471; #1467, #1470 and the sweep; #1466                            | Global Constraints; 7a, 7b; 8a, 8b; 9a, 9b, 9c; 10                                        |
| 6. The Studio's behaviour leftovers: Task 11; Task 12                                                                     | 11a, 11b; 12a, 12b, 12c                                                                   |
| 7. Shell, Admin, entry, Data and Build: Task 13; Task 14                                                                  | 13a, 13b, 13c; 14a, 14b, 14c                                                              |
| 8. Server: Tasks 15, 16, 17                                                                                               | 15; 16; 17a, 17b                                                                          |
| 9. CI and tests: Task 18; Task 19; the bar for the merge                                                                  | 18a, 18b; 19a, 19b, 19c; 22                                                               |
| 10. Owner findings                                                                                                        | 20 (intake in Global Constraints' roles and Task 20)                                      |
| 11. The close-out                                                                                                         | 21                                                                                        |
| 12. The merge and after it                                                                                                | 22; 23                                                                                    |
| Review focus 1–5                                                                                                          | Review Focus (tests by task above)                                                        |
| Controller's call: #1370 by idempotency key                                                                               | 16                                                                                        |
| Controller's call: #1462 soft hyphen                                                                                      | 12b                                                                                       |
| Controller's call: #1461 on the Studio's side                                                                             | 12a                                                                                       |
| Controller's call: `main` merged first and once more                                                                      | 1, 22                                                                                     |
| Controller's call: `redesign/web-ui` deleted by the merge                                                                 | 22                                                                                        |
| Controller's call: #1039–#1050 closed by hand                                                                             | 1                                                                                         |
| Controller's call: the eight refactors in order                                                                           | 7a–10 (lane C order)                                                                      |
| Controller's call: Task 19 by cause; three clean full runs                                                                | 19a–19c; 22                                                                               |
| Controller's call: take `main` by a merge-commit pull request                                                             | 1, 22                                                                                     |
| Controller's call: Task 12 waits for 7–10, three items after 7                                                            | 12a (after 7b), 12b, 12c (after 10)                                                       |
| Controller's call: idempotency keys in one table                                                                          | 16                                                                                        |
| Controller's call: task issues and closing keywords                                                                       | Global Constraints (Process)                                                              |
| Controller's call: #1457's Studio half in Task 7                                                                          | 7a                                                                                        |
| Controller's call: `main` free of schema changes                                                                          | Global Constraints; 22 Step 1                                                             |
| Controller's call: shared files                                                                                           | Global Constraints                                                                        |
| Mine: TV error's unreachable branch deleted                                                                               | 4 (step 5)                                                                                |
| Mine: the two new wall images                                                                                             | 3                                                                                         |
| Mine: moved rules unscoped, in one section at the top                                                                     | 4 (step 2)                                                                                |
| Mine: candidates kept unless ruled out                                                                                    | 2 (Step 1), 21                                                                            |
| Mine: `--canvas-grid*` only with proof                                                                                    | 2 (Step 4)                                                                                |
| Mine: #1256 in stage 6                                                                                                    | 4 (step 8)                                                                                |
| Mine: guards move into `tv-css.test.ts` and `studio-chrome.test.ts`                                                       | 4                                                                                         |
| Mine: #1465's one context, store, `shared/`, per-folder lint                                                              | 7a, 7b                                                                                    |
| Mine: #1472's family module shape                                                                                         | 8a                                                                                        |
| Mine: #1405's per-client-address limit; retention by the scheduler                                                        | 15                                                                                        |
| Mine: #1363's details                                                                                                     | 16                                                                                        |
| Mine: #1182 at the cast step, per-step field if needed                                                                    | 14a, 17b                                                                                  |
| Mine: stage 1's lines in three states                                                                                     | 6c (and 6b, 13b)                                                                          |
| Mine: `/gallery/studio-states` reachable with real addresses                                                              | 12a                                                                                       |
| Mine: the owner-findings intake                                                                                           | 20                                                                                        |
| Mine: #1260 counted on stage 6's pull requests, else carried                                                              | 18b, 21                                                                                   |
| Mine: #1146 in stage 6 with a design note                                                                                 | 17b                                                                                       |
| Mine: process residue removed                                                                                             | Global Constraints                                                                        |
| Mine: stage 4's demo failure sentence                                                                                     | 13a                                                                                       |
| Mine: the ruleset back to squash only                                                                                     | 22 (Step 8)                                                                               |
| Open for the owner (B lines)                                                                                              | 21 (Step 6), 22 (Step 1); unanswered lines filed in 23                                    |
| What is left to the builder                                                                                               | named in the tasks (3 Step 1, 5 Step 4, 6a Step 2, 15, 17b, Task splits)                  |

## Issues this stage closes, by task

| Issue                                                               | Task                              |
| ------------------------------------------------------------------- | --------------------------------- |
| #1039–#1050, #1390                                                  | 1                                 |
| #1256                                                               | 4                                 |
| #1443                                                               | 5                                 |
| #1457                                                               | 7a (with 5)                       |
| #1465                                                               | 7b                                |
| #1472                                                               | 8a                                |
| #1471                                                               | 8b                                |
| #1467                                                               | 9a                                |
| #1470                                                               | 9b                                |
| #1468, #1469                                                        | 9c                                |
| #1466                                                               | 10                                |
| #1455                                                               | the last of 11b, 12b, 12c         |
| #1463, #1461                                                        | 12a                               |
| #1462                                                               | 12b                               |
| #1456                                                               | 12c                               |
| #1458, #1393                                                        | 13a                               |
| #1404, #1232                                                        | 13b                               |
| #1220                                                               | the last of 6b, 6c, 13b, 14b, 14c |
| #1372, #1182                                                        | 14a (with 17b's field if needed)  |
| #1341, #1367, #1405                                                 | 15 (#1405 after 4, 6a, 13c)       |
| #1363, #1370, #1397                                                 | 16                                |
| #1170, #1161, #1306                                                 | 17a                               |
| #1322, #1054, #1146; #1282 if #1322 explains it                     | 17b                               |
| #1263                                                               | 18a                               |
| #1373, #1383; #1260 if met (else carried)                           | 18b (count closed in 21)          |
| #1290, #1323, #1324; #1282 otherwise                                | 19a                               |
| #1424, #1312, #1313                                                 | 19b                               |
| #1392, #880, #1087, #1114                                           | 19c                               |
| #1273; every open `owner-review` issue not marked "after the merge" | 20                                |
| Each task's own issue                                               | that task (its last part)         |

## Self-review

Run against the spec with fresh eyes after writing.

**Gaps found and fixed**

- #1405's package items had no part once Task 6 was split; put in 6a, so #1405 can close with Task 15 after 4, 6a and 13c.
- #1282 had no owner if #1322 did not explain it; Task 17b Step 1 decides and Task 19a takes it otherwise.
- The spec's Task 12 "first pull request after 7" would have raced Task 7's own split; 12a waits for 7b.
- The boundary lint as written would have dropped the existing bare-`Flyout` guard under `se/` (flat config replaces options); Task 7b carries both paths and tests it.
- `prune_security_records`'s new result column cannot be added by `CREATE OR REPLACE`; Tasks 15 and 16 drop and create, with grants repeated.
- Review Focus 3 and 4 had no test in the spec's tasks; added `ci-workflow.test.ts` (18b) and one "previous web app" test per server task.
- The stage had no cap on new baselines; set at 100 (planned 79), with each task's allowance in its header.
- Task 23's job conditions at fixed lines would be stale after Task 18a; Task 23 finds them by grep and counts the `build` job.

**Splits** (the reviewable size of one pull request): 6 → 6a/6b/6c, 7 → 7a/7b, 8 → 8a/8b, 9 → 9a/9b/9c, 11 → 11a/11b, 12 → 12a/12b/12c, 13 → 13a/13b/13c, 14 → 14a/14b/14c, 17 → 17a/17b, 18 → 18a/18b, 19 → 19a/19b/19c. Each part has its own Interfaces; parts of one task share its issue.

**Type consistency checked:** `useStudio`/`StudioContextValue` (7a) consumed by 8a's `FamilyContext.studio`; `FamilyContext<T>.updateOptions(patch, step?)` (8a) given its meaning in 10 with `step?: "typing"`; `useIncoming`/`setIncoming`, `useStageHandle` (7a) used by 7b's moves; `InlineMessage`, `MediaField` (5) and `IconButton asChild`, `BarTitle`, `AddTile`, `ListRow` (6a) consumed by 9c "as merged"; `preparationPreviewResponseSchema.outputs[<step id>].rejectedRows?`/`rejectedExamples?` (17b) consumed by 14a; `IdempotentRoute`, `claimIdempotencyKey`, `recordIdempotencyKey` (16) used only there.

**Could not make unambiguous** (each has a planned check or a stated rule; the implementer settles it and says so in the pull request):

- How TV loading and error are caused on the real route (Task 3 Step 1: two methods each, and a stop-and-ask outcome; a harness page is excluded by the spec).
- Which bare-class candidates in `tv.css` can be built from data (Task 2 Step 1, read per composing place; kept when not ruled out).
- Whether `ubuntu-26.04` works for the new jobs (Task 1 Step 3; overturning to 24.04 is the owner's call).
- How the first workspace create's key row joins `create_workspace()`'s transaction (the settings it leaves for the RLS insert), the exact policies, and which prune function holds the 24-hour retention (Task 16 Step 1).
- Whether #1182 needs the per-step field (Task 17b Step 4, read by 14a), and whether #1282's cause is #1322's (Task 17b Step 1).
- "The seven editors' tabs" of the record do not name the seven; Task 11b names the families without a Data or Content tab picture, within its 28-image budget.
- Names the spec leaves to the builder (`BarTitle` or a bar slot, `MediaField` or a `Field` slot, the list row, `GroupId`'s literals, the type names `useBoundTable` unifies, the `endTyping` mechanism, the limiter's numbers, #1054's order key) are given as defaults the implementer may replace only with an existing package or code pattern, named in the pull request; later parts consume what was merged.
- The hosted deploy's order and the health addresses are outside this repository (owner only, Task 22 Step 7).
