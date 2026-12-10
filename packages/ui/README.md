# @netrics/ui

The components of the admin web app (ADR 0033): design tokens, the
Tailwind theme, and the components every admin page is built from. The
component gallery at `/gallery` shows each of them in every state.

The package holds no data fetching, no message catalogs and nothing about
workspaces. Components take their text as props or children, so the
calling page passes it from its catalog. TV mode, kiosks and the Studio
canvas do not use this package.

## Using it

- Components: `import { Button } from "@netrics/ui/components/button";`
- Class names: `import { cn } from "@netrics/ui/lib/cn";` (never from the
  `cn` package: ours knows the theme's names, lint enforces this).
- Styles: `apps/web/src/app/admin.css` imports `@netrics/ui/styles.css`
  after Tailwind.

## Rules

- New admin UI is built only from these components. When one is missing,
  add it here, not on the page.
- Pages never restyle a component locally: no `className` that changes its
  colour, radius, size or type, no wrapper that overrides it, no page CSS
  for it. A new look is a new variant or prop of the component, shown in
  the gallery.
- Colours only through the tokens. Lint rejects hex values, `rgb()`,
  `hsl()` and other colour functions, arbitrary colour classes
  (`bg-[red]`) and colours in inline styles, ad-hoc breakpoints
  (`min-[800px]:`) and numeric durations (`duration-150`) in
  `packages/ui/src` and in all of `apps/web/src` but the legacy folders
  (`LEGACY_WEB` in `eslint.config.mjs`, the pages not rebuilt yet) and
  the dashboard surfaces. Each stage of milestone 18 removes the folders
  it rebuilds from `LEGACY_WEB`; nothing new is added to it. No new
  stylesheet either: a test lists the CSS files of `apps/web`.
- No Next.js and no message catalogs in this package (lint).
- Radii, durations, easing, shadows and breakpoints only through their
  tokens. Tailwind's colour palette, radius and shadow scales are
  switched off, so `bg-blue-500`, `rounded-md` and `shadow-sm` do not
  exist (lint refuses a shadow that is not a token); its spacing and
  type scales stay.
- Native attributes pass through: every component passes `data-*`
  (test ids), `aria-*` and `id` to its interactive element (a trigger,
  a radiogroup, a dialog's popup, a row) or, without one, to its root
  (`NativeAttributes` in `src/lib/native.ts`). TypeScript cannot catch
  a dropped one in JSX, so each component family's unit test checks it
  (`native-attributes.test.tsx`).
- One prop naming: `title` for a heading (a group's, a section's, a
  dialog's), `label` for a control's accessible name, `description` for
  the line under either (a Field's hint, a stat tile's note, a page's
  subline, a flyout's context). Not `help`, `context`, `note`, `heading`,
  `meta`, `subtitle`, `caption` or `hint`; `prop-naming.test.ts` fails on
  them. A layer that opens from a button (Modal, Flyout, Drawer) takes
  `open` and `onOpenChange`; the caller renders the button.
- Focus return: a layer gives the focus back to `returnFocusTo` (the
  opener's ref; required on Drawer, optional on Modal and Flyout, which
  pass it whenever a button opens them: Safari and Firefox on macOS do
  not focus a clicked button). A layer opened by a `DropdownMenuItem`
  returns to the menu's trigger without a ref (`lib/final-focus.ts`).
  The handover lasts until the next task: an item that opens its layer
  after an `await` passes the trigger's ref itself:

  ```tsx
  const more = useRef<HTMLButtonElement>(null);
  <DropdownMenuTrigger ref={more} render={<IconButton icon="more" label={…} />} />
  <DropdownMenuItem onClick={async () => { await load(); setEditing(true); }}>…
  <Flyout open={editing} returnFocusTo={more} …>
  ```

- A control a user may not use stays visible and says why:
  `disabled` with `disabledReason` (Button, IconButton, PageAction,
  DropdownMenuItem) keeps it focusable, shows the reason as a tooltip on
  hover, keyboard focus and when tapped or activated, and describes the
  control with it (`lib/disabled-reason.ts` and `-tooltip.tsx`). Cut text is a `Truncate`,
  whose title holds the whole text while it is cut (`withTitle={false}`
  where a Tooltip already shows it).
- Motion uses `duration-fast|base|slow` and `ease-standard`, or
  `animate-rise-in`, `animate-pop-in` and `animate-bump`, which run on the
  same durations. With `prefers-reduced-motion` the durations are 0, so
  these do not move. `animate-shimmer` (1.3 s, endless) and any other
  animation are not on the tokens: use them only with `motion-safe:`
  (`motion-safe:animate-shimmer`, as Skeleton does).

## Tokens

Defined in `src/styles/tokens.css` (light, dark, and the system setting),
the only file with raw colour values. `src/styles/styles.css` turns them
into Tailwind names. The theme comes from `data-theme` on `<html>`; tokens
apply only under it. Two more attributes on `<html>` belong to the
contract: `data-accent-buttons` makes primary buttons use `--accent`
instead of ink (the gallery's look switcher sets it; off until the
accent is chosen), and the gallery's look switcher may set `--accent`,
`--on-accent` and `--font-sans` inline to try a colour or typeface.

| Kind        | Tokens (CSS variable → Tailwind name)                                                                                                                                                                                                                                                          |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces    | `--background`, `--surface`, `--subtle`, `--fill`                                                                                                                                                                                                                                              |
| Text        | `--ink`, `--ink-muted`, `--ink-faint` (decoration only: 3:1; placeholders use `--ink-muted`), `--on-ink`                                                                                                                                                                                       |
| Lines       | `--line`, `--line-soft`, `--line-strong`                                                                                                                                                                                                                                                       |
| Accent      | `--accent`, `--on-accent` (the accent equals ink until it is chosen)                                                                                                                                                                                                                           |
| Status      | `--ok`, `--ok-tint`, `--warn`, `--warn-tint`, `--warn-ink`, `--bad`, `--bad-tint`, `--ok-on-ink`, `--bad-on-ink`                                                                                                                                                                               |
| Layers      | `--scrim` (`bg-scrim`), `--shadow-layer`, `--shadow-menu`, `--shadow-pill`, `--shadow-raised` (`shadow-layer`, `shadow-menu`, `shadow-pill`, `shadow-raised`), `--z-layer` (`z-(--z-layer)`: every layer and popup, the later-opened above), `--z-notice` (the phone's notice bar, under them) |
| Type        | `--font-sans` (`font-sans`; Manrope for now)                                                                                                                                                                                                                                                   |
| Radius      | `--radius-small` 8 px, `--radius-control` 12 px, `--radius-card` 16 px, `--radius-layer` 22 px, `--radius-frame` 24 px (`rounded-small` … `rounded-frame`; pills are `rounded-full`)                                                                                                           |
| Motion      | `--ease` (`ease-standard`), `--dur-fast` 150 ms, `--dur-base` 250 ms, `--dur-slow` 400 ms (`duration-fast` …); `animate-rise-in`, `animate-pop-in`, `animate-bump`; `animate-shimmer` only with `motion-safe:`                                                                                 |
| Breakpoints | `phone` 720 px, `compact` 900 px, `narrow` 1020 px, `wide` 1280 px (`phone:` from 720 px up, `max-phone:` below; `src/lib/breakpoints.ts`)                                                                                                                                                     |

Every colour token is a Tailwind colour: `bg-surface`, `text-ink-muted`,
`border-line`, `bg-ok-tint` and so on. Utilities of our own:
`focus-visible:focus-ring` (the focus ring of every control,
`--focus-ring-width` wide), `focus-visible:focus-ring-inset` (the same
ring inside a box that must not paint beyond itself),
`field-focus` and `field-invalid` (form control borders), `eyebrow` (small
uppercase group headings), and the `dark:` variant, which follows
`data-theme`.

Text contrast is at least 4.5:1 in both themes; `tokens.test.ts` checks
the pairs. A token change is a change to every screen: run the visual
checks.

## Adding a component

From the shadcn registry (style `base-nova`, primitives from Base UI):

```sh
cd apps/web && pnpm dlx shadcn@<version> add <component> --yes
```

Use a pinned shadcn version that is at least a few days old. The file
lands in `packages/ui/src/components/`. Then, by hand:

1. Import `cn` from `#lib/cn` (lint fails until you do).
2. Add the component's dependencies to `package.json`, pinned exactly,
   and run `pnpm install`. The CLI installs none.
3. Replace shadcn's colour and radius names (`bg-primary`,
   `text-muted-foreground`, `border-input`, `rounded-lg`, …) with our
   tokens.
4. Revert anything the CLI added to `src/styles/styles.css`.
5. Run `pnpm format`.

By hand: a new file in `packages/ui/src/components/`, built on Base UI primitives
where focus, layers or keyboard handling are involved. Inside the package,
import other components as `#components/<name>` and helpers as
`#lib/<name>`.

Either way:

- Text as props or children, never in the component.
- A unit test next to it (`<name>.test.tsx`). Popups render only in a
  DOM: start such a test with `// @vitest-environment jsdom` and use
  `src/test/dom.tsx`.
- A gallery section that shows every state (below), with long English and
  German text and both themes in mind.

## Gallery and visual checks

The gallery is `apps/web/src/app/gallery`. To add a component:

1. A section in `apps/web/src/app/gallery/sections/`: a `GallerySection`
   with its own `name`, its text in `apps/web/src/messages/gallery/`
   (English and German).
2. List it in `apps/web/src/app/gallery/page.tsx`.
3. Add the name to `SECTIONS` in `e2e/visual/gallery.visual.spec.ts`
   (snapshots `<name>-<size>-<language>-<theme>-<browser>`). Layers and
   open states get their own steps in that file.
4. `pnpm build`, then `pnpm visual:update gallery`, and look at every new
   image before committing it.

`pnpm visual` runs the checks: the gallery and the shell at four sizes, in
both languages and themes, in Chromium, WebKit and Firefox, with axe on
each state. See "Visual checks" in the repository's `CLAUDE.md` for the
container and how baselines are made.

## Form parts

- `Field` labels one control (Input, Textarea, Select) and ties its
  `description` or `error` to it (`aria-describedby`, `aria-invalid`).
  Field's focus and error rings are the tokens `--field-ring-focus`,
  `--field-ring-invalid` and `--field-ring-invalid-focus`.
- `FieldGroup` names a group of controls that one Field cannot hold (a
  list of entries, checkboxes, a file picker's buttons): a `<fieldset>`
  whose legend has Field's label look (`label`, `optionalLabel`), with
  Field's `description` or `error` line under it describing the group
  (`aria-invalid` while there is an error). `disabled` disables the
  native controls inside and dims the label. `children` may be a
  function that receives the description ids, for a control described
  by them itself. Native attributes reach the fieldset.
- An Input the browser autofills keeps the field's surface and ink in
  both themes (`autofill:field-autofill`), instead of the browser's own
  autofill colour.
- `Disclosure` is text to read on request, such as a provider's setup
  steps: a native `<details>` whose summary (`label`, at least 44 px) is
  the control and receives the native attributes. `open` opens it on
  the first render and whenever it turns true; the user still toggles
  it. Lists and links inside are styled for it. Its chevron follows its
  own open state only (a named group), also inside another Disclosure.
- `Switch` is named by its visible `label`. Where many switches share a
  short label (one per table row), pass `aria-label` with the label in
  it ("Sync" shown, "Sync Orders" as the name); a caller's
  `aria-labelledby` is read after the label.
- `Actions` is the row of buttons under a form or part of one: it wraps,
  `align="end"` puts the buttons at the end, and below 720 px its
  buttons are 44 px high.

## Cards, facts and code

- `Card` is a panel: a hairline-bordered surface with an optional head
  (`title`, `description`, `actions`) and `footer` band. With a title it
  is a `<section>` named by its heading (`headingLevel` 2, 3 or 4,
  default 3; a caller's `aria-labelledby` names it instead). `as="div"`
  for a card inside a card; `tone="danger"` is the danger zone of a
  settings page.
- `CardLink` makes the whole card one link: pass the link element
  without children as `render` (`render={<Link href="…" />}`); `icon`
  sits in a tile at the start, `trailing` at the end. `trailing` takes
  non-interactive content only (a StatusChip, say): it sits inside the
  link. With `disabledReason` it cannot be followed or tabbed to: a
  dimmed link (`role="link"`, `aria-disabled`, no href) that shows the
  reason inside the card and is described by it.
- `CardOptionGroup` with `CardOption`s is a radiogroup of cards for a
  choice that needs a title and a line per option (`columns` 1 to 3,
  one on phones). The arrow keys move and choose, skipping disabled
  options. Native attributes on a `CardOption` reach its radio; a
  caller's `aria-describedby` and `aria-labelledby` are joined with the
  option's own.
- `KeyValueList` is a `<dl>` of facts (`items` with `term`, `value`,
  `description`), term beside value from the phone breakpoint up,
  `columns={2}` from 900 px. Values wrap anywhere instead of widening
  the page.
- `CodeBlock` shows read-only code or JSON: never wrapped, it scrolls
  inside itself (a focusable region named by `label`); `maxHeight`
  small, large (default) or none. Its copy button is described by the
  label and says `copiedLabel` for two seconds only when the clipboard
  took the text; otherwise it selects the code for the system's copy
  shortcut and announces `copyFailedLabel`.

## Split pane

- `SplitPane` puts `start` (an editor's form) beside `end` (its live
  preview) with a divider between them; each pane scrolls on its own.
  The divider (`role="separator"`, named by `label`, value in percent)
  moves by pointer (drag, double click for an even split) and by
  keyboard (arrow keys by 2 %, Home and End to the limits). The start
  pane's share stays within 25 to 75 % (`#lib/split-ratio`). Pass
  `ratio` and `onRatioChange` to control it (the app keeps it per
  browser in a cookie, `preferences.ts`), or `defaultRatio`.
  `onRatioChange` fires once per key, double click or finished drag,
  never per pointer move. Native attributes reach the divider.
- Below 1020 px (`narrow`) the divider goes and the panes stack behind
  two tabs (`stacked`: the tab list's `label`, `startLabel`,
  `endLabel`). Both panes stay mounted in both forms, so the hidden one
  keeps its input and scroll position.
- Panes have no padding or margin and nothing of SplitPane paints
  outside its own box (a focused pane draws its ring inside itself), so
  it can sit flush with a page's edges. Content that has controls at
  its edges brings its own padding (`p-1` is room for their focus
  rings and halos).
- It fills its container, which needs a definite width and height (a
  page body, a grid cell, a box with a height). In a shrink-to-fit
  parent (inline-block, a float, an absolute box or flex item sized by
  its content) the panes collapse: their content never sizes them, so
  a long unbroken value scrolls inside its pane instead of widening
  the page.

## Wizard

- `WizardFrame` is a wizard's page: `back` (a back or cancel link),
  the one `<h1>` (`title`, `description`), `stepper`, the step as
  `children`, and a footer with the step's actions (`footer`, at the
  end: Back, Continue; `footerStart`: Save draft). It goes straight
  into the page's scroll container in place of a `Page` and fills at
  least its height. The footer is pinned to the bottom of that
  container and reaches its edges through `--page-pad-x` and
  `--page-pad-y`, like PageHeader's pinned bar;
  `PAGE_SCROLL_CONTAINER` keeps a focused control clear of it. The
  step sits in a column of at most 720 px (`width="column"`, default)
  or uses the whole width (`width="full"`, a grid of cards); header,
  Stepper and footer actions keep to the column in both. On phones the
  buttons in the back slot and the footer are 44 px high. Pass the
  step's key as `step`: when it changes, the focus moves to the title
  (`tabIndex` -1, no ring), so a followed step link never leaves it
  on the page's body; not on the first render.
- `Stepper` is a navigation (`label`) around an ordered list of
  `steps` (`id`, `label`, `state`: `done`, `current` or `upcoming`). A
  done step with `render` is that link (`render={<Link href="?step=connect" />}`,
  without children); the current step has `aria-current="step"`; an
  upcoming step is plain text, never a link or a button, so Tab skips
  it. `stateLabels` (`done`, `upcoming`, optional `current`) says each
  state in words for assistive technology, hidden from sight: "Choose
  source, completed" is the done link's name. Names are cut with
  `Truncate`. Below 720 px
  the list goes and `compactText` ("Step 2 of 4") shows with the
  current step's name over a bar of one segment per step.
- The step lives in the URL (`?step=`), owned by the page: the
  components know no router. The page never lets `?step=` resolve
  ahead of what is filled in, and a wizard ends on a "done" step.

## Tables

Every list page is a `DataTable` (`components/data-table`), with a
`Toolbar` above it and a `Pagination` as its `footer`. Columns hold
functions, so a table is always declared in a client component beside
the page, which turns serialisable rows and catalog text into columns.

- A real `<table>` in a quiet frame (one hairline, the card radius, the
  header on `--subtle`, rows split by `--line-soft`), named by `label`
  (its caption). Native attributes reach the `<table>`.
- `columns`: exactly one `role: "primary"` (the first cell, holding the
  row link; `DataTableName` gives it an icon tile, the name and a muted
  second line), at most one `role: "status"` (a StatusChip, beside the
  name on phones). `priority` hides a column by CSS alone: `"normal"`
  below 720 px, `"low"` below 1020 px, `"always"` never. `align: "end"`
  for figures (tabular numerals). `truncate` cuts a cell to one line with
  the whole text as its title while cut; nothing ever scrolls sideways.
  A truncate column holds text only, no links or buttons: with a
  `rowLink`, its content sits inside a hidden copy of the row link (so
  Cmd/Ctrl and middle clicks work there too), and a control in it would
  be nested in a link and hidden from assistive technology.
- `rowLink` wraps the primary cell's content in the app's link
  (`(row, content) => <Link href={…}>{content}</Link>`); the table
  stretches it over the row and rings the row on keyboard focus. The
  link element must pass on the props it is given (`tabIndex`,
  `aria-hidden`, `className`, `data-slot`): the table reuses it, out of
  the tab order and hidden, for each truncate cell. Next.js `Link`
  does. Row
  actions live only in `rowMenu` (DropdownMenuItems; `null` for a row
  with nothing to offer, which then has no button) with
  `rowMenuLabel` ("Actions for …"): a separate tab stop above the link,
  quiet until the row is hovered or focused where a pointer can hover,
  always shown on touch screens. Each row's menu mounts on first use
  (pointer or focus in the row), so long tables stay cheap.
- Sorting: a column with `sortValue` gets a sort button in its header
  (`aria-sort` on the `th`). Without `sort` the table sorts by itself
  (`sortRows` from `lib/sort-rows`: stable, numbers numerically, strings
  by `Intl.Collator` in `locale`, null last both ways); with `sort` and
  `onSortChange` the caller orders the rows (URL state, a server query).
- Below 720 px a row is a two-line grid: primary, status and menu, then
  `phoneDetail`. Rows, cells and headers keep their roles.
- `loading` shows `loadingRows` skeleton rows shaped like the columns
  (`aria-busy`); `rows=[]` shows `empty` (an EmptyState: the first-use one,
  or a filtered-empty one with "Clear filters") inside the frame.
- Locate rows in journeys by role: `getByRole("table", { name })`, then
  `getByRole("row")`, the row's link and its menu button by name.

- `overflow="scroll"` is the grid of an editor's preview: every column
  keeps its least width (10 rem for a `truncate` one), the table keeps
  its form at every width (no phone rows, no columns hidden by
  priority, no `phoneDetail`), and all values are in ink, so a quieter
  one (a null, said in words) stands apart. The table scrolls in a
  region of its own named by `label` (`data-slot="data-table-scroll"`),
  both ways and at most as tall as its container when that has a
  height (a SplitPane pane, a box with a height), with the header held
  at its top; in a container of no set height it is as tall as its
  rows and scrolls sideways. The region is a tab stop only while
  something overflows, so the arrow keys scroll it; a table that fits
  adds none. A column's `description` is a quieter second line under
  its header (a type, a unit).

`Pagination` is a `<nav>` named by `label`: the range text at the start
(built by the caller), previous and next, and from 720 px at most seven
page entries (`1 … 9 10 11 … 20`). Pages are links from the caller's
`link(page, props)` (URL state, `?page=`); `page` is clamped, so
`?page=99` of 4 shows page 4 and `0`, `-1` page 1.

`Toolbar` is a search landmark named by `label`: the search field
(`search`: value, label, clear button while filled, Escape clears),
`filters` (Selects, SegmentedControls), the `count` ("12 of 40", a polite
live region) and `actions` at the end. It wraps instead of cutting long
labels; nothing in it has a fixed width.

## Locating components in journeys

Prefer roles and labels; otherwise the test ids you pass (they reach the
element, see "Rules"), and `data-slot` for parts the package renders
itself (`[data-slot="flyout"]`, `[data-slot="select-trigger"]`). Two test
ids are fixed by the package: PageHeader's pinned bar is `page-bar` and
its phone overflow button `page-more`. The primary action exists twice
(header and bar), and only one copy is reachable at a time: find it
inside `[data-slot="page-header"]` or inside `getByTestId("page-bar")`.

## Leave guards

Every dirty editor, a Flyout with unsaved changes included, registers a
leave guard (`useLeaveGuard`, `apps/web/src/lib/leave-guard.ts`), so a
navigation from the palette, the menu or a link asks before it drops the
changes. The app's `GuardedFlyout` registers one for its `dirty` flyout.

## Pages that fill the height

`Page fill` makes a page as tall as its scroll container, its last child
taking the height left: an editor whose panes scroll themselves (the Data
editors' frame). The last child sets its own least height (`min-h-60`,
say), so on a screen too short for it the page scrolls and PageHeader's
bar pins as on any page; the panes stay inside the Page, where the bar's
anchor can stick. It fills the height only when the Page sits directly in the
element that scrolls the page (the shell's `<main>`, or a stand-in with
PAGE_SCROLL_CONTAINER), which has a height of its own: a wrapper between
them without a height (a `<div>` around the Page) leaves it as tall as
its content.

## Page states

- `PageState` stands in for a page that cannot show its content:
  `kind` `error` (what failed; `action` is "Try again"), `no-access`
  (the `description` says who can grant it; `action` is the way back)
  or `not-found` (`action` is the way back). `secondaryAction` is a
  quieter second way on. `detail` is a bare reference such as an error
  digest: small, monospace, selected whole with one click and broken
  anywhere; `detailLabel` ("Reference") stands before it as plain
  text, so it is never copied with the value. It fills its container
  (a flex item, or a box of definite height) and centres its icon, the
  page's one `<h1>` (`title`), description and actions; on phones the
  buttons are 44 px high. For `error`, title and description are an
  alert (`role="alert"` on their wrapper, without the actions and the
  detail), read out once when it replaces a page; the other kinds are
  quiet. `data-kind` names the kind on the root. Loading is not a
  kind: a loading page shows its own skeleton.
- Wiring it in Next.js: `not-found.tsx` and a page's no-access branch
  render it as they are. `error.tsx` is a client component that passes
  Next's `retry` (not `reset`) to its "Try again" button: `retry`
  fetches the route's server components again, while `reset` only
  re-renders what already failed, so a page whose data comes from the
  server would show the same error. In the web app the Data routes'
  `DataRouteError` does this. A retry that fails again swaps the state
  in anew, so the focused button is gone and the focus falls to the
  page's body: after `retry()`, move the focus to the state's title once it shows again
  (`[data-slot="page-state-title"]`, focusable by script with
  `tabIndex` -1 and no ring) or back to the retry button. A route
  whose page header already holds the `<h1>` (a `PageHeader` above a
  tab's content) passes `headingLevel={2}`.

## Filter tiles and link tabs

- `StatTile` is a `<dl>` of one figure (`label`, `value`, `description`,
  `trend`). `value` is text, or an element that writes itself (a
  `<time>` with relative words); then pass its text as `valueText` for
  the title while it is cut. `tone` (`ok`, `warning`, `error`) adds a dot in that colour
  before the label; the label says what it counts, the colour repeats
  it. With `onPressedChange` it is a filter tile instead: a toggle
  button (`aria-pressed` from `pressed`, called with the opposite), the
  same look. Pressed shows as the fill surface with a hairline, the
  label in ink and a check mark, never by colour alone and never as the
  2 px focus ring. `trend` must then hold nothing interactive. A filter
  that is a single choice keeps one tile pressed ("All" while no other
  filter is on).
- `StatTileGroup` (`label`) is the row of tiles: a named group, one
  column on phones, two from 720 px, one row of equal columns from
  1280 px (two to five tiles).
- `LinkTabs` (`label`) with `LinkTab`s are tabs that are links, for a
  page whose tab is in its URL (`?tab=`): a `<nav>` around a list of
  links, the current one `current` (`aria-current="page"`), no
  `role="tab"` and no panel: the page below is the tab. Same look and
  edge fade as `TabsList`; 44 px high on phones. Pass the link without
  children as `render` (`render={<Link href="?tab=sync" />}`); `count`
  shows a figure after the name. `Tabs` stays for content switched
  inside the page.
