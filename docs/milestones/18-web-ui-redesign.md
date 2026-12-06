# Milestone 18 — Web UI redesign

## Outcome

The admin web app looks and feels like one designed product and stays that
way as pages are added. Every page is built from a shared component set in
`packages/ui`, inside a new shell with three areas (Build, Data, Admin), a
search that also opens things and runs actions, and light and dark themes.
Layouts are checked automatically at four sizes, in both languages, both
themes and three browsers.

Design: [ADR 0033](../decisions/0033-web-ui-foundation.md) and the
[design spec](../superpowers/specs/2026-12-06-web-ui-redesign-design.md),
with a [clickable mockup](../superpowers/specs/assets/2026-12-06-web-ui-mockup.html)
(invented data, not code to reuse). It supersedes the admin parts of
[ADR 0018](../decisions/0018-signal-design.md). GitHub milestone
"18 Web UI redesign".

## Dependencies

- Milestone 09.3 (Signal design): the admin this replaces, and the TV
  surfaces this leaves alone.
- Milestone 09.1 (internationalisation): every new string in English and
  German.

## Delivery

The work lands on the long-lived branch `redesign/web-ui`. Each task is one
issue and one PR into that branch. `main` keeps deploying the current UI
until every stage is done, then the branch is merged in one step. The
branch takes `main` at least at every stage boundary.

## In scope

- `packages/ui`: tokens, Tailwind theme, light and dark themes, primitives
  and composed components, with a gallery page that shows all of them
- The app shell: area switcher, per-area menu, workspace switcher, account
  menu, bell, phone drawer
- Global search, the command palette and in-bar notifications
- Every admin page rebuilt on the components, and the old CSS removed
- Visual and behaviour checks: sizes, languages, themes, browsers,
  accessibility

## Out of scope

- The Studio editor's own panels, and anything rendered on TV, kiosk or the
  Studio canvas (separate later project)
- The activity feed behind the bell (separate project, likely with
  milestone 14)
- Full-text search inside data
- The final logo, typeface and accent colour
- Changing any URL

## Stages

1. **Foundation and shell.** Components, shell, search and notifications,
   gallery and visual checks. Detailed below.
2. **Data area.** Its pages rebuilt on the components. Starts with a design
   session for the data table, detail page, wizard and whole-page states.
3. **Build area.** Its pages rebuilt.
4. **Admin area**, plus login, onboarding and account pages.
5. **Cleanup and merge.** The last old CSS removed, the full checks run, the
   integration branch merged to `main`.

Issues for stages 2 to 5 are filed when each stage is designed.

## Issues, stage 1

Plan:
[foundation and shell](../superpowers/plans/2026-12-06-web-ui-foundation-shell.md).

| #     | Issue                                             | Depends on          |
| ----- | ------------------------------------------------- | ------------------- |
| #1039 | Decision record, milestone and integration branch | –                   |
| #1040 | Tokens, Tailwind, themes and package wiring       | #1039               |
| #1041 | Gallery and the visual check harness              | #1040               |
| #1042 | Display and action components                     | #1041               |
| #1043 | Form components                                   | #1042               |
| #1044 | Layers and the confirmation dialog                | #1042               |
| #1045 | Navigation config for the three areas             | #1040, #1042        |
| #1046 | The new shell                                     | #1042, #1045        |
| #1047 | Workspace switcher, account menu and bell         | #1043, #1044, #1046 |
| #1048 | Notifications in the search pill                  | #1046               |
| #1049 | Command palette                                   | #1044, #1047, #1048 |
| #1050 | Page frame                                        | #1042, #1044, #1046 |
| #1051 | Stage 1 close-out                                 | all above           |

## Security invariants

- No new request carries data across workspaces. The palette reads only
  list endpoints the app already calls, with their existing permission
  checks.
- The content security policy does not loosen: fonts from `'self'`, no CDN,
  and no inline script beyond what the existing policy allows.
- The web build stays identical with and without `NETRICS_*` values, and no
  `NEXT_PUBLIC_*` variable is added.

## Verification

- Stage 1: the full matrix of 48 combinations (four sizes, two languages,
  two themes, three browsers) on the gallery and the shell states, plus
  the 320 px no-overflow check and automated accessibility checks.
- Text contrast of at least 4.5:1 in both themes, and every control
  operable by keyboard.
- The 61 e2e journeys are green again by the end of the stage that rebuilds
  their pages, with selectors on roles, labels and test ids.
- TV, kiosk and Studio canvas tests and the tvOS test vectors pass at every
  stage.
- With `prefers-reduced-motion`, nothing animates.

## Exit gate

On `main`, every admin page is built from `@netrics/ui` and none uses the
old CSS; no journey is marked as an expected failure; the full visual
matrix is green; and the owner has walked the app in both themes and both
languages on a phone, a tablet and a desktop.
