# @netrics/ui

The components of the admin web app (ADR 0033): design tokens, the
Tailwind theme, and the components every admin page is built from. The
component gallery at `/gallery` shows each of them in every state.

The package holds no data fetching, no message catalogs and nothing about
workspaces. Components take their text as props or children, so the
calling page passes it from its catalog. TV mode, kiosks and the Studio
canvas do not use this package; the Studio's frame and its editing overlay
around the canvas do.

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
  `packages/ui/src` and in all of `apps/web/src` but the dashboard
  surfaces (`DASHBOARD_SURFACES_WEB` in `eslint.config.mjs`). No new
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
  `open` and `onOpenChange`; the caller renders the button. "Prop
  contracts" below holds the rest: one name and one type per concept.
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

- Behind an open Modal, Flyout, Drawer or command palette everything is
  `inert` (`lib/inert-outside.ts`): no control behind it can take the
  focus, whatever the timing of the layer's focus guards (#1399). What
  stays usable: the layer's own portal with the portals nested in it (a
  Select, menu or Combobox opened from inside, a question over it), a
  portal opened later, and the announcers: live regions that only speak,
  marked `data-announcer` (`ANNOUNCER` from `lib/inert-outside.ts`; the
  notices' two regions, `BusyLive`, the Studio's). Any other live region
  of the page behind is inert like the rest: it may hold controls, and
  what it says belongs to that page, so a page's own status line (the
  Studio bar's save state, a table's count) is not heard while a layer
  is open; do not mark such a region `data-announcer`. Each element counts the layers
  that made it inert; it is released when the last one closes, in any
  order, and on unmount; one outside the app's root too.
- Known limit: the visible notice bar (and its actions, Undo, a link)
  cannot be used while a layer is open, although it is drawn above the
  scrim; its notice is still said by the announcers. Close the layer to
  use it. A notice that matters inside a layer belongs in the layer
  (its error line or Banner).
- After the layers close: `afterFocusReturn(then)` (`lib/final-focus.ts`)
  calls `then` once every Modal, Flyout and Drawer open or closing at
  the call has closed and given the focus back (at once when none is),
  so a page can move the focus on from where the layer put it, not on a
  timer. Layers that open later are not waited for; one that never
  closes never calls back. It returns a function that cancels the wait.
  The admin app's `useFocusAfterRemoval` (after a delete, to the next
  row) is built on it:

  ```tsx
  const cancel = afterFocusReturn(() => {
    // The question and the flyout are gone, the focus is back.
    if (document.activeElement === document.body) next.current?.focus();
  });
  ```

