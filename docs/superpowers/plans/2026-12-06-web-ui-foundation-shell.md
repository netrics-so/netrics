# Web UI Redesign, Stage 1: Foundation and Shell Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the admin web app a component set in `packages/ui`, light and dark themes, a three-area shell with search, command palette and in-bar notifications, and an automated visual check matrix, on an integration branch.

**Architecture:** Tailwind v4 and owned shadcn-style components live in `packages/ui` and are consumed as source by `apps/web`. The shell reads one typed navigation config; theme and menu state are cookies read on the server, so the first paint is already correct without an inline script. Visual checks run in a pinned Playwright container against a gallery page and a seeded workspace.

**Tech Stack:** Next.js 16 App Router, React 19, TypeScript 6, Tailwind CSS v4, shadcn registry components on accessible headless primitives, cmdk, Motion, Lucide, Playwright 1.65.1 (Chromium, WebKit, Firefox), axe-core, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, with the clickable mockup `docs/superpowers/specs/assets/2026-12-06-web-ui-mockup.html`. Read both before any task. The spec wins over the mockup; the mockup is the reference for look, spacing and motion.

## Global Constraints

- All work targets the integration branch `redesign/web-ui`, never `main`. One GitHub issue per task, one PR per issue into `redesign/web-ui`, `Closes #N` in the body, squash-merge on green.
- Before every PR: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`.
- Dependencies pinned exactly (no `^` or `~`), and no release younger than a few days. Before adding or configuring any library, look up its current documentation (Context7); do not rely on memory for Tailwind v4, the shadcn CLI, cmdk, Motion or Playwright options.
- No new `NEXT_PUBLIC_*`. `pnpm web:build-check` must keep passing.
- CSP stays `script-src 'self' 'unsafe-inline'`, `style-src 'self' 'unsafe-inline'`, `font-src 'self'`. No CDN. Fonts through `next/font/local`.
- No hard-coded JSX text: every string comes from the typed catalogs in `apps/web/src/messages/<area>/{en,de}.ts`. `packages/ui` components receive text as props or children and contain none.
- `packages/ui` imports nothing from `apps/*`, no message catalogs, no data fetching. It may import `@netrics/domain` and `@netrics/contracts` (existing `PACKAGE_LAYERS` entry).
- Components use semantic tokens only. No raw colour values, no ad-hoc breakpoints: the breakpoints are 720, 900, 1020, 1280 px.
- Not touched, ever: `apps/web/src/components/studio/*` widget renderers, `--t-*` variables, `/tv`, `/kiosk`, tvOS test vectors. Their tests pass at every task.
- New tests select by role, label or `data-testid`, never by CSS class.
- Motion: one easing token and three duration tokens; everything respects `prefers-reduced-motion`.
- The repo is public: no production details, no private repo content, no real names in fixtures.
- Docker: use `docker run --rm` for the Playwright container; never prune volumes. Check free disk space on the volume the repository is on before pulling the Playwright image (about 2 GB) and stop if under 30 GB free.
- Use the installed design skills when building anything visible (`impeccable`, `frontend-design:frontend-design`, `ui-ux-pro-max:ui-ux-pro-max`, the `shadcn` MCP for registry items, the `gsap`/Motion guidance for animation), with the mockup as the brief. A component is not done until it has been looked at in a real browser in both themes at 375 and 1280 px.

## Review Focus

Inputs the spec implies but that are easy to miss. Each has a test in the task named.

1. **Long text.** German labels, a 60-character workspace name, a long notification: nothing overflows or wraps the top bar at 320 px, the minimized menu, or the notification pill. (Tasks 8, 9, 10)
2. **Restricted roles.** A member without `data:edit`, `connections:create` or `devices:view`: hidden items, an area with no items disappears, the palette lists no action they cannot perform. (Tasks 7, 11)
3. **Shortcuts in the wrong place.** Cmd/Ctrl+K and Cmd/Ctrl+B while typing in an input, while a flyout or modal is open, and inside the Studio, whose own Cmd/Ctrl+S, Z, Y must keep working; Escape closes only the topmost layer. (Tasks 6, 8, 11)
4. **Notification bursts and stale handles.** Ten notifications in a row show one at a time in order; updating or dismissing a handle after its notice is gone, or after the calling component unmounted, does nothing and does not throw. (Task 10)
5. **Bad or missing preferences.** No cookie, or a garbage value, for theme or menu state falls back to system theme and full menu; the system theme changing while the page is open is followed without reload. (Tasks 2, 8)

---

## File Structure

```
packages/ui/
  package.json                    exports source: ./styles.css, ./components/*, ./lib/*
  components.json                 shadcn config for the package
  src/styles/tokens.css           semantic tokens, light and dark, font and accent tokens
  src/styles/styles.css           Tailwind entry: imports tokens, maps them into the theme
  src/lib/cn.ts                   class merge helper
  src/lib/breakpoints.ts          BREAKPOINTS constant
  src/components/<name>.tsx       one component per file (list in Tasks 4 to 6, 8 to 12)
  src/components/<name>.test.tsx  static-markup tests
apps/web/
  components.json                 shadcn config pointing at @netrics/ui
  src/app/admin.css               replaces globals.css for admin: imports @netrics/ui/styles.css
  src/app/tv.css                  TV, kiosk and Studio canvas rules moved out of globals.css
  src/app/gallery/                the gallery route and its sections
  src/lib/app-nav.ts              reworked: areas, groups, items, route matching
  src/lib/preferences.ts          theme and menu cookies: names, parsing, defaults
  src/lib/commands/               command registry, filter, built-in commands
  src/lib/notify/                 notice queue (pure) and provider
  src/components/shell/           app-shell, top-bar, area-switcher, side-nav, menu-edge-toggle,
                                  workspace-switcher, account-menu, bell, search-pill, command-palette
  src/messages/shell/{en,de}.ts   extended
  src/messages/gallery/{en,de}.ts new
e2e/
  visual/                         *.visual.spec.ts, run by playwright.visual.config.ts
  shell-*.spec.ts                 behaviour journeys
playwright.visual.config.ts
scripts/visual.sh                 runs the visual suite in the pinned container
docs/decisions/0033-web-ui-foundation.md
docs/milestones/18-web-ui-redesign.md
```

Deleted in Task 8: `apps/web/src/components/app-shell/` (all files), the shell and bare-element rules in `globals.css`.

---

### Task 1: Decision record, milestone and integration branch

**Files:**

- Create: `docs/decisions/0033-web-ui-foundation.md`, `docs/milestones/18-web-ui-redesign.md`
- Modify: `docs/decisions/0018-signal-design.md` (status line: admin sections superseded by 0033), `docs/decisions/README.md`, `docs/milestones/README.md`

**Interfaces:**

- Produces: branch `redesign/web-ui` on the remote; GitHub milestone "18 Web UI redesign"; one issue per task of this plan, numbered in the milestone document's issue table.

- [ ] **Step 1:** Check `docs/decisions/README.md` and `docs/milestones/README.md` for the next free numbers; if 0033 or 18 are taken, use the next free ones and adjust the filenames here.
- [ ] **Step 2:** Create `redesign/web-ui` from current `main` and push it.
- [ ] **Step 3:** Write ADR 0033 in the format of the existing ADRs. It records, from the spec: Tailwind and owned components in `packages/ui` (and why options B and C lost); the three-area shell; global search and the command palette; light and dark themes; the test matrix; the integration-branch delivery. It states which sections of ADR 0018 it supersedes (admin tokens, shell, "no component library", "global search out of scope") and that the TV sections stand.
- [ ] **Step 4:** Write the milestone document in the format of `09.3-signal-design.md`: outcome, dependencies, in scope, out of scope, the five stages, and an issue table for stage 1 with one row per task of this plan.
- [ ] **Step 5:** Create the GitHub milestone and the stage 1 issues; fill their numbers into the table.
- [ ] **Step 6:** `pnpm format:check` passes. Commit, open the PR into `redesign/web-ui`.

---

### Task 2: Tokens, Tailwind, themes and package wiring

**Files:**

- Modify: `packages/ui/package.json`, `packages/ui/tsconfig.json`, `packages/ui/src/index.ts` (remove placeholder), `apps/web/package.json`, `apps/web/next.config.ts`, `apps/web/src/app/layout.tsx`, `apps/web/src/fonts/fonts.ts`, `eslint.config.mjs`
- Create: `packages/ui/components.json`, `apps/web/components.json`, `packages/ui/src/styles/tokens.css`, `packages/ui/src/styles/styles.css`, `packages/ui/src/lib/cn.ts`, `packages/ui/src/lib/breakpoints.ts`, `apps/web/src/lib/preferences.ts`, `apps/web/src/app/admin.css`
- Test: `packages/ui/src/styles/tokens.test.ts`, `apps/web/src/lib/preferences.test.ts`

**Interfaces:**

- Produces:
  - `@netrics/ui/styles.css`, `@netrics/ui/lib/cn` (`cn(...inputs): string`), `@netrics/ui/lib/breakpoints` (`BREAKPOINTS = { phone: 720, compact: 900, narrow: 1020, wide: 1280 } as const`).
  - Token names (CSS custom properties, each defined for light and dark): `--background`, `--surface`, `--subtle`, `--fill`, `--ink`, `--ink-muted`, `--ink-faint`, `--on-ink`, `--line`, `--line-soft`, `--line-strong`, `--accent`, `--on-accent`, `--ok`, `--ok-tint`, `--warn`, `--warn-tint`, `--warn-ink`, `--bad`, `--bad-tint`, `--font-sans`, `--radius-control` (12px), `--radius-card` (16px), `--radius-layer` (22px), `--ease`, `--dur-fast`, `--dur-base`, `--dur-slow`. Starting values: the mockup's `:root` and `:root[data-theme="dark"]` blocks. Default `--accent` equals `--ink`; default `--font-sans` is Manrope.
  - `apps/web/src/lib/preferences.ts`:
    ```ts
    export type ThemePreference = "system" | "light" | "dark";
    export type MenuPreference = "full" | "minimized";
    export const THEME_COOKIE = "netrics_theme";
    export const MENU_COOKIE = "netrics_menu";
    export function parseTheme(value: string | undefined): ThemePreference; // default "system"
    export function parseMenu(value: string | undefined): MenuPreference; // default "full"
    ```
  - `<html data-theme="system|light|dark">` set in `app/layout.tsx` from the cookie. In `tokens.css`, dark values apply under `[data-theme="dark"]` and under `[data-theme="system"]` inside `@media (prefers-color-scheme: dark)`. No inline script.

- [ ] **Step 1: Write the failing tests**

```ts
// apps/web/src/lib/preferences.test.ts
it.each([undefined, "", "purple", "DARK"])(
  "theme falls back to system for %s",
  (v) => expect(parseTheme(v)).toBe("system"),
);
it("keeps valid themes", () => {
  expect(parseTheme("dark")).toBe("dark");
  expect(parseTheme("light")).toBe("light");
});
it.each([undefined, "", "tiny"])("menu falls back to full for %s", (v) =>
  expect(parseMenu(v)).toBe("full"),
);
it("keeps minimized", () => expect(parseMenu("minimized")).toBe("minimized"));
```

```ts
// packages/ui/src/styles/tokens.test.ts: reads tokens.css as text
it("defines every token for light and for dark", () => {
  /* each name in TOKEN_NAMES appears in the :root block and in the [data-theme="dark"] block */
});
it("system theme mirrors dark inside the media query", () => {
  /* the declarations under [data-theme="system"] in @media (prefers-color-scheme: dark) equal the [data-theme="dark"] block */
});
it("text tokens meet 4.5:1 on their surfaces in both themes", () => {
  /* --ink, --ink-muted on --background, --surface, --subtle; --on-ink on --ink; --on-accent on --accent; status colours on their tints */
});
```

- [ ] **Step 2:** Run `pnpm test packages/ui apps/web/src/lib/preferences.test.ts`. Expected: FAIL, modules missing.
- [ ] **Step 3:** Wire the package. `packages/ui` exports source files (`./styles.css`, `./components/*`, `./lib/*`), and `apps/web` lists it in `transpilePackages`, so that editing a component hot-reloads under `pnpm dev` without a build step. `pnpm typecheck` and `pnpm build` must still cover the package. Initialise shadcn for a monorepo with a shared UI package following its current documentation: both `components.json` files share style and icon library (Lucide), Tailwind v4 config left empty.
- [ ] **Step 4:** Add Tailwind v4 to `apps/web` following its current Next.js instructions. `admin.css` imports `@netrics/ui/styles.css` and tells Tailwind to scan `packages/ui/src`. `styles.css` maps every token into the Tailwind theme, so utilities like `bg-surface`, `text-ink-muted`, `rounded-card` exist, and sets the four breakpoints as the only screens. Do not import `admin.css` anywhere yet except the gallery (Task 3); `globals.css` stays in the root layout until Task 8.
- [ ] **Step 5:** Implement `preferences.ts`; read `THEME_COOKIE` in `app/layout.tsx` and set `data-theme` on `<html>`.
- [ ] **Step 6:** Lint: forbid raw hex/rgb/hsl colour literals in `packages/ui/src/components/**` and `apps/web/src/components/shell/**` (a `no-restricted-syntax` rule with a message naming the tokens).
- [ ] **Step 7:** Run the tests, `pnpm lint`, `pnpm typecheck`, `pnpm build`, `pnpm web:build-check`. Expected: all PASS.
- [ ] **Step 8:** Commit, PR.

---

### Task 3: Gallery and the visual check harness

**Files:**

- Create: `apps/web/src/app/gallery/layout.tsx`, `apps/web/src/app/gallery/page.tsx`, `apps/web/src/app/gallery/look-switcher.tsx`, `apps/web/src/fonts/candidates/` (Geist, Figtree, Onest woff2 with their licences), `apps/web/src/messages/gallery/{en,de}.ts`, `playwright.visual.config.ts`, `e2e/visual/variants.ts`, `e2e/visual/gallery.visual.spec.ts`, `e2e/visual/tv-safety.visual.spec.ts`, `scripts/visual.sh`
- Modify: `package.json` (scripts), `apps/web/src/messages/{en,de}.ts`, `.github/workflows/ci.yml`, `CLAUDE.md` (how to run and update), `.gitattributes` if snapshots need it

**Interfaces:**

- Consumes: Task 2 tokens and `data-theme`.
- Produces:
  - Route `/gallery`: no session needed, not linked anywhere. Each component section is `<section data-testid="gallery-<name>">`. `?theme=light|dark` and `?locale=en|de` query parameters force theme and language for that request, so checks do not depend on cookies.
  - The look switcher (typeface: Manrope, Geist, Figtree, Onest; accent: none, blue, teal `#0b8a85`, violet, orange; accent on primary buttons yes/no) sets `--font-sans`, `--accent`, `--on-accent` on `<html>`. Candidate fonts are loaded only by `gallery/layout.tsx`.
  - `e2e/visual/variants.ts`:
    ```ts
    export const SIZES = [
      { name: "phone", width: 375, height: 812 },
      { name: "tablet", width: 768, height: 1024 },
      { name: "laptop", width: 1280, height: 800 },
      { name: "wide", width: 1920, height: 1080 },
    ] as const;
    export const THEMES = ["light", "dark"] as const;
    export const LOCALES = ["en", "de"] as const;
    export function forEachVariant(
      opts: { locales?: readonly string[]; themes?: readonly string[] },
      body: (v: Variant) => void,
    ): void;
    export async function snap(
      page: Page,
      name: string,
      v: Variant,
      target?: Locator,
    ): Promise<void>; // toHaveScreenshot with animations disabled, caret hidden
    export async function expectNoA11yViolations(page: Page): Promise<void>; // axe, WCAG 2 A and AA
    export async function expectNoHorizontalOverflow(page: Page): Promise<void>;
    ```
  - `playwright.visual.config.ts`: `testDir: "e2e/visual"`, projects `chromium`, `webkit`, `firefox`, same web servers as `playwright.config.ts`.
  - Scripts: `pnpm visual` and `pnpm visual:update`, both through `scripts/visual.sh`, which runs the suite inside `mcr.microsoft.com/playwright:v1.65.1-noble` (tag must match the installed Playwright version) with `docker run --rm`, so baselines are identical on every machine and in CI. A CI job `visual` runs the same image.

- [ ] **Step 1:** Write `gallery.visual.spec.ts`: for every size, locale and theme, open `/gallery?theme=…&locale=…`, `snap` the token swatch section, `expectNoA11yViolations`, and at 320 px width `expectNoHorizontalOverflow`.
- [ ] **Step 2:** Write `tv-safety.visual.spec.ts` (Chromium only, 1920×1080): using the existing e2e support helpers that `tv-mode.spec.ts`, `kiosk-tabs.spec.ts` and a Studio journey use to seed data, snapshot TV mode, the kiosk and the Studio canvas element. These baselines are taken **before** any admin CSS is removed and must never change in later tasks.
- [ ] **Step 3:** Run `pnpm visual`. Expected: FAIL (no `/gallery`, no baselines).
- [ ] **Step 4:** Build the gallery page with a token swatch section (every colour token with its name, the radii, the type scale) and the look switcher. Text from the `gallery` catalog in English and German.
- [ ] **Step 5:** Write `scripts/visual.sh` and the package scripts; add the CI job; add WebKit and Firefox to the Playwright install instructions in `CLAUDE.md`.
- [ ] **Step 6:** `pnpm visual:update`, review every generated image by eye, then `pnpm visual` twice. Expected: PASS both times, no flaky diffs.
- [ ] **Step 7:** Commit baselines with the code, PR.

---

### Task 4: Display and action components

**Files:**

- Create in `packages/ui/src/components/`: `button.tsx`, `icon-button.tsx`, `kbd.tsx`, `tooltip.tsx`, `status-chip.tsx`, `banner.tsx`, `skeleton.tsx`, `spinner.tsx`, `empty-state.tsx`, `avatar.tsx`, `stat-tile.tsx`, `tabs.tsx`, `icon.tsx`, each with `<name>.test.tsx`
- Modify: `apps/web/src/app/gallery/page.tsx`, `e2e/visual/gallery.visual.spec.ts`, gallery catalogs

**Interfaces:**

- Produces (props beyond native attributes):
  ```ts
  Button: { variant?: "primary" | "secondary" | "ghost" | "danger"; size?: "default" | "small"; icon?: IconName; loading?: boolean; asChild?: boolean }
  IconButton: { icon: IconName; label: string; variant?: "surface" | "ghost" }   // label is the accessible name and tooltip
  Icon: { name: IconName; size?: 14 | 16 | 18 | 20 }                              // IconName is a closed union mapped to Lucide icons
  Kbd: { children }                Tooltip: { content: ReactNode; children }
  StatusChip: { tone: "ok" | "warning" | "error" | "neutral"; children }
  Banner: { tone: "warning" | "error" | "info"; title: string; children?: ReactNode; action?: ReactNode }
  Skeleton: { className? }         Spinner: { label: string }
  EmptyState: { icon: IconName; title: string; description?: string; action?: ReactNode }
  Avatar: { name: string; src?: string; size?: "small" | "default" }             // initials from name
  StatTile: { label: string; value: string; note?: string; trend?: ReactNode }
  Tabs, TabsList, TabsTrigger, TabsContent                                       // registry component, restyled
  ```
- Sizes from the spec: controls 40 px high, small 32 px, pills fully rounded; 14 px base text; tabular numerals in `StatTile`.

- [ ] **Step 1:** Write static-markup tests per component (using `renderToStaticMarkup`, the repo's convention). Assert behaviour that matters, for example: `Button loading` renders `aria-busy="true"` and is disabled; `Button asChild` renders the child element, not a `<button>`; `IconButton` has `aria-label` equal to `label`; `Avatar name="Ada Lovelace"` renders `AL`, and a one-word name renders its first two letters; `StatusChip` renders its tone as `data-tone`; `Spinner` has `role="status"` and its label.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Build the components from registry items where one exists, restyled to the tokens and the mockup; hand-build the rest. `Icon` maps `IconName` to Lucide imports explicitly, so unused icons are not bundled.
- [ ] **Step 4:** Add a gallery section per component showing every variant and state (default, hover is not snapshotted, focus-visible, disabled, loading), and extend the visual spec to `snap` each section and run axe on the page.
- [ ] **Step 5:** Look at the gallery in a browser, both themes, 375 and 1280 px, against the mockup's "Component gallery". Fix what is off.
- [ ] **Step 6:** `pnpm test`, `pnpm visual:update`, review images, `pnpm visual`. Expected: PASS.
- [ ] **Step 7:** Commit, PR.

---

### Task 5: Form components

**Files:**

- Create in `packages/ui/src/components/`: `field.tsx`, `input.tsx`, `textarea.tsx`, `select.tsx`, `switch.tsx`, `segmented-control.tsx`, `checkbox.tsx`, `radio-group.tsx`, each with a test
- Modify: gallery page, visual spec, gallery catalogs

**Interfaces:**

- Produces:

  ```ts
  Field: { label: string; optionalLabel?: string; help?: string; error?: string; children: ReactElement }
  // Field wires id, aria-describedby and aria-invalid onto its single child control.
  Input, Textarea: native props; 44 px high, radius --radius-control
  Select: { options: { value: string; label: string }[]; value; onValueChange; placeholder?: string }
  Switch: { checked; onCheckedChange; label: string; description?: string }
  SegmentedControl: { options: { value: string; label: string }[]; value; onValueChange; label: string }
  Checkbox: { checked; onCheckedChange; label: string }
  RadioGroup: { options: { value: string; label: string; description?: string }[]; value; onValueChange; label: string }
  ```

- [ ] **Step 1:** Write tests: `Field` with `error` sets `aria-invalid="true"` on the control and links the message by `aria-describedby`; with `help` and no error links the help text; `optionalLabel` renders next to the label; `SegmentedControl` renders a radiogroup with one checked radio; `Switch` renders `role="switch"` with `aria-checked`.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Build them. Focus ring uses `--accent`; the error state uses `--bad`.
- [ ] **Step 4:** Gallery section with a realistic form (empty, filled, focused, error, disabled) in both languages; extend the visual spec; axe.
- [ ] **Step 5:** Browser check in both themes at 375 and 1280 px; keyboard-only pass through the whole form.
- [ ] **Step 6:** Tests and `pnpm visual` PASS. Commit, PR.

---

### Task 6: Layers and the confirmation dialog

**Files:**

- Create in `packages/ui/src/components/`: `popover.tsx`, `dropdown-menu.tsx`, `modal.tsx`, `flyout.tsx`, each with a test
- Modify: `apps/web/src/components/confirm-dialog.tsx` and its test, gallery page, visual spec
- Create: `e2e/shell-layers.spec.ts`

**Interfaces:**

- Produces:
  ```ts
  Modal: { open; onOpenChange; title: string; description?: ReactNode; tone?: "default" | "danger"; icon?: IconName; footer: ReactNode; children?: ReactNode; initialFocus?: RefObject<HTMLElement> }
  Flyout: { open; onOpenChange; title: string; context?: string; icon?: ReactNode; footer: ReactNode; footerStart?: ReactNode; children: ReactNode; dirty?: boolean; onDiscardRequest?: () => void }
  // Flyout: from the right, 480 px wide, bottom sheet below 720 px. When dirty, closing by Escape, backdrop or the close button calls onDiscardRequest instead of closing.
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem ({ icon?: IconName; tone?: "default" | "danger" }), DropdownMenuSeparator
  Popover, PopoverTrigger, PopoverContent ({ side?, align? })
  ```
- `useConfirmation`, `Question`, `typedNameMatches`, `answerSlot`, `ConfirmDialog` keep their exported names and signatures; `ConfirmDialog` renders through `Modal`. Kept behaviour: type-to-confirm, initial focus on Cancel when `destructive`, key events not reaching Studio shortcuts.

- [ ] **Step 1:** Write unit tests for the static parts (Modal renders `role="alertdialog"` for `tone="danger"`, title and description linked by `aria-labelledby`/`aria-describedby`). Keep every existing `confirm-dialog` test; change only assertions that named old CSS classes to roles and test ids.
- [ ] **Step 2:** Write `e2e/shell-layers.spec.ts` against the gallery: opening a flyout moves focus into it and closing returns focus to the trigger; Tab stays inside; Escape with a dropdown open inside a flyout closes only the dropdown, a second Escape closes the flyout; a dirty flyout does not close on Escape and shows the discard question; a modal opened over a flyout closes first; in the Studio, with a confirmation open, Cmd/Ctrl+S does not trigger a save (Review Focus 3).
- [ ] **Step 3:** Run. Expected: FAIL.
- [ ] **Step 4:** Build the components; re-implement `ConfirmDialog` on `Modal`. Enter and exit motion as in the mockup: flyout slides from the right, modal scales up slightly, dropdown pops from its trigger corner; none with reduced motion.
- [ ] **Step 5:** Gallery sections with buttons that open each layer in "create" and "edit" form as in the mockup; visual snapshots of each open layer at all sizes; axe with each layer open.
- [ ] **Step 6:** Run `studio-discard-journey`, `delete-journey`, `workspace-delete-journey`, `dashboard-delete-journey`, `screens-revoke` (they use the confirmation). Expected: PASS after updating selectors that named old classes.
- [ ] **Step 7:** Tests, `pnpm visual` (including `tv-safety`, unchanged) PASS. Commit, PR.

---

### Task 7: Navigation config

**Files:**

- Modify: `apps/web/src/lib/app-nav.ts`, `apps/web/src/lib/app-nav.test.ts`, `apps/web/src/messages/shell/{en,de}.ts`

**Interfaces:**

- Produces (replacing `NavItem`, `NavSection`, `workspaceNav`, `activeNavKey`, `isNavPage`, `shellVariant`; `workspacePath`, `NavPermissions`, `sourcesNeedingAttention`, `isScreenOnline`, `ONLINE_WINDOW_MS` unchanged):
  ```ts
  export type AreaKey = "build" | "data" | "admin";
  export type NavGroupKey = "display" | "sources" | "processing" | "workspace";
  export type NavKey =
    | "overview"
    | "dashboards"
    | "templates"
    | "goals"
    | "themes"
    | "screens"
    | "sources"
    | "addSource"
    | "customApis"
    | "data"
    | "syncHealth"
    | "team"
    | "projects"
    | "settings";
  export interface NavItem {
    key: NavKey;
    area: AreaKey;
    group: NavGroupKey | null;
    href: string;
    icon: IconName;
  }
  export interface NavGroup {
    key: NavGroupKey | null;
    items: NavItem[];
  }
  export interface NavArea {
    key: AreaKey;
    icon: IconName;
    href: string;
    groups: NavGroup[];
  } // href = first visible item
  export function workspaceAreas(
    workspaceId: string,
    permissions: NavPermissions,
  ): NavArea[]; // areas without items omitted
  export function activeNav(
    pathname: string,
    workspaceId: string,
  ): { area: AreaKey; item: NavKey } | null;
  export type ShellVariant = "full" | "forced-minimized" | "none";
  export function shellVariant(pathname: string): ShellVariant; // studio → "forced-minimized", tv → "none"
  ```
- Items, order, groups and routes: the table in the spec's "Information architecture". `syncHealth` has `href` `sources#sync` and is never the active item. Route matching: `""` → overview; `dashboards/stores/*` and `dashboards/developer/*` → templates; other `dashboards/*` → dashboards; `goals`; `settings/themes/*` → themes; `screens`; `sources` → sources; `connections/new` → addSource; other `connections/*` → sources; `custom-apis/*` → customApis; `data`; `team`; `settings/projects` → projects; other `settings/*` → settings.
- Catalog keys: `shell.areas.{build,data,admin}`, `shell.groups.{display,sources,processing,workspace}`, `shell.items.<NavKey>` in English and German (German: Aufbau/Erstellen is the builder's wording choice; keep labels short enough for the 232 px menu).

- [ ] **Step 1:** Rewrite `app-nav.test.ts`:
  - full permissions: three areas in order build, data, admin, with the items and groups of the spec table;
  - without `editData`: no `data` item; without `createConnections`: no `addSource`; without `viewDevices`: no `screens` and no `display` group (Review Focus 2);
  - an area whose items are all hidden is omitted (construct by permissions if reachable, otherwise assert the rule on the helper that filters);
  - every `NavArea.href` equals its first item's `href`;
  - `activeNav` for each route in the matching list above, for trailing slashes, for a path in another workspace (null) and for an unknown first segment (null);
  - `shellVariant` for a Studio path, a TV path and a normal path;
  - every `NavKey`, `AreaKey` and `NavGroupKey` has a label in both catalogs.
- [ ] **Step 2:** Run `pnpm test apps/web/src/lib/app-nav.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. The old shell still imports the removed names; in this task, keep the old exports as thin deprecated wrappers so the app builds, and delete them in Task 8.
- [ ] **Step 4:** Run tests and `pnpm typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit, PR.

---

### Task 8: The shell

**Files:**

- Create in `apps/web/src/components/shell/`: `app-shell.tsx`, `top-bar.tsx`, `area-switcher.tsx`, `side-nav.tsx`, `menu-edge-toggle.tsx`, `mobile-drawer.tsx`, `logo.tsx` (placeholder mark), `use-menu-state.ts`, plus tests
- Create: `apps/web/src/app/tv.css`; `e2e/shell-navigation.spec.ts`; `e2e/visual/shell.visual.spec.ts`
- Modify: `apps/web/src/app/workspaces/[workspaceId]/layout.tsx`, `apps/web/src/app/layout.tsx` (import `admin.css` and `tv.css` instead of `globals.css`), `apps/web/src/app/globals.css` (shrinks), `apps/web/src/lib/app-nav.ts` (drop deprecated wrappers), e2e support helpers that click through the old sidebar
- Delete: `apps/web/src/components/app-shell/`

**Interfaces:**

- Consumes: `workspaceAreas`, `activeNav`, `shellVariant` (Task 7); `parseMenu`, `MENU_COOKIE` (Task 2); `Icon`, `IconButton`, `Tooltip`, `Kbd` (Task 4).
- Produces:
  ```ts
  AppShell: { workspaceId: string; workspaces: { id: string; name: string }[]; projects: { id: string; name: string }[]; activeProjectId: string | null;
              userName: string; permissions: NavPermissions; attention: number; initialMenu: MenuPreference; children: ReactNode }
  useMenuState(initial: MenuPreference, forced: boolean): { minimized: boolean; toggle(): void }  // writes MENU_COOKIE; forced wins and is not persisted
  ```
  Slots filled by later tasks, rendered as children of `TopBar`/`SideNav` so those tasks only add files: `searchSlot` (Task 10), `bellSlot`, `accountSlot`, `workspaceSlot` (Task 9).
- Layout numbers from the mockup: menu 232 px full, 68 px minimized; top bar grid `[menu width] [area switcher] [1fr search] [tools]`; content container with a 24 px top-left radius; only the content container scrolls; the edge toggle is an 18 px arrow on a 1 px line, visible on hover and focus only.
- `data-testid`s: `shell`, `area-switcher`, `area-<AreaKey>`, `side-nav`, `nav-<NavKey>`, `menu-edge-toggle`, `logo-toggle`, `menu-button`, `content`.

- [ ] **Step 1: CSS separation first.** Move every rule in `globals.css` and `app/styles/*.css` that TV mode, the kiosk or the Studio canvas need into `tv.css`, scoped so it cannot leak into the admin. Run `pnpm visual --grep tv-safety`. Expected: PASS, pixel-identical. Do this before any other step and keep it passing after every later step.
- [ ] **Step 2:** Write `e2e/shell-navigation.spec.ts` (projects `en` and `de`):
  - each area button shows its menu and navigates to the area's first item; the active area and item carry `aria-current`;
  - the menu toggles by the logo, by the edge toggle and by Cmd/Ctrl+B, and the state survives a reload (cookie);
  - a garbage `netrics_menu` cookie gives the full menu (Review Focus 5);
  - Cmd/Ctrl+B typed inside a text input does not toggle the menu (Review Focus 3);
  - opening a dashboard's Studio minimizes the menu, leaving returns it to the user's setting, and the cookie did not change;
  - Studio's Cmd/Ctrl+S still saves (reuse the assertion from an existing Studio journey);
  - TV mode shows no shell;
  - at 375 px: the menu is a drawer opened by the menu button, closes on Escape, backdrop and after choosing an item, and focus returns to the button;
  - a member role without `devices:view` sees no Screens item (Review Focus 2);
  - with a 60-character workspace name and German labels at 320 px, `expectNoHorizontalOverflow` holds (Review Focus 1).
- [ ] **Step 3:** Run it. Expected: FAIL.
- [ ] **Step 4:** Build the shell components and switch the workspace layout to them, passing `initialMenu` from the cookie. Motion per the mockup: the area pill slides, the menu width animates, the menu content slides in on area change.
- [ ] **Step 5:** Delete the old shell, its CSS, and the bare-element rules (`button`, `input`, `select`, `table`, `a` and so on) from `globals.css`; what remains of `globals.css` is imported after `admin.css` until later stages delete it. Unrebuilt pages will look wrong; that is expected on this branch.
- [ ] **Step 6:** Update e2e support helpers that navigated through the old sidebar to use the new test ids. Run the whole `pnpm e2e`. Journeys that fail only because a not-yet-rebuilt page lost its styling in a way that blocks interaction are marked `test.fixme` with a comment naming the stage that rebuilds the page; list them in the PR. Journeys must not be marked for shell reasons.
- [ ] **Step 7:** `shell.visual.spec.ts`: full matrix on a seeded workspace's Overview route, snapshotting only the shell chrome (mask `content`): menu full, menu minimized, each area, drawer open at phone size. Axe on each.
- [ ] **Step 8:** Browser check both themes, all four sizes, against the mockup.
- [ ] **Step 9:** All checks PASS (`tv-safety` unchanged). Commit, PR.

---

### Task 9: Workspace switcher, account menu and bell

**Files:**

- Create in `apps/web/src/components/shell/`: `workspace-switcher.tsx`, `account-menu.tsx`, `theme-setting.tsx`, `bell.tsx`, plus tests
- Modify: `app-shell.tsx` (fill slots), `apps/web/src/app/workspaces/[workspaceId]/layout.tsx` (pass failing sources), shell catalogs, `e2e/active-project-journey.spec.ts`, `e2e/projects-journey.spec.ts`
- Create: `e2e/shell-menus.spec.ts`

**Interfaces:**

- Consumes: `Popover`, `DropdownMenu` (Task 6), `Avatar`, `StatusChip` (Task 4), `SegmentedControl` (Task 5), `THEME_COOKIE` (Task 2).
- Produces:
  ```ts
  WorkspaceSwitcher: {
    workspaces;
    currentId: string;
    projects;
    activeProjectId: string | null;
    minimized: boolean;
  }
  AccountMenu: {
    userName: string;
  } // account settings, language, theme (system/light/dark), status page, sign out
  Bell: {
    failing: {
      id: string;
      name: string;
      health: ConnectionHealth | "setup";
    }
    [];
    workspaceId: string;
  }
  ```
- Behaviour: the switcher sits at the bottom of the menu, opens upward, lists workspaces and the current workspace's projects with "All projects", "New workspace" and "Manage projects"; choosing a project calls the same action the old project `<select>` used and shows the same errors (`projectSwitchFailed`, `projectArchived`). The theme setting writes `THEME_COOKIE` and updates `data-theme` immediately. The bell shows a dot when `failing.length > 0` and lists the sources with links to their pages; `failing` is derived with the same rule as `sourcesNeedingAttention`.

- [ ] **Step 1:** Write `e2e/shell-menus.spec.ts`: switch workspace; switch project and back to all projects; an archived project shows the error; set theme to dark, reload, still dark with no light frame (compare a screenshot taken at `domcontentloaded`); a garbage theme cookie gives system; with theme "system", emulating a dark colour scheme switches the page without reload (Review Focus 5); the bell lists a failing seeded source and has no dot when there is none; minimized, the switcher shows only the initial and still opens; 60-character workspace name truncates with the full name in a tooltip (Review Focus 1).
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Build the components and fill the slots. Update the two project journeys to drive the new switcher.
- [ ] **Step 4:** Visual: add the open switcher, open account menu and open bell to `shell.visual.spec.ts`. Browser check.
- [ ] **Step 5:** All checks PASS. Commit, PR.

---

### Task 10: Notifications in the search pill

**Files:**

- Create: `apps/web/src/lib/notify/notice-queue.ts`, `notice-queue.test.ts`, `apps/web/src/lib/notify/notify-provider.tsx`, `apps/web/src/components/shell/search-pill.tsx`, `apps/web/src/components/shell/bottom-notice.tsx`, `e2e/shell-notifications.spec.ts`
- Modify: `app-shell.tsx` (provider and `searchSlot`), gallery page (trigger buttons), shell catalogs, `shell.visual.spec.ts`

**Interfaces:**

- Produces:
  ```ts
  // notice-queue.ts: pure
  export type NoticeKind = "success" | "error" | "progress";
  export interface Notice {
    kind: NoticeKind;
    title: string;
    detail?: string;
    action?: { label: string; onAction: () => void };
  }
  export interface QueueState {
    current: { id: number; notice: Notice } | null;
    waiting: { id: number; notice: Notice }[];
    nextId: number;
  }
  export const EMPTY_QUEUE: QueueState;
  export function push(
    state: QueueState,
    notice: Notice,
  ): { state: QueueState; id: number };
  export function update(
    state: QueueState,
    id: number,
    notice: Notice,
  ): QueueState; // unknown id → same state
  export function dismiss(state: QueueState, id: number): QueueState; // unknown id → same state; current → next waiting becomes current
  export const NOTICE_MS = 5000; // progress notices do not time out

  // notify-provider.tsx
  export interface NoticeHandle {
    update(notice: Notice): void;
    dismiss(): void;
  }
  export function useNotify(): (notice: Notice) => NoticeHandle;
  ```
- `SearchPill`: resting state is the search field (magnifier, placeholder, `Kbd`); with a current notice it transforms in place into the dark pill as in the mockup's final version: one move, width fits the message, the magnifier slides to the right end behind a divider and still opens search. Do not build any of the variants the spec lists as rejected. Below 900 px the pill stays a search icon and `BottomNotice` shows the same notice as a bar at the bottom. Live region: polite, assertive for `error`. Hover pauses the timer. Clicking the pill outside its action dismisses. `data-testid`s: `search-pill`, `notice`, `notice-action`, `search-open`.

- [ ] **Step 1: Write the failing queue tests**

```ts
it("shows the first notice and queues the rest in order", () => {
  /* push a, b, c → current a, waiting [b, c] */
});
it("dismissing the current notice promotes the next", () => {
  /* → current b, waiting [c] */
});
it("dismissing a waiting notice removes it without changing the current", () => {});
it("update replaces the notice in place, current or waiting", () => {});
it("update and dismiss with an unknown or already dismissed id return the same state", () => {
  /* toBe(state) */
});
it("ten pushes then ten dismissals of the current notice show each once, in order", () => {});
```

- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement the queue; run; PASS.
- [ ] **Step 4:** Write `e2e/shell-notifications.spec.ts` against gallery trigger buttons: success shows title, detail and action then returns to search after about 5 s; hover keeps it; progress stays until updated to success, then times out; the action runs its callback and dismisses; ten rapid triggers appear one at a time in order (Review Focus 4); a handle used after its notice timed out, and after navigating away from the page that created it, does not throw (assert no page errors) (Review Focus 4); Cmd/Ctrl+K and a click on `search-open` open the palette placeholder while a notice shows; at 375 px the notice is the bottom bar and the top bar does not change; a 200-character title is truncated on one line with no overflow (Review Focus 1); with reduced motion emulated the states switch without animation.
- [ ] **Step 5:** Run. Expected: FAIL.
- [ ] **Step 6:** Build the provider, the pill and the bottom bar. One animation primitive drives the transformation; with reduced motion it is skipped.
- [ ] **Step 7:** Visual snapshots: pill at rest, with success, with error, with progress, in both themes at laptop and wide; bottom bar at phone and tablet. Browser check of the motion itself in Chromium and Safari, since snapshots cannot show it.
- [ ] **Step 8:** All checks PASS. Commit, PR.

---

### Task 11: Command palette

**Files:**

- Create: `apps/web/src/lib/commands/registry.tsx`, `filter.ts`, `filter.test.ts`, `built-in.ts`, `built-in.test.ts`, `recent.ts`, `recent.test.ts`, `apps/web/src/components/shell/command-palette.tsx`, `packages/ui/src/components/command.tsx`, `e2e/shell-palette.spec.ts`
- Modify: `app-shell.tsx`, `search-pill.tsx` (open the palette), shell catalogs, gallery, `shell.visual.spec.ts`

**Interfaces:**

- Consumes: `workspaceAreas`, `NavPermissions` (Task 7); `useMenuState().toggle`, theme setting (Tasks 8, 9); `useNotify` (Task 10); list functions in `apps/web/src/lib/api.ts` for dashboards, connections, devices, goals, members, projects.
- Produces:
  ```ts
  export type CommandGroup = "recent" | "pages" | "actions" | "dashboards" | "sources" | "screens" | "goals" | "people" | "projects" | "workspaces";
  export interface Command { id: string; group: CommandGroup; label: string; hint?: string; icon?: IconName; keywords?: string[]; run: () => void | Promise<void> }
  export function filterCommands(all: readonly Command[], query: string): Command[];
  // "" → recent first, then pages and actions. Leading ">" → actions only, rest of the query filters. Otherwise case-insensitive match on label, hint and keywords, label-prefix matches first, group order as in CommandGroup.
  export function builtInCommands(ctx: { workspaceId: string; areas: NavArea[]; permissions: NavPermissions; labels: …; actions: … }): Command[];
  export function useRegisterCommands(commands: Command[]): void;   // registered while the calling component is mounted
  export function rememberRecent(id: string): void; export function recentIds(): string[];   // localStorage, newest first, max 8, unknown ids ignored when resolving
  ```
- Built-in actions: add source (needs `createConnections`), create dashboard, pair a screen (needs `viewDevices`), invite a teammate, switch theme, switch language, minimize or expand menu, sign out. Named things are fetched once when the palette first opens; if a fetch fails the palette still shows pages and actions and a one-line note.

- [ ] **Step 1:** Write `filter.test.ts` (empty query, `>` prefix, `>` with text, case, keyword match, prefix ranking, no match → empty), `built-in.test.ts` (every nav item of every visible area appears as a page command; without `createConnections` there is no "add source" action; without `viewDevices` no "pair a screen" and no Screens page (Review Focus 2)), `recent.test.ts` (order, cap of 8, duplicates move to the front, corrupted storage value yields an empty list).
- [ ] **Step 2:** Run. Expected: FAIL. Implement the three modules. PASS.
- [ ] **Step 3:** Write `e2e/shell-palette.spec.ts`: Cmd/Ctrl+K opens and closes; typing filters; arrows and Enter open a page; `>` shows only actions; a seeded dashboard and source are found by name and open; an opened item appears under recent next time; the action "minimize menu" minimizes it; Cmd/Ctrl+K while a flyout is open opens the palette above it and Escape returns to the flyout (Review Focus 3); Cmd/Ctrl+K inside a text input opens the palette; a restricted member does not see forbidden actions (Review Focus 2); with the list request blocked the palette still lists pages and actions; a page-registered command appears only on that page; no result shows the empty text.
- [ ] **Step 4:** Run. Expected: FAIL.
- [ ] **Step 5:** Build `command.tsx` from the registry's command component (cmdk), restyled, and `command-palette.tsx` on top with the footer key hints from the mockup.
- [ ] **Step 6:** Visual snapshots of the open palette (empty query, with results, no results) across the full matrix; axe; browser check.
- [ ] **Step 7:** All checks PASS. Commit, PR.

---

### Task 12: Page frame

**Files:**

- Create in `packages/ui/src/components/`: `page.tsx`, `page-header.tsx`, `section.tsx`, with tests; `e2e/shell-page-header.spec.ts`
- Modify: gallery (a long demo page), `apps/web/src/app/workspaces/[workspaceId]/page.tsx` only as far as wrapping the Overview in `Page`/`PageHeader` to prove the frame on one real route

**Interfaces:**

- Produces:
  ```ts
  Page: { children: ReactNode; width?: "default" | "full" }     // max width 1180 px by default, padding 32/28 px, 16/20 px on phone
  PageHeader: { breadcrumb?: ReactNode; title: string; meta?: ReactNode; actions?: ReactNode; primaryAction?: ReactNode }
  Section: { title?: string; description?: string; actions?: ReactNode; children: ReactNode }
  ```
- When the title scrolls out of the content container, a compact bar with `title` and `primaryAction` pins to the container's top. On phone, `actions` other than `primaryAction` collapse into an overflow dropdown.

- [ ] **Step 1:** Tests: static markup has one `<h1>` with the title; the pinned bar does not render a second `<h1>`. E2E on the gallery's long page: scrolling the content container past the title shows the pinned bar with the primary action, scrolling back hides it; the window itself does not scroll; at 375 px secondary actions are in the overflow menu.
- [ ] **Step 2:** Run. Expected: FAIL. Build. PASS.
- [ ] **Step 3:** Visual snapshots (top of page and scrolled) across the full matrix; axe; browser check.
- [ ] **Step 4:** Commit, PR.

---

### Task 13: Stage 1 close-out

**Files:**

- Modify: `docs/milestones/18-web-ui-redesign.md`, `CLAUDE.md`, `CONTRIBUTING.md` if it describes UI work
- Create: `packages/ui/README.md`

- [ ] **Step 1:** Merge current `main` into `redesign/web-ui`; resolve conflicts; all checks green.
- [ ] **Step 2:** Run the complete suite: `pnpm format:check && pnpm lint && pnpm typecheck && pnpm test`, `pnpm web:build-check`, `pnpm e2e`, `pnpm visual` on all three browsers. Record in the milestone document: which journeys are `test.fixme` and the stage that owns each.
- [ ] **Step 3:** Walk the spec section by section and confirm each stage 1 requirement in a browser, both themes, both languages, at 320, 375, 768, 1280 and 1920 px. Write down every deviation as an issue in the milestone; fix the ones that belong to stage 1.
- [ ] **Step 4:** `packages/ui/README.md`: how to add a component (registry or by hand), the rule that pages never restyle components locally, the token list, how to add it to the gallery and the visual checks. Add to `CLAUDE.md`: new UI is built only from `@netrics/ui`; how to run and update visual checks.
- [ ] **Step 5:** Commit, PR. Stage 2 (Data area) starts with its own design session for the data table, detail page, wizard and whole-page states.
