# Web UI redesign, stage 4: the Admin area, sign-in and first run

Written 2026-12-21 against `redesign/web-ui` at a45ce248. The owner's
answers of that day are recorded under "Owner decisions, 2026-12-21" and
built into every section; no question is left open.

Stage 4 of the web UI redesign
(`docs/superpowers/specs/2026-12-06-web-ui-redesign-design.md`, milestone 18).
That spec and the designs of stage 2
(`docs/superpowers/specs/2026-12-08-web-ui-data-area-design.md`) and stage 3
(`docs/superpowers/specs/2026-12-13-web-ui-build-area-design.md`) stay
binding: tokens, layers, shell, testing, the page patterns of
`packages/ui/README.md` ("Page patterns") and the rule that pages are built
only from `@netrics/ui`. This document adds what stage 4 decides.

Paths below are relative to the repository root; `ws/` stands for
`apps/web/src/app/workspaces/[workspaceId]/`, `web/` for `apps/web/src/`.

## Intent

Every page that is not Build or Data is rebuilt on the foundation of stages
1 to 3, and its old CSS is deleted: the Admin area (Team, Projects,
Settings), everything a person sees before they are in a workspace (sign
in, sign up, first setup, password reset, an invitation, naming the first
workspace), the pages outside a workspace (account, status, the pairing
page's frame, not found, errors), the old top navigation and the new
deployment notice.

Why more than a reskin: these are the pages where the product is met for
the first time and where its most sensitive actions live, and today they
are its oldest part. Sign-in is a 360 px card with a coloured dot for a
logo. The first run is a second, older product: its own rail, its own
source catalogue beside the one stage 2 built, a how-to list in place of
the pairing flyout stage 3 built. The account page, the status page and
the pairing page sit in a third frame (a text link bar) that shares
nothing with the shell. Team is one card in which a role changes the
moment a `<select>` moves, with no question asked. Settings is five small
forms with five Save buttons and three cards that only link elsewhere. No
journey opens a sign-in, sign-up, reset, invitation or account page: every
journey signs up through the API.

Owner decisions that bind this stage (standing, 2026-12-06, 2026-12-08,
2026-12-13, 2026-12-20):

- "Transition the interface into 2026 and not this AI slop kind of thing":
  modern, attention to detail, usable, consistent, smooth, native feel,
  reusable components, clean architecture, quality over quantity.
  Restructure, not reskin: weak layouts are rethought.
- No mockup rounds. The pages are built with the builder's best defaults and
  the owner adjusts on the running app. This document therefore decides;
  product-level defaults are listed under "Decided in the owner's name".
- Content uses the width of the window; forms keep a readable column.
  Flyout for create and edit (lifecycle from `web/components/form-flyout.tsx`),
  modal for confirmations, every dirty editor registers a leave guard.
  Notifications in the search pill.
- Pages are built only from `@netrics/ui`; no page CSS; a missing component
  or variant goes into the package and its gallery first. `PageHeader`
  actions are data. At most one `Banner` per page. Card grids two columns on
  tablets.
- No function is lost. German says "du"; both languages complete. Dark and
  light; four sizes; three browsers.
- TV mode, kiosks and the Studio canvas are not touched; the `tv-safety`
  baselines must not change. The Studio is stage 5.
- Security rules, which weigh more here than in any stage before: tenant
  isolation twice (RLS and explicit `workspace_id` predicates); secrets never
  in logs, errors, API responses or the repository; a token or key is shown
  once; destructive and privilege-changing actions get a confirmation that
  names what happens; the auth pages weaken no existing protection (see
  "Protections that exist and are kept").
- Nothing private or production-specific in this public repository.

## Owner decisions, 2026-12-21

The design was put to the owner with eight questions. The owner answered
six; the option names are quoted verbatim.

1. **The brand: "Real logo, ink accent".** The Flap logo from
   netrics-so/brand replaces the placeholder everywhere (the shell, the
   entry frame, the site frame, the favicon); the accent stays ink; Signal
   orange lives in the logo only. That repository's `BRAND.md` is followed:
   copies by hand, no sync. See "What the logo settles" below.
2. **Confirming an email address at sign-up: "Hard gate".** No workspace
   can be created until the address is confirmed. A deliberate change of
   scope: this stage changes the API, its contract and the schema. See
   "Confirm your address" and "Server and API changes".
3. **Terms and privacy on sign-up: "Checkbox that must be ticked".** Shown
   and required only when the installation sets both addresses; checked on
   the server; the time and the two addresses are stored. Also on the
   invitation's sign-up.
4. **An "Activity" page: "Not now, #978 builds it".** A non-goal.
5. **Demo data in a new workspace: "Box stays ticked".**
6. **The public status page: "Unchanged".**

Questions 6 (deleting a project) and 7 (an invitation link while mail
works) were not put to the owner; both are decided in the owner's name
with the option the design recommended ("Decided in the owner's name").

Put to the owner after the builder check, on the same day:

- **The design as a whole: "Approved, write the plan".**
- **Sign-up and an address that has an account: "Keep the session".**
  Sign-up still signs the person in, and its form keeps saying when an
  address has an account (see "Protections" and "Server and API changes").

For the merge (stage 5 inherits this): branch protection on `main` is
wanted before the redesign merges; the builder prepares the rule, the
owner confirms it in GitHub.

### What the logo settles

Stage 1 left three things open "until the logo exists" (the redesign
spec's "Theme options stay open", ADR 0033 section 5): the logo itself (a
placeholder mark in `web/components/shell/logo.tsx`), the typeface and the
accent. For the last two it built a decision aid: the gallery's look
switcher (`app/gallery/look-switcher.tsx`), three candidate typefaces
self-hosted for the gallery only (`web/fonts/candidates/`: Figtree, Geist,
Onest), five candidate accents, and `data-accent-buttons` on `<html>`.

All three are fixed now:

- **Logo:** the Flap symbol and wordmark, from copies of netrics-so/brand's
  files.
- **Typeface:** Manrope. `BRAND.md` names it as the brand's typeface and
  the app already ships it.
- **Accent:** none. `--accent` equals ink and primary buttons are ink.
  `--accent` and `--on-accent` stay single tokens, so a later change is
  still one line.

So the decision aid goes in this stage: the look switcher, its catalog
text, the candidate fonts and their loading on the gallery page, the
`data-accent-buttons` contract and the paragraph about it in
`packages/ui/README.md` ("Tokens"), and the lint exception that let the
switcher hold raw colours. The redesign spec's "Theme options stay open"
and "Open, for later stages: final logo, typeface and accent", ADR 0033's
"stay open until the logo exists" and the milestone's out-of-scope line
get a note that says what was decided and when.

The web app has no favicon and no app icon today (no `app/icon.*`, no
`public/`). The stage adds what `BRAND.md` lists for the web: the favicon
(`assets/web/favicon.svg`, with `assets/web/favicon.ico` for old browsers) and the
apple-touch icon (`assets/web/apple-touch-icon.png`). No web manifest and no maskable icons: the admin is not
an installable app, and adding one is a product step nobody asked for.

## Goals

- Two frames for everything outside a workspace, both built from the
  package and the brand: the **entry frame** (before a person has a
  workspace: the six auth pages and "Name your workspace") and the **site
  frame** (signed-in pages that belong to no workspace: account, status,
  the pairing landing page, not found). `web/components/nav.tsx`,
  `app/(site)/layout.tsx`'s text bar, the auth card and the onboarding rail
  go.
- One first run, in one path, made of the real things: sign up, name the
  workspace, land in the shell on the Overview, whose "Get started" card
  (stage 3) leads through Add source (stage 2), New dashboard and Pair a
  screen (stage 3). The second source catalogue and the how-to step go.
- The Admin area on the patterns the other two areas use: Team and Projects
  are list pages with flyouts, Settings is one form with one Save and a
  danger zone. Every change of a person's access asks first and names what
  happens.
- Everything a person is told once (an invitation link without mail) is
  shown once, said to be shown once, and never put in a URL, a notice or a
  log.
- No page CSS left for these pages: `app/styles/auth.css` is deleted,
  `LEGACY_WEB` holds no stage 4 entry, and `globals.css` keeps only what
  the Studio and the dashboard surfaces read (stage 5).
- An address is proven before it owns a workspace: on an installation
  that can send mail, a new account confirms its address before it can
  create one. On an installation that publishes terms, an account exists
  only with a recorded acceptance.
- The brand is the real one: the Flap logo, Manrope, ink as the accent,
  and the gallery's decision aid removed.
- Journeys exist for the auth flows for the first time, written against
  today's pages before they are rebuilt, so the rebuild is proven to keep
  redirects, messages and limits.
- Every page works at the four sizes, in both languages and themes, by
  keyboard, with a password manager, and passes axe. Existing URLs stay.

## Non-goals

- The Studio editor and anything drawn on a dashboard surface. The kiosk
  (`app/(site)/kiosk`) is moved out of the site layout untouched (see
  "Boundaries"); not one of its rules or its markup changes.
- New ways to sign in: social login, passkeys, two-factor, a list of
  sessions (#974), single sign-on (#975), SCIM (#976). None exists in the
  code today (the auth client exports `signIn`, `signUp`, `changePassword`,
  `requestPasswordReset`, `resetPassword` only), so there is no page to
  rebuild. The frames are built so those pages fit later.
- Refusing sign-in to an unconfirmed account. The gate is on creating a
  workspace, not on the session (see "Server and API changes" for why).
- Asking existing accounts to confirm, or to accept terms. Accounts made
  before this change count as confirmed and carry no acceptance.
- Asking again when the terms' addresses change, a history of acceptances,
  and removing accounts that never confirm. Named under "Server and API
  changes" so nobody adds them quietly.
- Resending an invitation, transferring ownership (#973), instance
  settings.
- An audit log page ("Activity"). Owner decision 4: #978 (milestone 15)
  builds it, with names, filters and export. The endpoint stays unused by
  the web app.
- API keys, tokens, billing, plans, a roles editor: none exists. The four
  roles are fixed (`packages/domain/src/authorization.ts`).
- Changing a person's name or email (no endpoint; `PATCH /v1/me` takes the
  language only).
- Deleting a project in the app (decided in the owner's name).
- API, contract or schema changes beyond the two the owner asked for
  (address confirmation, terms acceptance). "Server and API changes" lists
  them whole, and what was left out on purpose.
- Changing any URL. `/welcome` keeps answering (it redirects).

## Anti-goals

- A template login card: a centred box on a grey page with a logo above it.
- Marketing on the sign-in page: no invented customer quotes, feature
  bullets, gradients, illustrations of people. The brand pane shows the
  brand's own asset and one sentence.
- A second way to do anything the app already does: no connector cards
  outside Add source, no pairing instructions outside the pair flyout, no
  workspace form that differs between first run and "New workspace".
- A role, a membership or a workspace changing without a question that
  names it.
- A message that tells a stranger whether an address has an account, where
  today's does not (see "Protections").
- A secret in a URL written by this stage, in a notice, or kept in the page
  after it was shown.
- A page that restyles a component locally, or a new stylesheet.
- Baselines of TV mode, kiosk or Studio canvas changing.
- More than 340 new baselines (see "Testing").

## Today's Admin area, auth pages and pages outside the shell

What the shell's Admin menu lists (`web/lib/app-nav.ts`, `ITEMS`, group
"workspace"): Team (`team`), Projects (`settings/projects`), Settings
(`settings`). Nothing else: there is no page for roles, API keys, billing
or an audit log. The API has an audit log (`GET
/v1/workspaces/:id/audit-events`, `audit:view`, the newest 100 events) and
a project delete (`DELETE …/projects/:projectId`, `projects:delete`);
`web/lib/api.ts` calls neither. The palette adds one Admin action
(`web/lib/commands/built-in.ts`): "Invite a teammate"
(`team#invite-email`). The account menu
(`web/components/shell/account-menu.tsx`) links to `/settings/account` and
`/status`, both outside the shell. The workspace switcher's "New
workspace" leaves the shell for `/?new=1`.

Four route groups hold the rest, each with its own frame:

- `app/(auth)`: `layout.tsx` draws a dot, the word "netrics" and a 360 px
  card (`auth.css`).
- `app/(onboarding)`: `/` and `ws…/welcome`, each inside
  `web/components/onboarding/onboarding-frame.tsx` (a 260 px step rail).
- `app/(site)`: `layout.tsx` renders `web/components/nav.tsx` (brand dot,
  "Status", the person's name or "Sign in") above `main.container`
  (720 px). It wraps the account page, the status page, the pairing page
  (rebuilt in stage 3) and, by accident of the folder, the kiosk, whose
  fixed surfaces cover the bar.
- No `not-found.tsx`, `error.tsx` or `global-error.tsx` exists above the
  workspace: a workspace id the person is not a member of
  (`requireMembership` calls `notFound()` in the workspace layout) and any
  unknown URL show Next's unstyled default.

### Routes and components

| Route                        | Files                                                                                                                                                                 | What a person can do                                                                                                                                                                                                                                                                                | Server                                                                                                                                 | What is weak                                                                                                                                                                                                                              |
| ---------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/login`                     | `(auth)/login/page.tsx`, `login-form.tsx`                                                                                                                             | Sign in with email and password; "Forgot password?"; "Create one" while sign-up is open. Signed in already: on to `next`. Setup pending: on to `/setup`.                                                                                                                                            | `POST /api/auth/sign-in/email` (better-auth through the same-origin rewrite), `get-session`, `GET /v1/setup-status` (`getSetupStatus`) | Bare `input`, `button.primary`, `div.error` without a role. No way to show the password. The error does not take the focus. The "logo" is a dot.                                                                                          |
| `/signup`                    | `(auth)/signup/page.tsx`, `signup-form.tsx`                                                                                                                           | Create an account (name, email, password of 8 or more); a "sign-up is closed" text instead, on a closed installation. Then `/`.                                                                                                                                                                     | `POST /api/auth/sign-up/email`                                                                                                         | As above. The password rule is not said until it is broken. "Register for netrics" as the only subline.                                                                                                                                   |
| `/setup`                     | `(auth)/setup/page.tsx`, `setup-form.tsx`                                                                                                                             | On a new closed installation: create the first account with the setup token (`?token=` prefills it).                                                                                                                                                                                                | sign-up with the header `x-netrics-setup-token`                                                                                        | The token hint is a paragraph under the button.                                                                                                                                                                                           |
| `/forgot-password`           | `(auth)/forgot-password/page.tsx`, `forgot-password-form.tsx`                                                                                                         | Ask for a reset link; the same answer whether or not the address has an account.                                                                                                                                                                                                                    | `POST /api/auth/request-password-reset`                                                                                                | The answer replaces the form as a bare `div.notice`; no way back to the form for a mistyped address.                                                                                                                                      |
| `/reset-password`            | `(auth)/reset-password/page.tsx`, `reset-password-form.tsx`                                                                                                           | With the emailed link's `?token=`: set a new password (typed twice). Invalid, used or missing link: say so, offer a new one.                                                                                                                                                                        | `POST /api/auth/reset-password`                                                                                                        | Three end states as loose `div`s.                                                                                                                                                                                                         |
| `/invite/[token]`            | `(auth)/invite/[token]/page.tsx`, `invitation-actions.tsx`                                                                                                            | See the workspace, the role and the invited address. Signed out: create the account for that address and join. Signed in as that address: accept. Signed in as another: sign out. Used, withdrawn, expired, unknown: say so.                                                                        | `GET /v1/invitations/:token` (public), sign-up with the header `x-netrics-invitation-token`, `POST /v1/invitations/:token/accept`      | The role as a `role-badge` inside a sentence. The wrong-account case is a paragraph and an unstyled button.                                                                                                                               |
| `/`                          | `(onboarding)/page.tsx`, `create-workspace-form.tsx`                                                                                                                  | Without a workspace: name the first one, with "Add demo data and a sample dashboard" ticked. With workspaces: redirect to the first (carrying `?oauth=`). `/?new=1`: the same form for one more workspace.                                                                                          | `GET /v1/workspaces`, `POST /v1/workspaces` (`withDemo`)                                                                               | No way to sign out from here. An OAuth outcome that arrives without a workspace is dropped. "New workspace" from the switcher leaves the shell.                                                                                           |
| `ws/welcome`                 | `(onboarding)/workspaces/[workspaceId]/welcome/page.tsx`, `components/onboarding/source-step.tsx`, `screen-step.tsx`, `onboarding-frame.tsx`, `web/lib/onboarding.ts` | Step 2: pick a connector, a custom API or the demo; "Continue with …" opens Add source (or the builder); "Skip, use demo data" adds the demo. Step 3: three lines on how pairing works, "Connect a TV" (`/devices/approve`), "Open my dashboard".                                                   | `listConnections`, `listDashboards`, `listConnectors`, `POST /v1/workspaces/:id/demo`                                                  | A second catalogue of sources, drawn with letters for logos. The screen step explains a flow instead of opening it, and leads to the page outside the shell. After it the person is dropped on a dashboard; nothing says what is left.    |
| `ws/team`                    | `team/page.tsx`, `members-manager.tsx` (345 lines)                                                                                                                    | See members; change a role (a `<select>` that saves on change); remove a member (a confirmation that only repeats the name); see open invitations with inviter and expiry; revoke one (no question); invite by email and role; without mail, the invitation link appears once in a read-only input. | `listMembers`, `listInvitations`, `PATCH/DELETE …/members/:userId`, `POST/DELETE …/invitations`                                        | One card. A role change is one stray click, without a question, on the most sensitive control of the app. A member cannot leave (the API allows it). Nothing explains what a role may do. Errors as a `div` per row. Hand-written header. |
| `ws/settings/projects`       | `settings/projects/page.tsx`, `project-list.tsx`, `ws/create-project-form.tsx`                                                                                        | Create, rename (inline form in the row), archive (at once, no question), unarchive.                                                                                                                                                                                                                 | `listProjects`, `POST …/projects`, `PATCH …/projects/:id`, `…/archive`, `…/unarchive`                                                  | "Back to settings" although the menu has it. Results as a `p.notice` under the list. Archive hides a project's dashboards and sources everywhere and asks nothing.                                                                        |
| `ws/settings`                | `settings/page.tsx`, `rename-workspace-form.tsx`, `time-zone-form.tsx`, `screen-language-form.tsx`, `display-currency-form.tsx`, `delete-workspace.tsx`               | Name, time zone (a `<select>` of about 400 zones), screens' language, display currency, delete the workspace (type its name). Three cards that only link to Projects, Themes and Team.                                                                                                              | `getWorkspace`, `getCurrencyConversion`, `PATCH /v1/workspaces/:id`, `POST …/delete`                                                   | Four forms with four Save buttons for one `PATCH` that takes all four fields. No leave guard. A role that may not change settings sees one sentence and no values.                                                                        |
| `/settings/account`          | `(site)/settings/account/page.tsx`, `account-forms.tsx`                                                                                                               | See name and email; set the language; see memberships with roles; change the password (signs other sessions out); sign out.                                                                                                                                                                         | `GET/PATCH /v1/me`, `POST /api/auth/change-password`, sign-out                                                                         | Outside the shell, in the text-link frame, with no way back but the brand dot. Five cards of old classes. Known gap: the sign-out error is tested through its hook only.                                                                  |
| `/status`                    | `(site)/status/page.tsx`, `rendered-at.tsx`                                                                                                                           | Public: web and API version and commit, API live and ready, database, "Checked at".                                                                                                                                                                                                                 | `fetchApiHealth`                                                                                                                       | Old rows and coloured dots.                                                                                                                                                                                                               |
| `/devices/approve`           | `(site)/devices/approve/**` (stage 3)                                                                                                                                 | The QR landing page for pairing.                                                                                                                                                                                                                                                                    | –                                                                                                                                      | Its page is rebuilt; its frame is still the text-link bar.                                                                                                                                                                                |
| `/oauth/[provider]/callback` | `app/oauth/[provider]/callback/route.ts`, `web/lib/oauth-callback.ts`                                                                                                 | Nothing to see: relays the provider's answer to the API and answers 303 to an app path.                                                                                                                                                                                                             | `POST /v1/oauth/:provider/callback`                                                                                                    | Nothing. Listed in `LEGACY_WEB` as a folder although it holds no markup.                                                                                                                                                                  |
| every page                   | `web/components/deploy-watcher.tsx`, `web/lib/deploy-skew.ts`                                                                                                         | Told that a new version is there: "reloading" for 2.5 s, or "loads with your next page" while typing.                                                                                                                                                                                               | `/healthz`                                                                                                                             | A `div.deploy-notice` of old tokens, fixed at the bottom, over every frame.                                                                                                                                                               |

Not there, although the brief names them: two-factor, email confirmation,
OAuth sign-in, API keys, billing, an audit page. "Non-goals" says where
each stands.

### Protections that exist and are kept

Recorded from the code so that no task trades one away. Each has a test in
"Testing".

- **Rate limits** are the server's, per client address, stored in the
  database (`apps/server/src/auth/rate-limit.ts`): sign-in 10 a minute,
  sign-up 20 in 10 minutes, reset request 5 in 15 minutes, reset 10 in 15
  minutes, change password 5 a minute, everything else 100 a minute. The
  pages only word the 429 (`authErrors.tooManyAttempts`, which the reset
  request uses too since Task 13; the confirm step's mail budget is
  `confirmAddress.tooMany`). No page retries by itself.
- **`next`** is read on `/login` only, through `safeNextPath`
  (`web/lib/next-path.ts`: a path that starts with one `/`, no `//`, no
  backslash; hardened since against control characters and other values that
  would leave the site, see "While building"). Sign-in replaces the history
  entry, so Back does not return to a sign-in page that would send the
  person on again.
- **Enumeration.** Forgot-password gives the same answer for every address.
  Sign-in has one message for an unknown address and a wrong password
  (`invalidCredentials`). better-auth's own English messages are never
  shown and no input is echoed (`web/lib/auth-errors.ts`). An invitation's
  preview shows the token's holder the workspace's name, the invited
  address, the role and the state, nothing else. A workspace the person is
  not a member of answers like one that does not exist. One leak exists and
  stays: sign-up says "An account with this email already exists". The
  hard gate does not close it, because sign-up still signs the person in
  (see "Server and API changes"); closing it means no session before
  confirmation, which the owner declined ("Keep the session", 2026-12-21).
- **Sessions.** The session is a first-party cookie set by the API through
  the same-origin `/api/auth/*` rewrite; no token is held by script. A
  signed-in person who opens `/login`, `/signup` or `/setup` is sent on.
  Changing or resetting a password signs every other session out.
  Signing out forgets this tab's unsaved custom API builders and asks
  first on a page with unsaved work (`web/lib/use-sign-out.ts`).
- **Tokens.** The setup token goes in a request header, works once and
  only while no account exists. An invitation's token is stored hashed, is
  bound to one address, and an emailed link proves the mailbox. Without
  mail the link is in the create answer once and nowhere after. A reset
  link lives one hour and may lead only to the web origin.
- **The OAuth callback** answers 303 to a relative path the API names,
  with `Referrer-Policy: no-referrer` and `Cache-Control: no-store`, and
  logs no query.
- **Headers** (`apps/web/next.config.ts`): the CSP with `form-action
'self'` and `frame-ancestors 'none'`, `X-Frame-Options: DENY`.
- **Deleting a workspace** asks for its name, which the server compares
  again; the last workspace is refused; a full page load follows.
- **The last owner** cannot be removed or demoted (a database trigger;
  409 `last_owner`).
- **Roles**: who may grant, change and remove what is `canManageMember`
  (`packages/domain`); the page only hides what the server would refuse.

### Legacy CSS and lint entries held by these pages

- `apps/web/src/app/styles/auth.css` (471 lines): imported by
  `(auth)/layout.tsx`, `(onboarding)/page.tsx` and the welcome page. The
  auth card and the whole onboarding.
- `apps/web/src/app/globals.css` (1,530 lines), what these pages use: the
  Signal tokens they read, `.container`, `.subtitle`, `.nav`, `.nav-brand`,
  `.nav-links`, `.brand-dot`, `.section-label`, "Copyable one-time links"
  (`.copy-link`), "Inline checkbox with its label" (`.checkbox`), "New
  deployment notice" (`.deploy-notice`), "Projects (#640)" (`.projects-*`),
  "Area pages" (`.page-header`, `.page-meta`), `.role-badge`, `.inline`,
  and the shared bare classes (`card`, `row`, `label`, `value`, `field`,
  `stack`, `actions`, `notice`, `error`, `muted`, `help`, `meta`, `dot`,
  `danger`, `primary`, `link-button`, `visually-hidden`).
- `LEGACY_WEB` (`eslint.config.mjs`), the entries marked stage 4:
  `app/(auth)/**`, `app/(onboarding)/**`; of `app/(site)`:
  `kiosk/kiosk-view.tsx`, `kiosk/page.tsx`, `layout.tsx`,
  `settings/account/account-forms.tsx`, `settings/account/page.tsx`,
  `status/page.tsx`, `status/rendered-at.tsx`; `app/oauth/**`; of the
  workspace: `settings/delete-workspace.tsx`,
  `settings/display-currency-form.tsx`, `settings/page.tsx`,
  `settings/projects/page.tsx`, `settings/projects/project-list.tsx`,
  `settings/rename-workspace-form.tsx`, `settings/screen-language-form.tsx`,
  `settings/time-zone-form.tsx`, `team/**`, `create-project-form.tsx`;
  `components/onboarding/**`, `components/deploy-watcher.tsx`,
  `components/nav.tsx`.
- Tests that assert the old markup: `(auth)/auth-forms.test.tsx`,
  `(auth)/login/login-form.test.tsx`,
  `components/onboarding/onboarding.test.tsx`,
  `settings/settings-i18n.test.tsx`,
  `settings/projects/project-list.test.tsx`,
  `(site)/settings/account/account-forms.test.tsx`,
  `web/project-navigation.test.tsx` (where it renders these pages), and
  the journeys `projects-journey`, `workspace-delete-journey`,
  `shell-menus`, `shell-palette`, `shell-navigation`, `overview-journey`
  and `screen-journey` (its signed-out pairing cases pass through
  `/login`).

## Approaches

Three shapes for the stage were considered.

**A. Page for page.** Keep each page's structure and frame: the centred
auth card, the onboarding rail with its two steps, the slim site layout,
Team as one card, Settings as stacked forms. Replace markup with
components. Cheapest, and the smallest risk to the few journeys there are.
It keeps three frames beside the shell, the second source catalogue, the
role `<select>` (now a package `Select`, still one click from a privilege
change), and a first impression that is a template card with our logo on
it.

**B. Two frames and one spine (chosen).** Everything outside a workspace
gets one of two frames: the entry frame for a person who has no workspace
yet (auth and "Name your workspace"), the site frame for a signed-in
person on a page that belongs to no workspace. The first run stops being a
product of its own: after the workspace has a name the person is in the
shell, and the Overview's "Get started" card is the path, each step opening
the real flow. The Admin area takes the list, flyout and settings patterns
of stages 2 and 3, and every access change goes through a flyout and a
question. The cost: `welcome` becomes a redirect and its journeys' steps
change, the Overview (a stage 3 page) changes its "Get started" rule, a
stage 3 page (`/devices/approve`) retakes its baselines in the new frame,
and the kiosk moves to a route group of its own.

**C. Everything into the shell.** Account and status become pages of the
Admin area (a "You" group), onboarding becomes a `WizardFrame` inside the
shell with the real flows embedded as its steps, and only the six auth
pages stay outside. One frame less. But `/settings/account` and `/status`
carry no workspace, so the shell would need a "current workspace" for them
or the URLs would move (a non-goal); a person without a workspace has no
shell to be in; `/status` is public; and a wizard that embeds Add source,
New dashboard and Pair a screen is a second copy of three flows, which is
what stage 3 removed from the Build area.

B is chosen. It removes every one-off frame instead of re-cladding it, it
puts the new person into the real product one field after sign-up, and it
adds no route.

Order inside the stage, as before: a safety net first (here that includes
writing the auth journeys that never existed), then the package and the
frames, then the pages in three lanes, then the deletion of the old CSS.

## Page patterns used

Reused as they are (`packages/ui/README.md`, "Page patterns"): the list
page (`Page width="full"`, `PageHeader`, filter tiles, `Toolbar`,
`DataTable`), flyout as URL state (`useFlyoutParam`, `GuardedFlyout`,
`form-flyout.tsx`), page states (`PageState`, the page's own skeleton),
URL state (`useListQuery`, `useUrlState`, `HashRedirect`),
`useConfirmation`, the notice API, forms in a column of at most 720 px.

Three patterns are new in this stage and join that README section:

- **Entry frame.** The frame of a page for a person without a workspace.
  Two panes from 1,020 px: the form pane at the start (the logo at its top,
  one form, a quiet footer), the brand pane at the end. One column below.
  One `h1`, one form, one primary button of the form's width, at most one
  `Banner` above the fields for what belongs to no field. A finished state
  (a link was sent, a password was set) replaces the form inside the same
  pane as a `PageState` at heading level 1, with the way on as its action.
  An entry page never shows data of a workspace and has no menu.
- **Site frame.** The frame of a signed-in page that belongs to no
  workspace: the shell's top bar without area switcher and search (logo,
  "Back to the app", the account menu, or "Sign in" for a visitor), and the
  shell's content container, without a left menu. Inside it a normal
  `Page`. Results are said in the notice bar at the bottom at every width,
  since there is no search pill.
- **Settings page.** `Page` of default width, `PageHeader` whose primary
  action is the one Save ("Save changes", disabled with "No changes to
  save." while clean, pinned with the compact header), `Card`s in a column
  of at most 720 px, one request for the whole form, a leave guard, and a
  last `Card tone="danger"` for what cannot be undone. A role that may not
  change the settings sees the same cards as a `KeyValueList` and one line
  that says who can.

Two existing rules are sharpened for this stage and written into the
README:

- **A change of access asks.** Granting, changing or taking away a role,
  removing a member, leaving, withdrawing an invitation, archiving a
  project and deleting a workspace go through `useConfirmation`. The
  question's title names the person or thing and the change ("Make Dana
  Müller an admin?"); its text says what they can do afterwards or what
  stops working; the button repeats the verb. A control that changes access
  on `change` (a select in a row) is not built.
- **Shown once.** A value the server gives a single time is shown in a
  `CodeBlock` with Copy inside the flyout that made it, under a sentence
  that says it is shown once; the flyout turns into a done state with one
  button; closing before Copy was pressed asks; the value is held in that
  component's state only (never URL state, a notice, `sessionStorage` or a
  log) and is dropped when the flyout closes.

Which shape a page takes:

| Page                                       | Frame | Shape                               | Create and edit                |
| ------------------------------------------ | ----- | ----------------------------------- | ------------------------------ |
| Sign in, sign up, setup, reset, invitation | entry | one form                            | –                              |
| Name your workspace                        | entry | one form                            | –                              |
| Team                                       | shell | two tables (members, invitations)   | invite: flyout; member: flyout |
| Projects                                   | shell | table with tiles                    | flyout                         |
| Settings                                   | shell | settings page                       | in place, one Save             |
| New workspace                              | shell | –                                   | flyout from the switcher       |
| Account                                    | site  | settings page without a common Save | in place, per card             |
| Status                                     | site  | facts                               | –                              |
| Pairing landing, not found, error          | site  | `Card` / `PageState`                | –                              |

## The pages

Permissions are named as the code checks them (`can(role, …)`,
`canManageMember`). A control the role may not use follows the package
rule: visible with `disabledReason` where the member would look for it,
absent only where a whole section does not apply.

Copy principles, in addition to stage 3's: the product's name is always
lowercase, also at the start of a sentence (brand rule); a sign-in page
says what will happen, not what went wrong with the person ("That email
and password do not match an account.", as today); a role is always named
with what it may do; nothing on an entry page is phrased as a promise the
code does not keep. German addresses the reader with "du". New strings go
into the existing catalogs (`messages/auth`, `account`, `settings`,
`workspace`, `shell`); keys no page reads any more are deleted in the
page's task.

### The entry frame (`EntryFrame`, used by `app/(entry)/layout.tsx`, which also holds `/`)

Purpose: the first thing a new person sees. It has to look like the
product they are about to use (its type, its radii, its ink buttons, its
themes) and carry the brand, and then get out of the way of one form.

Brand: netrics-so/brand's `BRAND.md` is the rule. The frame uses the
package's new `Logo` (see "New and extended components"), drawn from
copies of that repository's files: the horizontal lockup in the form pane,
"the name in tiles" (`netrics-board`, which `BRAND.md` assigns to headers
and the TV splash) in the brand pane. The idea behind the logo is the
product's promise in one picture: a split-flap tile, the wall display that
updates itself. The pane shows that and one sentence, nothing else.
Signal orange appears in the logo and nowhere else on the page: buttons,
links and focus rings are ink.

Layout:

- **Wide and laptop (from 1,020 px).** Two panes, full window height, no
  outer margin, as the shell. The form pane at the start is `surface`,
  34 rem wide; the brand pane takes the rest.
  - Form pane, top to bottom: the logo (horizontal lockup, 132 px wide,
    with its clear space; a link to `/`) at 40 px from the top and the
    pane's 48 px inline padding; the page's block, 24 rem wide, starting
    at a fixed 22 % of the pane's height (not centred: the title stays in
    place when the form below it grows or an error appears); the footer at
    the bottom: the theme control (light, dark, system, the account menu's
    `ThemeSetting` as a compact row) and "Status" (`/status`). The
    terms are not here: they are a box on the forms that create an
    account. On "Name your
    workspace" the footer's first line says who is signed in and offers
    "Sign out".
  - Brand pane: the brand's graphite in both themes, a brand surface the
    way a dashboard surface is dark whatever the theme. The name in tiles,
    paper on graphite, at most 60 % of the pane's width and never smaller
    than the brand's minimum, optically centred a little above the middle;
    under it one sentence in the paper colour at 70 % ("Your numbers on
    the wall, up to date. Nobody has to touch the screen." / "Deine Zahlen
    an der Wand, immer aktuell. Niemand muss den Bildschirm anfassen.").
    When the page opens, the last tile flips once (the brand's one
    movement, 0.8 s, `motion-safe:` only; still with reduced motion). No
    other content, no link, nothing to tab to; the pane is
    `aria-hidden` and its sentence is not the page's description.
- **Tablet (720 to 1,019 px).** One column on `surface`. A 64 px band with
  the logo at the start of the block's column. The page's block, 26 rem wide, centred, starting
  96 px below the band. The footer at the bottom of the window (or after
  the block when the window is short). The brand pane is not drawn.
- **Phone (below 720 px, to 320 px).** As the tablet with 16 px side
  padding, the block the full width, the band 56 px, the block starting
  32 px below it. Fields are 44 px, the primary button 48 px and the full
  width. With the on-screen keyboard open the focused field and the button
  stay in view (`scroll-padding`, no fixed footer on phones).

The page's block, for every entry page: `h1` (the title, 28 px on laptop,
24 px on phones), one sentence under it, at most one `Banner`, the fields
(`Field` with `Input` or `PasswordInput`), the primary `Button` at the
form's width, then one line of quiet links ("No account yet? Create one").
No border, no card, no shadow around the block: the pane is the card.

Behaviour shared by every entry form (one hook,
`web/components/entry/use-entry-form.ts`):

- Submitting disables the fields and puts the button in its loading state
  with a label ("Signing in…").
- A failure that belongs to a field is that `Field`'s `error` and the
  field takes the focus. One that belongs to no field (wrong email or
  password, too many attempts, the network) is the one `Banner
tone="error"` above the fields, `role="alert"`, and takes the focus; the
  password field is emptied, the email kept.
- Enter submits from any field. Tab order: fields, the field's own link
  ("Forgot password?" after the password, not before it), the button, the
  links below, the footer.
- `autocomplete` is set on every field (`email`, `current-password`,
  `new-password`, `name`, `organization` for the workspace's name; `off`
  for the setup token) and is asserted in tests: a password manager must
  fill and save as it does today.
- A new password is typed once, in a `PasswordInput` with show and hide,
  with "At least 8 characters." as its description from the start. The
  second "Confirm" field of the reset page goes (see "Decided").
- No entry page keeps a value in `localStorage` or `sessionStorage`.

States of the frame itself: there is no loading state (every entry page is
rendered on the server with what it needs); an API that cannot be reached
while the page renders is `PageState kind="error"` in the block with "Try
again" (today the page throws).

### Sign in (`/login`)

Purpose: get a member back to where they were going.

Block: title "Welcome back" / "Willkommen zurück"; sentence "Sign in to
change what your screens show." / "Melde dich an, um zu ändern, was deine
Bildschirme zeigen."; Email; Password (`PasswordInput`, with "Forgot
password?" as the field's action at the label row's end, after the field
in the tab order); "Sign in"; below: "No account yet? Create one" only
while `setup.signup === "open"`.

States and rules, all as today: signed in already redirects to the safe
`next` or `/`; setup pending redirects to `/setup`; success replaces the
history entry with `next`; 429 says "Too many attempts. Wait a few minutes
and try again." in the Banner; a wrong address and a wrong password give
the same Banner. `next` is carried to nothing else: the links to sign-up
and reset do not repeat it.

URL state: `?next=` (read once, through `safeNextPath`).

Against today: the real logo and frame, a password that can be shown, the
error announced and focused, "Forgot password?" no longer between label
and field in the tab order.

### Create account (`/signup`)

Block: title "Create your account" / "Erstelle dein Konto"; sentence "Then
name your workspace and connect a first source." / "Danach benennst du
deinen Workspace und verbindest eine erste Quelle."; Name; Email; Password
(new, with its rule); "Create account"; below: "Already have an account?
Sign in".

Closed sign-up (`setup.signup === "closed"`): no form. `PageState` at level
1 in the block: "Sign-up is closed" with today's sentence ("Accounts on
this installation are created by invitation. Ask an administrator to
invite you.") and "Sign in" as its action.

On an installation that sets both addresses (`terms` in the setup status,
see "Server and API changes"), a `Checkbox` stands between Password and
the button, not ticked: "I agree to the Terms and the Privacy Policy." /
"Ich stimme den Nutzungsbedingungen und der Datenschutzerklärung zu.", the
two names as links to the two addresses (a new tab, `rel="noreferrer"`).
It is `required`; sending without it is the box's own error ("Tick the box
to create your account." / "Setze den Haken, um dein Konto zu erstellen.")
with the focus on it. The form sends the two addresses it showed in the
header `x-netrics-terms-accepted`; the server compares them with its own
and stores them with the time. An installation without the addresses shows
no box and sends no header. A refusal by the server (`TERMS_NOT_ACCEPTED`:
the addresses changed while the page was open) reloads the box with the
new links and says so.

After success: `/`, which is "Confirm your address" on an installation
that sends mail and "Name your workspace" on one that does not.
Errors: an address that has an account is the Email field's error with
today's wording (the existing leak, kept, see "Protections"); a short
password is the Password field's error; 429 and unknown failures the
Banner.

### First setup (`/setup`)

Purpose: the operator of a new closed installation creates the owner
account. Reached from the URL the API prints in its log.

Block: title "Set up netrics" (the name stays lowercase); sentence "Create
the first account. It becomes the owner of your first workspace."; "Setup
token" (`PasswordInput`, `autocomplete="off"`, prefilled from `?token=`,
description: today's hint about the API log and `NETRICS_SETUP_TOKEN`),
Name, Email, Password; "Create owner account".

States: not needed any more redirects to `/login`, signed in to `/`, as
today. A refused token (403) is the token field's error ("The setup token
is invalid or was already used.") with the focus. After success the page
is replaced (`router.replace("/")`, today `push`), so Back does not return
to a URL that holds the used token.

### Forgot password (`/forgot-password`) and new password (`/reset-password`)

**Forgot.** Block: title "Reset your password"; sentence "We email you a
link to choose a new one." / "Wir schicken dir einen Link, mit dem du ein
neues wählst."; Email; "Send reset link"; below: "Remembered it? Sign in".
After sending, whatever the address: `PageState kind="success"` in the
block, title "Check your inbox", description today's sentence ("If an
account exists for that address, we sent a link to reset the password. It
is valid for 1 hour."), actions "Back to sign in" and, quieter, "Use
another address" (the form again, empty). 429 and a request that fails
itself (a server error) are the Banner with the form kept. The API sends
the mail after its answer, so a mail that cannot be sent reaches no page
and the answer comes as fast for every address (Task 13's fix round).

**New password.** Reached with `?token=` from the emailed link (the API
checked it and redirected) or with `?error=`.

- Ready: title "Choose a new password"; "New password" (once, with its
  rule); "Set new password". Success: `PageState kind="success"`,
  "Password changed", "Other sessions were signed out.", action "Sign in"
  (`router.replace`, so Back does not return to the used link).
- Invalid, used, expired (from the query, or the API's answer on submit)
  or no token at all: `PageState kind="error"`, "This link no longer
  works" with today's two sentences for the two cases, action "Request a
  new link", secondary "Back to sign in".

Against today: one password field instead of two; three loose end states
become one component; the way back to the form after a mistyped address.

### Invitation (`/invite/[token]`)

Purpose: join a workspace with the invited address, and never with
another.

The server page reads the preview and the session, as today, and renders
one of five blocks. Every block with a pending invitation opens the same
way: title "Join {workspace}" / "{workspace} beitreten", sentence "You
were invited as {role} with {email}." (the role as plain text from
`common.roles`, the address in the text, no chip), then one more line that
says what the role may do (the role sentences of "Team" below).

- **Signed out.** The account form for that address: Email (read-only,
  the invited one, with the description "The invitation is for this
  address."), Name, Password (new), the terms box of "Create account"
  where the installation has terms (same header, same server check);
  "Create account and join"; below:
  "Already have an account for {email}? Sign in"
  (`/login?next=/invite/<token>`, as today). The sign-up carries the
  token in its header and is followed by the accept call, as today; if the
  account was made and the accept fails, the block becomes the signed-in
  one with the error as its Banner, so nothing is typed twice.
- **Signed in as the invited address.** One button, "Accept invitation",
  and "Not now" (to `/`). Success goes to the workspace's Overview.
- **Signed in as someone else.** A `Banner tone="warning"` ("You are
  signed in as {signedIn}. This invitation is for {invited}.") and one
  button, "Sign out and continue", which signs out and shows the
  signed-out block.
- **Used, withdrawn, expired.** `PageState` with the workspace's name as
  title and today's sentence; action "Sign in".
- **Unknown link.** `PageState kind="not-found"`: "Invitation not found",
  "This link is not valid. Check that you copied it completely."

Nobody who comes through an emailed invitation meets "Confirm your
address": the link proved the mailbox. A new account made from it is
confirmed at creation (as today), and an existing unconfirmed account that
accepts one is confirmed by the accept (new, see "Server and API
changes"). An invitation shown as a link exists only where there is no
mail, and there the gate is off.

Errors on accept keep the API's meaning in the catalog's words: 403
`invitation_email_mismatch`, 410 for used, withdrawn and expired (the
block switches to that state), anything else the Banner.

### Confirm your address (`/` while unconfirmed, `/confirm-email`)

Purpose: prove that the person reads the mailbox they signed up with,
before that address owns a workspace. Only on an installation that sends
mail (`emailConfirmation: "required"`); elsewhere neither page is ever
shown.

**The step (`/`, in the entry frame, signed in).** It is the block where
"Name your workspace" would be, so sign-up, this step and the workspace's
name are one screen that changes its block three times.

- Title "Confirm your address" / "Bestätige deine Adresse"; sentence "We
  sent a link to {email}. Open it to go on. It works for 24 hours." / "Wir
  haben einen Link an {email} geschickt. Öffne ihn, um weiterzumachen. Er
  gilt 24 Stunden."
- Primary button "I have confirmed" / "Ich habe bestätigt": reads the
  account again (`router.refresh()`); confirmed, the block becomes "Name
  your workspace"; not yet, a quiet line under the button says "Not
  confirmed yet. Open the link in the mail first." The page also reads
  again by itself when the window gets the focus back (the person returns
  from their mail), never on a timer.
- "Send the link again" (a secondary button): for the signed-in person
  only, for the session's own address (the app's own route, see "Server
  and API changes"; nobody can ask for a link without a session). Then
  "Sent again to {email}." as a notice in the bottom bar and the button
  disabled for 60 seconds with the seconds left as its reason. The
  server's budget is 5 sends in 15 minutes, counted per account and per
  client address and shared with "Wrong address?"; past it the route
  answers 429 and the step says "Too many mails for now. Try again in a
  few minutes." Older links keep working until they expire.
- "Wrong address?" opens a `Disclosure` in the block: "Email" (the current
  one, selected) and "Change address and send". It changes the account's
  address (allowed only while it is unconfirmed) and sends a link to the
  new one; the sentence above then names the new address. Each change
  mails an address nobody has proven, so it does not get a general limit:
  it draws on the same 5 sends in 15 minutes, and an account can change
  its address at most 3 times in 24 hours ("You changed the address three
  times today. Try again tomorrow, or sign up again."). The page shows the
  address the server holds after the call, never the one typed: an
  address that cannot be used (it has an account, or is no address) is the
  field's error, "This address cannot be used. Try another one." The same
  words for every reason.
- Below: "Nothing arrived? Check the spam folder, or send the link
  again." No support address is invented.
- The footer: "Signed in as {email}", "Sign out".

**The link's landing (`/confirm-email?token=…`, in the entry frame, signed
in or not).** The mail's button leads here, to the web app, not to the
API: a mail scanner that opens every link must not confirm an address
nobody read.

- With a token: title "Confirm your address", one sentence ("One more
  press and your address is confirmed."), one button, "Confirm address" /
  "Adresse bestätigen". The press calls the app's confirm route. Before
  the press the page never shows whose address the token is for.
- Confirmed, signed in here as that account: on to `/` (replacing the
  entry, so Back does not return to the used link), which is now "Name
  your workspace".
- Confirmed, not signed in here (the mail was opened on another device):
  `PageState kind="success"`, "Address confirmed", "{confirmed} is
  confirmed. Sign in to go on.", action "Sign in". Confirming signs nobody
  in: a link in a mailbox is not a session.
- Confirmed, but this browser is signed in as a different account: the
  button has confirmed the account the token belongs to (the link proves
  that address; it grants no session and changes none). The page never
  goes on to `/` by itself here. `PageState kind="success"`, "Address
  confirmed", and two plain sentences: "{confirmed} is now confirmed."
  and "This browser is signed in as {signedIn}." / "{confirmed} ist jetzt
  bestätigt." "Dieser Browser ist als {signedIn} angemeldet." Two
  actions without addresses (both are named in full in the sentences
  above): "Continue with this account" / "Mit diesem Konto weitermachen"
  (to `/`) and "Switch account" / "Konto wechseln" (signs out through the
  leave check, then `/login`). The
  confirmed address is named only after a successful press, to someone
  who held the link from that mailbox.
- Wrong, used or expired link, or no token: `PageState kind="error"`,
  "This link no longer works" / "Dieser Link funktioniert nicht mehr",
  "Sign in and send a new one." with "Sign in" (signed in: "Send a new
  link", which leads to the step). The same page for every reason, and for
  an address that is confirmed already; no address is named.
- The URL is served with `Referrer-Policy: no-referrer` and
  `Cache-Control: no-store`. Today only `/oauth/:path*` has those headers;
  the stage adds them for this URL and for the reset, setup and
  invitation URLs.

An unconfirmed account that signs in later lands on the step again (`/`).
It can reach `/settings/account` and `/status`; there is nothing else for
an account without a workspace. Its account page shows "Not confirmed" as
a chip beside the email, with a link to the step.

### Name your workspace (`/`, `/?new=1`)

Purpose: the one thing a new account has to decide before it is in the
product.

`/` keeps its three jobs: with workspaces, redirect to the first (carrying
`?oauth=`); with `?new` or without a workspace, the form. It gains a
fourth: an account that must confirm its address first (`/v1/me` says
`emailConfirmed: false` and the setup status says `emailConfirmation:
"required"`) sees "Confirm your address" here instead of the form, also
with `?new`. The server refuses the create call for it anyway (403
`email_not_confirmed`); if that answer ever reaches the form (confirmed in
one tab, stale in another) the page reloads into the step. The form is in
the entry frame, so sign-up and this page are one continuous screen: the
panes stay, the block changes.

Block: title "Name your workspace" / "Benenne deinen Workspace" (for one
more workspace: "New workspace"); sentence "A workspace has its own
dashboards, sources, screens and team."; "Workspace name" (placeholder
"e.g. Acme", 100 characters at most, the focus on it); a `Checkbox` "Add
demo data and a sample dashboard" with the description "Generated numbers
to explore with. Delete them any time under Sources." (ticked: owner
decision 5); "Create workspace"; under the button one quiet line:
"Next: connect a source, create a dashboard, pair a screen." For `?new`
with existing workspaces, below: "Back to {first workspace}".

The footer says "Signed in as {email}" with "Sign out" (new: today a
person who signed up with the wrong address is stuck here). An OAuth
outcome that arrives here without a workspace (`/?oauth=failed`) is the
block's Banner (today it is dropped).

After success: the new workspace's Overview (`/workspaces/<id>`), not
`…/welcome`.

### The first run, as one path

From sign-up to a first dashboard on a screen:

1. `/signup`: name, email, password, and the terms box where the
   installation has terms.
2. `/`: "Confirm your address" (on an installation that sends mail): open
   the mail, press "Confirm address" on `/confirm-email`, come back.
3. `/`: the workspace's name (demo data ticked).
4. `ws/` (the Overview, in the shell). "Get started" (stage 3's card,
   `ws/(overview)/get-started.tsx`) is the first thing on the page and
   leads with one step marked "Next step".
5. "Connect a source" opens Add source (`connections/new`, stage 2's
   wizard with the connector grid, search and categories). Its done step's
   "Build a dashboard" leads to step 6.
6. "Create a dashboard" opens the New dashboard flyout
   (`dashboards?new=overview` once a source exists: "One slide per
   connected source" is the choice that gives a first dashboard with
   numbers; `?new=blank` before). Templates are one link away in the same
   flyout's list page ("Browse templates").
7. "Pair a screen" opens the pair flyout (`screens?pair=1&dashboard=<the
newest dashboard>`), which ends with "{name} is paired. It shows
   {dashboard} within a minute."

The spine is the card: each step opens the real flow and the Overview is
where the person comes back to (the logo's area, "Overview" in the menu).
Nothing is stored about progress; each step is done when the thing exists,
as `web/lib/onboarding.ts` derives its step today.

What changes in "Get started" (`web/lib/overview.ts`, `getStartedSteps`):

- **When it shows.** Today: instead of the two sections, while the project
  has no dashboard. New: also above the link cards while one of its three
  steps is open, the person has not hidden it, and no dashboard in scope
  is yet shown by a paired screen. That last condition is read on every
  visit: unpairing the last such screen can bring the card back while a
  step is open. A project with nothing still shows it alone (stage 3's
  rule, kept).
- **Demo data does not finish step 1.** A source counts when it is not the
  demo connector (`hasRealSource`, moved from `lib/onboarding.ts`). With
  only demo data the step stays open and carries the chip "Demo data
  added"; the sample dashboard does count for step 2.
- **"Explore with demo data"** is the card's quiet action while step 1
  is open (no real source in reach of the project), the
  workspace has no demo connection and the role may add sources and
  dashboards (`connections:create`, `dashboards:create`): it calls the
  existing `POST …/demo` with a progress notice and opens the sample
  dashboard; a failure is a notice with today's sentence. This is the
  welcome page's "Skip, use demo data".
- **"Hide"** in the card's menu, once a dashboard exists: remembered per
  browser and workspace in a preference cookie (`web/lib/preferences.ts`,
  so the server renders without a flash), for the workspace whose screens
  are phones and that will never pair one.
- The card's description: "Three steps to your first number on a screen."
  / "Drei Schritte bis zu deiner ersten Zahl auf einem Bildschirm."

What it replaces, and where each thing the old pages did now lives:

| Old                                                                                       | New                                                                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `…/welcome` (step 2 or 3 by what exists)                                                  | A redirect: to the Overview; with `?step=screen` and `devices:manage` to `screens?pair=1`. The URL keeps answering.                                                                                                   |
| The step rail (`onboarding-frame.tsx`)                                                    | The three steps of "Get started", with "Done" and "Next step".                                                                                                                                                        |
| The source cards of step 2 (`source-step.tsx`)                                            | Add source's first step (the one catalogue, with logos, search, category, "not set up on this installation").                                                                                                         |
| The custom API card                                                                       | "Custom APIs" in the Data menu and Add source's own entry to the builder. The task checks that Add source's first step offers the builder; if it does not, a `CardLink` to `custom-apis/new` is added under the grid. |
| "Skip, use demo data"                                                                     | "Explore with demo data" on the card.                                                                                                                                                                                 |
| The explainer under the cards (read-only access by OAuth, by key, none, demo, custom API) | The Connect step of Add source, as that step's description for the connector's way of signing in. The task compares the five sentences with what the step says and moves the ones it lacks; none is dropped.          |
| The three how-to lines of step 3 and the kiosk address                                    | A `Disclosure` "No code yet?" in the pair flyout and on `/devices/approve`, under the Code field: "On the TV, open the netrics app (Apple TV) or a browser at {host}/kiosk. The screen shows a pairing code."         |
| "Connect a TV" to `/devices/approve` (`connectTvHref`)                                    | The pair flyout. `connectTvHref` stays for the Studio's dialog (stage 5) only.                                                                                                                                        |
| "Open my dashboard"                                                                       | The dashboard's card under "Recently changed" on the same page.                                                                                                                                                       |
| "Ask an owner or admin of this workspace to connect a TV."                                | The reason inside the disabled step's card (exists).                                                                                                                                                                  |

An invited member's first run is the same page: they accept, land on the
Overview, and the steps their role may not take are dimmed with the
reason.

### Team (`ws/team`)

Purpose: see who has access and with which role; give, change and take
access.

Layout: a list page, `Page width="full"`.

- `PageHeader`: title "Team"; description "5 members, 2 invitations open.
  Your role: Admin." (the role as text); primary action "Invite member"
  (`members:add`; `?invite=1`; for an editor or viewer disabled with "Only
  owners and admins invite members.").
- Section "Members": a `DataTable`.
  - Member (primary: `Avatar`, the name, the email as second line, "You"
    as a neutral chip on the own row; the row's link opens the member
    flyout, `?member=<userId>`).
  - Role (text; the header carries no sort by privilege: the table sorts
    owners first, then by name, and can be sorted by name and by joined).
  - Joined (the membership's `createdAt`, relative with the absolute time
    as tooltip; low priority).
  - Row menu ("Actions for {name}"): "Change role" (opens the flyout;
    where `canManageMember(…, "change-role")` and not the own row),
    "Remove from workspace" (danger; where `canManageMember(…,
"remove")`); on the own row "Leave workspace" (danger; every role: the
    API allows it and the page never offered it to editors and viewers).
    The only owner's "Leave" and "Remove" are disabled with "You are the
    only owner. Make someone else an owner first.".
  - `Toolbar` with a search by name or email (`?q=`) and the count, shown
    from 8 members on.
- Section "Invitations" (only with `members:add`): a `DataTable` of open
  invitations: Email (primary, no link), Role, Invited by, Expires
  ("in 5 days", the date as tooltip), and how it was delivered as a
  neutral chip only for a link ("Link, shown once"). One visible row
  action, "Revoke" (the package's row-action column, #1307; where
  `canManageMember(actor, invitation.role, "add")`). Empty: one line, "No
  open invitations."

Member flyout (`GuardedFlyout`, `?member=<userId>`): title the name,
description the email, icon the `Avatar`.

- "Joined" and "Role" as a `KeyValueList` for a reader who may not change
  the member, with one line that owners and admins change roles.
- For one who may: "Role" as a `CardOptionGroup` (one column) of the roles
  `roleOptionsForTarget` allows today, each with what it may do:
  - Owner / Inhaber: "Everything, including deleting the workspace and
    managing other owners." / "Alles, auch den Workspace löschen und
    andere Inhaber verwalten."
  - Admin: "Everything except deleting the workspace: members, sources,
    screens, data, dashboards." / "Alles außer den Workspace löschen:
    Mitglieder, Quellen, Bildschirme, Daten, Dashboards."
  - Editor / Bearbeiter: "Builds dashboards, adds sources, edits and
    publishes data. Sees screens, cannot change them or the team." /
    "Baut Dashboards, verbindet Quellen, bearbeitet und veröffentlicht
    Daten. Sieht Bildschirme, ändert sie und das Team nicht."
  - Viewer / Betrachter: "Sees dashboards, sources and data. Changes
    nothing." / "Sieht Dashboards, Quellen und Daten. Ändert nichts."

  The four sentences are checked against `ROLE_PERMISSIONS` by a unit test
  that fails when a role gains or loses one of the things its sentence
  names.

- Footer: Cancel, "Change role" (disabled with "No changes to save." while
  the role is the stored one); at the footer's start "Remove from
  workspace" (danger).

Actions and their questions (all `useConfirmation`):

| Action                        | Title                                                | Text                                                                                            | Button                                           |
| ----------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| Change role (to a higher one) | "Make {name} an admin?" / "{name} zum Admin machen?" | The new role's sentence, and "Now: Editor."                                                     | "Make admin"                                     |
| Change role (to a lower one)  | "Change {name} to viewer?"                           | The new role's sentence, "Now: Admin.", and "They lose what the role does not include at once." | "Change to viewer"                               |
| Grant owner                   | "Make {name} an owner?"                              | The owner sentence and "Only an owner can undo this."                                           | "Make owner" (destructive look, focus on Cancel) |
| Remove                        | "Remove {name} from {workspace}?"                    | "{email} loses access at once. What they built stays in the workspace."                         | "Remove member" (destructive)                    |
| Leave                         | "Leave {workspace}?"                                 | "You lose access at once. An owner or admin has to invite you again."                           | "Leave workspace" (destructive)                  |
| Revoke                        | "Revoke the invitation for {email}?"                 | "The link stops working at once."                                                               | "Revoke invitation" (destructive)                |

After each: a notice ("Dana Müller is now an admin.", "Removed Dana
Müller.", "Invitation revoked."), the row updated or gone, the focus on
the next row (`useFocusAfterRemoval`). After leaving: a full page load of
`/` (nothing of the workspace stays in the client's caches, as after
deleting one). 409 `last_owner` is the flyout's Banner ("A workspace needs
an owner. Make someone else an owner first."); 403 and 404 say that the
member or the permission changed and reload the list.

Invite flyout (`GuardedFlyout`, `?invite=1`; the palette's "Invite a
teammate" and old `team#invite-email` links land here through
`HashRedirect`): title "Invite member", description the workspace.

- "Email" (`type="email"`, the focus), "Role" as the same
  `CardOptionGroup` of the roles `rolesGrantableBy` allows, Viewer chosen.
- Footer: Cancel, "Invite member".
- With mail: the flyout closes; notice "Invitation sent to {email}."; the
  row is in the Invitations table.
- Without mail (the answer carries `inviteUrl`): the flyout turns into its
  done state, by the "Shown once" pattern: "Send this link to {email}. It
  is shown only once and works for 7 days." / "Schick diesen Link an
  {email}. Er wird nur einmal angezeigt und gilt 7 Tage.", the link in a
  `CodeBlock` with Copy, footer "Done". Closing before Copy was pressed
  asks: "Close without copying the link?" / "It cannot be shown again.
  Revoke the invitation and invite again to get a new one." The done state
  is not URL state: a reload shows the list.
- Errors: 409 `membership_exists` is the Email field's error ("{email} is
  already a member."); 502 `email_delivery_failed` the Banner ("The
  invitation was created, but the email could not be sent. Invite again to
  send a new link."); 403 the Banner.

States: loading is the header and two table skeletons (`loading.tsx`,
new); error `PageState kind="error"` (`error.tsx`, new); every member may
open the page (`members:view`). A workspace with one member shows the
table with that row and, for a role that may invite, an `EmptyState` in
the Invitations section ("Invite the people who should see or build your
dashboards.", "Invite member").

Phone: three-line rows (the name with its "You" chip and the menu; then
the email; then the role, labelled, as the package shows any further
column in a stacked row); the flyouts are
bottom sheets; the roles are four full-width options.

Keyboard: header action, search, each row's link then its menu, the
invitations' Revoke buttons.

URL state: `?q=`, `?member=<userId>`, `?invite=1`.

Against today: no role changes by a stray click; every role says what it
is; a member can leave; revoking asks; the link without mail is treated as
the secret it is; the list scales past a card.

### Projects (`ws/settings/projects`)

Purpose: group a workspace's dashboards and sources, and put a finished
group away.

Layout: a list page.

- `PageHeader`: title "Projects"; description "3 active, 1 archived";
  primary action "New project" (`projects:create`; `?project=new`). No
  "Back to settings".
- Filter tiles (`?show=`): Active (default), Archived (only while one
  exists).
- `DataTable`: Project (primary: the name; "Shown now" as a neutral chip
  on the member's active project; the row's link opens the rename flyout
  for a role with `projects:rename`, else the row is plain), Contents ("4
  dashboards, 2 sources", from the two lists the app already has, grouped
  by `projectId`: `listDashboards` and `listConnections` without a project
  filter; if a list cannot be read the cell says "–" and nothing else
  fails), Created (relative, low priority). Row menu: "Rename", "Show only
  this project" (the switcher's action, `useProjectSwitch`; not for an
  archived one), "Archive" or, under the Archived tile, a visible row
  action "Unarchive" (#1307).
- Under the table one quiet line, today's hint: what a project is and that
  archiving hides its things while screens keep showing its dashboards.

Project flyout (`GuardedFlyout`, `?project=new|<id>`): one field, "Name"
(100 characters at most; a name of spaces only is the field's error, as
`projectName` rules today); footer Cancel, "Create project" or "Rename
project".

Actions: Archive asks (not destructive: it can be undone): "Archive
{name}?" / "Its 4 dashboards and 2 sources leave the lists and pickers.
Screens keep showing its dashboards. You can unarchive it at any time." /
"Archive project". Archiving the project the member is looking through
must leave them on "All projects": the task reads what
`setProjectArchived` does to memberships' active project today (the
active-project route refuses an archived one with 409
`project_archived`) and, if it leaves it set, switches first, as the
switcher does. Unarchive runs at once with a notice. Every result
is a notice ("Created Mobile apps.", "Renamed to Mobile apps.", "Archived
Mobile apps." with the action "Undo").

States: no project yet: `EmptyState` ("Projects group dashboards and
sources, for a product or a client.", "New project"; for a viewer without
the action); loading skeleton; error `PageState`. A viewer sees the table
without menus.

URL state: `?show=`, `?project=`.

Against today: archive asks and names what it hides; results are notices,
not a line under the list; the table says what a project holds.

### Settings (`ws/settings`)

Purpose: the workspace's own settings, and its deletion.

Layout: the settings page pattern.

- `PageHeader`: title "Settings"; description "{workspace}. Your role:
  Admin."; primary action "Save changes" (`workspace:rename`; disabled
  with "No changes to save." while clean).
- `Card` "General": "Name" (`Input`); "Time zone" (`Combobox` with search
  over `Intl.supportedValuesOf("timeZone")`, each option's description its
  current offset, "UTC+1"; the stored zone kept when the browser does not
  list it; description: "“Today” and daily numbers on dashboards follow
  this zone."); "Screens' language" (`Select`: "Automatic ({language})",
  then the languages; description today's hint).
- `Card` "Currency": "Amounts in several currencies" (`Select`: "Per
  currency, exact", "Converted to EUR", …; description today's hint with
  the link to the rates' source, opened in a new tab with
  `rel="noreferrer"`). When the installation fetches no rates the card
  says so in one line and has no control, as today.
- `Card tone="danger"` "Delete workspace" (`workspace:delete`, owners
  only; `id="delete-workspace"`, kept for old links): one sentence on what
  goes, and the button "Delete workspace". The question is today's
  (`useConfirmation` with `typeToConfirm`: the workspace's name, the
  server compares it again): title "Delete {workspace}?", text "Its
  dashboards, sources and their data, screens, goals, themes and
  memberships are deleted. This cannot be undone.", the field "Type
  {workspace} to confirm", the button "Delete workspace". The person's
  only workspace: the button is disabled with "This is your only
  workspace. Create another one first." as its reason (the package's
  `disabledReason`: a tooltip on hover and keyboard focus, shown when the
  button is pressed, and its accessible description), the same sentence
  is a line in the card at rest, above the buttons, and the card offers "New
  workspace" (the shell's flyout, below). 409 `workspace_busy` and
  `workspace_last` are said in the card as its error line and as a notice.

One Save: one `PATCH /v1/workspaces/:id` with only the fields that changed
(the endpoint takes any subset of name, time zone, display currency and
screens' language today; the page sends four requests from four forms). A
field the server refuses (400 `currency_not_covered`,
`currency_conversion_off`, a zone it does not know) is that field's error
and nothing is saved, since the request is one. After a save: notice
"Settings saved.", the shell's workspace name updated. The form registers
a leave guard (`useLeaveGuard`, `history: true`). There is no conflict
detection (the endpoint keeps no version, #1207): the last save wins, as
today.

A role without `workspace:rename` sees "General" and "Currency" as
`KeyValueList`s (name, time zone, screens' language, currency) and the
line "Owners and admins change these settings." Today it sees one sentence
and no value.

Gone: the three cards that only link to Projects, Themes and Team (the
menu has all three). Their anchors keep working: `settings#projects` and
`settings#members` are replaced after load by `settings/projects` and
`team` (a route-level form of `HashRedirect`); `#delete-workspace` scrolls
to the danger card and puts the focus on its heading (`HashFocus`).

States: loading skeleton cards; error `PageState`; an unknown workspace is
the root not-found page.

Phone: the cards stack; Save is in the pinned bar.

### New workspace (flyout in the shell)

The workspace switcher's "New workspace", Settings' "New workspace" and a
new palette action "Create workspace" open one `GuardedFlyout` owned by
the shell (`web/components/shell/new-workspace-flyout.tsx`): "Workspace
name", the demo `Checkbox`, footer Cancel and "Create workspace". Success
is a full navigation to the new workspace's Overview. It is not URL state
(it belongs to no list); `/?new=1` stays as the page for direct links and
for a person without JavaScript state to return to. Both use one form
component and one hook, so the two cannot drift.
An account that must confirm its address first and already has a workspace
(mail was turned on later) is sent from the flyout to `/?new=1` with a
full load when the server answers 403 `email_not_confirmed`: the confirm
step is there, and a refresh inside the shell would show nothing.

### The site frame (`SiteFrame`, `app/(site)/layout.tsx`)

Purpose: a signed-in person who opens their account, the status page or a
pairing link stays inside something that is recognisably the app, and can
get back with one press.

Layout: the shell's geometry without the menu. Full window; the top bar at
the shell's height on the darker background: the logo (the same `Logo` as
the shell; here it is a link to `/`), then a ghost `Button` "Back to the
app" (`/`, which opens the person's workspace; absent for a visitor and on
`/` itself), and at the end the shell's `AccountMenu` for a signed-in
person or a secondary `Button` "Sign in" for a visitor. Under it the
shell's content container (rounded top corners on both sides, since there
is no menu beside it), which scrolls and holds a `Page`. On phones the bar
is one row (logo, the account avatar) and "Back to the app" is the first
item of the account menu.

Notices: there is no search pill here, so results are said in the notice
bar at the bottom at every width (the shell's small-screen bar, see
"Notices outside the shell").

The frame renders no workspace data and asks the API for the person only
(`getCurrentMe`, as `nav.tsx` does).

### Account (`/settings/account`)

Purpose: the person's own things, whatever workspace they are in.

Layout: site frame, `Page` of default width, cards in a column of at most
720 px.

- `PageHeader`: title "Account"; description the email.
- `Card` "Profile": a `KeyValueList` of Name and Email. Read-only: the
  card has no control and promises none (an address can be changed only
  before it is confirmed, on the confirm step). An unconfirmed address
  carries the chip "Not confirmed" and the link "Confirm".
- `Card` "Language": a `Select` ("Automatic ({language})", then the
  languages) that saves when it changes, as the account menu's language
  control does, with a notice in the new language; the hint under it as
  today.
- `Card` "Password": "Current password", "New password" (once, with its
  rule), "Change password". Success: the fields empty, notice "Password
  changed. Your other sessions were signed out." A wrong current password
  is that field's error; 429 the card's error line.
- `Card` "Workspaces": the memberships as a compact `DataTable`
  (Workspace, the row's link to it; Role). No leave action here (it is on
  Team, where the workspace's name and members are in sight).
- `Card` "Session": "Sign out" (asks first on unsaved work, as the hook
  does); a failure is the card's error line, rendered (the milestone's
  known gap: it was tested through the hook only).

States: signed out redirects to `/login` (as today; without `next`, as
today); loading skeleton cards; error `PageState`.

### Status (`/status`)

Purpose: is the service up, and which version runs. Public, with versions
and commits for everyone, as today (owner decision 6).

Layout: site frame, `Page` of default width.

- `PageHeader`: title "Status"; description "Checked at {time}" in the
  viewer's zone (`rendered-at.tsx`'s rule); action "Check again"
  (`router.refresh()`).
- At most one `Banner tone="error"` when the API cannot be reached, with
  the reason as today.
- `Card` "Service": a `KeyValueList`: API (`StatusChip` "Live" ok,
  "Unreachable" error), Ready ("Ready" ok, "Not ready" error, "Unknown"
  neutral), Database ("Up", "Down", "Unknown").
- `Card` "Versions": Web and API, each "0.3.2 (a45ce24)", the commit in
  the mono face.

### Not found and errors outside the shell

- `app/not-found.tsx` (new): site frame, `PageState kind="not-found"`,
  "This page does not exist" / "Diese Seite gibt es nicht", "The link may
  be old, or it leads to a workspace you are not a member of.", action
  "Back to the app" (`/`). One page for an unknown URL and for a workspace
  the person is not in, so the answer does not tell the two apart (as
  today's 404 does not). A visitor sees the same with "Sign in".
- `app/(entry)/error.tsx` and `app/(site)/error.tsx` (new): the shared
  `RouteError` with Next's `retry`, each inside its group's frame. There
  is no root `app/error.tsx`: it would become the error boundary of the
  kiosk (which has none) and of every workspace page without its own, and
  would draw the site frame on a TV. What the two groups do not catch is
  `global-error.tsx`'s.
- `app/global-error.tsx` (new; the milestone's known gap: tokens apply
  only under `<html data-theme>`): it replaces the root layout, so it
  renders its own `<html lang data-theme="system">` with the admin
  stylesheet and the fonts' classes, the logo and one `PageState
kind="error"` with "Reload". It has no catalog provider: its four
  strings are imported from both catalogs and chosen by the document's
  language as it was before the error (English when unknown).

### Notices outside the shell, and the new deployment notice

Today `DeployWatcher` (root layout) draws its own `div.deploy-notice`.
New:

- The notice provider (`web/lib/notify/notify-provider.tsx`) moves from
  the shell to the root layout, so every route can say a result. It draws
  nothing by itself.
- Inside the shell nothing changes: the search pill, and the bottom bar
  below 900 px.
- Outside the shell (entry frame, site frame) one component,
  `OutsideShellNotices`, draws the shell's bottom bar at every width, only
  while a notice exists. The shell tells the provider it is mounted, so
  the two never both draw. A wall screen (TV mode, also opened in a
  browser, and the kiosk: `lib/screen-surface.ts`) never shows a notice:
  there it draws nothing, whatever is queued. The Studio is an editing
  tool inside the shell and keeps the shell's notices.
- The notice API gains one kind and one flag in the app (`kind: "info"`,
  `sticky: true`: it stays until replaced or dismissed).
- `DeployWatcher` keeps every rule of `web/lib/deploy-skew.ts` and says
  its two states as notices: "A new version of netrics is ready. Reloading
  …" (progress, for the 2.5 s before the reload) and "A new version is
  ready. It loads with your next page." (info, sticky, with the action
  "Reload now", which reloads through the leave guard's question). On a
  wall screen (TV mode, the kiosk) it reloads without a word.
  The two notices are built by a pure function (`deployNotices()` in
  `web/lib/deploy-notices.ts`), so they can be shown without a deployment:
  the watcher does nothing in a build without a real commit, which is
  every build the baselines come from. A gallery page outside the shell
  (`/gallery/outside-shell`) shows them, and that page is what is snapped.

### The pairing landing page (`/devices/approve`)

Stage 3 rebuilt the page; this stage gives it its frame: the site frame in
place of the text-link bar, the `Card` in the 720 px column as it is, and
the "No code yet?" disclosure under the Code field (also in the Screens
flyout). The signed-out round trip (`/login?next=…`, the code kept) is
unchanged.

### URL state, in one table

| Page                | Parameters                                                            |
| ------------------- | --------------------------------------------------------------------- |
| Sign in             | `?next=` (read once, `safeNextPath`)                                  |
| Setup               | `?token=` (prefills; the page is replaced after success)              |
| New password        | `?token=`, `?error=` (from the API's redirect)                        |
| Confirm address     | `/confirm-email?token=` (never consumed by opening the page)          |
| Name your workspace | `?new`, `?oauth=`                                                     |
| Welcome             | `?step=screen` (redirects)                                            |
| Team                | `?q=`, `?member=<userId>`, `?invite=1`; `#invite-email` → `?invite=1` |
| Projects            | `?show=active\|archived`, `?project=new\|<id>`                        |
| Settings            | `#projects`, `#members` (redirect), `#delete-workspace` (focus)       |
| Account, Status     | –                                                                     |

Unknown values fall back to the default. No parameter written by this
stage holds a secret.

## New and extended components (`packages/ui`)

Each with unit tests, `NativeAttributes`, a gallery section with long
English and German text, both themes, axe. New sections are snapped at
phone, tablet and laptop, not wide.

| Component           | Props                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | Gallery cases                                                                                                                                                                                              | Why nothing existing fits                                                                                                                                                                                                                                                                    |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Logo`              | `variant`: `symbol`, `horizontal`, `board`; `tone?`: `auto` (the default: the brand's colours on a light surface, the on-dark cut under `data-theme="dark"`), `on-brand` (paper on graphite); `label?` (else decorative). Drawn from byte-identical copies of netrics-so/brand's SVG files kept in `packages/ui/src/brand/` with a manifest of their checksums; a test fails when a copy differs from the manifest or the generated module from the copies. The brand's four colours enter `tokens.css` as `--brand-signal`, `--brand-signal-deep`, `--brand-graphite`, `--brand-paper` (the one file with raw colours); nothing but `Logo` and `EntryFrame`'s brand pane uses them. | Each variant on surface, on background and on graphite, light and dark; the minimum sizes; the flip, still under reduced motion.                                                                           | The shell's `LogoMark` and `Wordmark` (`web/components/shell/logo.tsx`) are a placeholder drawn in the app. The entry frame, the site frame, the shell and the global error page all need the logo, and the brand's rules (never redraw, clear space, minimum size) belong in one component. |
| `EntryFrame`        | `logo` (node); `children` (the page's block); `footer?` (node); `brand` (node, the brand pane's content); `brandLabel?`. Two panes from the `narrow` breakpoint, one column below; the block's widths and offsets as in "The entry frame". No text of its own.                                                                                                                                                                                                                                                                                                                                                                                                                       | Its own gallery page (`/gallery/entry-frame`, as the page frame and the editor frame have): a short form, a long form with a Banner and field errors in German, a finished `PageState`, at the four sizes. | Nothing in the package lays out a page without the shell. Seven pages share this frame; built in the app it would be a second shell that no gallery shows.                                                                                                                                   |
| `PasswordInput`     | `Input`'s props without `type`; `revealLabel` (the toggle's name in both states, `aria-pressed` its state); `autoComplete` required by type (`current-password`, `new-password` or `off`). A real `type="password"` field that a password manager fills and saves; the toggle shows the text and hides it again when the field loses the focus or the form is sent.                                                                                                                                                                                                                                                                                                                  | In the new `entry` section (with `Logo`): empty, filled, shown, with error, disabled, with a label-row action ("Forgot password?"), 320 px.                                                                | `SecretInput` is built so that password managers neither save nor fill it, and blocks copying: right for an API token, wrong for a person's password. A plain `Input type="password"` has no way to check what was typed, which is what lets the second "Confirm" field go.                  |
| `Field` (extended)  | `actions` is documented for a link at the label row's end that comes after the control in the tab order (`actionsAfterControl`).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | The `entry` section's password field.                                                                                                                                                                      | "Forgot password?" sits beside the label but must not be the stop between Email and Password.                                                                                                                                                                                                |
| `DataTable` (#1307) | A column `kind: "action"`: one visible button per row (`rowAction: (row) => PageActionProps \| null`), at the row's end before the menu, 44 px on phones through the tap area; on a stacked row it is the second line's end.                                                                                                                                                                                                                                                                                                                                                                                                                                                         | The tables section: a row action alone, with a menu, disabled with a reason, on a phone.                                                                                                                   | Revoke (invitations) and Unarchive (archived projects) are the one thing their row is for; hiding them in a menu of one is a click for nothing. Stage 3's Templates index wanted the same and used a Banner instead.                                                                         |
| `SiteFrame`         | Not in the package: an app component beside the shell (`web/components/site/site-frame.tsx`), composed of the shell's top bar parts and the package's `Logo`, `Button`, `Page`.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Shown through its pages; states in `admin.visual.spec`.                                                                                                                                                    | It reuses `AccountMenu` and the shell's bar, which are the app's.                                                                                                                                                                                                                            |

Not added, on purpose: a "settings row" (a `Card` with `Field`s is the
pattern), a role badge (a role is text), a copy field (the `CodeBlock`
with Copy), a stepper for the first run (the card's three steps), a
"danger zone" component (`Card tone="danger"` exists), a centred auth
card.

## Carried over from stage 3

- **#1307, a visible row-action column for `DataTable`** (table above).
  After it exists, the Templates index's Installed table may take it for
  "Review update"; that swap is not part of this stage.
- **The milestone's two stage 4 lines:** tokens outside the root layout
  (`global-error.tsx`, above) and the account page's sign-out error
  rendered in a test.
- **#1273, the flyout sheet with the on-screen keyboard on a real iPhone**
  (before the merge): this stage adds the first bottom sheets whose first
  field is an email (`inputmode`, autofill bar). The invite flyout is
  checked on a real iPhone together with the entry forms (the keyboard
  must not cover the primary button).
- **From #1220:** `Switch`, `RadioGroup` options and `CardOption` have no
  `disabledReason`. The role options of the member flyout need none (a
  role the actor may not grant is not offered, as today), so this stays
  with #1220.
- **#1207, saves without conflict detection:** the workspace's settings
  and a project's name stay last-save-wins. Said here so it is a known
  choice, not a find of the final review.
- **The brand** (owner decision 1). `main` gained a "Brand" section in
  `CLAUDE.md` (#1149) that the integration branch does not have yet. The
  stage's first task takes `main`; the `Logo` task follows that section
  (copies by hand, never redrawn or recoloured), removes stage 1's
  decision aid ("What the logo settles"), and updates "Where the brand is
  used" in netrics-so/brand's `BRAND.md` in the same week.

## Architecture

### Where things live

- **Route groups.** `app/(auth)` keeps its pages and gets the entry frame
  as its layout. `app/(onboarding)/page.tsx` (`/`) moves into a group that
  shares that layout (`app/(entry)`, holding today's `(auth)` and `/`;
  groups do not change URLs). `app/(onboarding)/workspaces/[workspaceId]/welcome`
  becomes a redirect in a `route.ts` or a page that only redirects.
  `app/(site)` keeps account, status and the pairing page under the site
  frame. The kiosk moves to `app/(screen)/kiosk` with a layout that
  renders its children only.
- **Server components stay the default.** Each page loads with the
  functions of `web/lib/api.ts` it uses today and hands serialisable rows
  and catalog text to a small client component beside it
  (`members-table.tsx`, `invitations-table.tsx`, `projects-table.tsx`,
  `settings-form.tsx`), as `sources-table.tsx` does.
- **Entry forms** are client components beside their page, each a thin
  form over one hook: `web/components/entry/use-entry-form.ts` (pending,
  the field and form errors, focus) and the request functions that exist
  (`web/lib/auth.ts` stays the only file that touches better-auth).
  `web/lib/auth-errors.ts` and `password-reset.ts` are not changed in
  meaning; `newPasswordProblem` loses its second argument. (`next-path.ts`
  was hardened after all: see "While building".)
- **Team** logic moves out of `members-manager.tsx` into
  `web/lib/team.ts`: `rolesGrantableBy`, `roleOptionsForTarget`, "is the
  only owner", the role sentences' keys, and the question's text for a
  change from one role to another, each with its tests.
- **Projects**: `projectName` moves from `ws/create-project-form.tsx` to
  `web/lib/projects.ts` with `projectContents` (the counts per project).
- **The first run**: `web/lib/onboarding.ts` shrinks to `hasRealSource`,
  `hasDemoSource` and `DEMO_CONNECTOR_ID` and is folded into
  `web/lib/overview.ts`; `onboardingStep`, `onboardingRail`,
  `welcomePath` and `connectSourcePath` go with their tests, after the
  redirect's own test pins where `…/welcome` leads.
- **One workspace form**: `web/components/workspace/new-workspace-form.tsx`
  and `use-new-workspace.ts`, used by `/` and the shell's flyout.
- **Address confirmation** in the web app: the step and the landing are
  two client components over one hook
  (`web/components/entry/use-address-confirmation.ts`: read again, resend
  with its cooldown, change the address, confirm). They call the app's
  three routes through `web/lib/api.ts`; `web/lib/auth.ts` gains nothing
  and stays the only file that touches better-auth. What the installation
  requires comes from the setup status, read on the server per request;
  the web app gets no environment value of its own for it.
- **Notices**: the provider at the root, `OutsideShellNotices` in
  `web/components/shell/`, `DeployWatcher` reduced to its effect.

### Boundaries

- **Studio (stage 5).** Not touched. `connectTvHref` stays for its dialog.
  `web/components/project-select.tsx` stays listed.
- **Kiosk.** `kiosk-view.tsx` and `kiosk/page.tsx` are a dashboard
  surface that happened to live in the site layout. They move, byte for
  byte, to `app/(screen)/kiosk/`, and their lint entries move from
  `LEGACY_WEB` to `DASHBOARD_SURFACES_WEB`. Today the site layout's bar is
  under the kiosk's fixed surfaces; without it nothing visible changes.
  The move's task proves that: `tv-safety` byte-identical, and the three
  kiosk messages that `tv-safety` does not snap (pairing, another tab,
  nothing assigned) compared by pixel before and after at 1,920 × 1,080
  and 1,080 × 1,920. The one legacy class the kiosk names (`button
primary`) is styled by `tv.css` already; the task confirms it with
  `globals.css`'s rule removed.
- **TV mode.** `…/tv` is not opened by any task, but once by Task 19's
  journey, as a non-member, to see that the not-found page answers there
  too. The deployment notice
  over TV mode becomes the bottom bar; no `tv-safety` state shows a
  notice.
- **The shell.** It gains the new-workspace flyout, one palette action,
  the `Logo`, and loses the notice provider to the root. Its geometry and
  its baselines' layout do not change; the 48 `shell-area-admin` images
  are retaken because the Team page behind them is rebuilt, and every
  shell image changes once with the logo.
- **The Overview (stage 3).** One rule and one action change in "Get
  started"; nothing else on the page.
- **The API.** Changed in two places and nowhere else: address
  confirmation and terms acceptance ("Server and API changes"). Both live
  inside `apps/server/src/auth/` and the two routes that create a
  workspace; no workspace-scoped query changes, so tenant isolation is
  untouched.

### How the legacy CSS shrinks

- Deleted: `app/styles/auth.css` with its three imports. `app/styles/`
  then holds `studio.css` only.
- `globals.css`: a class goes with the task that rebuilds its last user;
  the cleanup removes what is left. The test the stage 3 close-out added
  (`globals-css.test.ts`, at the repository root) pins both lists.
  - **Goes in this stage:** `.container`, `.subtitle`, `.nav`,
    `.nav-brand`, `.nav-links`, `.brand-dot`, `.copy-link`, the
    workspace-creation `.checkbox`, "New deployment notice", "Projects
    (#640)", "Area pages" (`.page-header`, `.page-meta`), `.role-badge`,
    and each shared bare class whose last user was one of these pages.
    The cleanup searches every bare class as a `className` across
    `apps/web/src` and `packages/ui/src` again before it deletes one.
  - **Stays for stage 5:** the Signal tokens, the shared bare classes the
    Studio, the goal form, the expression builder and the format editor
    still name, the theme preview's section, everything under "Studio" and
    "Display modes".
- `LEGACY_WEB`: the first task replaces the globs (`(auth)/**`,
  `(onboarding)/**`, `oauth/**`, `team/**`, `components/onboarding/**`)
  with the files under them, so a new file is linted from its first line.
  `app/oauth/**` leaves at once: it holds a route handler and passes the
  rules. After the stage the list holds stage 5's entries only: the
  Studio's page and the two boundary files beside it, the six data editor
  files, the goal form, the connector icon, the project select.

## Server and API changes

The owner's answers 2 and 3 change the API, its contract and the schema.
Everything else in the stage is still cut to what the endpoints do today.

### Address confirmation (owner decision 2, "Hard gate")

What #974 says about it: nothing. #974 (milestone 15) is social login,
passkeys, two-factor and sessions; it is not closed or shortened by this
stage. The older note in the code (`requireEmailVerification: false`,
"until invitations require verified addresses (#27)") is what this
replaces. The stage files one new issue for the gate and links it from
the milestone.

**What the library does today**, read from its source (better-auth
1.7.25, `dist/api/routes/` in the installed package), not from its
documentation:

- **A verified flag** on the auth user (`auth.user.email_verified`).
- **Sign-up** (`sign-up.mjs`) sends a verification mail whenever
  `emailVerification.sendOnSignUp` is set (or, unset, when
  `requireEmailVerification` is). It never reads the new user's
  `emailVerified`: an account that our create hook marked confirmed (an
  emailed invitation, first setup) would be mailed as well.
- **Resend** (`POST /send-verification-email`, `email-verification.mjs`)
  is open without a session: it takes any address, mails it when it
  belongs to an unconfirmed account, and answers `{ status: true }`. With
  a session it answers 400 `EMAIL_MISMATCH` for another address and 400
  `EMAIL_ALREADY_VERIFIED` once confirmed, so its answer depends on the
  address's state. The route is reachable today through the `/api/auth/*`
  bridge, the mail hook is wired to the mailer, and almost every account
  is unconfirmed: **anyone can make the server mail a verification link
  to any of them today, at 5 per 15 minutes per client address.** An
  existing exposure; this stage closes it.
- **Verify** (`GET /verify-email`) confirms the account of the token's
  address and never compares it with the session (it does so only for
  change-of-address tokens). Opening the link confirms.
- **Change email** (`POST /change-email`, `update-user.mjs`), once
  `user.changeEmail.enabled` is set: for an address that has an account
  it answers 200 and changes nothing (as assumed); for an unconfirmed
  session with `updateEmailWithoutVerification` it writes the new address
  through the library's adapter and then mails it; **for a confirmed
  session it opens the library's own flow** (a mail to the new address,
  then the switch). Its write is not in a transaction with anything of
  ours.

**The shape chosen: sign-up still signs in; the gate is on creating a
workspace; resend, change and confirm are the app's own three routes, and
the library's three are closed to the outside.** The library's
`requireEmailVerification`, which refuses the session itself, was not
chosen: the owner's rule is about workspaces; a signed-in but unconfirmed
account can correct a mistyped address and ask for a new link without a
second credential; and existing sessions and the invitation path keep
working unchanged. Its price is stated under "Protections": sign-up keeps
telling that an address has an account.

- **When the gate applies.** Only on an installation that can send mail
  (`mailer.delivers`, that is `SMTP_URL` set; false for the development
  log mailer and for the "unavailable" mailer). Without mail it is off:
  nobody is locked out of an installation that cannot send the link. An
  installation that turns mail on later gates the accounts that were made
  unconfirmed meanwhile, for their next new workspace only; they can
  confirm then, since mail works. Workspaces that exist are never touched.
- **The mail on sign-up.** `sendOnSignUp` is set when the gate applies.
  **Named requirement:** our `sendVerificationEmail` hook sends nothing
  for a user whose `emailVerified` is already true, because the library
  does not check. Without it every invited person and every first-setup
  owner would get a confirmation mail for an address that is proven. A
  server test pins it for both paths.
- **The mail's link** is built by our hook from the token the library
  hands it, to the web app: `<WEB_ORIGIN>/confirm-email?token=…`. The
  library's own URL (its verify route on the API) is never mailed. The
  mail says how long the link works; its text exists (`mail/messages`,
  "verification") and gains that sentence.
- **Expiry.** 24 hours (`VERIFICATION_TTL_SECONDS` in
  `link-lifetimes.ts`, beside the other two lifetimes; the library's
  default is one hour, too short for a mail read the next morning).
- **The library's routes are closed in the bridge.** `AuthService.handle`
  refuses `/send-verification-email`, `/verify-email` and `/change-email`
  from outside with one answer (404, the same body whatever the method,
  the session or the address), before the library sees the request.
  `user.changeEmail` stays disabled in the library's options as well, so
  its change-of-address flow for confirmed accounts is closed twice. The
  server calls the library only from inside (`auth.api.…`).
  The three paths are also listed in the library's `disabledPaths`, a
  second lock behind the bridge: that option is applied in the library's
  router only, so the calls from inside still work. The bridge compares
  the path after decoding it, lower-casing it and removing repeated and
  trailing slashes, so no other spelling reaches the library.
- **Resend: `POST /v1/me/email-confirmation`.** Session required; no
  body: the address is the session's, never one the caller names. It
  answers 204 whether the account is confirmed already or not (confirmed:
  nothing is sent), so the answer does not depend on the address's state.
  Signed out: 401, like every `/v1/me` route, one answer.
- **Change a mistyped address: `PATCH /v1/me/email`.** Session required;
  refused with 403 `email_already_confirmed` for a confirmed account,
  before anything else runs. The new address is written to the login
  record (`auth.user.email`) and to the app's `users.email` (which
  invitations and the session identity read) **in one database
  transaction**, with an installation audit event (`auth.email_changed`,
  old and new address) in the same transaction, which also deletes the
  account's outstanding password-reset links; then a link is sent to
  the new address. An address that has an account, on either table, or
  that is no address, is refused with one code (`email_unusable`, 400)
  and nothing changes. The library's route is not used for this: its
  write cannot share our transaction. The existing check-and-repair in
  `getSessionIdentity` (it provisions a missing domain user) stays as a
  second line and is extended to notice a differing address and log it;
  it is not the mechanism.
  With the gate off the route answers 403 `email_confirmation_off` and
  writes nothing: it exists for the confirm step only, and without mail
  no link could prove the new address. Every attempt that reaches the
  budget counts as a change, also one that is then refused as unusable:
  otherwise the bound on learning whether an address has an account
  (3 times in 24 hours) would not hold.
- **Confirm: `POST /v1/email-confirmation`** with the token, public (the
  token is the credential), called by the landing page's button. It has
  the library check the token and set the flag, signs nobody in
  (`autoSignInAfterVerification` stays off) and touches no session. It
  answers `{ confirmedEmail, session: "same" | "other" | "none" }`: the
  address the token proved, and whether this request's session is that
  account, another one, or none. The page's three confirmed states follow
  from it. A wrong, used or expired token, and one for an address that is
  confirmed already, get one answer (400 `confirmation_link_invalid`)
  that names nothing.
  The library's token is a signed, stateless token: it is not used up,
  and the library answers a second press like a first. So the route
  reads the account's flag before it calls the library and gives an
  address that is confirmed already the one error; the library still
  checks signature, expiry and account, and gets no cookie.
- **One budget for mails to an unproven address.** Resend and change do
  not use the library's per-path limits (change-email's general 5 a
  minute would let one unconfirmed account send about 7,200 mails a day
  to strangers from the product's sending domain). Both draw on one
  budget: **5 sends in 15 minutes, counted per account and per client
  address**, the sign-up's own mail counted as the first (recorded, never
  refused: sign-ups are bounded by the sign-up rate limit); and **at most
  3 address changes per account in 24 hours**. Past either: 429
  (`email_send_limit`, `email_change_limit`). The reason is the sender's
  reputation: every one of these mails goes to an address nobody has
  proven. The counts live in a small table of our own (below); the
  client address is the one the auth bridge already resolves
  (`request.clientIp`), never a header the client controls.
  Counting and writing happen in one transaction under an advisory lock
  on the account, so two requests at the same instant cannot both take
  the last send.
- **What the gate refuses.** `POST /v1/workspaces` and `POST
/v1/bootstrap` answer 403 `email_not_confirmed` for a session whose
  address is not confirmed while the gate applies. Nothing else: reading
  `/v1/me`, setting the language, accepting an invitation, signing out and
  changing the password stay open. The session identity gains the flag
  (`SessionIdentity.emailConfirmed`), read from the session the library
  already loads.
- **What is stored.** The flag exists. New: `email_confirmation_sends`
  (user id, kind `send` or `change`, client address, time), written by
  the two routes and by the sign-up hook, read for the budget, rows older
  than 24 hours deleted on write. No token is stored: it is the
  library's signed token.
  The table is created by migration `0113` (Task 4); Task 5 owns every
  read and write of it.
- **Existing accounts.** Production data must survive, and nobody who has
  an account today asked to be stopped: every account that exists when
  the migration runs counts as confirmed. Migration `0113`: the new
  table, and one `UPDATE auth."user" SET email_verified = true WHERE
email_verified = false`, forward-only, with the 5 s `lock_timeout` of
  `0112`. It is tried on a copy of data in the previous shape, as the
  definition of done asks.
- **Invited people.** An account created from an emailed invitation is
  confirmed at creation (exists) and gets no confirmation mail (the named
  requirement above). New: accepting an emailed invitation with an
  existing unconfirmed account confirms it in the same transaction,
  because holding that link proves the same mailbox. An invitation
  delivered as a link (no mail) proves nothing and confirms nothing; it
  exists only where the gate is off.
- **The first-setup owner.** Confirmed at creation by the setup token
  (exists), and gets no confirmation mail. On a self-hosted installation
  without mail the gate is off as well.
- **Enumeration.** Nobody without a session can cause a mail or learn
  anything: the three library routes answer 404 whatever is sent. Resend
  has no address parameter. The confirm route answers one error for every
  bad token and names an address only after a good one. Change-address
  refuses every unusable address with one code; that is the same
  knowledge sign-up already gives, to a signed-in account, 3 times a day.
- **Contract** (`packages/contracts`, OpenAPI regenerated): the three
  routes with their answers and errors; the error `email_not_confirmed`
  on the two create routes; `meResponseSchema.user` gains
  `emailConfirmed` (boolean, default `true`); the setup status gains
  `emailConfirmation` (`"required"` or `"off"`, default `"off"`). The
  defaults are there so a web app of either release parses either API.
  The required check `selfhost` and the server's tests compare the whole
  setup status; Tasks 4 and 6 change that expected answer in the same PR
  (`"emailConfirmation":"off"`, then `"terms":null`), and the comparison
  stays whole.

### Terms acceptance (owner decision 3, "Checkbox that must be ticked")

- **Configuration.** Two optional values on the API, `NETRICS_TERMS_URL`
  and `NETRICS_PRIVACY_URL` (https addresses). Both or neither: the
  environment check refuses one without the other. They are read at start
  like every other `NETRICS_*` value of the server; the web app reads
  them from the setup status at request time and has no value of its own,
  so the web build stays identical (`web-build-env`). The hosted
  service's addresses are set in its private configuration, never here;
  `deploy/compose/` documents the two values for self-hosters, who by
  default set nothing and see no box.
- **The setup status** (public) gains `terms`: `{ termsUrl, privacyUrl }`
  or `null` (the default).
- **The check is the server's.** In the hook that every account creation
  passes (`databaseHooks.user.create.before`), when terms are configured:
  the request must carry `x-netrics-terms-accepted` holding exactly the
  two configured addresses; otherwise the account is not created (the
  library's error with the code `TERMS_NOT_ACCEPTED`, status 400). A
  browser that never showed the box, or showed older addresses, is
  refused. The invitation's sign-up passes the same hook and the same
  check. The first-setup path is exempt: the operator who holds the setup
  token is the one who publishes the terms.
  The header's value is the terms address, one space, the privacy
  address, in that order, compared exactly (no trimming, no other order,
  no folding of case). The exemption is tied to the setup token having
  been consumed for this account, never to the presence of the
  setup-token header: such a header sent to an installation with open
  sign-up exempts nothing.
- **What is stored.** On the login record (`auth."user"`), in the same
  insert that creates it, and copied to the domain user (`users`) when
  the account is provisioned: `terms_accepted_at` (time), `terms_url`,
  `privacy_url` (the two addresses as accepted). All three nullable and
  null for accounts made before, by setup, or on an installation without
  terms. Migration `0114`: the three nullable columns on both tables, no
  backfill, no lock beyond the column add. An installation audit event
  `terms.accepted` records the same.
- **Contract:** the setup status field above; the error code in the web
  app's auth error table. `/v1/me` does not expose the acceptance (no page
  shows it).

### One change to the web server's own headers

`apps/web/next.config.ts`: `/reset-password`, `/setup`,
`/invite/:path*`, `/confirm-email` and `/login` get `Referrer-Policy:
no-referrer` and `Cache-Control: no-store`, as `/oauth/:path*` has,
because their URLs hold single-use tokens (`/login` through `next`, which
carries an invitation's link). It adds no build-time value and loosens
nothing.

### What the rest of the stage uses, unchanged

- Team reads `listMembers` and `listInvitations` and writes through the
  five existing member and invitation routes. Leaving is `DELETE
…/members/<own id>`, which the route allows for every role today.
- Projects reads `listProjects` and, for the Contents column, the
  dashboards and connections lists without a project filter, which carry
  `projectId`.
- Settings sends one `PATCH` where the page sends up to four.
- The first run uses `POST /v1/workspaces` (`withDemo`) and `POST
…/demo`.

### For the merge of `redesign/web-ui` to `main`

Added to the milestone's "Contracts, schema and the merge to `main`":
migrations `0113` and `0114` run with the API's release.

What is true about the order of the two deploys: **stage 4 itself needs
none.** With the contract's defaults a new web app on an old API shows no
confirm step and no terms box (the old API reports neither), and an old
web app on the new API still works, except that a new account's "Create
workspace" is refused with the general error until the new web app is
live. The gate and the terms check are enforced by the API alone, so
neither order opens anything. "API first" stays in the merge note for
what really needs it: stage 3's migration `0112` and its API changes
(`failedSyncs`, `device_revoked`), which the web app relies on. Nothing in
this repository orders the two deploys, and this stage asks for no
mechanism that would.

One operational rule stays: the hosted service sets the two terms
addresses only after the new web app is live, so no sign-up is refused
for a box the page cannot show yet.

### Named so that nobody adds them quietly

Refusing the session of an unconfirmed account; confirming by a typed
code instead of a link; signing in by the confirmation link; asking
again when the terms change, or a history of acceptances; deleting
accounts that never confirm; changing the address of a confirmed
account; resending an invitation and transferring ownership (#973); an
invitation link while mail works; names, paging and a page for the audit
log (#978); a list of sessions (#974); a conflict check for workspace
settings (#1207); a rate limit on creating invitations (a note for
#973); `next` on the redirect of a signed-out deep link; deleting a
project in the app.

A fix that needs the API beyond this gets its own issue, is not folded
into a page task, and is listed in the milestone's merge note, as stage
3's were.

## Testing

As in the redesign spec and stages 2 and 3. In addition:

**Unit.** Each new component: its states, `NativeAttributes`, prop naming.
`PasswordInput`: stays `type="password"` until shown, hides again on blur
and submit, passes `autocomplete`. `Logo`: copies match the manifest.
`EntryFrame`: one `main`, the brand pane hidden from assistive technology.
`web/lib/team.ts`: every pair of actor and target role against
`canManageMember`; the only-owner rule; the question's text for each
change; the role sentences against `ROLE_PERMISSIONS`. Entry forms, each
with a mocked auth client: the `autocomplete` of every field; a field
error focuses its field; a form error focuses the Banner and empties the
password; 429 wording; no better-auth message and no typed value appears
in any error; sign-in replaces with `safeNextPath(next)` (the cases of
`next-path`'s tests, plus `//host`, `/\host`, `https://…`); sign-up, setup
and the invitation send their headers; reset turns to "no longer works" on
`INVALID_TOKEN`. Settings: one request with only the changed fields; a
refused field keeps the form dirty. The invite flyout: the link is in
component state only (not in the URL, a notice or storage), closing before
Copy asks, closing drops it. `getStartedSteps`: demo data does not finish
step 1; hidden and shown; the demo action's conditions. The welcome
redirect's targets. `deploy-skew`'s tests stay as they are; the watcher's
two notices. `global-error.tsx` renders with tokens and both languages.

Component tests that assert old markup are rewritten on roles and names
with their page (the seven files under "Legacy CSS and lint entries").

**Server** (`apps/server`, with the existing auth suites as the model).
As in `auth.rate-limit.test.ts`, each case sends its requests from its own
client address (`app.inject({ remoteAddress })`), so the per-address
budget never makes one case depend on another; the budget has no switch.

- The gate: an unconfirmed session is refused on both create routes with
  403 `email_not_confirmed` and allowed after confirming; with a mailer
  that does not deliver, the same session is allowed; the setup status
  says `"required"` only with mail.
- Sign-up mail: one mail when the gate applies; **none for an account
  marked confirmed at creation, for an emailed invitation and for first
  setup** (the test fails on the library's behaviour without our hook's
  check); none without mail. The mailed link leads to the web origin's
  `/confirm-email` and holds no API address; a token older than 24 hours
  is refused.
- The closed library routes: `/api/auth/send-verification-email`,
  `/verify-email` and `/change-email` answer the same 404, signed out and
  signed in, GET and POST, for an unknown, an unconfirmed and a confirmed
  address, and no mail is sent (the test that fails on today's code).
- Resend: signed out, refused, one answer whatever is sent; signed in,
  one mail to the session's address and to no other (a body that names
  another address is ignored), the same 204 for a confirmed account, with
  no mail.
- The budget: the sixth send in 15 minutes is 429 for the account from a
  new client address and for the client address with a new account;
  sign-up's mail counts; the fourth change in 24 hours is 429; a change
  draws on the send budget; a change refused as unusable counts; of two
  sends at the same instant with one left, one passes.
- Change: allowed while unconfirmed; 403 once confirmed, before any
  write; both rows hold the new address afterwards and the audit event
  exists; a failure injected after the first write leaves both rows on
  the old address (the transaction); an address of another account, in
  either table, changes nothing and answers `email_unusable`; an
  invitation for the new address matches the session afterwards.
- Confirm: sets the flag for the token's account and creates or changes
  no session; `session` is `same`, `other` or `none` for the three
  callers, and with `other` the signed-in account's own flag is
  untouched; every bad token and a second use of a good one get the one
  error without an address.
- Accepting an emailed invitation confirms an unconfirmed account; a
  link-delivered one does not.
- Terms: with both addresses set, sign-up without the header, with one
  address or with other addresses is refused and creates no user; with
  the right header the three columns are written; the invitation path is
  checked the same way; setup is exempt, and a setup-token header on an
  installation with open sign-up exempts nothing; the two addresses
  swapped are refused; with no addresses nothing is
  asked or stored; one address without the other fails the environment
  check.
- Migration `0113` on data in the previous shape: every existing account
  is confirmed afterwards, sessions survive. `cross-workspace.test.ts`
  stays green (no workspace query changed). `pnpm openapi:check`.

**Journeys (`e2e/`).** New in the stage's first task, against today's
pages, then kept green through the rebuild (selectors on roles and
labels):

- `sign-in-journey`: sign up through the page, sign out, sign in; a wrong
  password and an unknown address show the same message; `?next=` to a
  workspace page is followed, `?next=//example.org` and
  `?next=https://example.org` are not; Back after sign-in does not return
  to `/login`; a signed-in visit to `/login` moves on.
- `password-reset-journey`: the same answer for a known and an unknown
  address; an invalid link says so and offers a new one. The emailed link
  itself is followed in the `mail` project (below).
- `invitation-journey`: an admin invites (the e2e stack has no mail, so
  the link is shown once); a second browser context opens it, creates the
  account and lands in the workspace with the role; the first context
  sees the member; the used link says "already used"; a signed-in other
  account is told to sign out; a revoked link says so.
- `first-run-journey`: sign up, name the workspace, land on the Overview
  with "Get started", add a source (the demo connector's own wizard path
  or a fixture source), create a dashboard, pair a kiosk through the
  flyout (the pairing helper), and see all three steps done; `…/welcome`
  redirects; "Explore with demo data" on a workspace made without it.
- `team-journey`: change a role with the question (Cancel changes
  nothing); grant owner; the only owner cannot leave; an editor leaves and
  lands on `/`; remove; revoke; a viewer sees no actions; `?member=` and
  `?invite=1` on reload and Back with unsaved input.
- `settings-journey`: one request for two changed fields; the leave
  guard; a viewer's read-only view; the old anchors.
- `account-journey`: change the language; change the password and a
  second context is signed out; sign out fails once (a blocked request)
  and says so.
- `outside-shell-journey`: `/status` signed out and signed in; a
  workspace of someone else and an unknown URL show the same not-found
  page; the site frame's "Back to the app".

**Journeys with mail (a new Playwright project, `mail`).** The default
e2e stack has no mail, so in it the gate is off, invitations are links and
the hundred journeys that sign up through the API (`startWorkspace`) run
as they do today. The gate, the emailed invitation and the reset link
need a stack that delivers: a second, small project, in a Playwright
config of its own (`playwright.mail.config.ts`, `pnpm e2e:mail`: one
config cannot start a different API per project), starts the API with
`SMTP_URL` pointing at a mail sink the test setup runs on the loopback
address (it keeps mails in memory and hands them to the tests; no mail
leaves the machine), in one language, as one more CI job under the
required check `e2e`, whose step tests that job's result too. Each test
of this project is its own client address: the web server is started with
`NETRICS_CLIENT_IP_HEADER=x-real-ip` and the API with
`NETRICS_TRUSTED_PROXIES=loopback`, the product's own settings for a
proxy in front, and the test's browser sends a fresh address in that
header. So the budget for mails to unproven addresses runs as in
production and no test shares or resets one; nothing in the server knows
about tests.

- `confirm-address-journey`: sign up (with the terms box when the project
  sets the two addresses); `/` shows the step and creating a workspace
  through the API answers 403; the mail's link opens `/confirm-email`,
  which has confirmed nothing yet (the API still answers 403); the button
  confirms; `/` is "Name your workspace"; the first run goes on to the
  Overview. The link opened in a second, signed-out context says "Sign in
  to go on" and signs nobody in. The link of account A opened in a
  browser signed in as account B confirms A, names both addresses, does
  not move on by itself, and B's own step is still there after "Continue
  as B". A used link and a made-up token show the
  same page. "Send the link again" sends a second mail and waits 60
  seconds; the sixth send says "Too many mails for now"; a signed-out
  request to the library's resend address sends nothing. "Wrong address?" moves the account to another address, the new
  mail arrives there, the old address gets none. An address that has an
  account is refused with the one message.
- `terms-journey`: the box is there, unticked; sending without it creates
  no account; with it the account exists (the acceptance is asserted in
  the server suite, not read by the journey). The invitation's sign-up
  shows and needs the same box.
- `emailed-invitation-journey`: with mail, the invite flyout closes with
  "Invitation sent", shows no link; the mailed link creates an account
  that never sees the confirm step.
- `password-reset-journey`'s second half: the mailed link sets a new
  password and the old session is signed out.

Task 7 writes what exists today into this project (the reset link, the
emailed invitation), before anything is rebuilt. `confirm-address-journey`
comes with Task 12 and `terms-journey` with Task 15, the tasks that build
the pages they open; Tasks 4 to 6 prove the server in the server suite.

Rewritten with their page: `projects-journey`,
`workspace-delete-journey`. Kept green: `shell-menus`, `shell-palette`
(the invite action's destination changes), `shell-navigation`,
`overview-journey`, `screen-journey` (its signed-out pairing cases), the
Add source and pairing journeys the first run passes through, and the
kiosk and TV journeys.

Not covered by a journey, and why: `/setup` (the e2e stack runs with open
sign-up; the page redirects away; its page state is taken on the entry
frame's gallery page, which renders the real setup form); 429 from the real limiter (a journey
would have to exhaust it for its address; the server's
`auth.rate-limit.test.ts` covers the limits, the page's wording is a unit
test).

**Visual.** The stage adds at most 340 baselines (300 before the owner's answers, plus the
four states they add), and every engine's job stays under
the budget in `ci.yml`. Each task has an allowance; the sum is 308.

- Gallery, 48: one new section, `entry` (`Logo`, `PasswordInput`, the
  field action), at phone, tablet and laptop in both languages, themes and
  three engines (36); the entry frame's gallery page in the reduced set
  (12). `PasswordInput` is in the new section, not in the form section,
  so the 96 `form-*` images are not retaken. The row-action column retakes
  the tables section and adds none.
- Pages, 260: 26 states in the reduced set (10 each), in a new
  `e2e/visual/admin.visual.spec.ts` with its seed
  `e2e/visual/admin-seed.ts`. Entry (13): sign in; sign in with the error
  Banner; create account; create account with the terms box and its
  error; setup; "Check your inbox"; new password; "This link no longer
  works"; invitation, signed out; "Confirm your address" (the step, with
  "Wrong address?" open); the confirm landing with its button; "Address
  confirmed, sign in to go on"; name your workspace. The `admin` suite is its own job, so its stack is
  started with the mail sink and the two terms addresses set (invented
  ones under `example.org`); its seed confirms, straight in the database,
  the accounts whose states need a workspace.
  An unset `NETRICS_VISUAL_SUITE` therefore no longer runs the admin
  spec; `scripts/visual.sh` runs it on its own stack. The setup state is
  taken on `/gallery/entry-frame` (the real form; `/setup` redirects away
  on a stack with open sign-up).
  The seed's addresses are derived from the test's own title
  (`dana.<8 hex digits>@example.org`): unique per test and engine, so
  parallel tests never meet, and the same in every run, so no address is
  masked; an earlier run's accounts under them are renamed out of the way
  first. Its members are rows written to the database, not invitations,
  so the seed is the same with and without mail. Times the server stamps
  (Joined, Created, Expires, "Checked at") are masked. Entry states are
  snapped as the viewport shows them (both panes) and checked in German
  by check-only variants.
  Site (3): account; status; not found. Admin (7): Team; member flyout;
  invite flyout; the link shown once; Projects; Settings; the delete
  question. First run and notices (3): the Overview with "Get started"
  above a sample dashboard; the new-workspace flyout; the deployment
  notice outside the shell.
  "The link shown once" is taken with the one create request fulfilled
  in the browser (the contract's answer with a fixed link under
  `example.org`): this stack sends mail, and with mail the API returns no
  link; `invitation-journey` proves the real answer on the default stack.
  The deployment notice is taken on `/gallery/outside-shell`.
- No page baseline for: closed sign-up, the invitation's other states,
  the read-only Settings, empty Team and Projects, the archive question,
  `global-error` (each asserted by a journey or a component test, and by
  axe).
- Retaken, not new: `/devices/approve` (12, the new frame);
  `shell-area-admin` (48); the Overview's states and the pair flyout
  (the disclosure); the tables section; and, with the real logo, every
  shell image (624) once. The logo task retakes them in one go and is
  reviewed image by image for nothing but the mark changing.
- The harness (`e2e/visual/area-page.ts`) already snaps a page outside
  the shell by naming what is snapped; the entry frame is snapped as the
  window shows it.
- CI: a fourth suite. `NETRICS_VISUAL_SUITE=admin` runs
  `admin.visual.spec.ts` in one job per engine; `pages` keeps its time.
- TV safety: no new baselines; the nine existing ones byte-identical.

**axe and sizes.** axe on every page state at laptop in both themes and
on the phone in light; the 320 px sideways-overflow check once per state,
in German for the entry pages (their longest strings are German). The
close-out walks every page in Chromium, light and dark, English and
German, at 320, 375, 768, 1,280 and 1,920 px, the keyboard once per page,
and the entry forms once with a password manager's autofill in Chromium
and Safari.

## Risks

- **A protection traded away by accident.** The entry pages are rewritten
  whole. Mitigation: the journeys and unit tests of "Protections" exist
  before the first page is touched and are the gate of every entry task;
  `web/lib/auth.ts`, `next-path.ts` and `auth-errors.ts` are not rewritten.
- **Password managers.** A custom password field is the classic way to
  break autofill. `PasswordInput` is a real password input; the close-out
  checks autofill and save in two browsers; `autocomplete` is pinned by
  tests.
- **The kiosk's move.** A surface changes its route group. It is proven by
  `tv-safety` and a pixel comparison of the three messages; if either
  differs, the kiosk stays where it is and the site layout exempts it by
  path instead.
- **The notice provider at the root** now wraps TV mode and the kiosk. It
  renders nothing without a notice; `tv-safety` runs in that task.
- **The Overview's "Get started" rule** changes a page that the owner has
  seen. The change is one function with its tests; the stage 3 states'
  baselines are retaken and compared for nothing but the card.
- **The first run loses its hand-holding.** The welcome pages said what to
  do; the card has to carry that. The first-run journey walks the whole
  path, and the close-out walks it on a phone. If the owner finds the card
  too quiet, the cost is named under "Decided".
- **The role flyout adds a step.** Changing a role is now row, flyout,
  question. That is intended; if it proves heavy in a team of fifty, the
  alternative is in "Decided".
- **The link shown once is lost by a reload.** By design. The row then
  says "Link, shown once" and Revoke is beside it.
- **Leaving a workspace from the page that lists it.** After the request
  every further read of that workspace is 404. The page does a full load
  of `/` in the same tick as the answer and catches nothing in between.
- **The logo.** With the real logo, 624 shell images change at once. One
  task, one review, nothing else in it.
- **Deleting shared bare classes.** The last admin users of `card`,
  `field`, `error` go in this stage; the Studio still names some. The
  rule of stage 3 holds: a fresh search per class, the Studio journeys and
  `tv-safety` in the same task, leave a class when in doubt.
- **`global-error.tsx` cannot be reached by a journey** without breaking
  the root layout. A component test renders it; the close-out triggers it
  once by hand in a development build.
- **Mail that does not arrive, in the first minute of the product.** The
  hard gate puts a mail between sign-up and everything else. A slow or
  filtered mail is now a lost sign-up. What the design does about it:
  resend with a visible cooldown, the spam hint, a 24-hour link, a
  corrected address without starting over, and a page that goes on by
  itself when the person returns from their mail. What it cannot do: fix
  the sender's reputation. Before the hosted service turns this on, its
  sending domain's records (SPF, DKIM, DMARC) are checked with a real
  sign-up to three large mail providers; that check is in the close-out's
  list and belongs to the hosted service's private runbook, not to this
  repository.
- **Lock-out.** Three ways the gate could shut people out, each closed by
  a rule and a test: an installation without mail (the gate is off);
  accounts that exist (confirmed by the migration); a mail service that
  fails after sign-up (the account exists and is signed in, the step
  offers resend; a failed send is logged without the link, as today).
  One stays open by nature: an installation whose `SMTP_URL` is set but
  wrong gates new accounts that can get no mail. The step's resend says
  "The email could not be sent" then, the API log names the failure, and
  the operator's way out is to fix or unset `SMTP_URL`. The self-hosting
  docs say so beside the value.
- **Mail scanners.** A scanner that opens links would confirm an address
  nobody read if the link confirmed by being opened. It does not: the
  link opens a page with a button. A journey pins that opening the page
  changes nothing.
- **The library under our routes.** Its behaviour was read from its
  source for 1.7.25 ("What the library does today"): it mails confirmed
  accounts on sign-up, its resend is open to strangers, its verify
  ignores the session, its change-email has a flow for confirmed
  accounts. The design depends on none of that staying so: the three
  routes are closed in the bridge and replaced by ours, and each of the
  four facts has a server test that fails if an upgrade (Renovate,
  weekly) changes what the bridge has to block.
- **Two addresses for one person.** Changing the address must move the
  login record and the app's user together, or an invitation for the new
  address would not match the session. Our own route, one transaction, a
  test that injects a failure between the writes; the repair in
  `getSessionIdentity` is the second line only.
- **A confirmation in the wrong browser.** A's link pressed while B is
  signed in confirms A. That is correct (the link proves A's mailbox)
  and confusing if unsaid; the landing says both addresses and offers
  both ways on, and never continues by itself.
- **Mails to unproven addresses.** Resend and "Wrong address?" are the
  two ways a person can make the product mail an address nobody has
  proven. One budget per account and client address, three changes a
  day, and no way at all without a session.
- **The journeys' stack.** Turning mail on for the whole e2e stack would
  put the gate in front of a hundred journeys. It stays off there; the
  `mail` project is separate and small. The risk is the reverse: a page
  that only the `mail` project opens breaks unnoticed in the other
  language. The step's and the landing's texts are covered in both
  languages by component tests and by axe in the visual suite.
- **Terms that change.** The stored addresses say what was accepted; the
  stage does not ask again when they change. If the hosted service's
  terms are versioned by address, a later re-acceptance can be built on
  the stored columns; if they change in place under one address, the
  stored value cannot tell versions apart. Said here so the owner's legal
  texts are published under addresses that change with the text.
- **Between the two deploys** an old web app can meet the gate without
  its page (the general error on "Create workspace"). Either order is
  safe; see "For the merge".
- **The baseline cap.** 308 of 340 are spoken for.

## Order of building

Each task is one issue and one PR into `redesign/web-ui`. There are 24
tasks: 19 before the owner's answers; the answers added the two parts of
address confirmation on the server, terms acceptance, the journeys' mail
stack and the confirm pages (and grew tasks 2, 11 and 15); the builder
check's rulings made the server's resend and change a task of its own
(our own routes, one transaction, the shared budget).

| #   | Task                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Depends on         | Lane |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ | ---- |
| 1   | Safety net: take `main`; narrow the `LEGACY_WEB` globs to files (and drop `app/oauth/**`); `admin-seed.ts`, `admin.visual.spec.ts` and the `admin` suite in CI; the new journeys of "Testing" against today's auth pages, before anything is rebuilt; run every journey that opens a stage 4 page as the baseline; the two links modules (`web/lib/entry-links.ts`, `web/lib/admin-links.ts`); three test files split so that no two lanes edit one (`auth-forms.test.tsx`, `settings-i18n.test.tsx`), and the one e2e helper that invites through the Team page | –                  | A    |
| 2   | The brand: `Logo` in the package with the copies, tokens and manifest; the shell on it; favicon and apple-touch icon; the look switcher, candidate fonts and `data-accent-buttons` removed; notes in the spec, ADR 0033 and the README; `BRAND.md`'s table                                                                                                                                                                                                                                                                                                       | 1                  | A    |
| 3   | `EntryFrame`, `PasswordInput`, the field action; the `entry` gallery section and the frame's gallery page; the app's entry shell on them (`EntryShell`, `EntryBlock`, `use-entry-form.ts`, the `(entry)` layout)                                                                                                                                                                                                                                                                                                                                                 | 2                  | A    |
| 4   | Server: address confirmation, the gate (the library's three routes closed in the bridge; mail on sign-up with none for confirmed accounts; the link to the web app, 24 hours; `POST /v1/email-confirmation`; the gate on the two create routes; accept confirms; contract, OpenAPI; migration `0113`, which also creates the budget's table)                                                                                                                                                                                                                     | 1                  | B    |
| 5   | Server: resend and change (`POST /v1/me/email-confirmation`, `PATCH /v1/me/email` in one transaction with the audit event, the shared budget, on the table of `0113`)                                                                                                                                                                                                                                                                                                                                                                                            | 4                  | B    |
| 6   | Server: terms acceptance (the two values and their check, setup status, the create hook, the three columns, migration `0114`, self-hosting docs)                                                                                                                                                                                                                                                                                                                                                                                                                 | 5                  | B    |
| 7   | Journeys with mail: the sink, the `mail` project and its CI job; today's reset link and emailed invitation written into it; the `admin` visual suite's own stack; a client address per test through the stack's own proxy settings                                                                                                                                                                                                                                                                                                                               | 1                  | B    |
| 8   | #1307: `DataTable` row-action column                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | 1                  | B    |
| 9   | Notices outside the shell: provider at the root, `OutsideShellNotices`, `info` and `sticky`; the deployment notice on them, built by a pure `deployNotices()` and shown on `/gallery/outside-shell`                                                                                                                                                                                                                                                                                                                                                              | 1                  | C    |
| 10  | The kiosk to `app/(screen)`; `SiteFrame` in place of `(site)/layout.tsx` and `nav.tsx`; `/devices/approve` in it; the "No code yet?" disclosure; the shell's bar and content container shared with it (`shell-frame.tsx`)                                                                                                                                                                                                                                                                                                                                        | 2, 9               | C    |
| 11  | Sign in and create account (closed sign-up, the terms box)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 3, 6, 7            | A    |
| 12  | Confirm your address: the step on `/`, `/confirm-email`, resend, wrong address; its journeys                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 4, 5, 7, 9, 11, 16 | A    |
| 13  | Forgot password and new password; the four routes' headers                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 3, 7               | A    |
| 14  | First setup; its page state on the entry frame's gallery page                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 11                 | A    |
| 15  | Invitation (the terms box; no confirm step after an emailed link); `terms-journey`                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 4, 6, 7, 11, 12    | A    |
| 16  | Name your workspace (`/`, `/?new=1`, the gate's refusal) and the shell's new-workspace flyout                                                                                                                                                                                                                                                                                                                                                                                                                                                                    | 3, 4, 9            | C    |
| 17  | The first run on the Overview: "Get started" rules, demo action, Hide; `…/welcome` redirect; Add source's hand-over and explainers; delete `components/onboarding/**`                                                                                                                                                                                                                                                                                                                                                                                            | 10, 16             | C    |
| 18  | Account (with "Not confirmed")                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 4, 10              | C    |
| 19  | Status; root not-found and global error; the error boundaries of the entry and site groups                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | 10                 | C    |
| 20  | Team: members table, member flyout, change role, remove, leave                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | 2, 8               | B    |
| 21  | Team: invitations table, invite flyout, shown once, revoke; palette and hash                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | 16, 20             | B    |
| 22  | Projects: table, tiles, flyout, archive                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | 2, 8               | B    |
| 23  | Settings: one form, read-only view, danger zone, anchors                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | 2, 16              | B    |
| 24  | Cleanup and close-out: delete `auth.css` and the stage 4 parts of `globals.css`, `LEGACY_WEB`, README "Page patterns" (entry frame, site frame, settings page, a change of access asks, shown once), spec walk (also with mail, both languages), the milestone with its merge note, the branch protection rule prepared for the owner                                                                                                                                                                                                                            | all                | –    |

Three lanes run side by side after task 1:

- **Lane A (the way in):** 2, 3, 11, 13, 14, 12, 15. The package first,
  because 2 retakes the shell's images and 3 is what every entry page
  stands in. 13 and 14 fill the time until lane B's server tasks have
  merged; then 12 and 15.
- **Lane B (the server, then the Admin area):** 4, 5, 6, 7, 8, 20, 21,
  22, 23. The three server tasks first, since lanes A and C wait for
  them; they touch `apps/server`, `packages/contracts` and
  `packages/database` and nothing a page task edits. 23 waits for 16.
- **Lane C (outside the shell and the first run):** 9, 10, 16, 17, 18, 19. 10 waits for 2 (the logo in the bar), 16 for 3 and 4.

Where the lanes meet, the later task waits: 2 before anything is snapped
with a logo in it; 4, 5 and 6 all edit `apps/server/src/auth/index.ts`
and the setup status, so they follow each other on one lane; 11 and 15
take the terms box from 6; 12, 16 and 18 read `emailConfirmed` from 4,
and 12 needs 5's two routes; 10 and 17 both touch the pair flyout, 10
first; 9 before 12, 16 and 18, which say their results as notices outside
the shell. 11 takes the terms box's page states from the stack 7 gives
the `admin` visual suite, and 15 rewrites a journey of 7's `mail`
project; 12 adds its block to the page 16 moves into the entry group.
The two links modules come with 1 and the app's entry shell with 3, so
that no lane waits for another lane's page task to get them; each page
task moves its own pages into the `(entry)` group. 20, 21, 22 and 23 wait
for 2, because they snap the top bar and retake `shell-area-admin`, the
images 2 retakes with the logo; 21 waits for 16 (both edit the palette's
built-in commands); 15 waits for 12 (it edits the journey 12 creates).
Task 24 closes all three.

## Decided in the owner's name

Each is a default built into the pages; the cost is what changes if it is
overruled.

- **Two frames and one spine (approach B).** Reason: no one-off frame
  left, and the new person is in the real product after one field.
  Overruled toward A: tasks 10, 16 and 17 shrink to re-cladding, the
  welcome pages stay; toward C: account and status move into the shell,
  about two tasks and a decision about their URLs.
- **The entry frame is two panes, the form at the start, the brand at the
  end; not a centred card.** Reason: the first screen should be the
  product's, and the title must not jump when the form grows. Overruled
  toward a centred column: one layout in `EntryFrame`, the gallery page
  and nine page states retaken.
- **The brand pane shows the name in split-flap tiles and one sentence.**
  Reason: it is the brand's own asset for headers, it says what the
  product does, and it invents nothing. Overruled toward a drawn sample
  dashboard: the pane's content is one prop; toward no pane: one prop and
  the same baselines.
- **The pane's sentence:** "Your numbers on the wall, up to date. Nobody
  has to touch the screen." Taken from `BRAND.md`'s idea. Overruled: two
  catalog lines.
- **The tile flips once when an entry page opens.** Reason: the brand's
  one movement, used once. Overruled: one class.
- **A new password is typed once and can be shown.** The reset page's
  second field goes. Reason: showing the text is the better check, and
  sign-up never had a second field. Overruled: one field and one rule
  back; small.
- **Signed out, the theme can be chosen in the footer; the language
  follows the installation and the browser.** Reason: the theme is a
  cookie the server already reads; a language choice before sign-in would
  need a new cookie in `lib/i18n`. Overruled: that cookie and a control;
  about half a task.
- **"Forgot password?" stays beside the Password label and comes after
  the field in the tab order.** Overruled: a line under the button.
- **Sign-up's "this address has an account" stays as it is** (confirmed
  by the owner on 2026-12-21: "Keep the session"; recorded, not open).
  Reason:
  the gate the owner chose is on workspaces, so sign-up still signs in
  and still has to say why it did not. Overruled toward silence: no
  session before confirmation (the library's `requireEmailVerification`),
  the confirm step without a signed-in account, and "wrong address"
  becomes "sign up again"; about two tasks.
- **The gate is on creating a workspace, not on signing in.** Reason: the
  owner's rule names workspaces; a signed-in account can correct its
  address and ask again. Cost if wrong: as the line above.
- **The gate applies only where mail is configured.** Reason: an
  installation that cannot send the link must not lock everyone out.
  Overruled toward "always": self-hosters without mail could create no
  workspace; not buildable without another way to confirm.
- **Accounts that exist count as confirmed.** Reason: production data
  survives, and nobody with a workspace is asked to prove an address they
  have used for months. Overruled toward asking them: the migration is
  dropped and every existing account meets the step at its next new
  workspace (never for the ones it has).
- **A link, not a code; valid 24 hours; opening it confirms nothing, a
  button does.** Reason: the library's own flow and mail exist; a scanner
  must not confirm. Overruled toward a six-digit code typed into the
  step: the library's one-time-code plugin, a new mail text and a code
  field; about one task, and the landing page goes.
- **Confirming signs nobody in.** Reason: a mail link is not a
  credential. Overruled: one option of the library; the "sign in to go
  on" state goes.
- **A mistyped address is corrected on the step, only while
  unconfirmed.** Reason: otherwise a dead account holds the wrong
  address. Overruled: "Sign out and sign up again" in its place; the
  change route and its budget are not built.
- **An emailed invitation counts as confirmation, also for an account
  that exists.** Reason: it proves the same mailbox. Overruled: one line
  in the accept; such a person meets the step when they create their own
  workspace.
- **The terms box is not ticked, sits above the button, and names both
  texts in one sentence.** Reason: one act of consent, plainly asked.
  Overruled toward two boxes: one more field and header part.
- **The acceptance stores the time and the two addresses as accepted, on
  the user's row; nobody is asked again when they change.** Reason: the
  owner's recommended record, and the smallest schema. Overruled toward
  re-acceptance: a gate like the confirm step and a comparison at
  sign-in; about two tasks.
- **First setup is exempt from the terms box.** Reason: the operator
  publishes them. Overruled: the same box on `/setup`; small.
- **Controller's call 1: "Send the link again" is for the signed-in
  person only, for the session's own address; the library's signed-out
  resend is blocked on the server.** Reason: today anyone can make the
  server mail a verification link to any unconfirmed address; the stage
  closes that. Cost if wrong: a person who is signed out and lost the
  mail signs in first (one step more); reopening a signed-out resend is a
  route and the exposure back.
- **Controller's call 2: "Wrong address?" shares one budget with resend:
  5 sends in 15 minutes per account and per client address, and at most 3
  address changes per account in 24 hours.** Reason: each change mails an
  unproven address; the sender's reputation. Cost if wrong: a person who
  mistypes four times in a day signs up again; the numbers are three
  constants.
- **Controller's call 3: a link pressed while signed in as another
  account confirms the token's account, and the page says which address
  is confirmed and which account the browser is signed in as, with both
  ways on; it never continues silently.** Reason: the link proves that
  address and grants no session. Cost if wrong (toward refusing): one
  comparison in the confirm route and a "sign in as the other account
  first" state instead; the confirmed address would then never be named.
- **Controller's call 4: an address change writes the login record and
  the app's user row in one transaction, through the stage's own route;
  the library's change-email stays closed; the repair in
  `getSessionIdentity` is a second line.** Reason: a session whose two
  rows disagree matches the wrong invitations. Cost if wrong: about half
  a server task spent on a route the library could have served with a
  repair.
- **Controller's call 5: stage 4 requires no deploy order.** The
  contract's defaults make either order safe; "API first" stays in the
  merge note only for stage 3's migration and API changes, and the hosted
  service sets the terms addresses after the new web app is live. Cost
  if wrong: none to build; if an order is wanted after all, its
  mechanism belongs to the private release repository.
- **Controller's call 6: the confirm route reads the account's flag
  before it calls the library.** Reason: the library's token is not used
  up and a second press answers like a first; the design promises one
  error for a used link. Cost if wrong: one read less, and a used link
  then says "Address confirmed" again, to whoever holds it.
- **Controller's call 7: the library's three routes are closed twice, in
  the bridge and in the library's `disabledPaths`.** Reason: a spelling
  the bridge misses must not reach a route that mails strangers. Cost if
  wrong: one option; none to a user.
- **Controller's call 8: a change of address that is refused as unusable
  still counts against the 3 changes in 24 hours.** Reason: the refusal
  tells that an address has an account, and the design bounds that
  knowledge. Cost if wrong: a person who mistypes into taken addresses
  three times waits a day or signs up again; one condition.
- **Controller's call 9: the budget is counted and written under an
  advisory lock on the account.** Reason: two requests at once must not
  both take the last send. Cost if wrong: none to a user; one statement.
- **Controller's call 10: with the gate off, `PATCH /v1/me/email`
  answers 403 `email_confirmation_off`.** Reason: without mail no link
  can prove the new address, and no page offers the change there. Cost
  if wrong: an account on an installation without mail that mistyped its
  address signs up again; opening the route there is one condition and
  an unproven address changed at will.
- **Controller's call 11: the terms header holds the terms address, one
  space, the privacy address, compared exactly.** Reason: the server
  must refuse a page that showed other or older addresses; an address
  holds no space. Cost if wrong: the format is one function shared by
  the page and the server.
- **Controller's call 12: first setup is exempt from the terms only when
  the setup token was consumed for that account.** Reason: a header
  anyone can send must not skip the check. Cost if wrong: none; the
  other reading is a hole.
- **Deleting a project is not in this stage** (question 6,
  not put to the owner). The API can (`projects:delete`); the app keeps
  offering archive only. Cost if wrong: one task later ("Delete project"
  for archived projects with the name typed to confirm), and until then a
  workspace cannot get rid of a project for good.
- **An invitation link stays tied to "no mail"** (question 7,
  not put to the owner). With mail, invitations are mailed and no link is
  shown; the mailed link is what proves the mailbox. Cost if wrong: an
  API change ("copy link instead"), and until then a colleague whose mail
  filter eats the invitation needs it sent again by revoke and invite.
- **A favicon and an apple-touch icon are added; no web manifest.**
  Reason: the web app had none to replace, a tab needs one, an admin is
  not an installable app. Overruled: the manifest and its icons from the
  same folder; small.
- **After sign-in a person with several workspaces lands in the first of
  their list, as today.** Overruled toward "the last one opened": a
  preference cookie and one line in `/`.
- **The first run ends in the shell, on the Overview's "Get started"; the
  welcome pages go.** Reason: one catalogue of sources, one pairing flow,
  and the person learns the product by using it. Overruled toward a
  guided wizard: a `WizardFrame` at `…/welcome` that links into the same
  three flows; about two tasks.
- **"Get started" shows until its three steps are done or it is hidden,
  and demo data does not count as a source** (and, ruled while building,
  not while a dashboard in scope is shown by a paired screen: see "While
  building"). Reason: with demo data
  ticked, a new workspace has a dashboard at once and stage 3's rule would
  never show the card. Overruled toward stage 3's rule alone: one
  condition; then a new workspace with demo data has no guide.
- **"Hide" is remembered per browser and workspace.** Reason: nothing
  about onboarding is stored on the server today. Overruled toward per
  person: a field on the membership, an API change.
- **Step 2 opens "New dashboard" on "One slide per connected source" once
  a source exists.** Reason: the shortest way to a dashboard with numbers.
  Overruled toward the Templates index: one href.
- (Owner decision 5, recorded, not open: the workspace form's demo box
  stays ticked.)
- **"New workspace" inside the shell is a flyout; `/?new=1` stays as a
  page.** Reason: the layer rule. Overruled: the switcher links to the
  page again; small.
- **The create-workspace page offers "Sign out".** Reason: a wrong
  account is otherwise stuck. Not expected to be overruled.
- **Account, status, the pairing page and not-found share a site frame
  outside the workspace.** Reason: none of them belongs to a workspace
  and one is public. Overruled toward the shell: see approach C.
- **Team is one page with two tables, not tabs.** Reason: both are short
  and an admin reads them together. Overruled: `LinkTabs` and `?tab=`;
  small.
- **A role is changed in the member's flyout and every change asks.**
  Reason: the standing rule for privilege changes, and the flyout is where
  a role can say what it may do. Overruled toward asking only when admin
  or owner is involved: one condition; toward a select in the row with a
  question: the flyout stays for the details, about half a task.
- **Each role carries one sentence on what it may do**, checked against
  the permission table by a test. Wording is the owner's.
- **A member can leave a workspace** (every role, from their own row).
  Reason: the API has allowed it since the member routes exist and only
  owners and admins could reach it. #973 keeps resend and ownership
  transfer. Overruled: one menu item less.
- **Revoking an invitation and archiving a project ask.** Reason: both
  stop something working for someone else. Overruled per action: one call
  less.
- **The invitation link without mail is shown once, in the flyout, with a
  question before it is closed uncopied.** Reason: the standing rule for
  tokens. Not expected to be overruled.
- **Projects show what they hold** (dashboards and sources), from two
  lists the app already reads. Overruled: one column less, two reads
  less.
- **Settings has one Save for name, time zone, language and currency.**
  Reason: one request, one leave guard, one notice. Overruled toward a
  Save per card: two forms; small.
- **The three link cards leave Settings.** Reason: the menu has Projects,
  Themes and Team. Overruled: three `CardLink`s at the page's end.
- **A role that may not change settings sees their values.** Reason: the
  time zone explains every "today" on a dashboard. Overruled: the one
  sentence again.
- **The language on the account page saves when it changes; the password
  has its own button.** Reason: as the account menu does. Overruled: a
  Save for the card.
- **Not found answers the same for an unknown URL and for someone else's
  workspace.** Reason: it does today. Not expected to be overruled.
- **The new deployment notice is a notice**: the search pill in the
  shell, the bottom bar outside it, with "Reload now" while it waits.
  Overruled: wording and one action.
- **The reset, setup and invitation URLs are served with no referrer and
  no store.** Reason: they hold single-use tokens. Not expected to be
  overruled.
- **The kiosk moves to a route group of its own.** Reason: a surface
  should not sit in an admin layout. Overruled: an exemption by path in
  the site layout.
- **At most 340 new baselines.** Entry and Admin states in the reduced
  set, one new gallery section without the wide size, no page baseline for
  states a journey and axe cover. Overruled toward German baselines of the
  entry pages: 90 more.
- **German says "du"**, also on the sign-in page.

## Open issues that belong to this stage

- #1307 (`DataTable` row-action column): task 8.
- #1273 (the flyout sheet with the on-screen keyboard on a real iPhone):
  checked with the invite flyout and the entry forms; closed only with a
  device in hand.
- From the milestone's known gaps, without a number: tokens outside the
  root layout (task 19); the account page's sign-out error (task 18).
- Assigned to stage 4 by the stage 3 close-out: sign-in, onboarding,
  OAuth, team, settings, the kiosk and the pages outside the workspace,
  the old top navigation and the new deployment notice (tasks 9 to 23).
- From #1220, touched here but not closed: `disabledReason` on `Switch`,
  `RadioGroup` options and `CardOption`; `Checkbox` rows with a badge on
  phones (the workspace form's demo box has no badge).
- New, filed with the stage: one issue each for the address confirmation
  gate (tasks 4 and 5) and the terms acceptance (task 6), under milestone 18, each
  naming its migration. #974 is not closed and not shortened: it never
  held address confirmation.
- For stage 5, recorded here: branch protection on `main` before the
  merge (the builder prepares the rule, the owner confirms it in GitHub);
  the merge note's deploy order and its two migrations.
- Not this stage, listed so they are not picked up: #973 (resend,
  ownership transfer; "leave" is done here), #974, #975, #976, #978
  (milestone 15; owner decision 4 for #978); #1207 (conflict detection); #1232, #1256, #1302, #1303,
  #1327 (stage 5 or the Studio); #1260, #1263 (CI); #1306, #1322
  (server); the flaky tests #1282, #1290, #1313, #1315, #1323, #1324,
  #880.

## Left to the builder

Exact spacing inside the two panes, icon choice, the wording of each
string in both languages (the copy above is the intent), column
priorities of the three tables, how the brand copies become a component
(as long as the copies stay byte-identical and tested), the seed's
invented names, how the mail sink is built (as long as it listens on the
loopback address only and adds no dependency younger than a few days),
the split of `members-manager.tsx`. Each choice a user sees is listed in the task's PR
body so the owner can review them on the running app.

## Corrections made while planning (2026-12-21)

The plan (`docs/superpowers/plans/2026-12-21-web-ui-admin-auth.md`) found
places where this design could not be built as written. Each is changed
above, where its statement lives; this list says what changed.

- Error boundaries: `app/(entry)/error.tsx` and `app/(site)/error.tsx`
  instead of a root `app/error.tsx`, which would have reached the kiosk.
- "The link shown once" page state: taken with the create request
  fulfilled in the browser, because the `admin` visual stack sends mail.
- The deployment notices: built by a pure `deployNotices()` and snapped
  on `/gallery/outside-shell`; the watcher is silent in a build without a
  real commit.
- `/setup`'s page state: taken on the entry frame's gallery page.
- The mail journeys: a Playwright config and CI job of their own; the
  admin visual spec on its own stack, no longer part of an unset suite.
- The `email_confirmation_sends` table: created in migration `0113` by
  Task 4, used by Task 5.
- `globals-css.test.ts` exists at the repository root.
- The brand's file names, checked against netrics-so/brand: the favicon
  (`assets/web/favicon.svg`, `favicon.ico`), the apple-touch icon
  (`assets/web/apple-touch-icon.png`) and the flip
  (`assets/motion/netrics-flip.svg`) exist as `BRAND.md` names them; the
  `.ico` and the apple-touch icon are now named by path.
- Status: "owner decision 6", not 8.
- "Order of building": Task 11 also waits for 7; Task 12 for 9 and 16;
  Task 15 for 7; Task 17 for 10; the two links modules come with Task 1,
  the app's entry shell with Task 3; `terms-journey` comes with Task 15
  and `confirm-address-journey` with Task 12, not with the server tasks.
- "Server and API changes" and "Decided in the owner's name" (controller's
  calls 6 to 12): the confirm route reads the flag first; the closed
  routes are also in `disabledPaths`; refused change attempts count; the
  budget runs under an advisory lock; `PATCH /v1/me/email` answers 403
  `email_confirmation_off` with the gate off; the terms header's format;
  the setup exemption tied to the consumed token.
- "Owner decisions, 2026-12-21": the approval ("Approved, write the
  plan") and "Keep the session" for sign-up.

### From the pre-flight scan of the plan against the code

- "Order of building": Tasks 20, 21, 22 and 23 also wait for Task 2, Task
  21 for Task 16, Task 15 for Task 12; Task 1 also splits two test files
  and adds the e2e helper that invites through the Team page; Task 10
  shares the shell's bar and content container.
- The `selfhost` check and the tests that compare the whole setup status
  change with Tasks 4 and 6.
- The `admin` visual seed: addresses derived from the test's title, an
  earlier run's accounts renamed first, members as database rows, stamped
  times masked; entry states snapped as the viewport, checked in German.
- The budget in tests: a client address per case in the server suite and
  per test in the `mail` project, through the product's proxy settings;
  no switch, no reset.
- The required check `e2e` tests the mail job's result.
- `/devices/approve` retakes 12 images, not 20.
- The invitation page renders one of five blocks, not six.
- TV mode: one journey of Task 19 opens a `…/tv` URL as a non-member.
- The new-workspace flyout sends a gated account to `/?new=1`.

### While building

- Tablet: the logo at the start of the block's column (Task 3's review),
  not at the start of the band.
- Dark theme: a hairline in `--line` on the form pane's end edge (Task
  3's re-review).
- "Get started" step 1 counts the sources the project's dashboards can
  read: its own and the unassigned ones (on "All projects", the
  workspace's); "Explore with demo data" asks whether the workspace has
  demo data anywhere (Task 17's review, owner's ruling).
- "Get started" does not show above the link cards while a dashboard in
  scope is shown by a paired screen, whatever the sources (Task 17's
  review, owner's ruling). It is read on every visit, not stored: if the
  last such screen is unpaired, the card can come back while a step is
  open and it is not hidden (Task 17's re-review).
- "Explore with demo data" is offered only while step 1 is open and the
  workspace has no demo data (Task 17's fix round; with a real source in
  reach the action is gone).
- Team on phones: three-line rows (name with the "You" chip and the
  menu; the email; the role), not two (Task 20's fix round, the
  package's stacked row).
- Confirm link, "signed in as someone else": both addresses in full in
  the sentences, the two buttons short and without addresses ("Continue
  with this account", "Switch account"; Task 12's review).
- Terms: the acceptance is written on the login record in the insert
  that creates it and copied to `users`; `0114` adds the three columns to
  both tables (Task 6's review).
- The reset request answers before the mail is sent (Task 13's fix
  round): the page's "could not send" sentence is gone and a failed send
  is only logged; the 429 uses `authErrors.tooManyAttempts`.
- API fixes made inside page tasks, although "Named so that nobody adds
  them quietly" asks for their own issue: the reset mail no longer awaited
  (Task 13); re-inviting an address replaces its open invitation only if
  the caller may revoke it (403 `invitation_not_replaceable`), audited
  (Task 21). Both are in the milestone's merge note.
- `next-path.ts` changed in meaning after all (Task 11's review):
  `safeNextPath` is hardened against control characters and other
  values that would leave the origin, and refuses `/api` paths.
- `app/not-found.tsx` answers TV mode, Studio and `/kiosk/…` addresses
  with a chrome-free "404" and one line in the request's language (no
  frame, link, button or notice), chosen by the request path; on any
  other address it is the site frame's page described above; an address
  that cannot be read counts as a wall screen. Task 19's
  journey asserts that on a non-member's `…/tv` (Task 19's review). A
  render error at a TV-mode address shows one line the same way
  (`[dashboardId]/error.tsx`, `lib/screen-surface.ts`); the Studio keeps
  its Retry and its way back (Task 19's fix round 1).

### After the final review (stage 4 fix wave)

- An address change also deletes the account's outstanding
  password-reset links, in the same transaction: a link mailed to the old
  address does not outlive it (server review I1).
- `/login` gets the token pages' two headers too: its `next` can carry an
  invitation's link (entry review I1).
- Notices never draw on a wall screen: `OutsideShellNotices` draws
  nothing in TV mode (also opened in a browser) or on the kiosk, and the
  deployment watcher reloads TV mode without a word as it does the kiosk;
  "{workspace} was deleted." waits for the next workspace page that is
  not TV mode. One rule decides what is a wall screen
  (`lib/screen-surface.ts`), also for the shell's variant; the Studio is
  an editing tool and keeps the shell's notices (UI review I2, admin
  review M11). This replaces "TV mode opened in a browser" in "Notices
  outside the shell".
- The only workspace's disabled "Delete workspace" also says its reason
  as a line in the danger card at rest, not only as the button's tooltip
  and description (admin review M13).
- Sign-up's own confirmation mail counts against the budget but is never
  refused by it; how many sign-ups one client address makes is bounded
  only by the sign-up rate limit (server review M3).
- The global error page has no journey and no axe run of its own: it is
  reached only when the root layout's own reads fail, which a journey on
  the running stack cannot cause without a test path in the product. Its
  component test and the close-out's walk (forced on a production build,
  both languages and schemes) stand for it (tests review M4).
