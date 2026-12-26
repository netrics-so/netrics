# Web UI redesign, stage 6: cleanup and the merge to `main`

Written 2026-12-26 against `redesign/web-ui` at 5adbb7e3, with `main` at
d05fac95. The owner's answers of that day are recorded under "Owner
decisions, 2026-12-26" and built into every section. The calls made for
the owner are listed under "Decided in the owner's name", each with its
reason and what it costs to overturn.

Stage 6 of the web UI redesign
(`docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, milestone
18). The designs of stages 2 to 5 stay binding
(`2026-12-08-web-ui-data-area-design.md`,
`2026-12-13-web-ui-build-area-design.md`,
`2026-12-21-web-ui-admin-auth-design.md`,
`2026-12-23-web-ui-studio-design.md`, all in `docs/superpowers/specs/`),
and so do ADR 0033 (the UI foundation), ADR 0015 (the Studio) and ADR 0017
(screen formats). This document adds what stage 6 decides. The milestone
record, `docs/milestones/18-web-ui-redesign.md`, is called "the record".

Paths are relative to the repository root. Four short forms, used
throughout:

- `web/` stands for `apps/web/src/`;
- `ws/` for `web/app/workspaces/[workspaceId]/`;
- `dash/` for `ws/dashboards/[dashboardId]/`;
- `se/` for `web/components/studio-editor/`.

## Intent

Five stages rebuilt the admin web app on `@netrics/ui` on the long-lived
branch `redesign/web-ui`: 174 commits, about 5,500 files, five database
migrations, none of it on `main` yet. `main` still deploys the old UI.
Stage 6 ends the redesign. It removes the last old CSS, pays the
architecture debts the stage 5 reviews found in the Studio, works through
every open leftover of the five stages, makes the test suites trustworthy
enough to gate a merge, and then merges the branch into `main` in one
step, where it is built, signed and deployed.

Why everything before the merge: after the merge every `main` commit
deploys to the hosted service, and the leftovers would be fixed one
deploy at a time on a product that users see. Before the merge they can
be fixed on the branch with the stage's own checks, and `main` receives
one coherent product.

Owner rules that bind this stage (standing, and 2026-12-06 to 2026-12-26):

- "Transition the interface into 2026 and not this AI slop kind of
  thing": modern, consistent, reusable components, clean architecture,
  quality over quantity.
- No mockup rounds: the builder uses its best defaults and the owner
  adjusts on the running app.
- New admin UI only from `@netrics/ui`; no page CSS; a missing component
  or variant goes into the package and its gallery first.
- No function lost. German says "du"; both languages complete. Light and
  dark; four widths; three browsers; keyboard.
- Nothing private or production-specific in this public repository.

## Owner decisions, 2026-12-26

1. **Scope: everything before the merge.** Stage 6 removes the remaining
   old CSS, does all eight architecture refactors (#1465 to #1472), and
   works through every open issue of milestone 18 and the 16 open
   leftovers the record names that carry no milestone (#1220, #1232,
   #1306, #1312, #1322, #1282, #1290, #1313, #1323, #1324, #880, #1087,
   #1114, #1182, #1146, #1054). Those 16 get the milestone in Task 1.
2. **Merge method: a merge commit.** `redesign/web-ui` goes into `main`
   by a merge commit, so the per-task history is kept. The ruleset
   prepared in the record ("Branch protection for `main`") allows squash
   only; the owner allows merge commits for this merge (exact settings
   under "The merge"). `CLAUDE.md`'s rule "Squash-merge after CI is
   green" gets this one recorded exception.
3. **The owner reviews the Studio hands-on now**: real-device checks and
   the look and feel on the preview. Findings become stage 6 tasks
   through the intake under "Owner findings".
4. **TV mode's loading and error screens: pin first.** Their pictures
   join the exact wall check as new `tv-safety` baselines (the existing
   11 stay untouched; the owner consents to these additions). Then their
   rules move into `tv.css`, and the pictures are proven identical. Only
   then is `globals.css` deleted.
5. **#1390's TV half stays as it is**: an unknown dashboard in TV mode
   answers 200 with the not-found state. The issue is closed with that
   reason.
6. **#1393: the global error page shows its short text in English and
   German together.**

Still in force from earlier decisions:

- Nothing merges to `main` before all stages are done.
- New admin UI only from `@netrics/ui`, no page CSS.
- The dashboard surfaces' existing `tv-safety` baselines do not change.
  Any `tv.css` edit needs the exact, byte-level wall check before and
  after.
- `e2e/visual/exact-pending.ts` stays empty.
- `/gallery` stays open in production.
- A push to `redesign/web-ui` runs only `check`.
- On the merge, the API deploys before the web app.
- Branch protection for `main` is applied by the owner.

## Goals

- `globals.css` does not exist. Every rule a dashboard surface reads is
  in `tv.css`; every rule nothing reads is gone. `LEGACY_WEB` does not
  exist. The exit gate's "none uses the old CSS" holds.
- The 13 `tv-safety` images (today's 11 and the two new ones) are exact
  at the end of every task.
- The Studio's code has the shape the stage 5 reviews asked for: one
  owner per piece of state, folders that import in one direction (held
  by lint), one typed module per widget type, one way to hold unfinished
  text, one way to load an option list, one inline message from the
  package, one Undo per action.
- No function of the Studio's 77-item inventory is lost (stage 5 spec,
  "No function lost").
- Every issue in milestone 18 is closed: fixed with a test, or closed
  with a stated reason the owner decided or can overturn.
- The suites are green on first run, three full runs in a row, on the
  final pull request.
- `redesign/web-ui` is merged into `main` by a merge commit; the hosted
  service runs it with the API deployed before the web app; the merge
  commit is confirmed on `/health/live` and the web's `/healthz`.

## Non-goals

- Anything a wall screen renders beyond moving rules unchanged: the
  canvas, the 16 renderers, `SlidePlayer`, `ScrollView`, TV mode, the
  kiosk, the tvOS app and its test vectors.
- TV mode answering 404 for an unknown dashboard (decision 5).
- A self-retrying TV wall after an error (stage 4's open question,
  default no; unchanged).
- New product features. #1182 (a cast step's rejected-row count) is the
  one product gap in scope because the owner put it there; it adds a
  number to an existing screen, nothing more.
- #1016 (milestone 13.3) and other issues outside milestone 18.
- Changing a URL.
- Retiring the `tv-safety` freeze after the merge (an owner question,
  "Open for the owner").

## Anti-goals

Stage 6 fails, even with every check green, if any of these happens:

- A `tv-safety` baseline is retaken, or `exact-pending.ts` gets an entry.
- A flake is "fixed" by a retry, a longer timeout without a cause, a
  `test.fixme` or a skip.
- A failed job is re-run until it passes. The final pull request's two
  full re-runs of all jobs (section 9, "The bar for the merge") are proof
  runs started on purpose on a head that already passed, not retries:
  any failed job in any of the three runs blocks the merge until its
  cause is explained and fixed, and the count starts again at 1 on the
  new head.
- A refactor changes what a person can do or what Undo takes back without
  saying so in its pull request and in a test.
- `globals.css` is "reduced" instead of deleted, or its rules are copied
  into a new stylesheet or into the package.
- An issue is closed without its fix or without a stated reason.
- The branch is squash-merged or rebased into `main` (the per-task history
  the record cites is lost).
- The merge happens with a red check, with fewer than three consecutive
  clean full runs on the final head, with an open owner finding marked
  blocking, or with branch protection not set.
- A page gains its own CSS, or the Studio keeps chrome built beside the
  package.

## Approaches

### What is done before the merge

- **A. Merge now, fix on `main`.** The redesign reaches users soonest.
  But every leftover then ships one deploy at a time, the Studio's
  architecture debt becomes the base for new work, and `main`'s first
  redesign release carries known faults.
- **B. Cleanup and merge blockers only** (old CSS, #1341, #1273, the
  merge itself), the rest carried to a new milestone. Shorter. But about
  200 items stay open, and the refactors are harder once other work
  builds on the current shape.
- **C. Everything before the merge.** Longest, and the branch lives
  longer beside `main` (one more `main` merge is needed). `main` gets one
  coherent product. **Picked by the owner** (decision 1).

### How the branch goes into `main`

- **Squash**: one commit. Matches today's rule and the prepared ruleset.
  Loses the 174 per-task commits the record and the reviews cite by hash
  and pull request; `git bisect` across the redesign becomes impossible.
- **Merge commit**: keeps every task's commit and its pull request link;
  `main`'s first parent stays linear; bisect works. Needs the ruleset to
  allow merge commits for this one merge, and an exception in `CLAUDE.md`.
  **Picked by the owner** (decision 2).
- **Rebase**: rewrites every hash the record cites, and is switched off
  in the repository. Not considered further.

### TV mode's loading and error screens

Both render outside every `tv.css` root and take their look from
`globals.css` and its `:root` tokens. No wall picture shows them.

- **Delete with no picture.** Fast; any change to what a wall shows while
  loading would go unseen. Breaks the wall rule in spirit.
- **Keep a reduced `globals.css` for them.** Safe, but old CSS stays and
  the exit gate's "none uses the old CSS" is not met.
- **Rebuild them on package tokens.** Cleanest code, but it changes what
  a wall shows, which needs its own owner decision.
- **Pin first, then move.** Two new exact pictures, then the rules move
  into `tv.css` and the pictures prove nothing changed. **Picked by the
  owner** (decision 4).

## Global constraints

Binding on every task. Values are exact.

1. **Nothing merges to `main` before the close-out (Task 21) is done.**
   Every task is one pull request into `redesign/web-ui`, except Task 22
   (the merge) and Task 23 (on `main`, after it).
2. **The wall check.** `e2e/visual/tv-safety.visual.spec.ts` with its
   exact comparison (`e2e/visual/surface-snap.ts`, `exact-compare.ts`):
   every pixel within 1 level per channel, anti-aliased pixels included,
   no share of pixels allowed to differ, masks only where the baseline
   has masked boxes (at most 2 % of the image). Today 11 images:
   `kiosk-{empty,values,widgets}`, `studio-canvas-{empty,values,widgets}`,
   `studio-device-{portrait,scroll}-values`,
   `tv-mode-{empty,values,widgets}`. After Task 3, 13: the same 11 and
   `tv-mode-loading`, `tv-mode-error`. None of the 11 is retaken. A task
   that touches `tv.css`, `globals.css`, a file in
   `DASHBOARD_SURFACES_WEB`, the canvas box, a renderer's data or the
   device preview runs the whole wall check before its first change and
   after its last, and its pull request says both passed. A clean
   `git status` after `pnpm visual:update` proves nothing: the exact
   check's pass is the proof.
3. **`e2e/visual/exact-pending.ts` stays empty.**
4. **Package first.** A missing component, variant, tone or part goes
   into `packages/ui` with its gallery entry and unit test before any page
   uses it. No page CSS, no `className` that restyles a package
   component, no new stylesheet (a test lists the CSS files of
   `apps/web`).
5. **No function lost.** The Studio's 77-item inventory (stage 5 spec,
   "No function lost") keeps its tests. A refactor task may move a test,
   change its imports or its setup helper; it may change an assertion
   only where an issue it closes changes the behaviour on purpose, and
   its pull request lists each such assertion with the issue.
6. **Both languages, both themes, four widths, three browsers,
   keyboard.** New strings in English and German ("du"); catalog keys no
   view reads are deleted in the task that drops their last reader.
7. **Issues, and what a closing keyword may do.** Each task has an issue
   in milestone 18: its implementer files one (as in stages 1 to 5),
   unless an existing issue is the task. Tasks 2, 3, 21 and 22 get one
   like the others. The pull request body carries `Closes #N` for the
   task issue and each issue it finishes, as `CLAUDE.md` asks. Into
   `redesign/web-ui` that keyword does not fire, so the controller closes
   those issues by hand after the pull request merges, with a comment
   naming it. What this protects: the merge commit brings every branch
   commit's message into `main`, and a closing keyword there would close
   its issue at the merge. So no commit on the branch (title, body, or a
   squash's message) carries a closing keyword for an issue that must
   stay open after the merge to `main` (one carried to a later
   milestone, or one still open on purpose). Today none does.
8. **`/gallery` stays reachable in production**, every example inert.
9. **CI.** A push to `redesign/web-ui` runs only `check`; pull requests
   run every job. The final pull request into `main` runs every job,
   `netrics-tv` included.
10. **Deploy order.** The API (with its migrations) deploys before the
    web app. Every contract change of stage 6 is additive, so a web app
    of the previous release works on the new API during the window.
11. **Schema.** A migration only moves forward and is tried on data in
    the previous shape (`CLAUDE.md`). New migrations are numbered in the
    order they merge, from 0115. `main` stays free of schema changes
    until the merge (an owner item, blocking): Renovate's weekly pull
    request and other changes without a migration may land on `main` and
    are taken by Task 22. If a migration must land on `main`, stage 6
    renumbers its own (0110 onward, snapshots and the drizzle journal
    included) in a task of its own before the final pull request, with
    the re-apply check of the `migrations` job.
12. **Process residue.** New comments carry their reason, not a task or
    review id. Files a refactor touches lose their "fix round", "review
    M5", "Task 17" references (the reason stays).
13. **Files several lanes edit.** The lanes are mostly apart, but these
    are edited by more than one task: `eslint.config.mjs` (Tasks 4, 7),
    `eslint.layering.test.ts` (Tasks 4, 7, 14), `packages/ui/README.md`
    (Tasks 4, 5, 6, 13), `CLAUDE.md` (Tasks 1, 3, 4, 21), the `studio`
    suite's baselines (Tasks 4, 9, 12) and the Studio's `se/session/`
    (Tasks 7, 9, 12). The rule: edits to a shared file are additive where
    possible (a new block, a new case, a new row, not a rewrite of a
    neighbour's); the task that merges later rebases on the one that
    merged first and resolves; a baseline is retaken only by the task that
    owns its region at that time, after rebasing, so two tasks never
    commit competing images of one picture.
14. **File size.** A file a task creates or splits stays under 400 lines;
    a view file holds markup and calls hooks; a hook file holds state and
    effects; pure functions live in `web/lib/studio-*.ts` (stage 5's
    rule). Files a task only edits are not split for the rule's sake,
    except `se/studio-editor.tsx` (435 lines today), which Task 7 splits.

## The work, area by area

Each area states what is true today, what must be true at the end, the
proof, and the issues it closes. "Task n" refers to "Order of building".

### 1. Taking `main`, and the bookkeeping (Task 1)

**Today.** The merge base is 2accdd8d. `main` is 5 commits ahead; two of
them (#1098, #1111) are already on the branch as equal patches; #1149
(brand section of `CLAUDE.md`), #946 (`registry:3` in the `signing` job)
and #945 (`ubuntu-26.04` runners in `ci.yml`, `release.yml`,
`promote.yml`, `netrics-tv-release.yml`) are not. A trial merge conflicts
in one file, `.github/workflows/ci.yml`: the runner label and the registry
version. The branch's `ci.yml` added the jobs `e2e-shard`, `e2e-mail`,
`e2e`, `visual-engine`, `visual` and `netrics-tv-changes`, all on
`ubuntu-24.04`. `main` adds no migration; the branch adds 0110 to 0114.

Twelve stage 1 task issues are done but open (#1039 to #1050). The 16
leftovers of decision 1 carry no milestone.

**At the end.**

- `main` is taken by a pull request into `redesign/web-ui` (its head
  branch is `main` merged into a branch from `redesign/web-ui`, with the
  conflicts resolved there) that is merged with **"Create a merge
  commit"**, not squashed, so `main` becomes an ancestor of the branch and
  the conflicts are resolved once. No direct push. In `ci.yml` every job that `main` moved to
  `ubuntu-26.04` is on it, and so are the branch's new jobs; `signing`
  uses `registry:3`. The docker matrix keeps `ubuntu-24.04` and
  `ubuntu-24.04-arm` as both sides have them.
- #1039 to #1050 are closed, each with a comment naming its pull request
  (for example #1053 for #1040, #1061 for #1046, #1065 for #1050).
- The 16 leftovers carry milestone 18.
- A label `owner-review` exists (for the intake below).
- The record gets a "Stage 6" heading with the owner's decisions of
  2026-12-26 and a link to this spec; `CLAUDE.md`'s item 6 under
  "Definition of done" gets the exception, naming both kinds of merge:
  "Exception (owner, 2026-12-26): for the web UI redesign, the pull
  requests that take `main` into the integration branch `redesign/web-ui`
  and the final pull request that merges `redesign/web-ui` into `main`
  are merged with a merge commit, to keep `main` as an ancestor and the
  per-task history."
- #1390 is closed with decision 5's reason: TV mode keeps status 200
  with the not-found state, because a 404 needs a read before the loading
  state, which changes what a wall shows.

**Proof.** The pull request runs every job (full CI), on the new runner
image, and all are green, including the Playwright jobs on
`ubuntu-26.04` (untested before) and `netrics-tv` (its path set contains
`ci.yml`, so it runs). After it merges,
`git merge-base --is-ancestor origin/main origin/redesign/web-ui` exits 0.

**Closes** #1039 to #1050, #1390, and Task 1's own issue.

### 2. `tv.css`: rules nothing reads (Task 2)

**Today** (`web/app/tv.css`, 5,183 lines). Rules no code names, by a
search for the class as a `className` literal and as any word in source:

- `.play-controls` with `:hover`, `:focus-within`, `button`,
  `button:hover` (from about line 4505);
- `.dashboard-shared-filters` and every `.dashboard-filter-*` rule
  (`-browser`, `-chips`, `-control`, `-controls`, `-entry`, `-options`,
  `-popover`, `-popover-head`, `-range`, `-sheet`, `-sheet-slot`,
  `-trigger`; from about line 4929). The record names `.dashboard-filter*`
  only; `.dashboard-shared-filters` is unread as well;
- `.freshness-list`, `.freshness-overdue` (surface-scoped copies, from
  about line 3442; the `globals.css` originals went in stage 3). The
  record does not name these;
- in the `.editor-canvas` variable block (lines 276 to 282):
  `--selection-ring-strong`, read nowhere;
- the header comment's line 3 ("and its editing overlay", which left in
  stage 5) and line 6 (names `app/styles/studio.css`, gone); the variable
  block's comment (names `styles/studio.css`).

**Corrected from the record.** `--canvas-grid` and `--canvas-grid-strong`
are read: `se/stage/editor-overlay.tsx` (lines 90 and 101) draws the
resting grid with `border-(--canvas-grid)` and
`border-(--canvas-grid-strong)`, which resolve to the package's tokens
(`packages/ui/src/styles/tokens.css`, lines 109 and 110, same values).
The overlay is a sibling of `.editor-canvas` since stage 5, so the
`tv.css` pair, declared on `.editor-canvas`, reaches only the canvas's
own subtree, where nothing reads them. They may go only with the proof
below; if the proof fails they stay, with a comment saying why.

**Candidates whose reader cannot be ruled out.** Bare-class copies limited
to the surface roots: `.card`, `.nav`, `.subtitle`, `.value`, `.table`,
`.meta`, `.choice`, `.label`, `.field`, `.help`, `.actions`, `.notice`,
and the tone classes `.up`, `.down`, `.good`, `.bad`, `.warning`. No
literal names them, but the renderers can build class names from data
(for example `web/components/studio/state-widget.tsx` handles the states
`"up"`, `"down"` and `"warning"`), so a search cannot clear them.
**Rule:** a candidate is removed only when every place that composes a
class string in `DASHBOARD_SURFACES_WEB` has been read and none can
produce it; the pull request lists those places. Otherwise it stays, and
the record's "Stage 6 close-out" lists it as "kept, reader not ruled out".

**Also in this task.** `hasValueLabels` and `filterValueText` exist twice
(`web/components/studio/shared-filters.tsx` lines 21 and 29, a dashboard
surface; `web/lib/filter-values.ts` lines 19 and 27). One copy stays, in
`lib/filter-values.ts`; the surface file imports it. Its markup does not
change.

**At the end.** The rules above are gone; the header comment names what
the file holds today (the editing overlay and `studio.css` no longer
mentioned; "Load it after admin.css" without `globals.css` follows in
Task 4). `web/app/tv-css.test.ts`'s case "keeps the `.editor-canvas`
frame rule and its variable block byte for byte" pins the reduced block
(the frame rule unchanged). A new case fails if any removed selector
reappears.

**Proof.** The wall check, before and after (11 images exact); the
`studio-canvas-inherit` check; the Studio's `studio` visual suite with no
retake; the kiosk and TV journeys.

**Closes** Task 2's own issue (no earlier issue holds these lines); the
record's "What stage 6 takes" lines for `tv.css` are ticked in the
close-out.

### 3. `globals.css` removed (Tasks 3 and 4)

**Today.** `web/app/globals.css`, 453 lines, imported once by
`web/app/layout.tsx` (line 18) between `admin.css` and `tv.css`;
`global-error.tsx` does not import it. Five sections, pinned by
`globals-css.test.ts` (repository root, 705 lines):

| Section                      | Lines   | Readers today                                                                                                                                                                                                                                                                           |
| ---------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Signal tokens                | 1–153   | the `:root` block (45 custom properties); `.label`, `.field*` (none); `.visually-hidden` (`components/studio/measure-widget.tsx`, also defined in `tv.css`); `button.primary` (`kiosk-view.tsx`'s `<button className="button primary">`); `.error*` and `.muted` (TV loading and error) |
| Dashboards                   | 154–190 | `.tile-grid`, `.tile-skeleton` (TV loading only); `.tile` (TV loading, and `components/tile-view.tsx` inside surfaces); `.sparkline` (`components/sparkline.tsx`, inside surfaces)                                                                                                      |
| Themes                       | 191–401 | `.theme-preview*`, `.tp-*`: `components/theme-preview.tsx` (a surface root, shown on the Themes page, in the theme editor and the Studio)                                                                                                                                               |
| Device screens               | 402–423 | `.device-screen`, `.device-viewport`, `.device-viewport--scroll`: the Studio's device preview (`se/stage/format-preview.tsx`)                                                                                                                                                           |
| Links that look like buttons | 424–453 | none (`a.button`, `a.button.primary`)                                                                                                                                                                                                                                                   |

Rules outside a root still reach surfaces: `.tile` and `.sparkline svg`
from `globals.css` apply inside TV pictures wherever `tv.css` does not
set the same property. Four token names (`--surface`, `--accent`,
`--radius-control`, `--radius-card`) are also package tokens on
`:root[data-theme]`, which wins by specificity outside the surfaces;
inside a surface root `tv.css` re-declares the old tokens.

**TV loading and error, as they are.**

- `dash/tv/loading.tsx` renders `.dashboard-page` > `p.muted` and
  `.tile-grid` with four `.tile.tile-skeleton`, outside every `tv.css`
  root. Its look comes from `globals.css` (`.muted`, `.tile*`) and the
  `:root` tokens (`--muted`, `--raised`, `--border`, `--size-13`).
  `.dashboard-page` is defined in no stylesheet.
- `dash/tv/error.tsx` has two branches. At a TV address (and when no
  address can be read) it renders the package-styled `SurfaceState`
  (`web/components/site/surface-state.tsx`): one line, no link, no
  button. The second branch (`.dashboard-page` > `.error` with Retry and
  `p.muted` with a link) renders only when `isWallScreen(pathname)` is
  false, and this file is the boundary of the `tv/` segment only, whose
  addresses are always `tv` (`web/lib/screen-surface.ts`). That branch
  is unreachable in the app; only `error.test.tsx`'s case "a dashboard's
  own address keeps the existing page" renders it.

#### Task 3: pin TV loading and error (before anything moves)

**At the end.** Two new `tv-safety` tests and baselines, taken from
today's build, before any CSS change:

- `tv-mode-loading`: TV mode's loading state, from the real route
  (`/workspaces/<id>/dashboards/<id>/tv`) with the real root layout and
  its three stylesheets in today's order;
- `tv-mode-error`: TV mode's error state at a TV address, from the real
  route;

each at the wall's window (1,920 × 1,080, as `tv-mode-*`), in English,
with no theme preference set, snapped with `surface-snap.ts` (repaint,
exact comparison) and committed once (the owner consented on
2026-12-26). How each state is caused (for example a held response for
the loading state, a dashboard read that fails on the visual stack for
the error) is the builder's, as long as it is the shipped component in
the shipped layout; a harness page is not enough, because the error's
branch depends on the address. `CLAUDE.md` ("the wall check is 11
images") and any comment in `e2e/visual/` that counts the images say 13.

**Proof.** Both new tests pass twice in a row with the exact comparison
on an unchanged build; the 11 existing images pass unchanged.

**Closes** Task 3's own issue.

#### Task 4: move what surfaces read, delete the rest, delete the file

In this order, one commit per step, the wall check (13 images) after
each step that touches a surface's rules:

1. **Move unchanged.** The rules that have a reader move into `tv.css`,
   in one new section at the top of its unlayered rules (after the
   `@layer base` block), in their order in `globals.css`, with their
   selectors and declarations byte for byte: the `:root` token block,
   `.visually-hidden`, `button.primary` (with its hover), `.error*`,
   `.muted`, `.tile-grid`, `.tile`, `.tile-skeleton`, `.sparkline` (with
   `svg`), the theme preview's rules, the three device screen rules.
   Because `globals.css` loaded directly before `tv.css`, this keeps
   every cascade decision as it was. The section's comment says where
   the rules came from and that they are not limited to a root.
2. **Delete what has no reader**: `.label`, `.field`, `.field label`,
   `.field .help`, `.help:empty`, `.field .field-error`, `a.button`,
   `a.button:hover`, `a.button.primary` with its hover. Before each, a
   fresh search for the class as a `className` (whole and in template
   strings) across `web/` and `packages/ui/src` (stage 3's rule).
3. **Reduce the token block** to the custom properties a moved rule or a
   surface reads. Before each property goes, a search for
   `var(--<name>` in every CSS, TS and TSX file of `web/` and
   `packages/ui/src`; a reader outside `tv.css` is listed in the pull
   request and either shown to resolve to a package token of the same
   name or kept.
4. **TV error's unreachable branch.** The second branch of
   `dash/tv/error.tsx` and its test case are deleted (my call, below);
   the `.error*` rules then lose their last reader and are deleted, and
   `.muted` stays for the loading state and the surfaces.
5. **Delete `globals.css`** and its import in `web/app/layout.tsx` (the
   order becomes `admin.css`, then `tv.css`), and the header comment of
   `tv.css` drops "and globals.css". Comments elsewhere that name
   `globals.css` are rewritten to name `tv.css` or what they mean now
   (constraint 12): `packages/ui/src/styles/tokens.test.ts` (line 201),
   `packages/domain/src/theme.ts` (57), `packages/domain/src/theme.test.ts`
   (123), `packages/domain/src/studio-layout.ts` (1108),
   `e2e/visual/tv-safety.visual.spec.ts` (24),
   `web/app/gallery/studio-canvas/boxes.ts` (114),
   `web/components/studio/line-widget.tsx` (287) and `web/fonts/fonts.ts`
   (13); a final `grep -rn "globals.css"` over the repository finds only
   history (specs, plans, the record) and
   `web/app/app-boundaries.test.ts` (line 341), which asserts that
   `global-error` does not import it and stays.
6. **Then #1256** (the theme preview: High contrast label clipped; a
   bright frame in dark mode). The frame comes from
   `.theme-preview { border: 1px solid var(--border) }`, the old light
   token. The frame is chrome around a surface: it is drawn by the app's
   preview frame (`theme-preview-frame.tsx`) with the package's line
   token, light and dark, and the surface rule loses its border. The
   label fits the preview's own type scale. The `themes-*` images of the
   Build suite and any Studio image that shows a `ThemePreview` are
   retaken in this commit, reviewed one by one; no `tv-safety` image
   shows a theme preview.

**What replaces `globals-css.test.ts`.** The file is deleted. What it
guards that still matters moves:

- into `web/app/tv-css.test.ts`: `globals.css` does not exist;
  `web/app/layout.tsx` imports exactly `./admin.css` then `./tv.css`; the
  moved section holds exactly the moved selectors (pinned as a list); no
  class from the old `removed` list and no heading of the old
  `REMOVED_SECTIONS` is defined in `tv.css`; a self-test that the
  selector reader finds a class where it is (so the guard cannot pass by
  reading nothing);
- into the Studio's chrome guard (`studio-chrome.test.ts`): no file
  under `se/` names a class of the old Studio CSS
  (`STUDIO_CSS_CLASSES`), no element in `web/` carries `studio-page`,
  `web/app/styles/` does not exist;
- the test that lists the CSS files of `apps/web` drops `globals.css`.

**`LEGACY_WEB` removed.** The constant and its comment in
`eslint.config.mjs` (lines 342 to 346) and its spread into
`TOKEN_ONLY_IGNORES` (lines 385 to 387); its import and its empty spread
in `eslint.layering.test.ts` (lines 7, 245 and 456 to 458); the
paragraph in `packages/ui/README.md` (the sentences about legacy folders
in the rule on colours, lines 31 to 36, which keep the dashboard surfaces
and the no-new-stylesheet rule); the sentences in `CLAUDE.md` ("What is
left of the old CSS, in `globals.css`, goes in stage 6…", "`LEGACY_WEB`
is empty since stage 5") and the record's paragraph under "Stages" about
`LEGACY_WEB`. `DASHBOARD_SURFACES_WEB` stays as it is.

**Proof.** The wall check (13 images) after steps 1, 3, 4 and 5; the two
device images are the move's proof for the device screens, the two TV
images for loading and error, the other 11 for tiles and sparklines. For
the theme preview, steps 1 to 5 must leave the `themes-*` and Studio
images passing in all three engines with no retake, and the pull request
runs `exact-compare.ts` on those images once before step 6 (a one-off
proof, not a new suite). `pnpm lint`, the guard tests by name
(`tv-css`, `studio-chrome`, `eslint.layering`, `app-boundaries`).

**Closes** #1256, and #1405's test line; the record's "What stage 6
takes" lines for `globals.css`, the device screens and `LEGACY_WEB`.

### 4. The package (Tasks 5 and 6)

Package and gallery first: Tasks 5 and 6 merge before the Studio tasks
that use them (Task 9 on).

**Task 5: focus, tones and the inline message.**

- **#1457.** Today `packages/ui/src/components/button.tsx` (line 330)
  renders `disabled={disabled || loading}`, so a busy button loses the
  focus while it saves (the Studio's Save, Hide this review, the Goals
  page). At the end a busy button stays focusable: `aria-disabled` and
  `aria-busy`, presses ignored while busy, the spinner announced once.
  With it, the cheap part of review C's note: `DisabledReason` mounts its
  tooltip wrapper only while a reason is active (every `Button` renders
  once more on mount today). The Studio's wider case (focus lost when a
  save makes the editor `inert`) is in `se/session/` and goes with Task 7,
  which owns that folder (section 5).
- **#1443 and #1468 (package part).** One public `InlineMessage`:
  `tone: "muted" | "warn" | "bad"`, an icon by tone (optional), `live`
  (`role="status"` or `role="alert"`, or none), an optional action (for
  "Try again"), children. Its "bad" look is the field error's look
  (12 px, weight 540, the error icon), so one look exists. `Field` (and
  through it `ColorField`) gains a `warning` message drawn by the same
  component, without `aria-invalid`. `ImageField`'s summary row becomes a
  package `MediaField` (or a `Field` slot; the builder picks the smaller
  of the two). Gallery entries for every tone, with and without action,
  and for `MediaField`. `field-message` stays internal.

**Task 6: the rest of the package's list.**

- **#1469 (package part).** `IconButton` gets a link form (`render` or
  `asChild`) and `description` (a second tooltip line, as `Button`
  has). The bar title's type becomes a package part (a `title` slot of
  `StageFrame`'s bar, or a small `BarTitle`). The add-widget tile
  becomes a package part with a token size instead of `text-[11px]`. A
  list row with hover and current states (review mode's) becomes a
  package row, unless an existing package row fits.
- **#1220's package items**, by group (the issue lists each): the README
  "Prop contracts" table brought up to date (`Banner.action`,
  `DataTable` `sort` and `defaultSort`, controlled-without-handler on
  `SplitPane` and `Popover`, the stage 5 components' rows, `valueText`'s
  two types, `railCollapsed`/`inspectorCollapsed` against
  `open`/`onOpenChange`); `FieldLabel`'s lint guard; `Field`'s
  `labelHidden` with `actions`; `CardLink`'s `disabledReason`; stacked
  tabs between 720 and 1,020 px; `Actions besideFields`; 44 px targets
  (breadcrumb links, short tab triggers and segments); Combobox (cue
  overflow at 320 px, value lookups uncapped and not cancelled,
  `typedValues` against `createOption`, search-only props untyped); the
  secret field's six items; forced colours for `SegmentedControl` and
  `Tabs`; `ColorField`, `Switch`, `Radio`, `CardOption` (`disabledReason`
  and the rest); `Input`'s suffix slot; `PageHeaderSkeleton`; the stage 5
  close-out's gallery states (`DropdownMenuContent` `anchor`, a flush
  `Disclosure` option, the ghost danger `Button` focused and disabled,
  `MediaCard`'s title alignment); `valueDescription` with no caller; the
  gallery's `zoom` example.
- **#1405's package items.** A gallery entry for `Verbatim`'s line
  breaking and `DataTableName`'s `verbatim` on both lines; one wording of
  "cannot be reached" across the catalogs.
- **Stage 1's "Stage 5:" lines that are the package's** (record, stage 1
  "Known gaps"): the off `Switch` thumb's contrast in dark; a click on a
  Field's label opening a Select's popup; `SegmentedControl`'s equal
  widths; unit-level interaction tests for the form components and the
  Tabs' keyboard; the tabs' edge fade (tabs added after mount, a focused
  unselected tab, the jump after hydration on phones, right to left); the
  disabled `asChild` Button's inert span (attributes passed and dropped,
  `button.tsx` lines 238 to 262); a Spinner present at first render; focus
  containment at the document; the layer stack (registration order with
  `defaultOpen`, one press dismissing one layer, outside presses after a
  close); the gallery axe exclusion of Base UI focus guards; shortcut
  marks on `<html>`; a notice replaced while focused, a synthetic
  pointermove holding a timer; the raw-colour lint's false positives
  (`"#add"`) and an import naming a test file with its extension;
  `tsc -b` writing an unused `dist` for `packages/ui`; the gallery's
  catalog shipped with every page; gallery token labels wrapping, sections
  stretching, the px values that repeat `tokens.css`.

Each stage 1 line ends in one of three states (my call): fixed with a
test; shown to be fixed already (the commit or test named); or, for a
line that states a limit rather than a fault (right to left, which no
locale uses), recorded with its reason in the close-out.

**Proof.** Unit tests per component (behaviour, `native-attributes`),
gallery images in three engines retaken only for the components changed
and reviewed one by one, axe on the gallery, `prop-naming.test.ts`,
`package-map.test.ts` (for the new public exports).

**Closes** #1443 (Task 5), and the two tasks' own issues. #1457 closes
with Task 7 (its Studio half); #1468 and #1469 with Task 9's sweep.
#1220's items are spread over Tasks 6, 13 and 14; whichever of the three
merges last closes it, its closing comment naming all three pull
requests. #1405's items are spread over Tasks 4, 6, 13 and 15; Task 15
closes it, after Tasks 4, 6 and 13 have merged.

### 5. The Studio's architecture (Tasks 7 to 10)

Order, decided for the owner: contexts and boundaries (#1465); typed
widget families with the shared table and rows blocks (#1472, #1471);
held text, option lists and the inline-message and chrome sweep (#1467,
#1470, #1468 and #1469 app parts); one Undo per action (#1466). Each
later one is cheaper on the earlier one's shape: the families need the
context to read from instead of props; the held-text hook and the option
list hook are written once into the family modules instead of into
today's adapters; Undo's step kinds are set at the few dispatch points
the families leave.

**Rules for every Studio architecture task.**

- Each task leaves the Studio working at its merge: no task merges a
  half-moved region. A move that cannot be finished in one pull request
  keeps the old path working beside the new one, with a test that the
  two agree, and the next task removes the old one.
- The 77 functions keep their tests (constraint 5). The Studio's unit
  tests, its journeys (`e2e/studio-*`, `e2e/support/studio.ts`), the
  `studio` visual suite (no retake, except where a task changes a look
  on purpose and says so: Task 9) and the wall check pass at each merge.
- File size as constraint 14: a file a task creates or splits stays
  under 400 lines; `se/studio-editor.tsx` (435 lines today) is split in
  Task 7, so the root only composes the providers and the frame.
- The reducer (`web/lib/studio-document.ts`, `createStudioReducer`) stays
  the single source of the draft; only Task 7 (saved slides' warnings)
  and Task 10 (step kinds) change its state or actions, test first.

#### #1465: one owner per piece of state; folders that import one way (Task 7)

**Today.** Two contexts (`se/context/studio-context.tsx`,
`se/context/studio-model.tsx`, filled in `se/studio-editor.tsx` lines 193
to 214 and `se/context/use-studio-context-value.ts`) that do not separate
what their comments say: the model provider gets a new object every
render and no consumer is memoised, 17 of the 18 files that read
`useStudio()` also read the model, the "seldom changing" context holds
`incoming` (changes on every pointer move of a palette drag),
`inspectorTab` and `sheet`, and six members are read by nobody outside
`context/` (`catalogs.metrics`, `.models`, `.tables`, `.productApps`,
`.images`, `trackEdit`). `isDirty` (two sorted-key JSON strings of the
document) runs twice per render. Folders import both ways: `context/`
from `inspector/` and `stage/`, `session/` from `inspector/` and
`stage/`, `rail/` from `inspector/fields/` and `stage/`, `phone/` from
every region. Three files find the canvas through
`document.querySelector("[data-editor-overlay]")`
(`rail/use-add-widget-drag.ts`, `inspector/widget-inspector.tsx`,
`stage/stage.tsx`). The saved version has two owners: `state.saved` in
the reducer and `savedSlides` in `context/use-studio-model.ts` (it keeps
`formatWarnings`), updated by hand in two places of
`session/use-studio-save.ts`.

**At the end** (the shape, my call where marked).

- **One model context** (my call): `StudioContext` with the ids, rights,
  `dispatch`, the catalogs with their errors and retries, the draft's
  derived model and the canvas environment, memoised on what it holds.
  `use-studio-context-value.ts` and the second provider are gone; the six
  unread members are gone. `isDirty` is computed once per draft change
  (memoised on the draft and the saved version) and read by the bar and
  the unsaved-work hook.
- **Pointer-rate state in its own store.** `incoming` (the palette drag's
  target) lives in a small external store read with
  `useSyncExternalStore` and a selector, so a drag re-renders only the
  overlay's drop outline and the rail's palette, not the inspector.
  `inspectorTab` and `sheet` stay in the context (they change on a
  person's click).
- **A stage handle.** The stage registers `{ focusCanvas(), canvasRect() }`
  in the context (`useStageHandle()` to read it); the three
  `querySelector` calls are gone.
- **One owner of the saved version.** The reducer's `saved` holds the
  saved slides with their `formatWarnings`; `savedSlides` and the two
  hand updates are gone; `saved` and `reload` are the only ways in.
- **Focus across a save (#1457's Studio half, review A I4b).** While a
  save freezes the editor (`inert` on rail, stage and inspector), the
  element that had the focus is remembered (in `session/`), and after the
  save it gets the focus back when it is still in the page and
  focusable; the heading only as the fallback. Typing in a field, pressing
  Cmd/Ctrl+S and typing on works.
- **The root split.** `se/studio-editor.tsx` keeps only the providers and
  the frame; what it computes today moves to `context/` and `session/`
  hooks.
- **A `shared/` folder** for what several regions use: image state
  (`useStudioImages` and the icon store, today a module-level singleton
  in `inspector/use-image-upload.ts`), rows consent (`use-rows-consent`
  with `personalQuestion`), unreadable labels, target names
  (`useTargetName`), the problems list's model, `reviewConnectionIds`,
  the shortcut list, the page count and page stepper, and the slide row's
  content that the rail and review mode both draw. Pure parts
  (`canvas-keys`, `isTyping`, `DRAG_THRESHOLD`, `MAX_PAGES` with
  `CUSTOM_PAGES`, `ratioOf` with `formatRatio`) move to `web/lib/` as one
  copy each.
- **The boundary, as a lint rule.** In `eslint.config.mjs`, a
  `no-restricted-imports` block per folder of `se/`:
  - `shared/` imports from `web/lib/`, `@netrics/ui`, `web/components/`
    outside `se/`, and nothing else in `se/`;
  - `context/` and `session/` import `shared/` (and `session/` may import
    `context/`); no region;
  - the regions `bar/`, `rail/`, `stage/`, `inspector/`, `play/`,
    `phone/` import `shared/`, `context/`, `session/`; never another
    region;
  - `se/studio-editor.tsx` (the root) composes everything.
    `eslint.layering.test.ts` gets one case per rule that lints a forbidden
    import and expects the error, and one allowed import that must pass, so
    the rule cannot pass by matching no file.

**Proof.** The rule's cases; `pnpm lint` clean; a unit test of the stage
handle (focus after Delete from the inspector menu and from the canvas,
Escape on the stage, the palette drop geometry); a reducer test that
`saved` and `reload` both refresh the bar's "formats to check"; a unit
test and a journey step for the focus after Cmd/Ctrl+S from a field; the
Studio journeys and the `studio` suite unchanged.

**Closes** #1465, #1457 (with Task 5's package half).

#### #1472 and #1471: a typed module per widget type, one copy of the table blocks (Task 8)

**Today.** Adding a widget type costs seven places, two unchecked:
`WIDGET_TABS` (`se/inspector/widget-tabs.ts`, a full `Record`),
`FAMILIES` in `se/inspector/fields/widget-fields.tsx` (a `Partial`; a
missing family draws an empty tab), group names as free strings, 22
`props.widget as` casts in `widget-fields.tsx` (17 of them
`as Of<"x">`; none elsewhere in `se/`) with a repeated
`key={props.widget.id}`, about 300 of
`widget-fields.tsx`'s 613 lines of adapters between the optional-
everything `WidgetPanelProps` bag and each family's own contract, 11
copies of `dispatch({ type: "updateWidgetOptions", … })`. `"type"`,
`"position"` and `"fitCheck"` are names no renderer reads; `tabOf` and
`LAYOUT_GROUPS` are read only by the test; the filter exclusions are a
movable group for four types and drawn inline for four others. Between
the table-bound measure and the rows editors: the pinned table
resolution twice (`use-table-pick.ts`, `rows-source.tsx`), the pin
status twice, two ways to bind a table with its proposed mappings
(`tableEdit`, `pickTable`), `dimensionOptions` twice, two app pickers
with different "All apps" sentinels and words, two period Selects;
`TablePickScope` feeds a fake table widget (`noTable`) to every widget so
hooks keep their order; the rows editor builds a `StudioEnv` by cast.

**At the end.**

- **One module per type** under `se/inspector/families/` (one file per
  `WidgetType`), each exporting a `Family<T>`:
  `{ data: Group<T>[]; style: Group<T>[] }` (the first tab is called
  Content for types without data, as today), where
  `Group<T> = { id: GroupId; render(ctx: FamilyContext<T>): ReactNode }`
  and `FamilyContext<T>` is one typed object: the widget narrowed to
  `T`, `dispatch`, `updateOptions(patch, step?)`, `slideId`, and what the
  context offers. The registry is a mapped type,
  `{ [T in WidgetType]: Family<T> }`, so a missing type does not compile.
  `GroupId` is a union, so a misspelt group does not compile.
- `WIDGET_TABS` is derived from the families (no second table). The
  Layout tab and the Type field are the inspector's, not groups; `tabOf`,
  `LAYOUT_GROUPS` and the unread names go. The filter exclusions are one
  shared group that every data family places in its `data` list.
- `WidgetPanelProps` and the adapters are gone; the 22 casts and the
  repeated keys are gone (the inspector keys the panel by widget id once).
- **Shared table blocks** under `se/inspector/fields/table/`:
  `useBoundTable(ref, version)` (listed table, preparation, output,
  versions, pin status, the stand-in for a removed output, unresolved),
  one `PinStatus`, one table edit that binds a table with its proposed
  mappings as one dispatch; one `dimensionOptions`; one `AppPicker` with
  one sentinel and one set of words; one `PeriodField`.
  `TablePickScope`, `noTable` and the `StudioEnv` cast are gone: a family
  module calls the hooks it needs unconditionally, and the rows editor
  reads the canvas environment from the context (with the filter values
  the canvas uses).
- What a type still needs outside the inspector (`convertWidget`,
  `documentProblems`, `STUDIO_MIN_WIDGET_SIZE`, the `widget-<type>` icon,
  the canvas renderer) is held by a test that fails when a `WidgetType`
  lacks any of them.

**Proof.** Typecheck (the registry and group ids); the families' unit
tests moved with them and green; `widget-tabs.test.ts` replaced by a test
of the derived tabs and the per-type completeness test; the rows editor's
and table measure editor's tests run against the shared hook; the Studio
journeys and the `studio` suite unchanged.

**Closes** #1472, #1471.

#### #1467, #1470 and the sweep (Task 9, after Tasks 5, 6 and 8)

**Today.** Unfinished text is held five ways (`inspector/use-number-text.ts`
and `use-held-text.ts`, the same 30 lines twice; a private `useHeldText`
and a `hold()` helper in `inspector/dashboard-tab.tsx`; the registry used
directly in two `FormatField` adapters, `fields/measure-formats.tsx` and
`fields/rows-columns.tsx`; the formula draft through an
`onFilterDraftChange` prop; `useUnfinishedText` in
`session/unfinished-texts.ts` has no caller). The
`noItems`/`subscribeNone`/`useSyncExternalStore(registry…)` block is in
12 files. "This list could not be loaded" is solved four ways (`useLoaded`
with a local revision counter in four files, `useCatalogFailure`,
`modelsFailed`/`tablesFailed` props of two types, `usePreparationVersions`)
and shown three ways. About 60 notes, warnings and errors under fields
are styled by hand (`text-[13px]` 47 times in `se/` outside tests; `role="alert"` and
`role="status"` paragraphs in about ten files). Chrome built beside the
package: review mode's bar, the icon link twice, the rail's
`aria-disabled` icon button, the add-widget `TILE`, review mode's list
row, the rail's `TextLink asChild` around a raw button.

**At the end.**

- **One way to hold text.** `useHeld<T>({ key, value, at, parse })` beside
  the registry, with `useRegistryEntry(key)` and `useUnfinishedItems()`;
  one `HeldFormatField` for both format adapters; the formula draft goes
  through the registry; the two hooks, the private copy, `hold()`,
  `useUnfinishedText`, `clearWidget` and the 12 copied blocks are gone. A
  held empty value has its own issue words ("Enter a name.") where
  "Finish or clear" does not fit (the Name, the Default duration).
- **One way to load an option list.** `useOptionList(key, load)` returns
  `{ options, status, error, retry }` (status `loading | ready | failed`),
  caches by key for the session, and is shown one way: the control's
  `loadError` with its retry, which `Select` and `Combobox` both have.
  One set of words, in one catalog place ("could not be loaded", "Try
  again"); two retry buttons visible at once have distinct names. The
  four `useLoaded` copies, the failure props and their two types are
  gone. A measure widget says when the published models failed to load.
- **The sweep.** Every hand-built note, warning and error line in `se/`
  is an `InlineMessage`; `ImageField` uses `MediaField`; the chrome of
  #1469 uses the package parts from Task 6. The Studio's chrome guard
  (`studio-chrome.test.ts`) fails on `role="alert"` or `role="status"` on
  a hand-built paragraph, on `text-[13px]` and `text-[11px]` in `se/`,
  and on `iconButtonClasses` used outside the package; each with a
  self-test.

**Proof.** Unit tests of `useHeld` (hold, release, Undo restoring a
dormant entry, Save refused while held) and `useOptionList` (load, fail,
retry, cache); the guard's cases; the `studio` suite (the inspector's
lines now in the package look: these images are retaken in this task and
reviewed one by one, since the look changes on purpose; the wall check
is not touched); the Studio journeys.

**Closes** #1467, #1470, #1468, #1469.

#### #1466: one Undo per action (Task 10)

**Today.** The reducer joins an edit with the one before when their keys
match (`lib/studio-document.ts`, `edit()`), and the key is the sorted
patch keys. A family's discrete choices share one patch shape, so one
Undo takes back a whole group: three measures, two groupings and the View
switch on a measure widget go with one Cmd/Ctrl+Z. `{ binding, options }`
for model- and table-bound measures, `{ binding }` for rows, items and
state, `{ dimensions }` for a metric's filter rows, `{ background }` for a
slide's image and dim. A rows widget's source switch with proposed
mappings is two undo steps; `edit()` records an edit that changes
nothing. `step: "own"` exists on `updateWidget` and `updateSettings` as an
opt-out.

**At the end.** Joining is opt-in. An action joins the one before only
when it says `step: "typing"` and touches the same field of the same
target; everything else is its own step. In plain words, per editor:

| Editor                                | One Undo takes back                                                                                                                                | Joined while it goes on                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Measure (model- or table-bound)       | one measure picked or removed; one group-by tick; the time grain; one applied filter; one exclusion; the click target; the View switch; one format | typing in a label, a format's text, a formula        |
| Rows                                  | the source switch with its proposed mappings (one step); sort; direction; limit; one column added, moved or removed; a heading toggle              | typing in a column heading                           |
| Items, state                          | each choice (source, dimension, limit, image fit)                                                                                                  | typing in a text field                               |
| Metric, compare, gauge, review        | each pick (metric, period, app, goal); one filter row added or removed; one filter value                                                           | typing in the title or a number                      |
| Text, clock, countdown, status, image | each choice                                                                                                                                        | typing in the text, a target date's text             |
| Slide tab                             | the background image; one scope choice; show on screens; the logo                                                                                  | the dim slider while dragged; the name; the duration |
| Filters tab                           | a filter added or removed; one mapping; one orphaned mapping removed                                                                               | typing in a label                                    |
| Dashboard tab                         | theme; accent; project; logo; each rotation choice                                                                                                 | typing in the name, a duration, the accent's hex     |
| Layout tab                            | each Hide, Looks good, page move                                                                                                                   | typing in a position or size number                  |

A typing run ends when the field loses the focus or another action
comes. An edit whose value equals the current one records no step. An
effect never writes to the draft (the metric binding's scope name,
`metric-binding.tsx`, moves to the event that picks the scope). Removal
notices keep working: their Undo takes back exactly the removal, by the
reducer's `revision`.

**Proof.** Reducer tests: joining only for `"typing"` on the same field;
a no-op records no step; the source switch with mappings is one step.
Per editor, a unit test that does N discrete actions and needs N Undos.
A journey with #1466's scenario (three measures, two groupings, View
switch; one Undo takes back the View switch only). The tests that pinned
the old grouping are changed and listed in the pull request (constraint
5).

**Closes** #1466 (and #1455's "step: own for other removals" line).

### 6. The Studio's behaviour leftovers (Tasks 11 and 12)

After the architecture tasks, so each fix lands once, in its final home:
both Task 11 and Task 12 start after Task 10 has merged (Task 9 rebuilds
the chrome Task 12 fixes; Task 10 changes the Undo and Redo the bar's
items touch). Three items of Task 12 do not depend on Tasks 8 to 10 and
may go as its first pull request right after Task 7: #1463 (the route's
`studio/load.ts`), #1461 (the canvas box in `se/stage/`) and the
`/gallery/studio-states` addresses. Everything else waits; the longer
path is accepted. Every line of #1455 is checked against the tree first: a line already
fixed by Tasks 7 to 10 is ticked in the issue with the commit that fixed
it.

**Task 11: inspector and editors.** #1455's groups:

- images: a stale server message after a failed upload; Remove on an
  image field without an Undo notice; Undo bringing back a reference to a
  just-deleted library image (`use-image-upload.ts`);
- Layout: a held number that becomes free still blocking Save;
  `pendingPage` not cleared when the shown slide changes; Save as copy
  checking only unfinished texts, not the draft's problems;
- data editors: a metric filter's dimension Undo leaving an empty row and
  moving the filter to the end; a new widget's rows re-sorted at first
  Save; "Save as measure" moving the focus; a gone metric hiding stored
  filters; the number formats' four items; the rows version field never
  setting the personal-field asker; "At most 20." repeating its label; a
  problem's link focusing nothing while a pinned version's fields load or
  failed;
- filters: Reset leaving an invalid range text;
- goals and reviews: the shared confirmation without an opener in Safari
  and Firefox; "Try again" disappearing with the focus on it; "Hide this
  review"'s `hiding` across a source change; a goal created during a save
  (check first: not verified);
- inspector: issue links finding fields by ids that are not unique
  (`inspector-layout-<edge>`, `inspector-slide-duration`); emptied Name
  and Default duration words (done by Task 9 if so); a widget problem
  always leading to the Data tab; metric filter row and orphaned mapping
  removals without an Undo notice;
- from the #1474 re-review: a refused Alt+Arrow moving the focus once;
  Remove value's leftover focus; a custom format's problem link dropping
  held Layout texts; the focus wait after a save never cancelled; the four
  test gaps; focus after Delete widget in WebKit and Firefox.

Also the stage 5 lines without an issue that are the inspector's: the
Layout tab's tests of `confirmPlacement` and the page Select; the
"Saving…" reasons and Customize's description; `ScrollRow`'s bound test;
the filter labels' exactly-once test and their cost on phones; the number
format code's stale comments and guards; the goal flyout's and filter
rows' list structure for screen readers; pictures of the seven editors'
tabs, the tablet slide-tab peek strips, the German tablet rows picture.

**Task 12: bar, rail, stage, Play, review mode, the gallery page.**

- #1455's bar and editor groups: Play, Undo and Redo disabled without a
  reason (this changes `bar/studio-bar.test.tsx`, which pins the old
  behaviour; listed in the pull request); Make primary and the banner's
  "Try again" doing nothing offline (disabled with Save's reasons
  instead); a check's answer applied after Save re-enables
  (`lib/studio-pending.ts`: apply before settling); review mode not inert
  while saving; a server refusal banner that cannot be dismissed and hides
  the others; the rail drag measuring rows at its start (scroll during a
  drag, no auto-scroll); "Saving…" while the personal-field question is
  open; Cmd/Ctrl+S during a canvas drag refusing the drop silently; the
  review mode's switch reading its hold at event time (a read during
  render; with it the hold written in an effect, closed by a layout
  effect); review mode's MutationObserver on the whole document; the
  `studio-image-journey` "next tile" step that tests the last tile; the
  tablet sheet chevron's `aria-expanded`; the "Open dashboard page" link
  and the four hand-built `/workspaces/${id}/data` links built from the
  links modules.
- **`/gallery/studio-states`** (my call): it stays reachable like the
  rest of `/gallery`; its error state gets real addresses instead of
  `/workspaces/undefined/…`.
- **#1456** (Play on touch): the swallowed tap flag cleared on a swipe; a
  tap during the fade not swallowed; "Try again" with a reading state; a
  browser test of the touch path and of the More menu below 1,280 px;
  Android's controls hidden again after a tap (focus).
- **#1461** (chart and table scroll areas take tab stops in the Studio's
  canvas), decided for the owner: fixed on the Studio's side. The canvas
  is a picture in the editor; the overlay is what a person works with. A
  chrome wrapper around `.editor-canvas` alone (inside the canvas box,
  beside the overlay) is `inert`, so nothing in the canvas takes a tab
  stop or a pointer event. The `.editor-canvas` element, its classes,
  inline styles and `tv.css` do not change. Proof: the wall check (the
  `studio-canvas-*` images through the harness, which renders the same
  canvas box), `studio-canvas-inherit`, a keyboard journey that tabs from
  the stage head into the overlay with no stop inside the canvas.
- **#1462**, decided for the owner: a soft hyphen (U+00AD, written
  `"Widget hinzu\u00ADfügen"`) between "hinzu" and "fügen" in
  `web/messages/studio/de.ts` (line 98), so it breaks at the syllable in the 88 px rail. The German
  rail pictures are retaken: `studio-conflict-laptop-de-*`,
  `studio-save-refused-laptop-de-*` (four images) and every other German
  picture with the 88 px rail (found by searching the `studio` suite's
  names, listed in the pull request).
- **#1463**: each failed list read of the Studio's route gets its own
  reference (today only the dashboard read gets
  `STUDIO_UNREAD_DIGEST-…`, `studio/load.ts` lines 106 to 121).
- The stage 5 "Known gaps" items of these regions: `StageFrame`'s
  server-render and focus tests; the keyboard journeys' per-stop checks;
  the tablet sheet's scroll behind Choose image (cause found, or the spec
  that pins it says why).

**Proof** for both tasks: a test that fails on the old code for each
fixed line (constraint of `CLAUDE.md`); the `studio` suite with the named
retakes only; the wall check where a task touches the canvas box (#1461).

**Closes** #1455, #1456, #1461, #1462, #1463.

### 7. Shell, Admin, entry, Data and Build pages (Tasks 13 and 14)

**Task 13: shell, entry, Admin.**

- **#1458.** Today `ws/layout.tsx` (line 40) reads connections and
  projects in one `Promise.all` with no fallback, so a failed projects
  read fails the whole page; pickers treat an unknown list as empty
  (`projectScope(activeProjectId, [])`). At the end the projects read
  degrades: the shell renders, the project switcher shows its load error
  with a retry, and nothing treats an unknown list as an empty one.
- **#1393** (decision 6). `app/global-error.tsx` shows its heading, its
  line and its button text in English and German together, each block
  with its own `lang`, English first, the reference once. No catalog
  provider (it still renders without the root layout). Proof: a unit test
  in both orders of the document's language, and the forced first-load
  failure of the issue in a production build showing both languages.
- **#1404** (layers and refresh): a refresh already in flight when a
  URL-state flyout opens; the notice bar while a layer is open (kept
  usable, or the limit written in `packages/ui/README.md`); the inert
  exception limited to the announcers plus a unit case with a button in a
  live region; `scrollable-region-focusable` checked on the layer only;
  the two risks checked and either fixed or shown not to happen.
- **#1405's entry and Admin items**: states for a person signed in as
  another account (reset page, an invitation that closes after sign-up);
  the confirm landing on the shared entry form lifecycle; three pending
  buttons with labels; one way for a session that ends mid-form; signed-
  out pages decided by the session, not a path list; German screenshots of
  the confirm flow with a long address on a phone; one entry part for the
  muted line typed three times; one helper for a refused action (six
  handlers, Settings' 403 and 404 included); one header line pattern
  (count, role), Projects with its role line. The single wide "Active"
  tile on Projects stays as it is (the owner's taste; "Open for the
  owner").
- **#1232**: the leave guard asks before a jump through the history list
  (the Navigation API re-arm), with a browser test of the router variant;
  with it #1220's leave-guard lines (split `leave-guard.ts`, the "mark it
  again" effect, the nine Data connection forms registered without
  `{ history: true }`, so Back does not ask today, the products page's
  guard).
- Stage 1's shell lines: raw px sizes in the shell and the 11 px
  `eyebrow`; `ShellPalette`'s unit test; the palette reading the phone
  size once per render and rebuilding its commands on every render;
  `app-shell.test.tsx`'s fixed attribute order; the flyout footer journey
  checking height only; open-menu baselines showing the popover alone;
  scroll restoration without the Navigation API (a limit: recorded); two
  300 ms waits in `shell-navigation.spec.ts` and the 20 and 50 ms sleeps
  in three unit tests replaced by waits on a condition.
- Stage 4's demo data: the fixed failure sentence names whether trying
  again can help (my call; the server's answer kind decides).

**Task 14: Build and Data pages.**

- **#1372**: `components/data/use-list-return.ts` and
  `components/data/model/use-item-flyout.tsx` stop reading `DataTable`'s
  markup (they use the table's API); their two entries in
  `eslint.layering.test.ts` (lines 474 and 475) go.
- **#1182**: a cast step of a preparation shows its rejected-row count.
  Today the preview contract already returns `rejectedRows`
  (`packages/contracts/src/data-processing.ts`, line 623), but one number
  for the whole preview, not per cast step, and the web shows it nowhere.
  At the end the editor's preview shows the count at the cast step that
  rejected the rows (and the issue's "a way to see examples"). If the
  count is needed per step, it is added to the contract as an optional
  per-step field (additive) in Task 17, and Task 14's part waits for it.
- **#1220's page items**, by group (the issue lists each): Themes list
  (pending focus after delete, the notice tested on a mock, the discard
  question's Escape, empty wide slots); Goals (the metric and filter
  pickers' retry, the deleted id kept in the URL, `?goal=new` Back
  reopening an empty flyout, the `dimensions` message); `DataTable`'s
  empty "Status" header on phones and the screen flyout's items;
  `SlideThumbnail`'s empty slide as a black block, archived cards that
  look live, the "1 slide" pill, the Overview's black thumbnails; the
  template install wizards (409 banner without a new-setup action, the
  restored Done name, press-gate edges, layouts, lost Forward, Done URL
  pushed after leaving); App Portfolio (two Banners, `phoneLabel`, the
  reload line, save in flight on Leave, loops); developer products (nouns,
  unused href, assertions, column headers wrapping); Templates (cards on
  wide windows, up to four Banners); "Use latest inputs" and Restore on
  409; "No draft is published yet." after a manual publish and the
  update flow's wording; the stage 3 review's adoption items
  (`useUntilLeft`, one `useFocusAfterRemoval`, `TextLink`, `roleReason`,
  `useSaveConflict`, `codeIs`, hrefs in `build-links.ts`, `isPlainClick`);
  the record's three stale mentions of #1327; the live pass's layout
  items. Copy items that are a wording choice (one wording per kind, the
  long pricing label) are done with the builder's best wording and listed
  for the owner's look.

**Proof.** A test that fails on the old code per fix; the `build`,
`admin` and `pages` visual suites retaken only for the pages changed and
reviewed; the journeys of the touched areas.

**Closes** #1458, #1393, #1404, #1232 (Task 13); #1372, #1182 (Task 14);
#1220 when the last of Tasks 6, 13 and 14 merges; each task's own issue.
#1405 is closed by Task 15 (section 8).

### 8. Server (Tasks 15 to 17)

One lane, in order, because each touches the contract and
`packages/contracts/openapi.json` (regenerated with `pnpm openapi`,
checked by `pnpm openapi:check`). Every contract change is additive
(constraint 10). Fixes that exist on `main` too (#1341, #1367) are made
here, not hotfixed to `main` (the standing rule; "Open for the owner").

**Task 15: logs and retention.**

- **#1341.** Today `apps/server/src/log-serializers.ts` scrubs query
  values only for database errors; the request log writes URLs with
  tokens in them. At the end the request serializer writes a URL's path
  and its query parameter names, every value replaced; a test with a
  token in the query proves no value reaches the log.
- **#1367.** Today `apps/server/src/mail/mailer.ts` (line 90) logs
  `{ to }` when SMTP is not configured, and the failure path likewise. At
  the end neither line names the recipient; a test captures the log.
- **#1405, server.** Today, re-read from the issue and the code: rows of
  `email_confirmation_sends` (account, kind, client address, time) are
  already pruned on every write: each send deletes every row older than
  `EMAIL_SENDS_KEPT_MS` (24 hours, `apps/server/src/auth/email-budget.ts`,
  `takeEmailSend` in `packages/database`). The resend route
  (`POST /v1/me/email-confirmation`) and the address change already have
  a budget per account and per client address (5 in 15 minutes). What is
  really missing is two things. First, rows stay when no further send
  happens on an installation, so the last day's client addresses can be
  kept indefinitely: the scheduler's retention deletes rows older than
  `EMAIL_SENDS_KEPT_MS` as well, through the repository's pattern for it
  (a migration that replaces the `SECURITY DEFINER` function
  `prune_security_records` of migration 0029, called from
  `packages/database/src/security-retention.ts`, with the count in its
  result). Second, the token route `POST /v1/email-confirmation` has no
  limit per client address: it gets one (my call), through the same
  client-address resolution (`request.clientIp`, trusted proxies
  included), its numbers the builder's, stated in the pull request.

**Task 16: lost answers and duplicates.**

- **#1363 and #1370** (my call for #1370, from the controller: one
  mechanism). `POST /v1/workspaces` and the project create route accept an
  `Idempotency-Key` header (a client-made UUID). The keys live in **one
  separate table** (the controller's call), not in columns of
  `workspaces` and `projects` (which have no creator column today,
  `packages/database/src/schema.ts`). Each row holds: the key; the route
  (a fixed name per create route); a fingerprint of the request body (a
  hash of its canonical form); the id of the created resource; the
  creating user; the workspace where one exists; the time it was made.
  It is unique on (creating user, route, key). Row-level security like
  its neighbours: a row with a workspace is visible under the
  `app.workspace_id` setting as workspace rows are; a workspace create's
  row has no workspace yet and is keyed on the creating user, visible
  under the `app.user_id` setting as the user-scoped policies already
  read it. The key row and the created resource are written in the same
  transaction. A repeat with the same key and the same fingerprint
  answers the first result (same status, the resource read again); a
  repeat with another fingerprint answers 422 `idempotency_key_reused`;
  two concurrent requests with one key make one resource (the second
  waits on the unique index, then answers the first result). Rows older
  than 24 hours are deleted by the scheduler, through the pattern the
  repository already uses (a migration-defined `SECURITY DEFINER` prune
  function called by the scheduler, as `prune_security_records`; the
  builder extends one or adds one). The web forms (new workspace page
  and flyout, new project flyout) send one key per form instance and
  drop the client-side re-read of #1360. One migration: the table, its
  policies and the prune function.
- **#1397.** `POST …/demo` answers with the existing demo when there is
  one, inside one transaction with a lock per workspace, so two tabs make
  one demo.

**Task 17: the data API.**

- **#1170.** Manual tables refuse an empty or blank key value with 400
  `data_key_invalid` and a duplicate key with 409 `data_key_not_unique`
  naming the key and its value; contract tests; the web shows both in
  the reader's language.
- **#1161.** `GET …/custom-api/definitions/:id/connections` returns each
  connection with its state (the shape of the connections list); the
  definition's tab reads it instead of joining the workspace's whole
  list.
- **#1306.** The template installs list parses each row on its own; an
  unreadable row is reported as one unreadable entry, the rest is shown.
- **#1322.** The cause of the 409 `version_conflict` on a template
  update's apply is found and fixed; then the browser retry on the
  products page (#1321) goes. #1282 is closed with it if its remaining
  cause is this one (the issue says one of its two causes is); if not,
  #1282 is a flake of `developer-products-journey` and Task 19 owns it.
- **#1054.** `readSourceConnections` orders its rows (by a stable key the
  builder names), so widget source notices come in a fixed order. A
  surface behaviour: the wall check before and after.
- **#1146.** Deleting a model no longer takes a table-wide lock. The pull
  request starts with a short design note (what is locked, for how long,
  what a concurrent sync sees); a load test in the server suite shows the
  "try again" answer gone.
- #1182's count, if the API lacks it (Task 14).

**Proof.** Server tests per fix (a failing test first); contract tests
offline; `pnpm openapi:check`; each migration tried on data in the
previous shape; the `migrations` job.

**Closes** #1341, #1367, #1405 (Task 15, after Tasks 4, 6 and 13 have
merged); #1363, #1370, #1397 (Task 16); #1170, #1161, #1306, #1322,
#1054, #1146, and #1282 when #1322 explains it (Task 17); each task's
own issue.

### 9. CI and tests (Tasks 18 and 19)

**Task 18: CI work.**

- **#1263** (build once): one `build` job whose output is an artifact the
  e2e shards and visual legs use; the Playwright browser cache; every
  action pinned by SHA (already the rule); the required check names
  unchanged (`check`, `docker (amd64)`, `docker (arm64)`, `e2e`,
  `migrations`, `selfhost`, `visual`, `web-build-env`, `netrics-tv`); the
  durations before and after in the pull request.
- **#1373**: the `selfhost` job walks first setup through the web page
  headlessly; the setup token is never printed.
- **#1383**: a check (in `check`, or a Swift test) that fails when a file
  the Swift tests read is outside `netrics-tv-changes`'s path filter; a
  comment on the decision job says so.
- **#1260** (dev-mode journeys): the review's list first (the warm-up
  checks the session cookie and does not give up silently at 60 s; the
  `::warning` title is not cut at the comma; the script has its own
  deadline of about 5 minutes and writes its result line and annotation
  when it stops; a signal before the first server starts is handled).
  Then the count: 20 consecutive clean runs of the step, counted on stage
  6's own pull requests into `redesign/web-ui` after this task merges
  (the issue's criterion, unchanged). Met before the close-out: the step
  becomes blocking (`continue-on-error` and the outcome-based upload go)
  and the issue is closed. Not met: the step goes to `main` non-blocking,
  and the criterion is restated for `main`: 20 consecutive clean runs on
  pull requests against `main`; the issue moves to the next milestone
  (my call; "Open for the owner").

**Task 19: the unstable tests, by cause.** Each gets its root cause, a
fix, and a test that shows the fix (for a race: the race forced). No
retry, no wider timeout without a cause, no skip.

- **The first run's pairing step** (`e2e/first-run-journey.spec.ts`,
  #1392 row 6): the most frequent, 11 sightings in stage 5. Suspected: the
  Screens list read before the pairing lands. The wait is on the pairing's
  own answer.
- **`settings-delete-question-*`** (`e2e/visual/admin.visual.spec.ts`,
  Chromium and WebKit, #1392 row 7): still about 1 % across 2,000 px after
  the scroll fix.
- **#1424**'s rest: the visual helper `stopClock`
  (`e2e/visual/surface-clock.ts` lines 74 and 75) computes its target
  before the call, as the journeys did; it uses the journeys'
  `pauseClockSoon` pattern.
- **#1392's other rows**: `dashboards-menu-phone-en-dark` (11 px),
  `connections.test.ts` "leaves out values of 0", `data-workspace-journey`
  line 221, `step-error-journey`, `shell-page-header`'s overflow link, the
  Firefox gallery crash, `vercel-projects-journey`,
  `connection-tabs-journey` line 200, `shell-layers.spec.ts` line 510,
  the 16 server and database files under load, the `field-formats` 5 s
  timeout.
- **#1282** (`developer-products-journey`'s stale status text), if Task
  17's fix of #1322 does not explain it.
- **#1312** (phone top bar strip re-rendered after a layer closes; the
  exact compare back), **#1313** (shell popover snapshots depending on the
  page behind), **#1290** (`data-workspace-journey` Back before the form
  is clean), **#1323**, **#1324**, **#880** (an unhandled serialization
  rejection), **#1087** (`kiosk-client.test.ts` under parallel load),
  **#1114** (suites depending on the wall clock).
- Without an issue until now, each filed in Task 19 when picked up: the
  `selfhost` job's Caddy port bind; `custom-api-journey`'s file chooser
  timeout; `measure-fit-journey` pressing Home before the popup is ready
  (cause known); the WebKit gallery screenshot timeout; `slide-scope-
journey`'s store install 409 (with #1322); `tv-mode-empty`'s 3 px under
  load; the first-run viewer journey making its viewer by demotion instead
  of an invitation (fidelity).

Not a flake and not in scope: GitHub having no `xcode-27` runner, a
registry's 503 on download. These are recorded when met, with the run.

**The bar for the merge** (the controller's call): **three consecutive
clean full runs** on the final pull request's final head, every job,
every engine. Run 1 is the pull request's own CI on that head. Runs 2
and 3 are deliberate full re-runs of all jobs ("Re-run all jobs") on the
same head, started as proof after run 1 passed; their run URLs, with run
1's, are written in the record. This is not re-running a failed check:
any failed job in any of the three runs blocks the merge until its cause
is explained and fixed, and the count starts again at 1 on the new head.
If `main` moves during the count, Task 22 takes `main` again (a new
head) and the count starts again at 1. A job that waits for a runner
(`netrics-tv` and the `xcode-27` runner) is waited for; it is not a
failure. Playwright already runs with `retries: 0`.

**Proof.** Per flake, its forced reproduction before the fix and its
pass after; across the stage, the ledger of failures on stage 6's pull
requests (in the close-out).

**Closes** #1263, #1373, #1383, #1260 (or carried, as above) (Task 18);
#1392, #1424, #1312, #1313, #1290, #1323, #1324, #880, #1087, #1114, and
#1282 unless Task 17 closed it (Task 19); each task's own issue.

### 10. Owner findings (intake, and Task 20)

The owner reviews the Studio hands-on now: on a real iPad (select, move,
resize, the sheet, the rail), a real iPhone (the slide sheet with the
keyboard, #1273), Play full screen in Safari and Firefox, a file dragged
onto Choose image, VoiceOver once through the canvas, a trackpad drag at
1,920 px, and the look in both themes and languages at the four widths.

- **Intake.** Each finding is an issue in milestone 18 with the label
  `owner-review`, titled by what the owner saw. The controller answers
  within the day with a comment naming the task that takes it: the open
  task whose area it is, if that task has not merged; otherwise Task 20.
- **Task 20, "Owner findings".** Starts after Tasks 2 to 19 have merged
  and takes every open `owner-review` issue, in one or more pull
  requests by area. A finding that needs an owner decision is asked as a
  question with a recommended answer first.
- **Cut-off.** The close-out starts when no `owner-review` issue is open,
  or the owner has marked the open ones "after the merge" (they move to
  the next milestone). A finding filed during the close-out goes to Task
  20 again, or the owner marks it "after the merge".
- **#1273.** If the iPhone check shows the keyboard covering the sheet's
  Done or a flyout's field, the sheet sizes itself from `visualViewport`
  (Task 20); the three texts about the Flyout's opening focus on touch
  are made to agree either way.

### 11. The close-out (Task 21)

**At the end.**

- **Full checks.** CI on the close-out's pull request runs every job,
  every suite in every engine (gallery, `build`, `admin`, `studio`,
  `pages`, `tv-safety`), and passes on its first run. Locally: format,
  lint, typecheck, unit tests, the guard tests by name, the web build
  check, the OpenAPI check, the journeys in both languages, the mail
  journeys. No `test.fixme` (`grep -rn "test.fixme" e2e` prints nothing).
- **The wall check**: 13 images exact; `exact-pending.ts` empty;
  `git diff 5adbb7e3 -- e2e/visual/__screenshots__/tv-safety*` shows
  exactly the two added images and no modified one.
- **`netrics-tv`** runs on the whole branch's change set (the close-out's
  pull request touches `ci.yml` or the job is dispatched), on the
  `xcode-27` runner, green.
- **The spec walk**: every "At the end" of this document checked against
  the tree with its proof, both languages and themes, four widths,
  keyboard; the result in the record.
- **The record's "Stage 6 close-out"**: what was done, the baselines and
  engine time, the flake ledger of the stage, the candidates kept in
  `tv.css` with their reason, every issue closed with its reason, and the
  **migration list** that ships with the merge, in order:
  `0110_sync_runs_workspace_index`, `0111_custom_api_definition_drafts`,
  `0112_failed_syncs`, `0113_email_confirmation`,
  `0114_terms_acceptance`, and stage 6's from 0115 (the retention
  function, the idempotency table, any other), each with what it
  does and whether it needs an order (all run with the API's release,
  before the web app).
- **Documents.** `CLAUDE.md` ("Web UI": no `globals.css`, no
  `LEGACY_WEB`; "Visual checks": 13 images); `packages/ui/README.md`
  (the new components, prop contracts, known limits); the milestone
  README's status line; `docs/release.md`'s branch protection paragraph
  (set or not, with the date).
- **The owner's checks**: every "blocking the merge" line under "Open for
  the owner" answered, with its date in the record.

### 12. The merge (Task 22) and after it (Task 23)

**Preconditions.** Task 21 done; no open pull request into
`redesign/web-ui`; no `owner-review` issue open unless marked "after the
merge"; every "blocking the merge" line under "Open for the owner"
answered (among them: no migration landed on `main`, and the hosted
release deploys the API before the web app); branch protection set by
the owner (below).

**Take `main` again.** Right before the final pull request, `main` is
taken into `redesign/web-ui` once more, the same way as in Task 1: a pull
request into the branch, full CI, merged with "Create a merge commit"
(`ci.yml` resolved as in Task 1 if `main` moved again), so the final pull
request is up to date, as the ruleset requires. Proof:
`git merge-base --is-ancestor origin/main origin/redesign/web-ui` exits 0. If `main` gained a migration, the renumbering task of constraint 11
comes first.

**The owner's settings** (Settings, Rules, Rulesets, a branch ruleset on
`main`), as prepared in the record ("Branch protection for `main`") with
one change:

- restrict deletions; block force pushes;
- require a pull request, 0 approvals; **allowed merge methods: merge and
  squash** (for this merge; rebase stays off, as the repository has it);
- required checks: `check`, `docker (amd64)`, `docker (arm64)`, `e2e`,
  `migrations`, `selfhost`, `visual`, `web-build-env`, `netrics-tv`
  (recommended as required: the final pull request changes its paths, so
  it runs and must pass); `signing` optional; `Proof` not required;
- require branches to be up to date;
- bypass: the owner only. The merge does not use the bypass.

**After the merge**, the owner edits the ruleset's allowed merge methods
to **squash only**, so every later pull request follows `CLAUDE.md`'s
rule. `delete_branch_on_merge` stays on: GitHub deletes
`redesign/web-ui` when the pull request merges; its history is in `main`
through the merge commit.

**The pull request.** `redesign/web-ui` into `main`, titled "Web UI
redesign (milestone 18)", its body naming the six stages with their
specs, the migrations, the deploy order and the owner's checks. Three
clean full runs (section 9). Merged with **"Create a merge commit"**,
the commit titled "Web UI redesign (milestone 18) (#<number>)".

**What `main` does with it** (`docs/release.md`, "Flow"). `ci.yml` runs
every job on the push. `release.yml` (concurrency `release-production`)
verifies (full checks, migrations against a throwaway database with the
re-apply check), builds the server and web images once per platform,
checks them, publishes the multi-arch indexes tagged with the merge
commit, signs and attests, and dispatches a release candidate to the
hosted service's private repository. As `docs/release.md` says, the
hosted release then runs the migrations with the candidate server image,
deploys in order ("API/web, then worker/scheduler"), health-gates the
rollout and smoke-tests the commit.

**The requirement.** Stage 6, with stages 2 to 5, carries migrations and
API changes the new web app depends on (the record, "Contracts, schema
and the merge to `main`"), so the API must be live before the web app.
The public description does not say whether "API/web" means one after
the other. The owner confirms, before the merge, that the hosted release
deploys the API before the web app ("Open for the owner", blocking).

**Confirming the deploy.** The API's `/health/live` and the web's
`/healthz` both report the merge commit (`X.Y.Z+<first 12 characters>`
as the version, the commit as `commit`). If the hosted service uses the
terms addresses, they are set only after the new web app is live (the
record, "Stage 4 at the merge"). A sign-up and a TV wall are looked at
once on the hosted service.

**Task 23, on `main`, a normal squash-merged pull request:**

- `ci.yml`: every `redesign/web-ui` trigger and condition removed, found
  by `grep -n "redesign/web-ui" .github/workflows/*.yml` at that time
  (at 5adbb7e3: the branch in `on.push.branches` and its comment, twelve
  job conditions `github.ref != 'refs/heads/redesign/web-ui'`, and the
  dev-journeys comment; Task 18's `build` job will add one more). A
  condition with other terms (`netrics-tv`'s) keeps them. The grep finds
  nothing afterwards.
- `CLAUDE.md`: the sentence about pushes to the integration branch goes;
  the merge-commit exception stays as history.
- Worktrees and the preview deployment that follow `redesign/web-ui`
  move to `main`.
- Milestone 18 is closed. Its "Open for the owner" lines that are not
  answered become issues in a follow-up milestone (one issue per open
  decision, the record's line linked), so none lives only in the record.

## Review focus

Five conditions no single task's tests would catch; each review of a
task checks the ones that apply.

1. **A CSS move or deletion that passes the wall check but changes a
   state the wall check does not picture.** The 13 images show three
   boards, a loading and an error state. They do not show: the kiosk's
   pairing and message states, Play's empty state, the scroll view on a
   phone, device previews other than the two, the theme preview, a
   renderer's error or empty tile, the tone classes the renderers build
   from data. A removed rule that one of those reads is invisible to the
   check. Review: every removed selector has its readers listed, built
   class names included.
2. **A refactor that keeps the tests green but changes Undo or the
   saved version.** Undo is tested per reducer action, not per person's
   action; a moved dispatch can join two steps, record a no-op, or bump
   `revision` so a removal notice's Undo stops working. One owner of the
   saved version can leave "formats to check" stale after Load theirs.
   Review: the per-editor "N actions, N Undos" tests exist for every
   family touched, and the removal notices are tested after the move.
3. **The merge commit carries a `ci.yml` that behaves differently on
   `main`.** On a push to `main` every job runs (no `redesign/web-ui`
   condition applies), `netrics-tv` always runs, the dev journeys may
   still be non-blocking, the new jobs run on `ubuntu-26.04` for the
   first time on a push, and `release.yml` is `main`'s. A job that only
   ever ran on pull requests can fail on a push (a missing base ref, a
   path filter with no base). Review: Task 1's and Task 22's pull
   requests show every job green; the first push to `main` is watched to
   its end, `release.yml` included.
4. **The deploy window.** The API with 0110 to 0114 and stage 6's
   migrations goes live while the old web app is still serving. Every
   stage 6 contract change must work for that old web app (new error
   codes shown as the general error; the idempotency header optional; new
   fields optional). Review: each server pull request says what the
   previous web app sees.
5. **A guard that passes by seeing nothing.** The new boundary lint
   rules, the moved CSS guards and the chrome guard pass trivially if a
   glob matches no file or a reader parses nothing. Review: every guard
   has a case that proves it fails where it should.

## Decided in the owner's name

Each is built in and can be overturned. "Cost" is what changes if it is.

**From the controller (2026-12-26):**

- **#1370 uses an idempotency key, the same mechanism as #1363**, not a
  client re-read. Reason: one mechanism for lost create answers, and a
  re-read cannot close the window where the server commits after the
  check. Cost: the project route's key rows and the flyout's header
  become a re-read like #1360's; small.
- **#1462: a soft hyphen in "Widget hinzufügen"** (after "hinzu"); the German rail
  pictures are retaken. Reason: the label stays the same word and breaks
  where German breaks it. Cost: a shorter label ("Widget +", "Hinzufügen")
  is one catalog line and the same retakes.
- **#1461 is fixed on the Studio's side of the canvas**; the surface's
  markup and `tv.css` do not change. Reason: the wall rule. Cost: a fix in
  the surface (for example `tabindex` on the renderers' scroll areas)
  would change what TV and kiosk do with a keyboard and needs the wall
  check and the owner.
- **`main` is merged into the branch first (Task 1) and once more before
  the final pull request**, with `ci.yml` resolved to `main`'s runner image
  and registry for the branch's new jobs too. Reason: the new jobs meet
  `ubuntu-26.04` months before the merge, not on it. Cost: keeping 24.04
  for the new jobs until the merge means testing them on 26.04 in Task 22
  instead.
- **`redesign/web-ui` is deleted by the merge** (the repository's
  setting); worktrees and the preview move to `main`. Cost: keeping the
  branch means switching the setting off for the merge.
- **#1039 to #1050 are closed by hand in Task 1**, each pointing to its
  pull request. Cost: none; they are done.
- **The eight refactors run in the order given** (section 5). Reason:
  each later one is cheaper on the earlier one's shape. Cost: another
  order means moving the same code twice.
- **The unstable tests get a root-cause task (Task 19)**, and the bar for
  the merge is **three consecutive clean full runs** on the final head:
  run 1 the pull request's own CI, runs 2 and 3 deliberate full re-runs
  of all jobs started as proof, their URLs in the record; any failed job
  in any of them blocks the merge until its cause is explained and fixed,
  and the count starts again at 1 on the new head (also when `main` moves
  and is taken again). Reason: the merge is the last moment the whole
  suite gates a single change this large. Cost: one run instead of three
  saves about two CI runs' time; it lets a 1 % flake through.
- **Taking `main` is a pull request into the branch merged with a merge
  commit** (Task 1 and Task 22), never a squash and never a direct push;
  the `CLAUDE.md` exception names these merges and the final one. Reason:
  `main` becomes an ancestor of the branch, so its conflicts are resolved
  once and Task 22 does not meet them again; the pull request runs full
  CI. Cost: a squash would drop `main` as a parent and bring the same
  conflicts back at every take; a direct push would skip CI.
- **Task 12 waits for Tasks 7 to 10**, with three independent items
  allowed right after Task 7 (#1463, #1461, the gallery page's
  addresses). Reason: Task 9 rebuilds the chrome Task 12 fixes and Task
  10 changes Undo and Redo. Cost: lane D starts later and the Studio path
  is six tasks in a row; starting earlier means fixing the same chrome
  twice.
- **Idempotency keys (#1363, #1370) in one separate table**, scoped to
  the workspace where one exists and to the creating user for a
  workspace create, with route, body fingerprint, created resource and
  time; row-level security like its neighbours; 24-hour retention by the
  repository's prune pattern. This replaces the earlier call to store the
  key on the created rows, which is withdrawn: `workspaces` and
  `projects` have no creator column, so it would add three or four
  columns to each core table (creator, key, fingerprint, time), and
  clearing them would need a job allowed to update every tenant's rows.
  One table keeps the core tables unchanged and its retention a plain
  delete. Cost: if wrong, the table's policies are new code to review;
  columns on the rows would avoid a table but touch two core tables.
- **Task issues and closing keywords**: each task's implementer files a
  task issue in milestone 18 (Tasks 2, 3, 21 and 22 included) unless an
  existing issue is the task; the pull request body carries `Closes #N`;
  the controller closes by hand after the merge into the branch; no
  branch commit carries a closing keyword for an issue that must stay
  open after the merge to `main`. Reason: the stages' practice and
  `CLAUDE.md`'s rule, while the merge commit brings every message into
  `main`. Cost: "Refs #N" instead would lose the link GitHub shows from
  the issue to its pull request.
- **#1457's Studio half (focus across a save) is in Task 7**, which owns
  `se/session/`; Task 5 keeps the package's busy `Button`. Reason: Task 7
  restructures that folder at the same time. Cost: in Task 5 it means a
  certain rebase conflict or the work done twice.
- **`main` stays free of schema changes until the merge** (an owner
  item, blocking); if a migration must land there, stage 6 renumbers its
  own in a task of its own before the final pull request. Reason: both
  sides number from 0110 and the drizzle journal and the re-apply check
  break on a clash. Cost: a hotfix with a migration costs that
  renumbering task.
- **Shared files** (constraint 13): edits additive where possible, the
  later-merging task rebases, baselines retaken only by the task that
  owns the region. Cost: none; without it, competing images and
  conflicting rewrites.

**Mine, added to complete the design:**

- **TV error: the unreachable branch is deleted, not its rules moved.**
  Reason: at a TV address the error renders `SurfaceState`; the
  `.error` branch renders only at addresses that are never in the `tv/`
  segment. Moving its rules would keep CSS nothing can show. Cost: if
  overturned, `.error*` and the branch move into `tv.css` unchanged;
  small.
- **The two new wall images**: `tv-mode-loading` and `tv-mode-error`, in
  English, 1,920 × 1,080, no theme preference. Cost: German or both
  themes would add two images each.
- **Moved rules keep their selectors and order, unscoped, in one section
  at the top of `tv.css`.** Reason: it keeps every cascade decision, so
  the pictures prove the move. Cost: scoping them to the roots with
  `:where()` (as the rest of the file is) changes which elements they
  reach outside roots (TV loading has no root) and needs a new root or a
  markup change: a task of its own, with the same proof.
- **Candidates whose reader cannot be ruled out stay in `tv.css`**,
  listed. Cost: removing them needs a reading of every class-building
  place in the surfaces, or a picture of every state.
- **`--canvas-grid` and `--canvas-grid-strong` leave `.editor-canvas`'s
  block only with proof**, otherwise stay with a comment. Cost: none
  either way.
- **#1256 is fixed in stage 6**, the frame drawn by the chrome with the
  package's line token, the `themes-*` images retaken. Reason: it is open
  in the milestone and the frame is chrome. Cost: leaving it means the
  bright frame in dark mode stays.
- **`globals-css.test.ts`'s lasting guards move into `tv-css.test.ts` and
  `studio-chrome.test.ts`.** Cost: a separate new guard file instead;
  none.
- **#1465: one model context**, a separate store for pointer-rate state, a
  `shared/` folder and a per-folder lint rule. Reason: 17 of 18 consumers
  read both contexts, so a split cannot save renders without splitting
  the consumers; one context makes ownership plain. Cost: a real split
  (stable things in one, the per-edit model in the other, `memo` on the
  regions) is the review's other option, about half a task more.
- **#1472's family module shape**, `WIDGET_TABS` derived from the
  families, the Layout tab and Type field outside the families. Cost: a
  different shape is a rename across nine files.
- **#1405: a per-client-address limit on `POST /v1/email-confirmation`**
  (the token route; the resend route has one already), on the same
  client-address resolution. Reason: cheap; a signed token makes guessing
  pointless, but a limit keeps the route from being used for load. Cost:
  none if removed.
- **#1405's retention of `email_confirmation_sends` also by the
  scheduler**, through the existing `prune_security_records` function (a
  migration replaces it), for installations where no further send prunes
  the rows. Cost: a separate prune function; same migration count.
- **#1363's details**: header `Idempotency-Key`, 24 hours, the same
  status and resource for a repeat, 422 `idempotency_key_reused` for
  another body, the client re-read dropped. Cost: other names are a
  rename; keeping the re-read is harmless but two mechanisms.
- **#1182: the count shown at the cast step**, with a per-step field added
  to the contract if the whole-preview `rejectedRows` cannot place it.
  Cost: showing only the whole preview's number is smaller but does not
  say which step emptied the rows.
- **Stage 1's "Stage 5:" lines end in one of three states** (fixed with a
  test, shown fixed, or a stated limit recorded). Cost: none.
- **`/gallery/studio-states` stays reachable**, its error state with real
  addresses. Reason: the owner's rule that `/gallery` stays open. Cost:
  gating it like the canvas harness (`NETRICS_VISUAL_HARNESS`) is one
  check.
- **The owner-findings intake**: label `owner-review`, Task 20, the
  cut-off. Cost: none.
- **#1260: counted on stage 6's own pull requests; if not met, carried
  with the criterion restated for `main`.** Cost: holding the merge until
  it is met could take weeks of pull requests.
- **#1146 is done in stage 6**, with a design note in its pull request.
  Cost: carried, it stays a "try again" under load.
- **Process residue** (task and review ids in comments) is removed from
  the files each task touches. Cost: none.
- **Stage 4's demo failure sentence** says whether trying again can help.
  Cost: one catalog line.
- **After the merge, the ruleset goes back to squash only.** Cost: if the
  owner keeps merge commits allowed, `CLAUDE.md` says which to use when.

## Open for the owner

One line each. **B** = blocks the merge; **–** = does not.

**Hands-on checks**

- B: The Studio hands-on review now (iPad touch editing, iPhone slide
  sheet with the keyboard, Play full screen in Safari and Firefox, a file
  dragged onto Choose image, VoiceOver through the canvas, a trackpad drag
  at 1,920 px, the look at four widths, both themes and languages).
- B: #1273: entry forms, the invite flyout and the screen flyout with the
  keyboard on a real iPhone.
- B: The exit gate: the whole app walked in both themes and both
  languages on a phone, a tablet and a desktop.
- –: Password manager autofill and save in Chromium and Safari.
- –: A real screen reader outside the Studio (the 100 ms announcement
  delay, the deployment notice returning).
- –: A real Apple TV showing a wall from the merged web app.

**Settings and the merge**

- B: Set the `main` ruleset as written under "The merge" (merge commits
  allowed for this merge).
- B: `netrics-tv` as a required check, or left out (recommended:
  required).
- B: Confirm that the hosted release deploys the API (with its
  migrations) before the web app. Stage 6 carries migrations and API
  changes the new web app depends on.
- B: No migration lands on `main` before the merge. Renovate's weekly
  pull request and other changes without a migration may land; Task 22
  takes them. If one must, stage 6 renumbers its own first.
- –: After the merge, set the ruleset to squash only.
- –: Cut a version tag for self-hosters after the merge, and which
  number.
- –: Hotfix #1341 and #1367 (logs) to `main` before the merge? Default no
  (the standing rule); they ship with the merge.
- –: Hotfix the `safeNextPath` hardening to `main` before the merge?
  Default no (moot at the merge).
- –: Does the `tv-safety` freeze (no retake without the owner) continue
  after the merge? Default yes.
- –: #1260 not met by the close-out: accept the step going to `main`
  non-blocking with the restated count.

**Decisions with a built default (each changeable, none blocking)**

- –: The "Decided in the owner's name" list above.
- –: Stage 5's 28 calls and its "told along the way" list (the record).
- –: Stage 4's ~55 calls, its "look at on the running app" list, the
  single wide "Active" tile on Projects, the limiter (now built).
- –: Stage 3's 25 calls and its "choices during the stage" (including
  tile figures under the search, last save wins without conflict
  detection, demo data for the preview workspace).
- –: Stage 2's questions (connection page tabs, wizard width, Sync health
  as a page, textarea height, skip the publish question when unused,
  saved custom API drafts, "Show as" or "Edit as", "Measure type",
  unarchive custom APIs, two "Sync now" buttons, the attention badge, the
  pressed filter tile, one "Period" select).
- –: Stage 1's six (phone palette, muted text darkness, switcher icons
  below 900 px, `cmdk`'s unused dialog, German header actions wrapping,
  CSS transitions instead of the Motion library).
- –: Should a wall in TV mode retry by itself after an error? Default no.
- –: netrics-so/brand#4 waits for the owner's merge.
- –: Copy choices made by Task 14 (one wording per kind, the long pricing
  label), for a look on the running app.

## What is left to the builder

- How each TV state is caused for its picture (Task 3), within "the
  shipped component in the shipped layout".
- Names of new files, hooks and package parts where this document gives
  none (`BarTitle` or a bar slot; `MediaField` or a `Field` slot; the
  tile part's name).
- The stable order key of #1054 and the limiter's numbers (#1405).
- Whether `IconButton`'s link form is `render` or `asChild`, following
  the package's existing pattern.
- The split of tasks into pull requests where a task is large (Tasks 6,
  11, 14, 19), one area per pull request.
- The order of commits inside a task, within the step order of Task 4.
- Wording of new strings in both languages, within the rules above.

## Order of building

One task issue in milestone 18 and one pull request per task
(constraint 7). Every pull request goes into `redesign/web-ui` except
Task 22's final one (into `main`) and Task 23 (on `main`). 23 tasks.

| #   | Task                                                                                                                                                                                                 | Depends on                                                                                    | Lane |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ---- |
| 1   | Take `main` by a pull request merged with a merge commit (`ci.yml` on `ubuntu-26.04`, `registry:3`); close #1039–#1050 and #1390; milestone the 16; `owner-review`; record and `CLAUDE.md` exception | –                                                                                             | –    |
| 2   | `tv.css` unread rules; one copy of the filter helpers                                                                                                                                                | 1                                                                                             | A    |
| 3   | TV loading and error pinned: two new `tv-safety` images                                                                                                                                              | 2                                                                                             | A    |
| 4   | `globals.css` moved and deleted; comments naming it; guards replaced; `LEGACY_WEB` gone; #1256                                                                                                       | 3                                                                                             | A    |
| 5   | Package: #1457's busy `Button`, #1443, `InlineMessage`, `MediaField`                                                                                                                                 | 1                                                                                             | B    |
| 6   | Package: #1469's parts, #1220's and #1405's package items, stage 1's package lines                                                                                                                   | 5                                                                                             | B    |
| 7   | Studio: one context, pointer store, stage handle, one saved version, focus across a save (#1457's Studio half), the root split, `shared/`, boundary lint (#1465)                                     | 1                                                                                             | C    |
| 8   | Studio: family modules, shared table blocks (#1472, #1471)                                                                                                                                           | 7                                                                                             | C    |
| 9   | Studio: `useHeld`, `useOptionList`, the inline-message and chrome sweep (#1467, #1470, #1468, #1469)                                                                                                 | 5, 6, 8                                                                                       | C    |
| 10  | Studio: one Undo per action (#1466)                                                                                                                                                                  | 9                                                                                             | C    |
| 11  | Studio behaviour: inspector and editors (#1455)                                                                                                                                                      | 10                                                                                            | C    |
| 12  | Studio behaviour: bar, rail, stage, Play, review mode, gallery page (#1455, #1456, #1461, #1462, #1463)                                                                                              | 10 (its first pull request with #1463, #1461 and the gallery page's addresses may go after 7) | D    |
| 13  | Shell, entry, Admin (#1458, #1393, #1404, #1405's entry and Admin items, #1232, stage 1 shell lines)                                                                                                 | 1                                                                                             | E    |
| 14  | Build and Data pages (#1220's page items, #1372, #1182)                                                                                                                                              | 13                                                                                            | E    |
| 15  | Server: logs and retention (#1341, #1367, #1405's server items; closes #1405)                                                                                                                        | 1; closes #1405 after 4, 6, 13                                                                | F    |
| 16  | Server: idempotency table and the demo (#1363, #1370, #1397)                                                                                                                                         | 15                                                                                            | F    |
| 17  | Server: data API (#1170, #1161, #1306, #1322, #1282 if #1322 explains it, #1054, #1146, #1182's field if needed)                                                                                     | 16                                                                                            | F    |
| 18  | CI: #1263, #1373, #1383, #1260's fixes and count                                                                                                                                                     | 1                                                                                             | G    |
| 19  | Unstable tests by cause (#1392, #1424, #1312, #1313, #1290, #1323, #1324, #880, #1087, #1114, #1282 otherwise, the rest)                                                                             | 18                                                                                            | G    |
| 20  | Owner findings                                                                                                                                                                                       | 2–19                                                                                          | –    |
| 21  | Close-out                                                                                                                                                                                            | 20                                                                                            | –    |
| 22  | The merge: take `main` again (merge-commit pull request), the final pull request, three clean runs, merge commit, deploy confirmed                                                                   | 21, owner                                                                                     | –    |
| 23  | On `main`: every `redesign/web-ui` trigger and condition out of `ci.yml`, `CLAUDE.md`, milestone closed, open owner lines filed                                                                      | 22                                                                                            | –    |

The lanes are mostly apart and run side by side after Task 1, but they
are not file-disjoint: the files several tasks edit, and the rule for
them, are in constraint 13 (`eslint.config.mjs`,
`eslint.layering.test.ts`, `packages/ui/README.md`, `CLAUDE.md`, the
`studio` baselines, `se/session/`). Lane C is strictly in order. Lane D
(Task 12) waits for Task 10, except its first pull request (above).
Task 9 waits for the package (5, 6). Task 14's #1182 may wait for Task
17's contract change. Owner findings are routed to the open task of their
area as they come (section 10).

## Issues this stage closes

Every open issue of milestone 18 after Task 1 (64), plus the task issues
filed by the tasks themselves:

- Task 1: #1039–#1050; #1390 (closed by decision 5 with its reason: TV
  mode keeps status 200 with the not-found state, because a 404 needs a
  read before the loading state, which changes what a wall shows).
- Task 4: #1256. Task 5: #1443. Task 7: #1465, #1457. Task 8: #1472,
  #1471. Task 9: #1468, #1469, #1467, #1470. Task 10: #1466.
- Tasks 11 and 12: #1455 (closed by whichever merges last); Task 12:
  #1456, #1461, #1462, #1463.
- Task 13: #1458, #1393, #1404, #1232. Task 14: #1372, #1182.
- #1220: the last of Tasks 6, 13 and 14 to merge.
- Task 15: #1341, #1367, and #1405 (after Tasks 4, 6 and 13).
- Task 16: #1363, #1370, #1397. Task 17: #1170, #1161, #1306, #1322,
  #1054, #1146, and #1282 if #1322 explains it.
- Task 18: #1263, #1373, #1383, #1260 (or carried). Task 19: #1392,
  #1424, #1312, #1313, #1290, #1323, #1324, #880, #1087, #1114, and #1282
  otherwise.
- Task 20: #1273, and every `owner-review` issue not marked "after the
  merge".