- Focus on opening: a Flyout starts on the first control of its body
  (the popup on touch, so the on-screen keyboard does not cover a field
  as it opens). `initialFocus="popup"` starts on the popup itself
  everywhere, for a flyout whose first job is to say what is wrong (the
  screen flyout's offline notice above its fields): nothing scrolls, a
  stray key edits nothing, a screen reader reads the title and
  description first, and Tab reaches the close button, then the body.

- Touch targets (#1185): below 720 px every Button is at least 44 px
  high (the small size too), every IconButton 44 × 44, every tab
  (TabsTrigger, LinkTab) and segment at least 44 × 44 (a short label or
  an icon alone too), and a Breadcrumb link has a 44 × 44 tap area
  around its text, so no page has to remember it; a square tap area of at least 44 × 44 px around
  the control (its `::after`, `lib/phone-target.ts`) takes the taps, the
  corners of a round button included. In a dense row (a table's row
  menu) `phoneTarget="area"` keeps the visible size and grows only the
  tap area. Callers never set a phone size of their own.
- A control a user may not use stays visible and says why:
  `disabled` with `disabledReason` (Button, IconButton, a page action,
  DropdownMenuItem) keeps it focusable, shows the reason as a tooltip on
  hover, keyboard focus and when tapped or activated, and describes the
  control with it (`lib/disabled-reason.ts` and `-tooltip.tsx`). Cut text is a `Truncate`,
  whose title holds the whole text while it is cut (`withTitle={false}`
  where a Tooltip already shows it). A container that must show such
  text whole on a touch screen sets `--truncate-wrap: normal`: a
  `Truncate` then wraps at words, hyphenated in the page's language
  (`hyphens: auto`, so the page needs its `lang`; only words of 8
  letters or more, with 4 on each side, `hyphenate-limit-chars: 8 4 4`,
  so "aller" and "refunds" stay whole; Chromium, WebKit and Firefox
  honour it, an engine that does not falls back to its own minimums),
  and inside a word
  only when that word alone is wider than the line, and with
  `--truncate-contain: inline-size` it takes no width of its own (it
  fills the width it is given); a `StatusChip`
  wraps at a word, balanced (a stacked DataTable row does, #1160).
- A value inside a sentence that must read and copy exactly (an email
  address, a URL, a code) is a `Verbatim` (`<Verbatim>{email}</Verbatim>`,
  through the catalog's rich text): it is never hyphenated, breaks after
  `@`, `.`, `/` or `_` first, never right after a `-` (that line end
  would look hyphenated), and anywhere without a mark only where a part
  is longer than the line. The prose around it keeps `hyphens: auto`.
  `EntryBlock`'s sentence and `PageState`'s `description` take it, and
  so do `Modal`'s `title` and `Field`'s `label` (a question or a label
  that names what must be typed exactly: "Delete
  <Verbatim>Acme</Verbatim>?"). A
  `Truncate` that stays one line never breaks, so it needs none;
  `DataTableName`'s `verbatim` second line (wrapped in a stacked row) is
  `hyphens: none` instead (a `<wbr>` in a one-line cell would only shift
  WebKit's kerning).
- A busy `Button` (`loading`, a save in flight) keeps the focus (#1457):
  it stays the same element in the tab order, `aria-disabled` and
  `aria-busy`, never the disabled attribute (a browser takes the focus
  from a disabled control), and a click, Enter, Space or its form's
  submit runs nothing until it is done; the spinner takes the icon's
  place and the colours stay (busy is not unavailable). `loadingLabel`
  ("Saving…") is said once per busy period, in a polite live region
  outside the button, so its name stays its text; without it the busy
  state is only `aria-busy`. A page never swaps a busy Button for
  another element or adds `disabled` to it while it saves.
- Motion uses `duration-fast|base|slow` and `ease-standard`, or
  `animate-rise-in`, `animate-pop-in` and `animate-bump`, which run on the
  same durations. With `prefers-reduced-motion` the durations are 0, so
  these do not move. `animate-shimmer` (1.3 s, endless) and any other
  animation are not on the tokens: use them only with `motion-safe:`
  (`motion-safe:animate-shimmer`, as Skeleton does).
- An element a caller gives a component (a `render` link, an `asChild`
  child, a Field's control, a DataTable `rowLink`'s, a Pagination
  `link`'s) is read only through `callerElement` / `oneCallerElement`
  (`lib/caller-element.ts`), never by its `.props` or with
  `Children.only` / `isValidElement` directly: in `next dev` an element
  a Server Component built reaches a client component as a lazy
  reference without `props` (#1227). Element types are never compared
  either. `lib/server-boundary.test.ts` enforces both; tests render such
  an element with `fromServer` (`src/test/server-element.ts`), and CI
  renders the gallery in `next dev` (`pnpm web:dev-smoke`).

## Prop contracts

One name and one contract per concept, so a page that uses two
components says the same thing the same way. A new component follows
this table; a new concept gets a row here first. `prop-naming.test.ts`
fails on the names these rows replaced (`header`, `stacked`, `sortBy`,
`descriptionLines`).

| Concept                                                   | Prop                                                                                                    | Type                                                                                                                                                                                                                                                                                                                                             | Components                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A heading (a group's, a section's, a dialog's, a card's)  | `title`                                                                                                 | `string`                                                                                                                                                                                                                                                                                                                                         | Card, CardLink, CardOption, Section, Modal, Flyout, PageHeader, PageState, WizardFrame, IssueList, EmptyState, InspectorPanel, InspectorSection (a Drawer, untitled, is named by `label`; BarTitle and ListRow take theirs as `children`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A control's, landmark's or table column's name            | `label`                                                                                                 | `string`                                                                                                                                                                                                                                                                                                                                         | every control, Field, FieldGroup, DataTable and its columns, EditableGrid and its columns, Stepper and its steps, Toolbar, Pagination, LinkTabs, SplitPane, CodeBlock, StatTile, Slider, FileDrop (its name and first line), AddTile (its words; an `aria-label` may say more: "Add Number"), DeviceFrame (the caption that names the device)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| The line under a title or label                           | `description`                                                                                           | `string`                                                                                                                                                                                                                                                                                                                                         | everywhere, as a `string`, but where it holds marks or a list: Modal (the things affected, a list), PageHeader (inline marks such as a role badge), MediaCard (a relative time), FileDrop (what it takes), InspectorPanel and InspectorSection (marks, a count), BarTitle (a count, a total) and ListRow (a duration, StatusChips) take a `ReactNode`. Button's and IconButton's are no visible line: what it does, as its tooltip (IconButton's second line under the label) and accessible description                                                                                                                                                                                                                                                                                                                                                  |
| Where the description stands                              | `descriptionPlacement`                                                                                  | `"end"` (default: under the options) or `"start"` (under the label, before the options: a reason to read before answering)                                                                                                                                                                                                                       | RadioGroup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| The label is not shown but still names the control        | `labelHidden`                                                                                           | `boolean`                                                                                                                                                                                                                                                                                                                                        | Field, SegmentedControl                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| One word of a component's own (a button's, a part's name) | `<x>Label`                                                                                              | `string` or `(n) => string`                                                                                                                                                                                                                                                                                                                      | Pagination (`previousLabel`), Button (`loadingLabel`), Combobox (`searchLabel`), CodeBlock (`copyLabel`), Flyout (`closeLabel`), DataTable (`rowMenuLabel`), SecretInput, SecretTextarea and PasswordInput (`revealLabel`, the show/hide toggle's name in both states; `aria-pressed` is its state), ColorField (`pickerLabel`, `invalidLabel`), StageFrame (`railLabel`, `stageLabel`, `inspectorLabel`: its regions' names)                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Several words for one part                                | `<part>Labels`                                                                                          | object                                                                                                                                                                                                                                                                                                                                           | SplitPane `stackedLabels` (tab list, start, end), NumberField `labels` (increment, decrement), DataTable `sortByLabels` (control, ascending, descending), Stepper `stateLabels`; the words for all of a component's parts are `labels`: EditableGrid, StageFrame (divider, sheet handle, expand, collapse), FileDrop (`wrongType`, `tooLarge`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| What is wrong with the value                              | `error`, `errorLang`                                                                                    | `string`                                                                                                                                                                                                                                                                                                                                         | Field, FieldGroup, MediaField, RadioGroup, SegmentedControl, CardOptionGroup (replaces the description while set; `errorLang` marks a provider's words); Checkbox (`error` only: the row's last line, after the description)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A value usable but worth a look                           | `warning`                                                                                               | `string`                                                                                                                                                                                                                                                                                                                                         | Field, ColorField (in the error's place, in the warning tone, without `aria-invalid`; an error wins)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| A single choice's value                                   | `value` + `onValueChange`, or `defaultValue`                                                            | `string \| null` (null: none), never both (`lib/choice.ts`)                                                                                                                                                                                                                                                                                      | Select, Combobox (several with `multiple`: `string[]`), RadioGroup, SegmentedControl, CardOptionGroup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A choice or field that cannot change                      | `disabled`, `readOnly`                                                                                  | `boolean`                                                                                                                                                                                                                                                                                                                                        | Input, Textarea (and SecretInput, SecretTextarea, PasswordInput), ColorField, Select, Combobox, Checkbox, Switch, RadioGroup, SegmentedControl, CardOptionGroup (disabled also FieldGroup)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A form value under a name                                 | `name`                                                                                                  | `string`                                                                                                                                                                                                                                                                                                                                         | the same controls; a group submits one hidden radio per option; ColorField submits the colour its text names, never the typed text, nothing while disabled, and the form is refused while the text names none                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A colour                                                  | `value` + `onValueChange`                                                                               | `#rrggbb` in lower case; `onValueChange` hears only a whole valid colour taken (`lib/hex-color.ts`)                                                                                                                                                                                                                                              | ColorField                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A typed text that may not be a value yet                  | `onTextChange`, and `text` to keep it in the page                                                       | `(text, value \| null) => void` on every change of the text (null: it names no value: the field is invalid); `string`, only with `onTextChange`                                                                                                                                                                                                  | ColorField, NumberField (the page disables Save and counts it unsaved while null; with `text` it puts the stored value back after an unfinished edit, also when it equals `value`, and an unfinished text survives a remount). The pairs never disagree: a new, different `value` replaces the text, kept by the field or by the page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A share of a whole                                        | `value`                                                                                                 | `number` from 0 to 1, `null` unknown; drawn clamped, announced as whole percent                                                                                                                                                                                                                                                                  | ProgressBar                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The value in words                                        | `valueText`                                                                                             | `string`, or `(value) => string` where the value moves under the user's hand                                                                                                                                                                                                                                                                     | StatTile (the title of a value that is an element), ProgressBar (shown beside the bar, `aria-valuetext`); Slider takes the function (`aria-valuetext` of each value the thumb passes)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| A shape, width over height                                | `aspectRatio`                                                                                           | `number`                                                                                                                                                                                                                                                                                                                                         | SlideThumbnail, RatioGlyph (or `scroll` for the scroll view, which has no ratio)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A form of the same control                                | `variant`                                                                                               | a union of names                                                                                                                                                                                                                                                                                                                                 | Button, Input (`default`, `code`: a code to copy from a screen)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| A meaning by colour, never alone                          | `tone`                                                                                                  | a union of names                                                                                                                                                                                                                                                                                                                                 | Card, Modal, DropdownMenuItem, a page action (`default`, `danger`), Button (`default`, `danger`, on a ghost Button only), StatTile, ProgressBar (`default`, `ok`, told by a tick too), InlineMessage (`muted`, `warn`, `bad`, told by an icon too)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A smaller look for a dense place                          | `size`                                                                                                  | a union of names                                                                                                                                                                                                                                                                                                                                 | Button, Avatar, Icon, SlideThumbnail, ProgressBar (`default` or `small`; Button also `form`, a one-form page's primary button: the form's width, 48 px below 720 px), AddTile (`default` or `small`: the smallest type, `text-2xs`, and as high as its words, for an 88 px rail)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A value the form cannot be sent without                   | `required`                                                                                              | `boolean`: native validation and `aria-required`                                                                                                                                                                                                                                                                                                 | Input, Textarea (and SecretInput, SecretTextarea), Select, Combobox (a form that checks itself sets `noValidate` and says what is missing through `error`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Open or closed                                            | `open` + `onOpenChange`, or `defaultOpen`                                                               | `boolean`, never both                                                                                                                                                                                                                                                                                                                            | Modal, Flyout, Drawer (controlled only: the caller renders the button), Tooltip (`open` optional), Disclosure, Popover, InspectorSection (`collapsible`) (either). A region of a frame is not a layer: StageFrame's `railCollapsed` and `inspectorCollapsed` (below) say the opposite way round and are controlled only                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Where the focus goes as a layer opens                     | `initialFocus`                                                                                          | `"field"` (default: the first control of the body) or `"popup"` (the popup itself)                                                                                                                                                                                                                                                               | Flyout                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Cannot be used, and why                                   | `disabled` + `disabledReason`                                                                           | `boolean`, `string`                                                                                                                                                                                                                                                                                                                              | Button, IconButton, a page action (PageActionProps), DropdownMenuItem (the reason as a tooltip), CardLink (the reason inside the card, its description only, so it is read once): with a reason it stays in the tab order, without one it leaves it; a reason without `disabled` is ignored (CardLink: an error in development). Also MediaCard (as CardLink), Checkbox and Switch (the reason as the row's last line, after a lock; `aria-disabled`, focusable, not announced as read-only), RadioGroup options and CardOption (the reason as their last line, after a lock, describing the radio; `aria-disabled` and never chosen, skipped by the arrow keys as every disabled option of a radiogroup). Not SegmentedControl options: they only leave the tab order. AddTile takes `disabledReason` alone: a tile that cannot be added always says why |
| A glyph                                                   | `icon`                                                                                                  | `IconName`, or a `ReactNode` where the slot may hold a provider's logo                                                                                                                                                                                                                                                                           | `IconName`: Button, IconButton, DropdownMenuItem, a page action, Modal, EmptyState, InspectorPanel, AddTile (the package draws the glyph at its size); `ReactNode`: Flyout, PageHeader, CardLink, CardOption, DataTableName                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Controls at the end of a head or label row                | `actions`                                                                                               | `ReactNode`; PageHeader's `actions` and `menuActions` are `PageActions`                                                                                                                                                                                                                                                                          | Card, Section, Field, Toolbar; PageHeader takes actions as data (`PageActionProps[]`: `label`, `icon`, `tone`, `onClick`, `disabled` + `disabledReason`, a `render` link element; `false`/`null`/`undefined` for one that does not apply), so a Server Component can pass them (everything but `onClick`: a handler needs a Client Component); anything else is a type error. Banner's `action` is the same concept under its own name: one control, after its text (a rename to `actions` touches every page with a Banner and waits for a pass of its own)                                                                                                                                                                                                                                                                                              |
| How a group of tiles lays out below 720 px (#1187)        | `phoneLayout`                                                                                           | `"auto"` (default), `"compact"` or `"stacked"`                                                                                                                                                                                                                                                                                                   | StatTileGroup (`"auto"`: compact when every tile is a filter tile; compact tiles are 44 px high, two per row, one per row in a group under 340 px)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A keyboard shortcut shown with the control                | `shortcut`                                                                                              | `string` ("⌘Z", "Ctrl+Z"; null while unknown)                                                                                                                                                                                                                                                                                                    | IconButton and Button (a `Kbd` after the label in a tooltip; the caller handles the key)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| How a control reaches 44 px below 720 px (#1185)          | `phoneTarget`                                                                                           | `"size"` (default) or `"area"`                                                                                                                                                                                                                                                                                                                   | Button (`"size"`: at least 44 px high, the small size too), IconButton (`"size"`: 44 × 44); `"area"` keeps the visible size and grows only the tap area (DataTable's and EditableGrid's row menu buttons)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A column's label over its value in a stacked row          | `phoneLabel`                                                                                            | `boolean` (with `priority: "always"`)                                                                                                                                                                                                                                                                                                            | DataTable column                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| How long text is shown                                    | `wrapDescription`, `clampDescription`                                                                   | `boolean`                                                                                                                                                                                                                                                                                                                                        | DataTableName (wraps instead of cutting), CardLink (two lines)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| The link element a part is                                | `render`                                                                                                | `ReactElement`, without children (`<Link href="…" />`)                                                                                                                                                                                                                                                                                           | CardLink, MediaCard (its title), Stepper's steps (a control drawn on a link is `asChild`, below)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A heading's level                                         | `headingLevel`                                                                                          | `2 \| 3 \| 4` (default 3); BarTitle `1 \| 2 \| 3 \| 4` (default 1: an editor bar's title is the page's heading)                                                                                                                                                                                                                                  | Card, MediaCard, BarTitle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| StatusChips that belong to a thing                        | `badges`                                                                                                | `ReactNode`, not interactive                                                                                                                                                                                                                                                                                                                     | CardLink, MediaCard (on their own line under the title), Checkbox (at the row's end, read with the description), DataTableName (right after the name, on its line)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| A band of controls under the body                         | `footer`                                                                                                | `ReactNode`                                                                                                                                                                                                                                                                                                                                      | Card, MediaCard (one action, for a card without a link), DataTable (its Pagination), InspectorPanel (its last controls, outside the scroll)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The actions of one thing, in a menu                       | `menu` + `menuLabel`; per row `rowMenu` + `rowMenuLabel`                                                | `ReactNode` (DropdownMenuItems) + `string`, the label required with the menu                                                                                                                                                                                                                                                                     | MediaCard; DataTable per row                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| A picture at the top of a card                            | `media`                                                                                                 | `ReactNode` (a SlideThumbnail, a theme preview)                                                                                                                                                                                                                                                                                                  | MediaCard                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A list read from elsewhere (searched, paged)              | `search` + `loading`/`loadingLabel`, `statusLabel`, `more`, `loadError`, `createOption` + `createLabel` | `{ value, onValueChange }`; `boolean` (a new search is read) + `string` (required with `loading`); `string`; `{ label, onLoad, loading? }` (`loading`: a page is read); `{ label, retryLabel?, onRetry? }` (no retry without `onRetry`); `(search) => option \| null` + `(label) => string` (the row as an action, required with `createOption`) | Combobox (the caller searches; options shown as given; each but `loadError` without `search` is a type error)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A chosen value the options do not hold                    | `labelOf`                                                                                               | `(value) => string \| null` (null: it no longer exists)                                                                                                                                                                                                                                                                                          | Combobox (single: the trigger; null reads `unavailableLabel`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A list still loading, and with nothing in it              | `loading` + `loading<Items>`, `empty`                                                                   | `boolean` + `number` (how many placeholders), `ReactNode` (an EmptyState)                                                                                                                                                                                                                                                                        | DataTable (`loadingRows`), CardGrid (`loadingCards`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Colours that are data, not tokens                         | `colors`                                                                                                | object of CSS colour strings, set as CSS variables on the root                                                                                                                                                                                                                                                                                   | SlideThumbnail (a dashboard theme's `background`, `surface`, `border`, `accent`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Lines that stay in sight between a head and its body      | `notes`                                                                                                 | `ReactNode`                                                                                                                                                                                                                                                                                                                                      | InspectorPanel                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| A number's unit, shown in the field                       | `unit`                                                                                                  | `string` ("s", "%"), after the number, said in `aria-valuetext`                                                                                                                                                                                                                                                                                  | NumberField                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| A unit or mark after an input's value                     | `suffix`                                                                                                | `ReactNode`, inside the field, describing the input                                                                                                                                                                                                                                                                                              | Input (NumberField's is `unit`, said in its `aria-valuetext`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| A number's bounds and step                                | `min`, `max`, `step`                                                                                    | `number`; PageUp and PageDown move ten steps                                                                                                                                                                                                                                                                                                     | NumberField, Slider                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| The heading an option is listed under                     | `group` (per option)                                                                                    | `string`; consecutive options with one group sit under its label                                                                                                                                                                                                                                                                                 | Select, Combobox                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A mark before or after a row's label                      | `leading`, `trailing`                                                                                   | `ReactNode`; a Combobox option's `leading` is `aria-hidden` (a ConnectorMark)                                                                                                                                                                                                                                                                    | Combobox (per option, `leading`), PopoverItem (`leading` in the icon's place, `trailing` after the label), ListRow (`leading` a picture or glyph; `trailing` its own controls, outside its press area)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| A list that could not be read (not searched)              | `loadError`                                                                                             | `{ label, retryLabel?, onRetry? }`, as Combobox's                                                                                                                                                                                                                                                                                                | Select (the popup says it in place of the options), Combobox (the status row and the retry; the options it holds stay offered)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| How wide a control is below 720 px                        | `width`                                                                                                 | `"auto"` (default) or `"full"`                                                                                                                                                                                                                                                                                                                   | SegmentedControl (#1303)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Controls that stay in sight above a scrolling body        | `pinned`                                                                                                | `ReactNode`                                                                                                                                                                                                                                                                                                                                      | InspectorPanel (the Title field and the TabsList)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| A value done changing (one undo step)                     | `onValueCommitted`                                                                                      | `(value) => void`, once per drag let go, track press or key                                                                                                                                                                                                                                                                                      | Slider                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| How a value came                                          | `onValueChange(value, how)`                                                                             | `how`: "typed" or "stepped" (the arrows, Home, End, the steppers); "typed" or "picked" (the swatch's picker)                                                                                                                                                                                                                                     | NumberField, ColorField                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A pick done (the picker closed on it)                     | `onPickCommitted`                                                                                       | `() => void`, on the colour input's native `change`                                                                                                                                                                                                                                                                                              | ColorField                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A sort order                                              | `sort` + `onSortChange`, or `defaultSort`                                                               | `{ columnId, direction }`; controlled, the caller orders the rows; uncontrolled, the table orders them by the column's `sortValue`. Never both: with both, `sort` wins and `defaultSort` is ignored                                                                                                                                              | DataTable                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| A controlled value without its handler                    | `value` without `on…Change`                                                                             | the value stays as given: the user's choice is shown nowhere and reported to nobody (a stacked SplitPane's tabs do not switch, a Popover does not open or close, a DataTable's header does not sort). Pass the handler with the value, or use the `default…` form and let the component keep it                                                  | SplitPane (`pane` and `onPaneChange`, `ratio` and `onRatioChange`), Popover (`open` and `onOpenChange`), DataTable (`sort` and `onSortChange`), every row above that pairs a value with its handler                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| A region of a frame folded away                           | `railCollapsed` + `onRailCollapsedChange`, `inspectorCollapsed` + `onInspectorCollapsedChange`          | `boolean` (true: folded to 0), controlled only. Not `open`: a region shows by default and is part of the frame, not a layer over the page; the frame itself asks to unfold it when the focus would be lost in it                                                                                                                                 | StageFrame                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| A docked panel's width                                    | `inspectorWidth` + `onInspectorWidthChange`, `inspectorWidthLimits`                                     | `number` (px; once per key, double click or finished drag), `readonly [min, max]`                                                                                                                                                                                                                                                                | StageFrame                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| How far a sheet is pulled up                              | `sheet` + `onSheetChange`                                                                               | `"peek" \| "half" \| "full"`                                                                                                                                                                                                                                                                                                                     | StageFrame (720 to 1,019 px)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Work under way                                            | `busy`                                                                                                  | `boolean`                                                                                                                                                                                                                                                                                                                                        | StageFrame (the rail, the stage and the inspector inert; the bar stays live), StatusChip (a spinning ring for the dot); a Button's is `loading`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Files a drop zone takes                                   | `accept`, `maxBytes`, `onFiles`                                                                         | `readonly string[]` (MIME types, `image/*`, extensions), `number`, `(files: File[]) => void` (one file)                                                                                                                                                                                                                                          | FileDrop                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| A device around a screen                                  | `kind`, `orientation`, `frame`                                                                          | `"tv" \| "monitor" \| "tablet" \| "phone"`, `"landscape" \| "portrait"`, `"bezel" \| "none"`                                                                                                                                                                                                                                                     | DeviceFrame                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| The element a control is drawn on                         | `asChild`                                                                                               | `boolean`; the single child (a next/link `Link`, an `<a>`) takes the control's look, name and tooltip; disabled, an inert span with `role="link"` takes its place                                                                                                                                                                                | Button (the child keeps its words), IconButton (the child brings none: the icon and `label` are the IconButton's)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| The current one of a set                                  | `current`                                                                                               | `boolean` and `aria-current="true"`, told by a shape as well as a ground, kept in forced colours: PopoverItem a check, ListRow a bar of ink at its start on the subtle ground (the system's selection colour in forced colours)                                                                                                                  | PopoverItem, ListRow                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Choosing a row or a tile (not a form value)               | `onSelect`                                                                                              | `() => void` (a click, Enter or Space); without it a ListRow is static                                                                                                                                                                                                                                                                           | AddTile (optional only as a popover's trigger), ListRow                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| A tile that also takes a pointer drag                     | `draggable`                                                                                             | `boolean` (`touch-none`; the caller's pointer handlers place the thing; not HTML drag and drop)                                                                                                                                                                                                                                                  | AddTile                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

`PageState`'s `title` and `detailLabel` also take phrasing content: the
one page without a catalog provider, the global error page, says
everything in English and then German, each part in an element with its
own `lang`.

## Tokens

Defined in `src/styles/tokens.css` (light, dark, and the system setting),
the only file with raw colour values besides the brand's copies in
`src/brand/` (their own fills, outside lint's token rule by location;
see "Logo"). `src/styles/styles.css` turns them
into Tailwind names. The theme comes from `data-theme` on `<html>`; tokens
apply only under it.

| Kind        | Tokens (CSS variable → Tailwind name)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Surfaces    | `--background`, `--surface`, `--subtle`, `--fill`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Text        | `--ink`, `--ink-muted`, `--ink-faint` (decoration only: 3:1; placeholders use `--ink-muted`), `--on-ink`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Lines       | `--line`, `--line-soft`, `--line-strong`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Selected    | `--selected` (a pressed toggle's fill, inverted: the ink; 16:1 or more against a resting tile `--background`, the hover `--subtle` and `--surface`), `--on-selected` (its text, 4.5:1 or more), `--on-selected-muted` (its muted line, 4.5:1 or more) (`bg-selected`, `text-on-selected`, `text-on-selected-muted`); in forced colours `--system-selected` (`Highlight`), `--system-on-selected` (`HighlightText`) and `--system-outline` (`CanvasText`, a pressed tile's focus ring) (`forced-colors:bg-system-selected`, `forced-colors:text-system-on-selected`, `forced-colors:outline-system-outline`)                                                                                           |
| Accent      | `--accent`, `--on-accent` (equal to ink: the brand has no accent colour, decided on 2026-12-21; signal orange is in the logo only)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Status      | `--ok`, `--ok-tint`, `--warn`, `--warn-tint`, `--warn-ink`, `--bad`, `--bad-tint`, `--ok-on-ink`, `--warn-on-ink`, `--bad-on-ink` (status marks on ink: the notification pill, a pressed tile's dot)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Layers      | `--scrim` (`bg-scrim`), `--shadow-layer`, `--shadow-menu`, `--shadow-pill`, `--shadow-raised` (`shadow-layer`, `shadow-menu`, `shadow-pill`, `shadow-raised`), `--z-layer` (`z-(--z-layer)`: every layer and popup, the later-opened above), `--z-notice` (the phone's notice bar, under them)                                                                                                                                                                                                                                                                                                                                                                                                        |
| Type        | `--font-sans` (`font-sans`; Manrope, the brand's typeface); beside Tailwind's type scale `text-title` (15 px on a 24 px line, -0.005em: a bar's or a panel's title) and `text-2xs` (11 px on a 14 px line: the smallest words of a dense place), in `styles.css`'s theme and known to `cn`; raw `text-[15px]` (Card's title, Heading's level 3, PageHeader's phone title) and `text-[11px]` (Avatar's small size, SlideThumbnail's badge) still spell the same sizes: moving them retakes their gallery sections, left for #1220's pass; the `eyebrow` utility is `text-2xs`'s size; 13 px (`text-[13px]`: the shell's notice line and notice buttons, TextLink's small size) has no token of its own |
| Radius      | `--radius-small` 8 px, `--radius-control` 12 px, `--radius-card` 16 px, `--radius-layer` 22 px, `--radius-frame` 24 px (`rounded-small` … `rounded-frame`; pills are `rounded-full`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Motion      | `--ease` (`ease-standard`), `--dur-fast` 150 ms, `--dur-base` 250 ms, `--dur-slow` 400 ms (`duration-fast` …); `animate-rise-in`, `animate-pop-in`, `animate-bump`, `animate-fade-in` (`duration-slow`: a slide coming in); `animate-shimmer` only with `motion-safe:`; `--dur-flip` 800 ms and `animate-flip-fall`, `animate-flip-land`, the brand's flip (Logo only, `motion-safe:`); `animate-scroll-unsnap`, not motion: a tab list's first-layout snapping ends 150 ms after it is drawn (Tabs only)                                                                                                                                                                                             |
| Brand       | `--brand-signal`, `--brand-signal-deep`, `--brand-graphite`, `--brand-paper` (netrics-so/brand's colours, the same in both themes; no Tailwind names: only `Logo` and `EntryFrame`'s brand pane read them, `brand.test.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Canvas      | `--canvas-grid`, `--canvas-grid-strong` (the Studio canvas's grid lines, resting and while dragging: drawn on the dashboard's colours, so the same in both themes; no Tailwind names, only the editing overlay reads them, as `border-(--canvas-grid)`)                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Breakpoints | `phone` 720 px, `compact` 900 px, `narrow` 1020 px, `wide` 1280 px, `xwide` 1440 px (StageFrame's wide panels) (`phone:` from 720 px up, `max-phone:` below; `src/lib/breakpoints.ts`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |

Every colour token but the brand's and the canvas's is a Tailwind
colour: `bg-surface`, `text-ink-muted`, `border-line`, `bg-ok-tint` and
so on. Utilities of our own:
`focus-visible:focus-ring` (the focus ring of every control,
`--focus-ring-width` wide), `focus-visible:focus-ring-inset` (the same
ring inside a box that must not paint beyond itself),
`field-focus` and `field-invalid` (form control borders), `eyebrow` (small
uppercase group headings), the `dark:` variant, which follows
`data-theme`, the `tile-compact:` variant (a StatTile's parts in a
compact StatTileGroup, below 720 px), and the `review:` variant (with
`not-review:`): a window narrower than 720 px or lower than 540 px,
where an editor that needs room (the Studio) shows its review mode
instead; `EDITING_QUERY` and `REVIEW_HEIGHT` in `src/lib/breakpoints.ts`
are the same window for behaviour (`matchMedia`).

Raw pixel sizes left in the shell, a stated limit: 13 px text (the
Type row above) and the menu edge toggle's `left-[9.5px]` (a line
through the middle of its 18 px circle, between the spacing scale's
quarter steps). The rest of its spacing is on the scale.

Text contrast is at least 4.5:1 in both themes; `tokens.test.ts` checks
the pairs. A token change is a change to every screen: run the visual
checks.

## Logo

`Logo` draws the netrics logo from copies of netrics-so/brand's files
(`src/brand/*.svg`; `BRAND.md` there is the rule): `variant` `symbol`,
`horizontal` (the lockup) or `board` (the name in tiles); `tone` `auto`
(the brand's colours on a light surface, the lockup's on-dark cut under
the dark theme) or `on-brand` (paper on the brand's graphite); `label`
makes it an image with that name, without one it is decorative; `flip`
(board only) flips the last tile once when it mounts as the brand's
motion file does (the top half falls to the split line, the bottom half
lands; the halves are the copy's tile clipped at its split line),
`motion-safe:` only, the still tile under reduced motion. The caller's width utility sets the size; the component keeps the
aspect ratio and the brand's clear space (a quarter of the tile's
height) around the copy, so the width includes it. The minimum sizes
are the caller's to keep: the lockup 110 px wide, the symbol 28 px.
`align="tile"` draws the logo shifted towards the start by the room
before its first tile, so the tile's edge lines up with text beside or
under it (the entry frame's column); the clear space then lies in the
room before the box, which the caller keeps free.

The copies are never edited, redrawn or recoloured here. To update one:
copy the file again from netrics-so/brand, write its checksum and the
brand repository's commit into `src/brand/manifest.json`, run
`pnpm --filter @netrics/ui brand:generate` (it rewrites
`src/brand/generated.ts`, the paths as data), and update the table
"Where the brand is used" in `BRAND.md` there. `brand.test.ts` fails when
a copy differs from the manifest or `generated.ts` from the copies. The
web app's icons (`apps/web/src/app/icon.svg`, `favicon.ico`,
`apple-icon.png`) are in the same manifest.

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
   open states get their own steps in that file. A section added from
   the Build area on is also listed in `WITHOUT_WIDE`: it is snapped at
   phone, tablet and laptop only (`forEachSectionVariant`, 36 images).
4. `pnpm build`, then `pnpm visual:update gallery`, and look at every new
   image before committing it.

`pnpm visual` runs the checks: the gallery and the shell at four sizes, in
both languages and themes, in Chromium, WebKit and Firefox, with axe on
each state. See "Visual checks" in the repository's `CLAUDE.md` for the
container and how baselines are made.

Known limit: the shell's open-menu images (`shell-account-open`,
`shell-bell-open`, `shell-switcher-open`) picture the popover alone, not
the page behind it: the content container is masked in the shell's
images, and a mask paints over a popover that overlaps it. The chrome
around an open menu is the chrome of `shell-full`, pictured on its own;
axe runs on the whole page with the menu open.

## Form parts

- `Field` labels one control (Input, Textarea, Select) and ties its
  `description` or `error` to it (`aria-describedby`, `aria-invalid`).
  `labelHidden` keeps the label as the control's name but hides it (a
  Select in a table row whose column header says what it is); the
  description and error lines stay. `actions` puts controls at the end
  of the label row (a SegmentedControl "Visual | Formula"), wrapping
  under the label when the row is narrow; with `labelHidden` they keep
  the row's end. An error replaces the
  description; with `keepDescription` the description stays (a
  count, a format the error refers to), the error follows it and both
  describe the control. `FieldLabel` is that row on its
  own, for the package's controls that are not one element (ColorField,
  MediaField); Field renders it, so both stay in step. Pages do not
  import it (lint, `WEB_RESTRICTED_IMPORT_PATHS`): a field's label comes
  with its wiring from Field, FieldGroup or MediaField. The parts every
  labelled control shares (the label's look, the description and error
  lines, `field-message.tsx`) are not exported: a page that needs
  another form of field gets it from these props.
  Field's focus and error rings are the tokens `--field-ring-focus`,
  `--field-ring-invalid` and `--field-ring-invalid-focus`.
  `errorLang` marks an error in another language than the page (a
  provider's English words in a German page) with `lang`.
  `warning` is a value that is usable but worth a look ("3.4:1: hard to
  read on a TV"): an `InlineMessage` in the warning tone in the error's
  place and live line, describing the control, without `aria-invalid`;
  an error wins when both are set, and `keepDescription` keeps the
  description beside it too. `ColorField` passes its `warning` the same
  way (the Studio's accent at its warn level, #1443).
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
  the control and receives the native attributes. `defaultOpen` opens it
  at first and leaves it to the user; `open` with `onOpenChange` is
  controlled, as on the layers: the summary (and the browser's find in
  page) asks `onOpenChange` and the caller decides, so a page that sends
  the user back to the setup steps sets `open`. `flush` starts the
  content at the summary's edge instead of under its label: content
  that is a grid of its own (the add-widget palette's tiles), not text. Lists and links inside are styled for it (links as `TextLink`, the `text-link` rule). Its chevron follows its
  own open state only (a named group), also inside another Disclosure.
- `SegmentedControl` is named by its visible `label`; `labelHidden`
  keeps that name but hides the label, for a toggle on one row with the
  title it switches (an editor's "Edit as" beside its section title).
  Its segments are 44 × 44 px touch targets on phones, at least (34 px
  high from the phone breakpoint up); the track keeps to its container's width. A segment whose
  visible label is a short form of its meaning ("3" for a rating) takes
  `name` ("3 stars and up") as its accessible name.
- `Switch` is named by its visible `label`. Where many switches share a
  short label (one per table row), pass `aria-label` with the label in
  it ("Sync" shown, "Sync Orders" as the name); a caller's
  `aria-labelledby` is read after the label.
- `Combobox` is a Select with a search field, for long lists (70
  datasets, 500 columns). Its popup opens with the focus in the search
  (`searchLabel`), which matches an option's label and its
  `description`, a quieter second line that tells equal names apart
  (the source of a dataset); `emptyLabel` shows when nothing matches.
  Like Select it is controlled (`value`, `onValueChange`) or
  uncontrolled (`defaultValue`, `name` for a form), never both, and
  `readOnly`.
  A chosen value missing from the options (a deleted dataset) reads
  `unavailableLabel` on the trigger instead of the placeholder.
  `multiple` keeps it open while options are ticked: the trigger reads
  the caller's `summary`, and "select all shown" / "clear shown"
  buttons (`selectShownLabel`, `clearShownLabel`, 44 px on phones)
  tick or untick every option the search shows but a disabled one,
  which keeps its state; chosen values missing from the options stay
  chosen. `required` works as on Select: the
  form cannot be sent without a value (native validation on Base UI's
  hidden input; with `multiple`, at least one) and the trigger is
  `aria-required`. A form that checks its fields itself sets
  `noValidate` and says what is missing through Field's `error`. The
  options are compared by content, so a list rebuilt on every render
  costs no new search work. Parts: `combobox-trigger`,
  `combobox-content` (as wide as the trigger, at least 20 rem, never
  wider than the window), `combobox-search`, `combobox-item`
  (`combobox-item-label`, `combobox-item-description`). Its options, and
  a Select's, are 44 px touch targets on phones, as menu rows.
  With `search` (`value`, `onValueChange`) the caller searches, for
  a list that lives elsewhere (a shared filter's 5,000 values, which
  the server searches in pages of 100; `useFilterValues` in the web
  app): the options are shown as given, not filtered. A status row
  (`combobox-status`, a polite live region always in the popup) says
  `loadingLabel` while `loading` or `more.loading` and `statusLabel`
  otherwise ("100 of 5,000 values"), so a new search's count and a new
  page are announced. What can be chosen is what was seen or heard:
  `loading` means a new search is read whose answer replaces the list;
  until it is in, the old rows stay in sight (`combobox-stale`,
  `aria-hidden`, inert) but are not options: the listbox is empty,
  Enter takes nothing, and "select all shown" / "clear shown" are
  `aria-disabled`; for assistive technology the status row (saying
  `loadingLabel`) is the signal. When the answer arrives nothing is
  highlighted (Base UI keeps a highlight by position, which would land
  on another value) and the arrows start from the top. A page of
  `more` (`more.loading`) only appends: the rows stay options and the
  highlight stays on its value. `more` (`label`, `onLoad`, `loading`)
  is a last row after the listbox (`combobox-more`, a button: an
  action, not a result); Enter or a press calls `onLoad` and the popup
  stays open; busy, it keeps the focus (`aria-disabled`); the new rows
  are appended, so the list keeps its scroll position; when it goes
  away under the focus, the focus returns to the search. `loadError`
  (`label`, and `retryLabel` with `onRetry`) takes the status row, and
  the last row is its retry; without `onRetry` (a role that may not
  read the values) there is no retry. It also works without `search`
  (a list read once that failed): the status row and the retry, and
  the options it still holds stay offered; either way the trigger shows
  an error mark and is described by the label while closed, as
  Select's. `createOption` turns the typed
  text into an option with the value's own label ("4711"), offered last
  while no option has its value; its row reads `createLabel(label)`
  ("Use “4711”"), so it is heard as an action, and once chosen the
  trigger reads the label itself. It is not one of the options "select
  all shown" ticks. A tick keeps the search and its pages. Without
  `search` none of this applies but `loadError`, and passing any of it is a type error. `labelOf` (with or without `search`)
  names a chosen value the options do not hold (a saved value off the
  loaded page), or returns null when it no longer exists: a single value
  then reads `unavailableLabel` with `data-unavailable`; with `multiple`
  the Combobox does not call it, the caller's `summary` does. A field
  that takes typed values never reads such a value as unavailable: its
  `labelOf` returns the value's own text.
- `Textarea` with `code` is an editor for JSON, a query or other code:
  monospace, never wrapped (`wrap="off"`), no spelling marks; a long
  line scrolls sideways inside the box and many lines scroll in it from
  24 rem on, so typed code never widens the form. Its height is `rows`
  and the resize handle, not its content.
- `SecretInput` and `SecretTextarea` take a secret that is not this
  site's password: an API token or key, a third party's login netrics
  stores, a private key (#1124). The field is text masked by
  `-webkit-text-security: disc`, not `type="password"`, so no password
  manager offers to save an API key as this site's password, generates
  one, or fills the site password into it; `autocomplete="off"` with
  the markers 1Password, LastPass, Bitwarden and Dashlane honour
  (`data-1p-ignore`, `data-lpignore`, `data-bwignore`,
  `data-form-type="other"`) keeps them out, and spelling,
  autocorrection, capitalisation and grammar extensions are off.
  Pasting works; copying, cutting and dragging a masked value out are
  blocked. A toggle at the field's end (beside a SecretTextarea's box,
  at its top) shows and hides the value: `revealLabel` names it ("Show
  API key") in both states, `aria-pressed` says which, 44 × 44 px on
  phones as every IconButton. A shown value may be copied; it is hidden
  again when the focus leaves the field and its toggle, when the field
  is emptied or its form resets. Where a browser has no mask,
  SecretInput is a password field (never clear text) and
  SecretTextarea a plain textarea shown as typed, without a toggle.
  WebKit draws a masked textarea's line breaks as dots too, so a pasted
  private key shows as one line of dots there (Chromium and Firefox
  keep its lines); the value keeps its lines and the toggle shows them.
  A page that checks a PEM key looks for its END line as well as its
  BEGIN line (a paste cut short), as the signed-key form does.
  The masked value is still the field's value for assistive
  technology: a screen reader echoes typed characters as in any text
  field. Write-only: the caller never fills in a stored secret; it says
  that one is stored and offers to replace it, and an empty field
  leaves the stored one as it is. Everything else is the Input's or
  Textarea's (`code` for a PEM key).
- `PasswordInput` is a person's own password for this site (sign in,
  create account, a new password; the setup token with
  `autoComplete="off"`): a real `<input type="password">`, so password
  managers fill it and offer to save what was typed, the opposite of
  `SecretInput`. `autoComplete` is required by type
  (`current-password`, `new-password` or `off`). A toggle at the
  field's end, after the input in the tab order and `type="button"`,
  shows the text: `revealLabel` names it ("Show password") in both
  states, `aria-pressed` says which. Shown, the focus is always in the
  field: a pointer press keeps it in the input, and a press while the
  focus is elsewhere (a password manager filled the field) moves it into
  the input, caret at the end. The text is hidden again as soon as the
  focus leaves the field (input and toggle) and when its form is
  submitted or reset, so a shown password is never left on the screen
  and the browser sees a password field when it is sent. It shares its
  toggle with `SecretInput` (`reveal-toggle.tsx`, internal). Spelling, autocorrection and capitalisation are off in both
  states (a shown password never goes to a spelling service), and the
  value is never copied into another attribute. A new password is typed
  once, with "At least 8 characters." as its Field's description.
- `Field`'s `actionsAfterControl` keeps `actions` at the label row's
  end to the eye but puts them after the control in the DOM and the tab
  order: a link that belongs to the field ("Forgot password?" beside
  "Password") and must not be the stop between one field and the next.
  The field becomes a grid (label and action in the first row, the
  action on the label's first line when a long label wraps, the
  control across the second, the description and error under it).
- `TextLink` is the quiet inline link: ink, underlined, a little
  heavier than the text, the focus ring on keyboard focus (the
  `text-link` rule in `styles.css`; a `Disclosure`'s links have the same
  look). `size` `default` takes the text's size around it ("No account
  yet? Create one"); `small` is 13 px on a 20 px line, for a Field's
  label row ("Forgot password?") and a footer. `asChild` gives the look
  to a next/link `Link`. Pages pass it no colour or type classes.
- `Button size="form"` is a one-form page's primary button (the entry
  pages): the form's whole width, 40 px from 720 px and 48 px below it.
- `Heading` names a form or a wizard step under the page's title
  (`level` 2, the default) or a part of it (`level` 3); `tabIndex={-1}`
  makes it the focus target a wizard moves to on a step change, without
  a ring. Section's small uppercase heading stays for groups of a page.
- `IssueList` is "Before you continue" under a form: a named group
  (`title`) with one line per open item (`items`: `id`, `label`,
  `target`). An item with a `target` (a control's id) is a link: a click
  or Enter calls `onReveal(target)`, where the caller opens what hides
  the field (a collapsed part), then moves the focus to it (to a group
  that cannot take the focus itself, such as a RadioGroup's `id`, its
  first control in the tab order: the chosen radio, else the first): at once, or
  as soon as it shows when it shows only later (a render or a
  transition), for at most `REVEAL_FRAMES` frames. It never changes the URL or the
  history, also when the field cannot take the focus; a click with a
  modifier key is the browser's. 44 px high on phones. With no items it
  renders nothing, so it goes as the last item is fixed. Put each item's
  issue at its field too (Field's `error`): the list is the overview.
  An item may carry an `action` (`label`, `onClick`, and `name` when
  several items carry the same action: its accessible name, which
  contains `label`): a small secondary button under its words, for an
  issue that has no field on the screen but can be settled there (the
  Studio's "Discard this text" in review mode); such an item is no link,
  and its type takes a `target` or an `action`, never both.
  The gallery's "form-steps" section shows a field in a closed part.
- `ColorField` is a colour as a swatch and its hex code: the native
  colour picker in a 44 × 44 px swatch (`pickerLabel` names it) joined to
  a hex text field, with one label (a group named by it), one
  description or error describing both, and one `value` (`#rrggbb`, lower
  case). The text field is the way that always works; the picker is a
  second one and is left out when `readOnly`. `onValueChange` hears only
  a whole valid colour taken: six digits as they are typed, the short
  form (`#abc`, `abc`) when it is pasted, the field is left or Enter is
  pressed, and the picker. Anything else (`#12`, `rgb(1, 2, 3)`, empty)
  keeps the swatch on the last valid colour and marks the text field
  invalid, with `invalidLabel` as its message unless `error` (a contrast
  too low) is set. `onTextChange(text, value | null)` hears every change
  of the text with the colour it names, null while it names none (empty
  is none). A new, different `value` from the page (Reload, a save the
  server tidied) replaces the text, also one the page keeps: the two
  never disagree. A late echo of the colour the field reported last (a
  page that takes it after a transition or a debounce) is not a new
  colour: it never overwrites what was typed since. Setting the same `value` again is no change React
  passes on, so a page that resets or discards keeps the text (`text`
  with `onTextChange`) and puts the stored colour back in both. Every
  page with an editable colour does this:

  ```tsx
  <ColorField value={values[t]} text={drafts[t]} onTextChange={(text) => setDrafts((d) => ({ ...d, [t]: text }))} onValueChange={(v) => setValues((x) => ({ ...x, [t]: v }))} … />
  const saveBlockedReason = THEME_COLOR_TOKENS.some((t) => parseHex(drafts[t]) === null) ? m.colourInvalid : null; // Save disabled while invalid
  const dirty = THEME_COLOR_TOKENS.some((t) => values[t] !== stored[t] || parseHex(drafts[t]) !== stored[t]); // unfinished edits count
  const reset = (colours) => { setValues(colours); setDrafts(colours); }; // Reset to base: reset(base); Discard: reset(stored)
  ```

  In a native form the text field is invalid while its text names no
  colour (`setCustomValidity` with the field's message), so the form is
  refused; `name` submits the colour the text names and nothing while
  disabled. The swatch's edge is `--ink-faint`, 3:1 on the surfaces in
  both themes; disabled, the colour stays as it is (it is data).
  `parseHex` (`lib/hex-color.ts`) reads a typed or pasted colour.

- `Input` with `variant="code"` is a code to copy from a screen (a
  pairing code): monospace, wide tracking, upper case shown and typed
  (the caret stays), `autoCapitalize="characters"`,
  `autoComplete="one-time-code"`, no spelling marks, left to right in a
  right-to-left page; each can be overridden. One field, so a pasted
  code lands whole and a screen reader hears one labelled field; the
  caller still reads the value with its own normalising (spaces, dashes,
  `completePairingCode`). Put it in a Field like any Input.
- `Input` with `suffix` shows a unit after the value, inside the field
  ("Target 1,000 EUR"), in the muted ink: one box holds the input and
  the unit (its hover, focus, invalid, read-only and disabled looks
  read from the input), and the unit describes the input after its
  Field's lines, so the value is heard with it. A page never writes the
  unit into the label ("Target in EUR") or beside the field. A
  NumberField has its own `unit`, said in its `aria-valuetext`.
- Checkbox rows: a list of things to tick, each with a second line (the
  sources of an install, the screens to show a dashboard on), is a
  `FieldGroup` whose rows are `Checkbox`es with `description`. The row
  is the label (at least 44 px): the box, the label's text and the
  description are the target; an error line is read with the box but a
  click on it does not tick it. Status chips go in `badges`, at the
  row's end (a screen's "Online"): read after the description, never
  focusable, a tap on them ticks the row; never controls. A limit
  ("Choose at most 5") is the group's `error`. A row that cannot be
  ticked is `disabled` with `disabledReason`: the reason is its last
  line, after a lock; the box dims and the label turns muted (the text
  stays at 4.5:1); it stays in the tab order (`aria-disabled`), keeps
  its state and submits nothing. Pages do not build a row of their own.
- A box that must be ticked to go on (the terms on a form that creates
  an account) is a `Checkbox` with `required` and, after a refused
  submit, `error` ("Tick the box to create your account."): the error is
  the row's last line in Field's error look and describes the box
  (`aria-invalid`). Its `label` may hold `TextLink`s (the terms' names,
  opening in a new tab): a click on a link follows it and does not tick
  the box, nor does a click on the error line (no consent by accident).
  Never ticked in advance. Error lines (Field's and the box's) are not
  hyphenated: they break between words.
- `Actions` is the row of buttons under a form or part of one: it wraps
  and `align="end"` puts the buttons at the end (below 720 px they are
  44 px high, as every Button is there). `besideFields` is for buttons in one row with
  Fields (a list entry's Remove after its inputs): from 720 px they
  start as low as the tallest label row of the Fields beside them (a
  label that wraps included, measured as the row resizes), so they line
  up with the Fields' controls.

## Inline message

`InlineMessage` is one line under a field or in a panel: a note
(`tone="muted"`), a warning (`warn`) or an error (`bad`), in one look:
12 px on a 16 px line, the icon 14 px on the first line. `bad` is the
field error's look (weight 540, the bad colour, the error icon): Field,
FieldGroup, Checkbox and FileDrop draw their errors with it, so an
error beside a field and the field's own look the same. `warn` is the
same in `--warn-ink`; `muted` is the field description's look (normal
weight, muted ink, hyphenated as prose; `warn` and `bad` break between
words).

- `icon`: the tone's icon before the text, so the tone does not rely
  on colour. `warn` and `bad` always keep theirs (warning, error):
  without it a 12 px warning reads as body text, so `icon={false}` is a
  type error on them. `muted` shows its info icon only with `icon`.
- `live`: `"status"` (`role="status"`: "Uploading…", a result) or
  `"alert"` (`role="alert"`: a failure the person did not ask about);
  absent, no role (a line there from the start, or one a control's
  `aria-describedby` reads). A status line is on the page before its
  text changes: render it always and change its children. Empty (null,
  false, `""`), it keeps its root and role and shows nothing, out of the
  layout, so the region exists when the text arrives (a polite region
  mounted together with its text is not reliably announced by NVDA and
  JAWS). Only `alert` may be mounted with its message:

  ```tsx
  <InlineMessage tone="muted" live="status">
    {uploading ? t("uploading") : null}
  </InlineMessage>;
  {
    failed ? (
      <InlineMessage tone="bad" live="alert">
        {t("failed")}
      </InlineMessage>
    ) : null;
  }
  ```

- `action` (`{ label, onAction }`): a small text button after the text
  ("Try again", "Load more"), in the text link's look, in the line's
  reading order, with a 44 px tap area below 720 px. It goes to the
  next line whole when it does not fit after the text, and wraps its own
  words (from its start) only in a column narrower than its label (the
  Studio's 88 px rail); a word alone wider than the column breaks inside
  itself, in every tone, so the action never runs past the column. In an announced
  line its label is read after the message ("… could not be loaded.
  Try again, button"). It has no busy state: while the retry runs, the
  caller takes the line away or ignores a second press.
- `lang`: the text's language when it is not the page's (a provider's
  words), on the text only.
- The root is a `<span>` laid out as a block, so the line may stand in a
  paragraph or a label too; children are phrasing content (text, a
  `Verbatim`). Native attributes reach the root.

A page never builds such a line by hand (`text-[13px] text-bad`, a
`role="alert"` paragraph): it is an `InlineMessage`.

## Media field

`MediaField` is a file or picture chosen for a setting (the Studio's
image settings): Field's label, a summary row (`preview`, a 48 px square
the picture fills, contained, or an `Icon` on its fill; `summary`, the
chosen thing's name first, a `Truncate` in 14 px ink, then quieter
lines in 13 px muted tabular figures, its size; an `InlineMessage`
there keeps its tone; nothing chosen is a muted `InlineMessage` alone,
"No logo chosen", which never takes the name's look), its `actions`
under it ("Change", "Remove";
they wrap), and Field's `description` or `error` line. It is not one
control, so it is a group named by its label: entering it, a screen
reader says the field's name, and the actions need no name of their
own. The description or error describes the group; an error marks it
invalid (as FieldGroup does) and takes the description's place. Native
attributes reach the group.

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
  link. `disabled` makes it a dimmed link that cannot be followed
  (`role="link"`, `aria-disabled`, no href); as on Button, with
  `disabledReason` it stays in the tab order and shows the reason inside
  the card (it has the room a button lacks, so no tooltip) and is
  described by it, and without a reason it leaves the tab order.
  `badges` (StatusChips) sit on a line of their own under the title, the
  same place on every card of a grid however the title wraps.
  `clampDescription` cuts the description to two lines in a grid of cards whose descriptions
  differ in length. It is cut by CSS only: the whole text stays in the
  link's name for assistive technology and shows as its title on hover,
  but a sighted keyboard or touch user cannot read past the cut, so the
  page the card leads to shows the whole text.
- `CardOptionGroup` with `CardOption`s is a radiogroup of cards for a
  choice that needs a title and a line per option (`columns` 1 to 3,
  one on phones). The arrow keys move and choose, skipping disabled
  options. Value, `description`, `error`, `errorLang`, `disabled`,
  `readOnly` and `name` work as on RadioGroup; an error rings the open
  circles in the danger colour. Native attributes on a `CardOption` reach its radio; a
  caller's `aria-describedby` and `aria-labelledby` are joined with the
  option's own. A caller's `aria-label` names the option in place of its
  title, for a name that says more than the title shows (a format "TV"
  with "16:9" under it is named "TV, 16:9").
- `MediaCard` is a card with a picture (`media`: a `SlideThumbnail`,
  a theme preview) above its `title`, for a grid of things that each
  have a page (dashboards, themes, templates). It is an `<article>`
  named by its title (`headingLevel` 2, 3 or 4, default 3), ready for a
  CardGrid's `<li>`; native attributes reach the article. As a
  DataTable row: the title is the card's one link (`render`, the link
  element without children), stretched over the whole card, so a click
  anywhere follows it, with the focus ring around the card; the actions
  live only in its `menu` (DropdownMenuItems, named by `menuLabel`,
  "Actions for {name}"), a separate tab stop above the link, quiet until
  the card is pointed at or focused where a pointer hovers, always shown
  on touch screens, mounted on first use. `badges` (StatusChips) and
  `description` sit under the link: text only, nothing interactive (a
  development error says so). The title starts at the card's start edge
  as the lines under it, also when its `render` is a button (which
  centres its text by default). It wraps to two lines at most, at
  words and hyphenated in the page's language (a word wider than the
  line breaks inside it); the rest is cut, stays whole in the link's
  name for assistive technology, and shows as the link's title on hover
  (a native title does not show on keyboard focus). A touch screen reads the whole name on the page
  the card leads to, as with `CardLink`'s clamped description. Cards of
  a row are as high as the row (CardGrid). Without `render` the title is
  plain text and `footer` holds the card's one action ("Customize"); the
  footer's buttons (Buttons are 44 px on phones themselves) and bare
  links are 44 px high on phones. The menu button keeps its 40 px box
  with a 44 px tap area, as a table row's. `disabled` with
  `disabledReason` works as on CardLink: no link, the title a dimmed
  `role="link"` (only with `render`) that stays in the tab order with a
  reason and leaves it without one; the reason shows inside the card and
  describes it; a reason without `disabled` is ignored. `menu` and
  `menuLabel` go together (the type refuses one without the other).
  A choice among cards made and done in one press (a library in a
  layer: Choose image) passes a `<button type="button" aria-pressed>` as
  `render`, its footer holding the card's one action (Delete); `selected`
  rings the current one in the accent (`data-selected`).
- `CardGrid` is the grid of a card grid page: a `<ul>` named by `label`
  whose top-level children (MediaCards, CardLinks) each go in an `<li>`
  (a Fragment is one child: pass an array, not `<>{cards}</>`), the cards
  of a row stretched to its height. Its columns come from
  `minColumnWidth` alone (`small` 14 rem, the default and what every
  page uses: two columns on a tablet; `medium` 18 rem, `large` 22 rem;
  `xsmall` 9 rem for tiles in a layer, such as Choose image's library):
  as many equal columns as fit the container, one on a phone; a page sets
  no breakpoint and no column count for it. `loading`
  shows `loadingCards` skeleton cards (6) in the same grid with
  `aria-busy`; with no cards it shows `empty` (an EmptyState) in place of
  the list. Native attributes reach the list, or the empty box. The
  connector grid of "Add source" keeps its own grid (it steps by the
  window's breakpoints).
- `SlideThumbnail` draws a dashboard slide as a schematic: the theme's
  background with each widget as a stub (`stubs`: `left`, `top`,
  `width`, `height` in percent of the slide's widget area, `kind` plain,
  chart, bars or text, `quiet` for text and images) in a 16:9 box. The
  widget area is the slide less a built-in 5 % margin on each side, so
  a caller maps the dashboard's grid to 0–100 % and adds no padding of
  its own; another
  `aspectRatio` (width over height) is letterboxed in it with a dashed
  edge. A dashboard's colours are data, not tokens: `colors`
  (`background`, `surface`, `border`, `accent`, which falls back to the
  border) are set as CSS variables on its root and nothing else carries
  a colour. `badge` ("3 slides") sits at the top end, `overlayLabel`
  ("Offline") on a scrim over it; `size="small"` is a Flyout's 40 px
  icon slot (no marks, badge or label). `markEmpty` draws a slide
  without stubs as an empty slide, its widget area one quiet panel
  with a dashed edge in the border colour, so a card's picture does not read as a dark
  block (#1220); without it (the Studio's rail) the background alone.
  Decorative (`aria-hidden`): the
  caller names the thing and says in words what badge and overlay show.
  It shares no code or CSS with TV mode, kiosks or the Studio canvas.
- `KeyValueList` is a `<dl>` of facts (`items` with `term`, `value`,
  `description`), term beside value from the phone breakpoint up,
  `columns={2}` from 900 px. Values wrap anywhere instead of widening
  the page.
- `CodeBlock` shows read-only code or JSON: never wrapped, it scrolls
  inside itself (a focusable region named by `label`); `maxHeight`
  small, large (default) or none. Its copy button is described by the
  label and says `copiedLabel` for two seconds only when the clipboard
  took the text; otherwise it selects the code for the system's copy
  shortcut and announces `copyFailedLabel`. On phones the button is
  44 px high, in the head row beside the label, never over the code.

- `ProgressBar` is a value as a share of a whole (a goal's progress):
  a rounded track with a fill and the value in words (`valueText`). One
  layout for a column, so every track has the same length and place
  whatever its text (Goals' Progress compares them): a size container
  inside the bar decides it. The bar itself is 12 rem wide where its
  place sizes to its content (a DataTable's default "content" column
  takes it as it is, 14 rem with the cell's padding; a "fill" column
  needs `minWidth: 14`) and down to 1 rem where there is no room, so a
  column never collapses to its header's width. From 10 rem the track is followed by a slot of one
  width (7 tabular figures and a tick's room): a text of up to 7
  characters ("83 %", "1,000 %") sits in it, right-aligned; a longer one
  ("Keine Daten") goes under the track, ending with the slot; without a
  text the slot stays empty. Narrower than 10 rem (a phone's table cell)
  the track takes the width and every text is on its own line under it,
  at the start. `role="progressbar"` from 0 to 100: `aria-valuenow` is
  the whole percent, rounded down so 99.9 % is not announced as 100,
  clamped, and `aria-valuetext` the value text. Below 0 draws empty and
  above 1 full (the text says 140 %); `null` is unknown, a dashed track
  without a fill, so "no data" never reads as 0 %. `tone="ok"` (reached;
  the caller sets it, a value of 1 alone does not) fills in `--ok` and
  puts a tick before the text, so it is not told by colour alone.
  `size="small"` in a table cell. The fill moves on the motion tokens:
  with reduced motion it does not animate.
- `RatioGlyph` draws a screen format as its shape: a rounded outline of
  `aspectRatio` (width over height: 16:9, 9:16, 21:9, 4:3, 3:4) in the
  current text colour, at Icon's size 20, for a `CardOption`'s `icon`
  or a table cell; `scroll` draws the scroll view (a tall page with a
  downward arrow). Decorative (`aria-hidden`) unless it has a `label`:
  beside a title that says the format, leave the label out.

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
  two tabs (`stackedLabels`: the tab list's `label`, `startLabel`,
  `endLabel`), 44 px high wherever they show (a tablet's width too, not
  only a phone's). Both panes stay mounted in both forms, so the hidden one
  keeps its input and scroll position. `pane` and `onPaneChange` go
  together: they control which stacked pane shows ("start" by default),
  so an editor can bring its form forward to show a problem there; side
  by side both show.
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

## Stage frame

- `StageFrame` is the frame of an editor that works on a picture (the
  Studio): `bar` on top (the caller's toolbar, at least 56 px, on
  `bg-surface` with a `border-line` edge the frame draws: the caller
  adds no edge of its own), one optional `banner` under it, and three
  regions below, each a named landmark: `rail` (a `<nav>`, `railLabel`),
  `stage` (a `<section>`, `stageLabel`) and `inspector` (an `<aside>`,
  `inspectorLabel`). The shell owns the page's `<main>`. It fills its
  container (a definite width and height, as `SplitPane`; in the app the
  last child of a `Page fill`); each region scrolls on its own, the bar
  and the banner do not, and nothing scrolls sideways. Native attributes
  reach its root.
- By the window's width: from 1,440 px (`xwide`) the rail is 208 px and
  the inspector docked at `inspectorWidth` (within
  `inspectorWidthLimits`, the Studio's `[304, 480]`), resized by a
  divider; from 1,020 px the rail is compact (88 px) and the inspector
  docked at its minimum width, without a divider; from 720 px the rail is
  compact and the inspector a bottom sheet over the stage's lower part;
  below 720 px one column (the Studio shows review mode there). The
  stage is the picture's ground, on `bg-subtle` (the rail and the
  inspector on `bg-surface`); its padding is 24 px from 1,440 px, 16 px
  below. From 1,440 px the
  stage's content keeps 360 px: in a frame too narrow for that the
  inspector shrinks to its minimum first, then the rail goes compact
  (that squeeze is measured, so it follows hydration; at the Studio's
  widths it never happens).
- Visible differences per layout are drawn with CSS, never from the
  hook, so the first paint is right before hydration:

  | What differs                                         | Drawn by                                                                                                      |
  | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
  | A rail row's compact form (88 px) or full form       | the rail's container `stage-rail`: `@max-[159px]/stage-rail:` (88 px) and `@min-[160px]/stage-rail:` (208 px) |
  | The docked palette in the rail, or a button instead  | the same container (it is 208 px wide only from 1,440 px and when the frame does not squeeze)                 |
  | The bar's collapse toggles (from 1,020 px only)      | the breakpoints: `max-narrow:hidden`                                                                          |
  | The bar's other parts by its own width               | the bar's container `stage-bar`: `@min-[…]/stage-bar:`                                                        |
  | The inspector's content by its width (304 to 480 px) | the inspector's container `stage-inspector`: `@min-[…]/stage-inspector:`                                      |
  | Sheet-only parts (720 to 1,019 px)                   | the breakpoints: `phone:max-narrow:`; the sheet's handle and title are the frame's own                        |

- `useStageFrameLayout()` (inside the frame) says `layout`, one of
  `"wide"`, `"narrow"`, `"sheet"` and `"stack"`, and `compactRail`; the
  rail carries `data-compact` too. Both are for behaviour only (where
  the focus goes, which popover opens, review mode) and are right only
  after hydration: the server renders `"wide"` without `data-compact`.
- Everything is controlled; the caller renders the toggles in its bar:
  `railCollapsed` and `inspectorCollapsed` (collapsed to 0 from 1,020 px;
  the tablet keeps its rail, its sheet has no collapsed state) with their
  `on…Change`; `inspectorWidth` and `onInspectorWidthChange` (the app
  keeps it per browser, as the Data editors' split); `sheet` (one of
  `"peek"`, `"half"` and `"full"`) and `onSheetChange`. The frame itself
  calls `onRailCollapsedChange(false)` or
  `onInspectorCollapsedChange(false)` when the window crosses a
  breakpoint and the focus sits in that collapsed region (the tablet
  showed it), so it opens again with the focus and a half-typed field
  where they were; a focused divider below 1,440 px hands the focus to
  the inspector.
- The divider is `SplitPane`'s (`PaneDivider`, internal), laid over the
  inspector's start edge: it takes no width (the stage keeps 1,244 px
  inside its padding at 1,920 px, 764 px at 1,440 px, beside the shell's
  minimized menu), its grip shows on hover, focus and drag. A
  `role="separator"` named by `labels.divider`, its value the
  inspector's width in px; the arrow keys move it by 16 px (it follows
  the arrow: ArrowLeft widens), Home and End go to the limits, a double
  click to 352 px. `onInspectorWidthChange` fires once per key, double
  click or finished drag, never per pointer move. On a touch screen its
  hit area reaches 16 px into the inspector, so the inspector's content
  keeps at least 16 px at its start (`InspectorPanel`'s 20 px do).
- The sheet is part of the frame, not a layer: not modal, nothing behind
  it inert. `peek` is 72 px (the handle, `sheetTitle` and an expand
  button) plus the bottom safe area, `half` half the frame's height (the
  stage ends at its top edge, so a picture that fits its stage stays
  whole above it), `full` the frame's height less 112 px, at most the
  space under the stage's 56 px head (the bar and the stage's head stay
  in sight; the stage is `inert` behind it). The handle
  (`labels.sheetHandle`, 24 px high) cycles peek, half, full, half on
  Enter, Space or a click, and follows a vertical drag past 4 px,
  settling on the nearest detent. Escape inside the sheet moves it to
  peek and the focus to the handle; a peeking sheet's content is inert.
  Its height moves with `duration-base ease-standard`, not at all with
  reduced motion; its shadow falls only above it.
- The inspector keeps its place in the React tree at every width: docked
  and sheet differ by classes and attributes only, so a window that
  crosses a breakpoint mid-edit keeps a half-typed field. Layout is CSS
  (the breakpoints, container queries and units), so the first paint is
  right at every width; `inert`, the hook and the divider's room follow
  after hydration.
- `busy` (a save in flight) makes the rail, the stage and the inspector
  `inert`; the bar and the banner stay live.
- The gallery's page is `/gallery/stage-frame` (`?container=900` puts
  it in a 900 px box, `?sheet=` picks the sheet's first detent).

## Editor parts

Parts of the Studio that are not its frame (stage 5). The gallery's
section `editor-parts` shows each state.

- `FileDrop` takes files by drop and by the file chooser: `label` (its
  name and first line), `description` (what it takes, a `ReactNode`),
  `buttonLabel` (the words on its button), `accept` (MIME types,
  `image/*` or extensions, as the chooser's `accept`), `maxBytes`,
  `onFiles(files)`, `error`, `disabled`, and `labels.wrongType` and
  `labels.tooLarge`. A click anywhere on the zone opens the chooser, and
  so does its one native button (Enter and Space), named by `label` and
  `buttonLabel` together (the name holds the words the button shows,
  WCAG 2.5.3) and described by `description` and the error; native
  attributes reach that button (the caller's `aria-describedby` first).
  A file of another type or larger than `maxBytes` is refused: `onFiles` is not called and the refusal
  shows as the error (with the error icon, in a polite live region)
  until a file is taken. It takes one file: the chooser offers one,
  and of several dropped only the first counts (`onFiles` gets a list
  of one). The caller's own `error` (an upload that failed) wins. While
  files are dragged over it the zone turns solid ink (`data-dragging` on
  the zone); disabled it takes nothing, by drop or by key. While it is on the
  page, files dropped beside it are caught, so the browser does not
  open them in place of the page (and the work on it); other drags
  (text, a link) and drops on another file input are left alone, and
  the catch ends when the last FileDrop on the page unmounts.
- `DeviceFrame` is the frame of a device around a screen the caller
  renders: `kind` (`tv`, `monitor`, `tablet`, `phone`), `orientation`
  (`landscape`, `portrait`), `frame` (`"bezel"`, the default, or
  `"none"`: the screen alone, as a phone's own preview shows it) and
  `label` (a line under it that names the device, a `<figure>`'s
  caption, cut to the device's width). Only the bezel, a stand under a
  TV and a monitor, and the label, in tokens (a `fill` body with a
  `line-strong` edge, the stand in `line-strong`), so it follows the
  theme; the screen inside keeps the dashboard's colours. `children` is
  passed through untouched: no class, style, attribute or wrapper is
  added to it, it sits directly in the bezel, and it sets its own size
  and corner. In the Studio it is the app's `.device-screen`, whose
  rules are the wall's, not the package's.
- Its proportions follow the screen: the bezel per side, the corner and
  the stand are shares of the screen's short side (`DEVICE_BEZELS`, the
  Studio's previews' shares; `DEVICE_STAND_HEIGHT`, what the stand adds
  under it), measured from the screen's layout box before the first
  paint and on every resize; the label takes `DEVICE_LABEL_HEIGHT`
  (28 px: its gap and one line) under the stand. So a preview that fits
  the screen plus those shares and the label into its box fits the
  frame, and a TV on a card and on the stage is the same device. The server's HTML has no bezel yet: it
  is drawn once the page is hydrated.

### The Studio's chrome (#1469)

Parts the Studio first drew beside the package; its bar, rail and
review mode take them from here. The gallery's `editor-parts` section
shows each as the Studio draws it.

- `BarTitle` is the title of a bar or a panel's head (the Studio's bar,
  review mode's bar, `InspectorPanel`'s head): `text-title`, semibold,
  ink, one line cut with an ellipsis (a `Truncate`). `headingLevel`
  (default 1: an editor bar's title is the page's heading; 2 in a
  panel), `ref` and `tabIndex={-1}` for a focus target (no ring: the
  focus is put there, not tabbed to), `description` a muted line under
  it (a count, a total; the rail's head). Native attributes reach the
  heading; `className` is the caller's share of the bar (`min-w-0
flex-1`), on the heading or, with a description, on their column.
- `AddTile` adds one kind of thing (the widget palette's tiles, the
  compact rail's Add widget button): an icon over its words
  (`label`, two lines at most; an `aria-label` may say more, "Add
  Number", and keeps the words), a quiet bordered tile, the fill on
  hover. `disabledReason` blocks it and says why: it stays focusable,
  a click, Enter, Space or a pointer down (a drag) does nothing, and the
  reason is its tooltip and description. There is no `disabled` without
  a reason. `onSelect` adds; `draggable` also takes a pointer drag
  (`touch-none`, the caller's pointer handlers); `size="small"` grows
  with its words in the smallest type (`text-2xs`), for an 88 px rail.
  As a `PopoverTrigger`'s `render` it takes the trigger's props and
  needs no `onSelect`.
- `ListRow` is a row of a plain list (review mode's slides): `leading`
  (a picture in a box of its width, a glyph), `children` (the name: a
  `Truncate` for long text), `description` (muted, wrapping: a duration,
  StatusChips) and `trailing` (its own controls, after the row and
  outside its press area). With `onSelect` the row is a button with the
  fill on hover and the focus ring; `current` gives the one chosen row
  the subtle ground and a bar of ink at its start (the ground alone is
  about 1.04:1 on the surface; the bar, about 16:1, is the marker, in
  the system's selection colour under forced colours) and
  `aria-current="true"`. Without `onSelect` it
  is static. Its name is its words (the name, then the description);
  an `aria-label` must keep them in their order (WCAG 2.5.3: axe's
  `label-content-name-mismatch` fails "Slide 1 of 3: Welcome" for
  "1 Welcome 10 s"). Native attributes (that label, an `id` to link to)
  reach the button.
- `IconButton`'s `asChild` draws it on its single child, a link (Back in
  the bar): `<IconButton asChild icon="chevron-left" label="Back"><Link
href={back} /></IconButton>`. The child brings no content; the icon,
  the name (`aria-label`), the look and the tooltip are the
  IconButton's, the child's own classes are kept (layout only).
  Disabled, the link is not rendered: an inert span with `role="link"`
  takes its place, focusable while a `disabledReason` explains it.
- `IconButton`'s `description` ("3 slides, 1 minute in total") is the
  tooltip's second line under the label while it is enabled and its
  accessible description; a `disabledReason` takes that line while it
  is disabled.

### For the Studio's bar

- `IconButton`'s and `Button`'s `shortcut` ("⌘Z", "Ctrl+Z"; null before
  hydration) is shown after the label in a tooltip as a `Kbd` (a
  `Button`'s only while enabled); the caller handles the key.
- A ghost `Button` with `tone="danger"` is a destructive action beside a
  quiet one ("Delete widget" beside "Done"): the danger colour with a
  danger-tinted hover, as a menu's danger row; `data-tone`.
- `Button`'s `description` ("Arrange 9:16 by hand")
  says what it does in a few words: a tooltip on hover and keyboard
  focus while it is enabled (with the `Kbd` of its `shortcut`, if any),
  and its accessible description, so the words are never in the tooltip
  only. Not with `asChild` (an error in development).
- A `Button` or `IconButton` that becomes disabled with a reason, or
  enabled again, stays the same element: the focus stays on it (Save
  while saving, Undo while a save runs).
- `StatusChip`'s `busy` puts a spinning ring in place of the dot (work
  under way: "Saving…", "Checking…"); the words say what is busy.
- `PopoverContent`'s `anchor` (a ref) places a popover that no trigger of
  its own opened, such as one a menu item opens beside the menu's
  trigger; the caller gives the focus back there when it closes.
- `isAnyLayerOpen()` (`#lib/layer-stack`) says whether a Flyout, Modal,
  menu, Popover or Select is open: a page's document shortcuts rest
  while one is, so no key acts behind it.

### For the Studio's rail

- `DropdownMenuContent`'s `anchor` (a ref) places a menu that something
  else than its trigger opened, such as a row's context menu key
  (Shift+F10) while the row's trigger is hidden (the compact rail). The
  caller controls `open`; the menu takes the focus as when its trigger
  opens it, and gives it back to the control that had it when the
  trigger cannot take it. Gallery: its own section at the end of the gallery, `anchored-menu`.

### For the Studio's Play

- `PortalContainer` (`#lib/portal-container`, `value`: an element or
  null) tells every `Tooltip` under it, and a disabled control's reason
  (its tooltip and live region), to draw inside that element instead of
  on the body. A full-screen layer renders only its own subtree, so Play
  sets it to an element of its own; no prop is threaded through the
  controls.

## Wizard

- `WizardFrame` is a wizard's page: `back` (a back or cancel link),
  the one `<h1>` (`title`, `description`), `stepper`, the step as
  `children`, and a footer with the step's actions (`footer`, at the
  end: Back, Continue; `footerStart`: Save draft; with neither, as for
  a step whose actions are its own, there is no footer bar). It goes straight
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
  on the page's body; not on the first render. Inside a page that
  has its own header (a saved custom API's Builder tab under its
  `PageHeader` and tabs) leave out `title`, `back` and `description`
  together (the props allow all three or none; a titled frame always
  has its way out): the frame then has no heading of its own, only the
  Stepper, the step and the footer. `stepperWidth="full"` lets the
  Stepper span the frame for six or more steps whose names would be cut
  in the 720 px column; the step keeps its column. The gallery's
  "Wizard inside a page" section shows both.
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
- A wizard that makes something (an install) shows its done step for
  what it made from then on, on every `?step=`, so it never offers to
  make it again; and the app marks that flow finished
  (`useFinishedPageStates(done)`, `apps/web/src/lib/leave-guard/finished.ts`):
  one Back from done leaves the wizard, past every step it pushed, to
  where the person came from, instead of showing done once per step.
- One exception: a wizard whose step is state on the server, not the
  person's progress through a form (a template update: Review, Publish,
  Copy, Compare, Switch screens). It has no `?step=`: the page derives the
  step from what the server says, its Stepper only shows progress, and
  its done steps are not links (no `render`), since a URL could claim a
  step that has not happened. It covers no wizard whose step is the
  person's own progress.

## Page patterns

Stage 2 of milestone 18 (the Data area) added the components every
list, detail, wizard and editor page is built from: `DataTable`,
`Pagination` and `Toolbar`; `Card`, `CardLink`, `CardOptionGroup`,
`KeyValueList` and `CodeBlock`; `Stepper` and `WizardFrame`;
`SplitPane`; `PageState`; `EditableGrid`; `IssueList`; filter
`StatTile`s and `LinkTabs`. Stage 3 (the Build area) added
`CardGrid`, `MediaCard`, `SlideThumbnail`, `ProgressBar`, `ColorField`,
`RatioGlyph`, `SecretInput` and `SecretTextarea`, and a Combobox that
searches elsewhere (`search`, `more`, `loadError`, `createOption`). Stage
4 (the Admin area, sign-in and the first run) added `EntryFrame` and
`BrandSurface`, the brand's `Logo`, `PasswordInput` (sharing its reveal
toggle with `SecretInput`), `TextLink`, `Verbatim`, `Button size="form"`,
a `DataTable` `ref` (`DataTableHandle`) and a row action column,
`DataTableName`'s `badges` and `verbatim`, `Checkbox`'s `error`,
`required` and links in its label, and a `ReactNode` for `PageState`'s
description, `Modal`'s title and `Field`'s label. Stage 5 (the Studio)
added `StageFrame` and `useStageFrameLayout()`, `InspectorPanel` and
`InspectorSection`, `NumberField`, `Slider`, `FileDrop`, `DeviceFrame`
and `ScrollRow`; the breakpoint `xwide` (1,440 px) and the `review:`
variant; the Icon names of the editor and of each widget type;
`Select`'s option `group`, `SegmentedControl`'s `width="full"` and icon
segments (`labelHidden`), `Button`'s `description`, an `IssueListItem`'s
`action`, `Field`'s `keepDescription`, an `anchor` for `PopoverContent`
and `DropdownMenuContent`; and the tokens `--canvas-grid`,
`--canvas-grid-strong` and `animate-fade-in`. Each is described in its
section below. The Data, Build and Admin areas' pages and the Studio use
them in the patterns below; the next stage reuses them as they are.

- **List page.** `<Page width="full">` with a `PageHeader` (title,
  one-line description, primary action), an optional `StatTileGroup`
  of filter tiles (toggle buttons, `aria-pressed`), a `Toolbar` and a
  `DataTable`, its `Pagination` as the footer when the server pages.
  Filters, sort and page are URL state (`?result=`, `?page=`), so
  reload and Back keep them. Each row with a page of its own is one
  link; row actions only in its row menu. A table is always declared
  in a small client component beside the server page: columns hold
  functions (cell renderers, sort values), which cannot cross the
  server boundary, so the page passes serialisable rows and catalog
  text (`sources-table.tsx` beside `sources/page.tsx`).
- **Card grid page.** The list page with a grid of cards in place of
  the table, for things recognised by a picture (dashboards, themes,
  templates): `<Page width="full">`, `PageHeader`, optional filter
  tiles, a `Toolbar` (search, a "Sort by" `Select`, the count), then a
  `CardGrid` of `MediaCard`s (or `CardLink`s). Search, sort and filter
  are written in place (`useUrlState().shallow`, replacing), since the
  list is whole on the client. A card's title is its one link,
  stretched over the card; actions live only in the card's menu, a
  separate tab stop, as in a table row. The columns come from
  `minColumnWidth` alone, never from a breakpoint or a count of the
  page's own. The filter tiles count the whole list, whatever the
  search; the toolbar's count says what the search leaves ("1 of 4").
  Loading is the grid's `loading`; empty and filtered-empty are an
  `EmptyState` in the grid's place.
- **Site frame.** A page outside a workspace that a signed-in person
  opens from the app (account, status, the pairing page `/devices/approve`;
  `app/(site)`) is framed by the app's `SiteFrame`
  (`web/components/site/site-frame.tsx`), never by a layout of its own:
  the shell's top bar without area switcher and search (the `Logo` as a
  link to `/`, a ghost `Button` "Back to the app", the shell's
  `AccountMenu`, or a secondary `Button` "Sign in" for a visitor) and the
  shell's content container with both top corners rounded; the bar's
  frame and the container are the shell's own (`ShellBar`,
  `ShellContent`, `web/components/shell/shell-frame.tsx`). Below 720 px
  the bar is the logo and the avatar, and "Back to the app" is the
  account menu's first item. Inside it a normal `Page`; a form's `Card`
  sits in a 720 px column. Results are said by the notice bar at the
  bottom (`OutsideShellNotices`) at every width, since there is no
  search pill. The frame asks for the person only and shows no
  workspace data. A dashboard surface is never in it: the kiosk lives in
  `app/(screen)`, whose layout renders its children only.
- **Settings page.** One form for a thing's own settings, saved in
  place (the workspace's Settings): `<Page>` of default width, a
  `PageHeader` whose primary action is the one Save ("Save changes",
  `disabledReason` "No changes to save." while nothing differs from what
  is stored; it pins with the compact header), then `Card`s of `Field`s
  in a column of at most 720 px (`max-w-180`), each card titled at
  heading level 2, and last a `Card tone="danger"` for what cannot be
  undone, whose action asks through the app's `useConfirmation` (with
  `typeToConfirm` for a deletion). One request sends only the fields
  that changed. A field the server refuses is that field's `error` and
  takes the focus; anything else is the app's `FormFailure` at the top
  of the column (the page's one `Banner`), which takes the focus; the
  typed values stay. A save says so in a notice. The form registers
  `useLeaveGuard(dirty, …, { history: true })` while it differs. A role
  that may not change the settings gets the same cards as
  `KeyValueList`s, one line that says who can, and no control or Save.
  In the app: `ws/settings/(page)/` (`settings-form.tsx`,
  `settings-view.tsx`, `settings-draft.ts`).
- **Flyout as URL state.** A flyout that creates or edits a named thing
  from a list is opened by a query parameter of the list page
  (`?goal=new`, `?goal=<id>`, `?screen=`, `?pair=1`, `?onscreens=`,
  `?new=`, `?product=`) through the app's `useFlyoutParam`, written
  without a navigation, so it can be linked, survives a reload, and
  closes with Back. Closing goes back when the flyout was opened in this
  visit, and writes the parameter away in place when it was opened by a
  direct load. An id that no longer exists shows the list with an error
  notice and drops the parameter; a value the reader may not use opens
  nothing. Every such flyout is a `GuardedFlyout` with `dirty` and its
  form keyed by the parameter, so Back from unsaved work asks first.
- **A change of access asks.** Granting, changing or taking away a
  role, removing a member, leaving, withdrawing an invitation, archiving
  a project and deleting a workspace go through the app's
  `useConfirmation`. The question's title names the person or thing and
  the change ("Make Dana Müller an admin?", "Revoke the invitation for
  sam@example.org?"); its text says what they can do afterwards or what
  stops working; the button repeats the verb ("Revoke invitation"). A
  control that changes access on `change` (a select in a row) is not
  built. After it the focus goes to the next row (the app's
  `useRowFocusAfterRemoval`, through the table's `ref`). An action that
  takes access away on the side asks too: inviting an address that has
  an open invitation replaces it (its link stops working), so the invite
  flyout asks before it ("Replace the invitation for …?") and refuses an
  address whose invitation the reader may not withdraw.
- **Shown once.** A value the server gives a single time (an invitation
  link, a key) is shown in a `CodeBlock` with Copy inside the flyout that
  made it, under a sentence that says it is shown once; the flyout turns
  into a done state with one button ("Done"); closing it before Copy put
  the value on the clipboard asks ("Close without copying the link?").
  The value is held in that flyout's state only, never in URL state or
  the history's state, a notice, `sessionStorage`, `localStorage`, a log
  or a `data-` attribute, and is dropped when the flyout closes (its
  panel leaves after the slide out; the next opening is a new form). The
  done state is no URL state: a reload shows the list. In the app: the
  Team page's invite flyout (`ws/team/invite-flyout.tsx`).
- **Detail page with link tabs.** `PageHeader` (back link, icon, name,
  StatusChip, primary action, overflow menu), at most one `Banner` for
  a problem with its fix, then `LinkTabs`: each tab is a URL
  (`?tab=datasets`, the default tab without one) rendered by the server,
  so it can be linked, reloaded and reached with Back. An unknown
  `?tab=` shows the default tab. Old `#anchors` move to their tab after
  load (the app's `HashRedirect`); links inside the app point at the
  final URL. Forms and settings tabs sit in a column of at most 720 px.
- **Wizard.** `WizardFrame` in place of a `Page`, its `Stepper` driven
  by `?step=`, which never resolves ahead of what is filled in (secrets
  stay in memory, so a reload may step back), ending on a "done" step.
  A dirty wizard registers a leave guard. A wizard whose step is server
  state (a template update) has no `?step=` and no step links (see
  "Wizard").
- **Editor frame.** A full-width `Page fill`: header with name, status
  and Save/Publish, then a `SplitPane` with the form or steps at the
  start and the live preview (`DataTable overflow="scroll"`) at the
  end, stacked behind tabs below 1020 px. The divider's share is kept
  per browser in a cookie. The open editor is query state on its route
  (`?model=`, `?preparation=`, `?reference=`, each an id or `new`), and
  a dirty editor registers a leave guard.
- **Entry frame.** The frame of a page for a person without a
  workspace (sign in, create account, first setup, password reset,
  invitation, confirm address, name your workspace): `EntryFrame`.
  Two panes from 1,020 px: the form pane at the start (surface, 34 rem;
  the logo at its top, one form, a quiet footer), the brand pane at the
  end (graphite in both themes, hidden from assistive technology and
  inert unless `brandLabel` makes it a named landmark). One column
  below: a band with the logo, the block centred (26 rem) on tablets
  and the full width on phones. The page's block is one `h1`, one
  sentence, at most one `Banner` above the fields for what belongs to
  no field, the fields, one primary button of the form's width, and
  one line of quiet links; the block starts at a fixed 22 % of the
  window's height, so the title stays put when an error appears; the
  logo (`align="tile"`), the block and the footer share the block's
  column, so their edges line up at every width; in the dark theme a
  hairline in the line token marks the edge between the panes. The
  primary button is `Button size="form"`, the links `TextLink`. A
  finished state (a link was sent, a password was set) replaces the
  form as a `PageState` at heading level 1, with the way on as its
  action. An entry page shows no menu and no workspace data. The frame
  has no text of its own; the form pane is the one `<main>` and scrolls
  on its own, its scroll padding keeping a focused field and the
  button under it in view. `BrandSurface` is the brand pane's ground
  (graphite, paper text), the one place besides `Logo` that reads the
  `--brand-*` tokens. In the app: `components/entry/` (`EntryShell`,
  `EntryBlock`, `useEntryForm`) and the `(entry)` route group's layout.
- **Page states.** `loading.tsx` renders the page's own skeleton (a
  `DataTable loading` inside the same header; `PageHeaderSkeleton` where
  the header's words are not known yet: the breadcrumb's and title's
  shapes and a spinner named by `loadingLabel`, nothing the page would
  rename); `error.tsx`,
  `not-found.tsx` and a no-access branch render `PageState`. An empty
  list is the table's `empty` (an `EmptyState` with the primary
  action); a filter that matches nothing says so and offers "Clear
  filters".
- **URL state: replace or push.** What narrows, orders or pages a list
  (a filter, the search, the sort, the page) replaces the history
  entry, so typing and paging leave no trail and Back leaves the list
  in one press, however many pages were turned. Opening a named thing
  (a flyout such as `?goal=`, a tab that is a place) pushes one, so
  Back returns to it. In the app: a list's query through
  `useListQuery` (every change replaces; a waiting search is written
  before any click or focus move), paging through the one `PageLink`
  (it replaces, also on a server-paged table), a flyout through
  `useFlyoutParam`, and every in-place write through lib/leave-guard's
  `pushPageState` / `replacePageState` (`useUrlState().shallow`,
  `ShallowLink`), which keep the leave guard's marks.
- **Leave guard and URL state: three rules.** In three sentences:
  - Put `useLeaveGuard(dirty, …, { history: true })` in the component that holds the work and keep that component mounted across every state the page pushes (no `key` by tab, no skeleton swap); change the URL only through the module's helpers or the router on the same path, never a raw `history.pushState` / `replaceState`.
  - After a save, just turn clean and navigate as you like; never call `releaseHistoryGuard` or step back after a save, and use `entryKey` only for a component that stays mounted while the URL changes what it shows (a wizard's step, Data & measures' model).
  - Leave from a page guard goes back past every state of the page that led to the form, so a test should expect the page or the list before it, not the previous tab or a pushed filter, and a `GuardedFlyout` always closes in place.

  In full:

  1. Every URL change a page makes itself goes through the guard module:
     `useUrlState().shallow`, `ShallowLink`, `useFlyoutParam`, or
     `pushPageState` / `replacePageState` (`lib/leave-guard`); never a
     raw `history.pushState` or `replaceState` (lint reports the usual
     forms). Next links, `RouteTabs` and `router.push` / `replace` to the
     same path (`useUrlState().set`) are fine too: the module marks
     them. Create and edit happen in a `GuardedFlyout` opened by
     `useFlyoutParam`, its form keyed by the parameter. After a create
     that keeps the flyout open, move it to the new item by replacing
     its parameter (`shallow({ goal: id }, "replace")` or
     `set({ goal: id }, "replace")`).
  2. A dirty editor registers `useLeaveGuard(dirty, …, { history: true })`
     in the component that holds the work, and that component stays
     mounted across the states pushed above it (do not key it by tab or
     swap it for a loading skeleton). Back between states pushed after
     the entry it mounted on never asks; Back from that entry asks.
     Leave goes back past where the guard was mounted and past the
     earlier states of the same page that led there, so it may land
     before the tab or filter the reader came from: a whole-page editor
     leaves its page; a form on one tab leaves the form, and lands on
     the tab before or on the page before; an item editor opened over a
     filtered list lands on the list without a filter that was pushed
     above it; a filter written in place stays. A
     `GuardedFlyout` closes in place and its page stays. Only a
     component that stays mounted while the URL changes what it holds
     passes `entryKey`: Data & measures' workspace (`?model=`), a
     wizard whose steps are separate forms (`?step=`, one step's form
     at a time). A wizard whose work spans its steps (an install
     wizard) has no `entryKey`: Back between its steps never asks.
  3. A save may navigate at once (`router.push`, `replace`, `refresh`):
     turning clean is enough. Never step back or call
     `releaseHistoryGuard` after a save. That call is only for a page
     that closes its editor in place, or that swaps what a still dirty
     editor shows by an in-place URL change (the custom API builder's
     first save).

### Known limits

Of the leave guard at browser Back (rule 2 above), accepted; the model
is in the header of `lib/leave-guard/model.ts`. Each with what the reader
sees:

- Stay drops Forward entries above the guard's extra entry: after the
  router pushed a state above unsaved work, the reader came back and
  answered Stay, Forward goes nowhere. URL, place and work stay.
- Back between a page's own states while dirty (a wizard's step back)
  arms the guard again on the earlier state, and its extra entry drops
  the Forward entries above: Forward goes nowhere. The work stays; the
  step is reached again by its own button.
- Back from a saved entry on a page without a mounted guard shows the
  same view once more: one Back press seems to do nothing.
- A URL written in place while the editor is dirty (a filter): at
  Back the URL is the earlier one for the length of one event
  handler. Read the URL through `useSearchParams` or
  `subscribePageState`, never synchronously in a popstate listener,
  or that part renders the old URL once.
- A save that replaces the route (`router.replace` to another path)
  drops the guard's marks: Back from the new page shows the old
  page's clean form once.
- Without the Navigation API, typing after a reload adds one history
  entry: Back and Forward there show the same view once more.
- Leave goes past every state of the page that shares the editor's
  history, so it may land before the tab or filter the reader came
  from.
- A Leave that lands on an entry of the page the guard cannot place
  (made by a raw history write) leaves the editor shown with its
  work: untouched, the next Back leaves without a second question.
  After such a Leave the guard arms again on a key, a pointer press,
  an `input` event, or the form turning clean and then dirty; not on
  focus alone, and not when code changes a form that stays dirty (that
  change goes with the next untouched Back).
- A key press or a click while a slow page still shows the form just
  left leaves one entry: one Back shows the same view once.
- A jump through the browser's history list (a long press on Back)
  past the work is asked about where the browser lets the page hold
  it (the Navigation API's `navigate` event). Where it does not (no
  Navigation API, no user activation since the page last held a jump,
  another document), the jump goes through unasked: to another page
  the work is gone; to an earlier entry of the same page the work is
  still shown, and with the Navigation API the next Back asks (without
  it, the next untouched Back leaves without a question, and a Forward
  press after such a jump can do nothing). Where the refused jump lands
  on a state of the page that does not show the work (another tab), the
  entry armed there is taken back as the work's guard goes, so no Back
  shows the same view twice. Tested in Chromium only: whether Safari
  and Firefox make such a jump cancelable is not tested (where they do
  not, the jump takes the path above), and the journey makes the jump
  with Chromium's DevTools protocol (`Page.navigateToHistoryEntry`), a
  stand-in for a long press on Back whose user activation is assumed
  to be the same.
- Without the Navigation API, a Leave whose traversal takes over
  500 ms also runs `onLeaveInPlace`, and the reader lands one entry
  further back.
- Without the Navigation API, a router entry above the work that shows
  the same URL as the entry the work is on (a tab link back to the
  first tab) is asked about one Back early; Stay keeps everything.
- Forward after a Leave can reach the clean create form of a flyout
  that had moved to what it made.
- Forward after a page stepped off the guard's entry before it left
  (`releaseHistoryGuard`: a flyout opened by a direct link and closed
  after its save, a theme deleted from its editor with unsaved changes)
  can reach that entry once: the clean create form, or the deleted
  theme's not-found page. Back never does.
- A finished wizard (`useFinishedPageStates`): one Back from its done
  step leaves it, past its steps; Forward and a guard with unsaved work
  are left alone. Without the Navigation API (older Safari and Firefox
  only), a reload in the middle of the wizard costs one extra Back; a
  reload on done does not. The walk stops on the tab's first entry (with
  the API: its first same-origin entry, so a page of another site below
  the wizard needs one more press).
- A Forward pressed within about a millisecond of a finished wizard's
  own Back step is lost (the walk pairs its own steps with the history
  events in order, so it takes that Forward's event for its step's).
- **Stage editor.** An editor that works on a picture in place (the
  Studio): `StageFrame` inside a `Page width="full" fill`, its bar the
  page's header (back, the one `h1`, a state `StatusChip`, Undo and
  Redo, the primary action, an overflow menu), one `Banner` in its
  banner slot by a fixed priority, the rail at the start, the picture
  in the stage fitted to it, the inspector an `InspectorPanel` at the
  end (a bottom sheet below 1,020 px). Edits to the draft never ask and
  offer Undo in a notice; what cannot be undone asks. Shortcuts are
  registered once and stop at open layers and text fields. Phones get a
  review mode of the same route.

## Tables

Every list page is a `DataTable` (`components/data-table`), with a
`Toolbar` above it and a `Pagination` as its `footer`. Columns hold
functions, so a table is always declared in a client component beside
the page, which turns serialisable rows and catalog text into columns.

- A real `<table>` in a quiet frame (one hairline, the card radius, the
  header on `--subtle`, rows split by `--line-soft`), named by `label`
  (its caption). Native attributes reach the `<table>`.
- `columns`: each named by its `label` (its header, and the name of its
  cells; "Label: value" on the row's line), exactly one `role: "primary"` (the first cell, holding the
  row link; `DataTableName` gives it an icon tile, the name, `badges`
  (StatusChips right after the name, on its line: "You" on one's own
  row) and a muted second line, cut, or wrapping with `wrapDescription`
  when it must be read whole), at most one `role: "status"` (a StatusChip, beside the
  name on phones). `width`, `minWidth` and `maxWidth` size it (see
  "Column widths" below). `priority: "low"` makes a column the
  first to give way when the table is narrow (its value moves to the
  row's line); `omittable` leaves it off that line. `phoneLabel` (with
  `priority: "always"`) puts the column's `label` over its value in a
  stacked row, where no header is shown: a control's name over the
  control (hidden from assistive technology; the control keeps its own
  name). It is left out where it cannot stand: on the primary column
  (the row's name needs none), on a `truncate` column (one cut line),
  in `overflow="scroll"` (rows never stack there) and for an empty
  `label` (no empty block over the value).
  `align: "end"` for figures (tabular numerals). `truncate` cuts a cell
  to one line with the whole text as its title while cut; nothing ever
  scrolls sideways.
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
  actions live in `rowMenu` (DropdownMenuItems; `null` for a row
  with nothing to offer, which then has no button) with
  `rowMenuLabel` ("Actions for …"): a separate tab stop above the link,
  quiet until the row is hovered or focused where a pointer can hover,
  always shown on touch screens. The menu button keeps its 40 px box on
  phones and grows only its tap area to 44 px (`phoneTarget="area"`), so
  dense rows keep their height. Each row's menu mounts on first use
  (pointer or focus in the row), so long tables stay cheap.
- The row-action column (#1307): when a row is for one action (Revoke
  an open invitation, Unarchive an archived project), a column of
  `kind: "action"` shows it as a visible small button instead of a menu
  of one: `{ kind: "action", id, label, rowAction: (row) =>
PageActionProps | null }` (`DataTableActionColumn`; declare the
  columns as `(DataTableColumn<Row> | DataTableActionColumn<Row>)[]`).
  `label` names the column for assistive technology (its header is
  visually hidden). `rowAction` returns a page action (`label`, `icon`,
  `tone: "danger"`, `onClick` or a link's `render`, `disabled` with
  `disabledReason`, native attributes, which reach the button) or
  `null` for an empty cell. The button sits at the row's end, before
  the menu, wherever the column is in the list; above the stretched
  row link, a tab stop after it and before the menu button; a press or
  Enter on it runs the action, never the row's link. Its name is its
  label and the row's primary cell ("Revoke ada@example.org"), through
  `aria-labelledby`; an action's own `aria-label` or `aria-labelledby`
  wins. Disabled with a reason it stays a tab stop, described by the
  reason. On phones it keeps its 32 px and gets the 44 px tap area
  (`phoneTarget="area"`); in a stacked row it is a line of its own at
  the row's end, after the row's lines (`phoneDetail`, the row's line,
  `rowDetail`; the second line when there are none), 0.5 rem under the
  line above, so its tap area never overlaps the menu's. It spans the
  whole row there and takes no width from the name: the first line is
  what it is without an action, however long the label.
  Its column is as wide as its widest button (estimated from
  the rows' labels, like a status column's chips) and counts in the
  layout widths; it is never sortable and never gives way. At most one
  per table: a second throws in development. The Templates index may
  take it later (stage 3 used a Banner there); not in this stage.
- `ref` (`Ref<DataTableHandle>`, as EditableGrid's): what a page may
  ask of the table it shows, never its markup. `rowKeys()` gives the
  shown rows' keys (`rowKey`) in the order shown ([] while loading);
  `rowControl(key, part)` gives a shown row's link (`"link"`, the
  default) or its row action (`"action"`), or null; both answer for the
  table's own rows only. A page moves the focus after a row left the
  table (deleted, archived, revoked) with them: the key after the
  removed one, then that row's control (the app's
  `useRowFocusAfterRemoval`).
- Sorting: a column with `sortValue` gets a sort button in its header
  (`aria-sort` on the `th`). Without `sort` the table sorts by itself
  (`sortRows` from `lib/sort-rows`: stable, numbers numerically, strings
  by `Intl.Collator` in `locale`, null last both ways); with `sort` and
  `onSortChange` the caller orders the rows (URL state, a server query).
- Below 720 px (and in a table too narrow for its columns, see "Column
  widths") a row is a two-line grid: primary, status and menu, then
  `phoneDetail` and the row's line. Rows, cells and headers keep their
  roles. The name never loses to the status (#1160): the name keeps
  at least its first line (up to what leaves a chip's longest word
  room) and the longest word of its second line, and takes the rest;
  the status keeps at least its chip's longest word and grows to the
  whole chip first, as far as the name's least width leaves room. So a
  chip wraps at a word before the name's first line does, a long
  second line (`DataTableName`'s `description`) never makes a short
  chip wrap, and the second line has all the width the chip leaves.
  The cap is the frame less 14.75 rem (the row's padding, the menu,
  the gaps and 8.5 rem for a chip's longest word), less 2.75 rem more
  where the name's icon shows (from 720 px). In a frame under the
  table's own narrow width the chip goes under the name instead, so the
  name has the whole line (#1180); the Status header gives way then,
  as a column does (still a header for assistive technology), and a
  sortable status is offered by the "Sort by" control (#1220). The narrow width is what the name and
  the widest chip need side by side: the primary cell's least width (8
  rem for a name, which wraps at a word; a time or another content
  column its own least width) plus the status column's (set it with
  `chipLeastWidth`), less 1.25 rem (the two cells' padding is 4 rem, a
  stacked row needs 2.75 for its padding and the gap), plus 3.5 rem with
  a row menu, rounded up to a rem (16 to 40; the frame's container name
  `dt-n-<rem>`). So on a 375 px phone a run table in a card keeps
  "Failed" beside the time, the English Connected list ("Needs
  reconnect") and the Custom APIs list keep their chips beside the
  name, and the German Connected list ("Anmeldung fehlgeschlagen") puts
  them below. A primary column with
  `truncate` grows to its row's width there (a stacked row's cut texts
  take no width of their own).
  In a stacked row the name and its second line wrap instead of
  being cut (no title to hover for on a touch screen; hyphenated, see
  `Truncate`), and a chip wraps at a word (`--truncate-wrap`). The
  gallery's "Names beside long status chips" shows a short and a long
  name beside long chips.
- `loading` shows `loadingRows` skeleton rows shaped like the columns
  (`aria-busy`); `rows=[]` shows `empty` (an EmptyState: the first-use one,
  or a filtered-empty one with "Clear filters") inside the frame.
- `rowDetail(row)` adds a line under a row's content, across the
  columns, at every width: long secondary text that must be read whole
  (a failed run's full error). It wraps, never cuts. It is part of the
  row: in its first cell, after the row link and outside it (never
  nested in it), and it describes the row's link (`aria-describedby`;
  the row itself without a `rowLink`), so assistive technology reads it
  with the row. Row counts, sorting and paging do not change. It is as
  wide as the table (`100cqi` of the frame); in a table of
  `overflow="scroll"` as wide as the box that scrolls, so it moves with
  the first column when the grid is scrolled sideways. In stacked rows
  it comes after `phoneDetail` and the row's line. Mark a provider's
  English in a German page with `lang="en"`; return `null` for rows
  without one. A screen reader hears it twice on the link (as its
  description, then as cell text in browse mode): keep it to one
  sentence and the provider's words. The rule for its content: with a
  `rowLink` it is plain text under the stretched link (a click on it
  follows the row, like any cell; no links, buttons or disclosures, and
  the table logs an error in development when it finds one); without a
  `rowLink` it may hold controls, such as a "Show more" disclosure.
  Prefer it to a cut column for text people need whole.
- Locate rows in journeys by role: `getByRole("table", { name })`, then
  `getByRole("row")`, the row's link and its menu button by name.

- `overflow="scroll"` is the grid of an editor's preview: every column
  keeps its least width (10 rem for a fill one), the table keeps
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
  its header (a type, a unit). With no rows, `empty` stays in the part
  of the region that shows, centred there, however wide the columns.

`Pagination` is a `<nav>` named by `label`: the range text at the start
(built by the caller), previous and next, and from 720 px at most seven
page entries (`1 … 9 10 11 … 20`). Pages are links from the caller's
`link(page, props)` (URL state, `?page=`); `page` is clamped, so
`?page=99` of 4 shows page 4 and `0`, `-1` page 1. At the first and last
page, previous and next stay where they are, dimmed and
`aria-disabled="true"`, still made by `link` (pointing at the page shown)
and still in the tab order: a keyboard user who pages to the end in
place keeps the focus on the control, and activating it does nothing
(#1110). `link` must pass `aria-disabled` on to its anchor. The
disabled control's `href` is the page shown, so hovering it or "Open in
new tab" shows that page; a `link` that logs navigations should skip
anchors with `aria-disabled`.

`Toolbar` is a search landmark named by `label`: the search field
(`search`: value, label, clear button while filled, Escape clears),
`filters` (Selects, SegmentedControls), the `count` ("12 of 40", a polite
live region) and `actions` at the end. It wraps instead of cutting long
labels; nothing in it has a fixed width.

`ScrollRow` keeps a row of controls on one line,
for `filters` that must not wrap (the dashboard filter bar's buttons):
what does not fit scrolls sideways with the Tabs' fade on each edge that
hides more, and a control that gets the keyboard focus is scrolled whole
into view, clear of the fade. It shares one implementation with the
Tabs' list (`lib/scroll-edges.ts`: `useScrollEdges`, `SCROLL_EDGES`,
`fadeEdges`, `revealScrollLeft`); the row keeps 4 px around its items
for their focus ring. Gallery: the Tabs section's "A row that scrolls".

### Editable grid

`EditableGrid` is a small table edited in place, like a spreadsheet (a
reference table's rows), where `DataTable` lists rows to open:

- A `<table role="grid">` named by `label`, with `description` (how to
  use it) under it and describing it. One tab stop: the arrow keys,
  Home and End (with Ctrl/Cmd: the first or last row) and Page Up/Down
  move the focus between cells; each row also has a checkbox cell (to
  select it) and a menu cell (Remove row; the menu mounts on first use,
  as DataTable's).
- Enter or F2 edits the focused cell, typing replaces its text, a click
  on the focused cell (a tap) edits it, Delete clears it. While a cell
  is edited, Enter keeps the text and moves down, Tab and Shift+Tab keep
  it and move on (into the next row), Escape cancels; a click elsewhere
  keeps it. Not editing, Tab moves to the next cell of the row and after
  its last out of the grid. An input method's (IME) Enter and Escape
  confirm or drop its candidate, never the cell (`lib/composing`, shared
  with the formula input); its first key opens the cell's text box at
  once with the text selected, so the composition replaces it (nothing
  composed, nothing changes).
  `onEditingChange` says while an edit holds text not yet kept, from the
  first typed key (unsaved input for the page's leave guard).
- A block pasted from a spreadsheet (tabs and line breaks, quoted cells
  as spreadsheets write them, `lib/clipboard-block`) goes to `onPaste`
  with the focused cell: the caller writes it and adds rows as needed.
  A block pasted while a cell is edited replaces that edit's text (the
  block starts there). With no rows the box itself is a named tab stop
  that takes a paste as from the first cell. There is no undo: the
  page's leave guard is the safety net. Copy puts the focused cell's
  text on the clipboard.
- Rows are `{ key, cells }` (texts); `format` turns a stored value into
  what is shown and edited (a decimal comma), the caller reads it back in
  `onCellChange`. `errors` marks cells (per row key and column):
  `aria-invalid`, the error tint and icon, and the message in the cell
  for assistive technology and in its title. `ref` gives `focusCell(row,
column)`, to bring a problem into view.
- Columns are 12 rem wide whatever their values: a long value is cut to
  one line with the whole text as the cell's title, so nothing widens
  the grid's box, which scrolls both ways with the header held at its
  top. With no rows, `empty` stays centred in the part that shows. Add
  row sits under the grid; selected rows are removed together from the
  bar that shows above it while any is selected (a polite count).
- Each row renders again only when its cells, problems, selection,
  focus or edit change, so typing in a 500-row grid stays quick. Rows
  read `labels` when they render: remount the grid to change language.
- Rows are 40 px, 44 px on phones; the whole checkbox cell toggles.

### Column widths

Pages do not tune widths: the table decides them from each column's
`width` (#1109). In columns the table is a CSS grid whose rows share
its columns (subgrid), one track per column.

- `"content"` (default for every column but the primary one and
  `truncate` ones): as wide as its widest value, up to `maxWidth`
  (15 rem), never wider, so it takes no spare width. Status chips,
  dates and relative times, figures, durations, short labels. Past
  `maxWidth`, or when room runs out, its text wraps (a long unbroken
  token breaks anywhere, so it never forces the table wider); a chip
  or a `truncate` value is cut instead.
- A content column's header is on one line while the table has room
  (it counts as one of the column's values, up to 7 rem of text); when
  the table is short of space it wraps, balanced, onto two lines, down
  to its longer half. A header longer than 7 rem always wraps, so a
  header costs the name at most that much.
- `"fill"` (default for the primary column and `truncate` ones): at
  least `minWidth` (10 rem), then a share of the spare width; its text
  never widens it (a long value is cut with its title, or wraps). The
  primary column keeps at least 12 rem or a quarter of the table,
  whichever is more. A fill column with `maxWidth` takes up to it before
  fill columns without one share the rest.
- The name comes first: when another fill column shares the spare
  width (a connector, a source, a project), the primary column grows to
  its widest value before that one gets more than its minimum, so a
  name is never cut while such a column keeps spare width. Free text
  that can be cut beside the name is a fill column (the default for
  `truncate`), not a content one.
- Who gets room: every fill column its minimum; then content columns
  up to their values (headers up to 7 rem, each up to its `maxWidth`,
  15 rem by default) and, if another fill column shares the spare
  width, the primary column up to its widest value, all growing
  together (CSS grid shares that width out equally, so while the name
  is cut a content column can still grow to its values); then the fill
  columns share the rest. Values in content columns are short by
  design; free text that should yield to the name is a fill column.

When the table's box is narrow, it gives way in steps, decided by CSS
alone, so the server's render is the final layout (no shift after the
page loads):

1. Columns at their natural widths.
2. Free text wraps or is cut (fill columns shrink to their minimum,
   content columns wrap).
3. Columns with `priority: "low"` give way.
4. The rows stack as on a phone: primary, status and menu on the first
   line, then `phoneDetail`, then the row's line.

Each column has a least width: `minWidth`, or by default 12 rem (the
primary fill column) or 10 (another fill column); a status or content
column what its header needs on two lines (its longer half, with the
sort icon and padding), at least 6 and 4 rem. Give a content column
whose values are wider than its header a `minWidth` (a mode, a long
figure: 5 to 8 rem). A `<time>` in a cell never wraps (#1140: a row
stays one line high whatever the time says), so a column of times
needs its longest value whole: a relative time 8.75 rem (in the 14 px
type of a cell "46 minutes ago" is 99.5 px, "vor 6.666 Tagen" 103.8
px; the app's `RELATIVE_TIME_LEAST_WIDTH`), whatever it says now,
since the words change as the clock moves and the layout does not.
The rule holds in a cell's lines too (`phoneDetail`, `rowDetail`, the
row's line): a time there stays whole on its line. The row menu adds
3.5 rem. The sum,
rounded up to the next rem (`lib/table-widths.ts`), names the frame as
a CSS container (`dt-s-<n> dt-d-<n>`): below `dt-d` the low priority
columns give way, below `dt-s` (or below 720 px) the rows stack. So a
table stacks within a rem of its need, not earlier.

How: one small hand-written block in `styles.css` ("DataTable
layouts"). One rule per rem step flips two switches on the box around
the table (`[data-dt]`): `--dt-s` (stacked) and `--dt-d` (dropped),
"space toggles" (empty when on, `initial` when off); the table's own
rules read them (`--a: var(--dt-s) block; display: var(--a, grid)`)
through the data attributes the cells carry (`data-place`, `data-give`,
`data-width`, `data-lines`). A fixed set of rules whatever the number
of tables or columns; `styles.test.ts` keeps the steps in step and the
block within its budget (under 18.5 KB minified, 3 KB gzipped). A table
that needs more than 120 rem stacks below that, and DataTable logs an
error in development: use `overflow="scroll"` for such grids. The frame
takes its width from its parent (inline-size containment): do not put
a cut table in a box sized by its content (`w-max`, a float).

No value disappears, and nothing invisible takes the focus. A column
that gives way stays a cell of the table for assistive technology
(visually hidden), and the row's line shows its value as "Header:
value" (`data-slot="data-table-secondary"`, `inert`: hidden from
assistive technology, which reads the cells, and never focusable). Its
header's sort button leaves the page (not hidden: gone, so no
invisible focus stop) and a plain header text names the column for
assistive technology. While a sortable column has given way, a "Sort
by" control above the rows offers every sortable column in both
directions, shown or not (so its value names the current sort,
whichever column it is; the shown headers keep their sort buttons too).
It is a `Select`, named and announced; pass its words as `sortByLabels`.
Without `sortByLabels` such a column cannot be sorted while it has given
way, and a loading table has no such control. Keep cells of columns
that can give way (on the row's line or `omittable`) to text: a
control there would be focusable while visually hidden (DataTable logs
an error in development). Mark a column `omittable` when the page shows
its value another way there, in its `phoneDetail` or the name's second
line. The primary and status columns never give way; `priority:
"always"` columns never do either: stacked, such a cell (a dataset's
switch) is a line of its own under the row's lines; `"normal"` columns
give way only when the rows stack.

- Free text a column would only cut (an error, a note): a fill column,
  or, when it must be read whole, `rowDetail`.
- `overflow="scroll"`: fill columns get their least width (10 rem; more
  only when the box is wider than all columns), content columns the
  width of their widest value on one line. It never stacks or drops.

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
leave guard (`useLeaveGuard`, `apps/web/src/lib/leave-guard`), so a
navigation from the palette, the menu or a link asks before it drops the
changes. The app's `GuardedFlyout` registers one for its `dirty` flyout.
A page with several dirty forms (a settings tab) asks once for all of
them, and after "Stay" the focus is back where it was (or, when that is
gone, on the palette's trigger).

## Content scroll

Only the shell's content container scrolls, so the browser's own scroll
restoration (the window's) does nothing for it: `useContentScroll` keeps
the container's position per history entry. A new navigation starts at
the top (unless its URL has an anchor); Back and Forward bring the
position back once the page is tall enough again. Known limit: without
the Navigation API (older Safari and Firefox) positions are kept per URL
and a Back or Forward is only known from its popstate, which the router
may fire after it has rendered: there restoring is best effort, two
entries with the same URL share one position, and a page that renders
before the popstate may show the top first.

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
  or `not-found` (`action` is the way back); `success` stands for a
  flow on a page of its own that is done (a screen paired on
  `/devices/approve`): what was done as the title, what happens next,
  the next step as `action` (green check tile; title and description a
  polite `role="status"`). `secondaryAction` is a
  quieter second way on. `detail` is a bare reference such as an error
  digest: small, monospace, selected whole with one click and broken
  anywhere; `detailLabel` ("Reference") stands before it as plain
  text, so it is never copied with the value. It fills its container
  (a flex item, or a box of definite height) and centres its icon, the
  page's one `<h1>` (`title`), description and actions; on phones the
  buttons are 44 px high. For `error`, title and description are an
  alert (`role="alert"` on their wrapper, without the actions and the
  detail), read out once when it replaces a page; for `success` a
  polite status; the other kinds are quiet. `data-kind` names the kind on the root. Loading is not a
  kind: a loading page shows its own skeleton.
- Wiring it in Next.js: `not-found.tsx` and a page's no-access branch
  render it as they are. `error.tsx` is a client component that passes
  Next's `retry` (not `reset`) to its "Try again" button: `retry`
  fetches the route's server components again, while `reset` only
  re-renders what already failed, so a page whose data comes from the
  server would show the same error. In the web app the workspace routes'
  `RouteError` does this. A retry that fails again swaps the state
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
  same look; its line (`description`, `trend`) is the button's
  description (`aria-describedby`), not part of its name. Pressed, the
  tile is inverted (#1192, owner decision): the ink as its fill
  (`bg-selected`), its label and figure in `text-on-selected`, its line
  in `text-on-selected-muted`, its tone's dot in the on-ink shade
  (`--ok-on-ink`, `--warn-on-ink`, `--bad-on-ink`). No line and no check
  mark: the inversion is a step in luminance, not a hue, and assistive
  technology hears `aria-pressed`. Under the pointer a resting tile
  turns the faint `--subtle`, a pressed one (the current choice) stays
  as it is; focus is the 2 px ring outside the tile with a gap, on the
  page's surface, in both states. In forced colours (Windows high
  contrast) a pressed tile is the system's `Highlight` with
  `HighlightText` (`--system-selected`, `--system-on-selected`), and its
  focus ring is the system's `CanvasText` (`--system-outline`) on the
  canvas around it; a resting tile and its ring take the system's
  colours as every control does. Toggling moves nothing (the same parts and weight; only
  colours change, and they fade). The label wraps between words only,
  never hyphenated; a word wider than a compact tile's line is cut with
  its title. `trend` must then hold nothing interactive. A filter that
  is a single choice keeps one tile pressed ("All" while no other filter
  is on).
- `StatTileGroup` (`label`) is the row of tiles: a named group, two
  columns from 720 px, one row of equal columns from 1280 px (two to
  five tiles). Compact applies below the phone width (720 px); it goes
  one tile per row while the group itself is narrower than 340 px.
  Below 720 px `phoneLayout` decides (#1187): `"compact"`
  is two tiles per row, one per row while the group is narrower than
  340 px (its own width, not the viewport's: a 320 px phone), each one
  line of at least 44 px (the tone's dot, label, figure), the
  description and trend out of sight
  but still read (a filter tile's description, a figure's own text), so
  the list under a row of filters is on the first screen; `"stacked"`
  is one full tile per row (figures whose description or trend matters).
  The default `"auto"` is compact when every tile is a filter tile, else
  stacked. Set `"compact"` for filters beside a plain figure (Sync
  health's "Sources failing") and for a loading skeleton of filter tiles
  (plain tiles, the loaded group's shape).
- `LinkTabs` (`label`) with `LinkTab`s are tabs that are links, for a
  page whose tab is in its URL (`?tab=`): a `<nav>` around a list of
  links, the current one `current` (`aria-current="page"`), no
  `role="tab"` and no panel: the page below is the tab. Same look and
  edge fade as `TabsList`; 44 px high on phones. Pass the link without
  children as `render` (`render={<Link href="?tab=sync" />}`); `count`
  shows a figure after the name. `Tabs` stays for content switched
  inside the page.
- `TabsTrigger` is 44 px high on phones, as LinkTab, and takes the same
  `count` (a figure after the label) and
  `problem`: an error mark after the label for a tab whose content needs
  attention (an editor's tab holding an error), with `problem`'s words
  ("needs attention") in the tab's name, so it is not told by colour
  alone.
- `TabsList` and `LinkTabs` show the selected tab whole, clear of the
  fade: before the browser paints a list drawn on the client, and
  already in the server's markup (the list snaps to the selected tab
  until it hydrates, in every engine), so a phone loading a page on a
  later tab draws the list where it stays after hydration. Tabs added
  after mount get the same fade. Left to right only: no locale of the
  app is written right to left.
- In forced colours (Windows high contrast) the selected tab of
  `TabsList` and `LinkTabs` keeps its underline in the system's
  `Highlight` (`--system-selected`), and a `SegmentedControl`'s chosen
  segment is `Highlight` with `HighlightText`, its focus ring
  `CanvasText`, as a pressed filter tile: without them both lost their
  selected state there (`forced-colours.visual.spec.ts` checks the
  computed colours in every engine).

## Inspector parts

The parts of an editor's column beside the thing it edits (the Studio's
inspector, stage 5), at 304 to 480 px wide and in the tablet's bottom
sheet. The gallery's sections `inspector` and `inspector-controls` show
them.

- `InspectorPanel` is the column: a head (`icon`, 16 px and decorative;
  `title`, an h2 on one line, cut with an ellipsis and whole in its
  title while cut; `description` under it; `actions` at its end, a
  menu's IconButton), optional `notes` (lines that stay in sight: "Content
  changes apply in every format.", problems), optional `pinned` (controls
  that stay in sight above the body: the Title field and the TabsList),
  the body (`children`) and a `footer` that stays in sight at the bottom
  ("Done", "Delete widget"). It fills the height its region gives it (the docked
  pane or the tablet's sheet) and only the body scrolls; a hairline above
  the body shows only while it is scrolled. Tabs across the two: wrap the
  panel in `Tabs` with `className="h-full"` (layout only), put the
  `TabsList` in `pinned` and the `TabsContent`s in the body. The body has
  20 px at the sides and 16 px between its children, each at the panel's
  full width: the panel is the readable column, so there is no "property
  row" with a label beside its control, only Fields under each other (two
  short ones side by side in a `grid grid-cols-2 gap-3`). It sets no
  width of its own. A group named by its title and described by its
  description; native attributes reach it.
- `InspectorSection` is a titled group inside the body (a rows widget's
  column, a compare widget's two sides, a shared filter): an h3
  `title` (14 px, a step above the fields' 13 px labels), a
  `description`, `actions` at the head's end, a hairline above it when
  it follows other content. `collapsible` makes the title a button in
  the h3 (`aria-expanded`, a chevron) with `open` and `onOpenChange`
  (controlled: the caller keeps the state, per section id, in
  `sessionStorage`) or `defaultOpen` (true); closed, its fields stay
  mounted and hidden, so a typed text is kept. Its `actions` are beside
  the toggle, never in it, and stay while it is closed. Not a `Section`
  (a page's group) and not built on `Disclosure` (no head actions there;
  a closed section's fields are not found by the browser's find in
  page). Native attributes reach the group.
- `NumberField` is a number typed or stepped, in a Field like an Input
  (`Input`'s props but `type`, `value` and `onChange`).
  - `value` is a number, or null for an empty field, with
    `onValueChange`; `min`, `max` and `step` (1; its decimals are the
    most a typed number may have, so a whole step takes whole numbers);
    `unit` inside the field after the number.
  - Steppers named by `labels` (`increment`, `decrement`, also their
    tooltips), disabled at the limits, not tab stops (the keys do the
    same), taking no focus from the text: a compact column of two
    chevrons at the box's end for a fine pointer; on a touch screen
    (coarse pointer) and below 720 px, minus and plus IconButtons, 44 px
    targets. The field decides where from its own width: from 184 px
    (the box's 80 px for four digits and a unit, an 8 px gap, the two
    buttons) they sit beside the box; narrower, they wrap under it, at
    its end. So a full row (264 px in the 304 px inspector) shows
    them beside it, and each field of a `grid-cols-2` pair (126 px at
    304 px, 150 px at 352 px) shows them under it; callers do nothing.
  - A spin button: ArrowUp and ArrowDown by `step`, PageUp and PageDown
    by ten steps, Home and End to `min` and `max`, never past them; a
    number off the step's grid steps to it first; from an empty or
    unfinished text the keys start at the nearest limit.
  - `onValueChange` hears only a finished number in range, as it is
    typed, and null when the text is emptied. "1,", "abc" or 3,601 above
    a max of 3,600 stay as typed, marked invalid, refused by a native
    form, and reported by `onTextChange(text, null)`, so the page counts
    it unsaved and refuses Save.
  - `text` with `onTextChange` keeps the text in the page (ColorField's
    contract): an unfinished text survives a remount (a tab switch, a
    reselection, a breakpoint change).
  - A dot or a comma is the decimal mark; the one typed is kept when the
    field is left or stepped. A new, different `value` from the page
    replaces the text; the page's echo of the number it reported last
    does not, once. Native attributes reach the text field.
- `Slider` (Base UI) is a value on a scale: `label` (visible, it names
  the slider), `value` with `onValueChange` (each move), optional
  `onValueCommitted` (once per finished change: a drag let go, a key; an
  editor with undo records its step there), `min`, `max`, `step`,
  `valueText` (the value in words, "40 %": at the label row's end and
  the slider's `aria-valuetext`), `disabled`. The arrows move by
  `step`, PageUp and PageDown (and Shift with an arrow) by ten steps,
  Home and End to the limits; the thumb has a 44 px tall row on phones.
  Native attributes reach its range input after hydration (an `id` names
  the thumb's box: Base UI keeps the input's own, which its label points
  at).
- `Select` options may carry a `group`: consecutive options with one
  group are listed under its label (small capitals, a hairline between
  groups); the arrows and type-ahead skip the labels. `loadError`
  (`label`, with `retryLabel` and `onRetry`, as Combobox's) is a list
  that could not be read: the trigger shows an error mark and is
  described by the label; the popup says it in place of the options
  (a small dialog named by it, not a listbox) with the retry, focused
  as it opens; without `onRetry` there is none.
- `Combobox` options may carry a `group` (as Select's; a search keeps a
  match under its group and leaves out a group with none) and a
  `leading` mark (a source's `ConnectorMark`) in a 28 px slot before the
  label, decorative (`aria-hidden`), also on the trigger with the
  chosen option; when any option has one, every row keeps the slot, so
  the labels line up. The marks are read from the latest options on
  every render, so a new mark for the same option shows. While a search
  is read, the old rows keep their group labels.
- `SegmentedControl` options may carry an `icon` before the label; with
  `labelHidden` the icon shows alone (an alignment, a chart view) and
  the label is the segment's name and its Tooltip (never a native
  title). `width="full"` takes the container's whole width below 720 px
  with the segments sharing it (a page's view switch on a phone,
  #1303); from 720 px up it keeps its own width.
