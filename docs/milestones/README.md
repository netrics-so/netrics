# netrics v1 implementation roadmap

> This roadmap turns the product and architecture into small, sequential
> delivery units. Complete one milestone before opening the next one.

## How to use this roadmap

Each milestone ends in a working state that can be demonstrated and deployed.
Milestones are ordered by dependency and product learning, not by technical
layer. A milestone is complete only when its exit gate passes.

Working rules:

1. Keep `main` deployable.
2. Build only the abstractions required by the current milestone.
3. Split milestone work into reviewable pull requests, each leaving tests green.
4. Put database changes in forward-compatible migrations.
5. Record a new architectural decision in `docs/decisions/` only when the
   existing architecture does not answer it.
6. Keep unfinished UI unavailable outside development rather than exposing
   nonfunctional controls.
7. Run the milestone's end-to-end scenario before marking it complete.
8. Update the relevant milestone file when scope changes; do not silently move
   unfinished work forward.

## Version 1 outcome

Version 1 is complete when a small product team can:

- Create a workspace, invite people, and assign roles
- Organize connections and dashboards with optional projects
- Connect Vercel Web Analytics, Google Search Console, App Store Connect, and
  Apple Ads from the marketplace
- Create several connections using the same connector
- Create a declarative custom API connection
- Build dashboards from normalized and derived metrics
- Pair an Apple TV, assign a playlist, and manage it remotely
- Create alerts that deliver email or webhook notifications
- Share dashboards through revocable links
- Use modern login methods, OIDC, SAML, and SCIM
- Buy and operate the hosted service
- Install the same complete product through Docker Compose

The hosted service runs immutable public server images on Railway and builds
the web frontend on Vercel from the same commit (ADR 0013). The self-hosted
distribution runs the signed images.

## Sequence

| Milestone                                                                                 | Working result                                                   |
| ----------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| [00 — Repository foundation](./00-repository-foundation.md)                               | Local web, API, and PostgreSQL skeleton                          |
| [01 — Delivery foundation](./01-delivery-foundation.md)                                   | A merge to main deploys exact images to Railway                  |
| [02 — Identity and tenancy](./02-identity-and-tenancy.md)                                 | Secure workspace login and isolation                             |
| [03 — Connector and metrics spine](./03-connector-and-metrics-spine.md)                   | Demo connector syncs durable observations                        |
| [03.1–03.3 — Post-audit hardening](./03x-post-audit-hardening.md)                         | Secure roles, correct sync, portable self-host                   |
| [04 — Dashboard MVP](./04-dashboard-mvp.md)                                               | A browser dashboard displays collected data                      |
| [05 — Vercel Web Analytics](./05-vercel-connector.md)                                     | First real marketplace connection                                |
| [06 — Screens and Apple TV](./06-screens-and-apple-tv.md)                                 | Paired Apple TV displays a managed playlist                      |
| [07 — Google Search Console](./07-google-search-console.md)                               | Reusable user OAuth and Google metrics                           |
| [08 — App Store Connect](./08-app-store-connect.md)                                       | Signed-key auth and app-store metrics                            |
| [09 — Dashboard Studio](./09-dashboard-studio.md)                                         | Slides, widgets, themes and images on every screen               |
| [09.1 — Internationalisation](./09.1-internationalisation.md)                             | English and German everywhere                                    |
| [09.2 — Screen formats and display modes](./09.2-screen-formats.md)                       | Any screen, auto and custom layouts, two modes                   |
| [09.3 — Signal design](./09.3-signal-design.md)                                           | Light admin, full sidebar, polished animated TV                  |
| [10 — Apple Ads](./10-apple-ads.md)                                                       | Token-exchange auth and Apple Ads metrics                        |
| [10.1 — netrics TV on iPad and iPhone](./10.1-netrics-tv-ipad-iphone.md)                  | Paired iPads and iPhones show the dashboard                      |
| [11 — Reusable data models and dashboard filtering](./11-projects-and-derived-metrics.md) | Prepare and relate data, define measures, filter full dashboards |
| [11.2 — App slides on TV](./11.2-app-slides-on-tv.md)                                     | Per-app slides with data freshness on Apple TV                   |
| [13 — Custom API connector](./13-custom-api-connector.md) (done 2026-11-21)               | Safe declarative connection builder                              |
| [13.1 — Developer sources](./13.1-developer-sources.md)                                   | Railway, Vercel deploys, Hetzner, PostHog, health checks on TV   |
| [13.2 — Quick setup and live TV](./13.2-setup-and-live-tv.md)                             | Few-step product setup, TV applies changes within seconds        |
| [13.3 — Data to dashboards](./13.3-data-to-dashboards.md)                                 | Widgets use tables directly, formats, previews, logos            |
| [14 — Alerts and notifications](./14-alerts-and-notifications.md)                         | Stateful rules deliver email and webhooks                        |
| [12 — Community connector system](./12-community-connectors.md)                           | Public SDK, template, catalog, and review pipeline               |
| [15 — Collaboration and access](./15-collaboration-and-access.md)                         | Complete sharing, identity, and administration                   |
| [16 — SaaS control plane](./16-saas-control-plane.md)                                     | Billing, provisioning, limits, and operations                    |
| [17 — Production hardening and v1](./17-production-hardening.md)                          | Tested self-host and SaaS v1 release                             |
| [18 — Web UI redesign](./18-web-ui-redesign.md)                                           | One component set, three-area shell, search, light and dark      |

## Dependency map

```text
00 repository
└── 01 delivery
    └── 02 identity and tenancy
        └── 03 connector and metrics spine
            └── 03.1 security hardening
                ├── 03.2 sync and data-layer correctness
                └── 03.3 portable images and self-hosting
                    └── 04 dashboard MVP (after 03.2 and 03.3)
                └── 05 Vercel
                    └── 06 screens and Apple TV
                        └── 07 Google Search Console
                            └── 08 App Store Connect
                                └── 09 Dashboard Studio
                                    ├── 09.1 internationalisation (cross-cutting)
                                    ├── 09.2 screen formats and display modes
                                    ├── 09.3 Signal design
                                    ├── 10.1 netrics TV on iPad and iPhone (after 09.2 and 09.3)
                                    └── 10 Apple Ads
                                        └── 11 reusable data models and dashboard filtering
                                            ├── 11.2 app slides on TV
                                            ├── 12 community connectors
                                            └── 13 custom API (needs only the dataset contract of 11)
                                                ├── 13.1 developer sources (also after 11.2)
                                                │   ├── 13.2 quick setup and live TV
                                                │   └── 13.3 data to dashboards
                                                └── 14 alerts
                                                    └── 15 collaboration
                                                        └── 16 SaaS control plane
                                                            └── 17 v1 hardening

18 web UI redesign (needs 09.3 and 09.1; runs on an integration branch,
independent of the sequence above)
```

The ordering is intentionally strict for a solo implementation. Later, a larger
team could parallelize independent connectors after milestone 07.

## Current status

State on 2026-11-14.

- Done: 00, 01, 02, 03, 03.1 (security hardening), 03.2 (sync and data
  layer), 03.3 (portable images and self-hosting; release `v0.1.0`), 04
  (tile dashboards, TV layout, demo onboarding), 05 (Vercel Web Analytics
  connector)
- Built and deployed, exit gate open: 06 to 09.3. All build work is merged
  and runs on the hosted service. What remains is run or reviewed by the
  owner:
  - 06 (Apple TV): the hosted run on a physical Apple TV passed; the
    self-hosted run remains (#58).
  - 07 (Google Search Console,
    [ADR 0012](../decisions/0012-oauth-authorization-code-platform.md)): the
    hosted run passed; the self-hosted run (#137) and publishing the hosted
    Google OAuth app (#138) remain.
  - 08 (App Store Connect,
    [ADR 0014](../decisions/0014-app-store-connect-signed-keys.md)): the
    hosted run passed; the self-hosted run remains (#176).
  - 09 (Dashboard Studio, [ADR 0015](../decisions/0015-dashboard-studio.md)):
    the owner's check on the TVs and the self-hosted run remain (#227).
  - 09.1 (internationalisation, English + German,
    [ADR 0016](../decisions/0016-internationalisation.md)): the umbrella
    check (#162) and the owner's German wording review (#299) remain.
  - 09.2 (screen formats and display modes,
    [ADR 0017](../decisions/0017-screen-formats-and-display-modes.md)): the
    exit gate (#285) and small Studio follow-ups (#298) remain.
  - 09.3 (Signal design, [ADR 0018](../decisions/0018-signal-design.md),
    with the widget types of
    [ADR 0019](../decisions/0019-signal-widget-types.md)): the exit gate
    remains (#314).
- In progress: the hosted web frontend moves to Vercel
  ([ADR 0013](../decisions/0013-web-frontend-on-vercel.md)). The web build
  guard (#160) and the cut-over (#161) remain.
- Done: 10 (Apple Ads), designed in
  [ADR 0020](../decisions/0020-apple-ads-platform-api-token-exchange.md).
  The exit gate (#378) passed hosted and self-hosted on 2026-11-20, and
  Apple Ads is available on every installation. The separate owner OAuth
  application (#379) sits outside the gate and remains.
- Built, real-device/store acceptance open: 10.1 (netrics TV on iPad and
  iPhone, #419 and #420), designed
  in [ADR 0021](../decisions/0021-netrics-tv-on-ipad-and-iphone.md) and
  accepted by the owner on 2026-10-30. Both platforms reached TestFlight on
  2026-10-30; App Store preparation/submission is deferred by the owner.
- Priority update 2026-11-04: the owner requests reusable data preparation,
  cross-source relationships, calculations and full-dashboard filtering,
  with easy multi-app Apple/Google Play templates. Milestone 11 now proposes
  five delivery gates for this expanded scope; implementation architecture
  and logical schema are proposed in
  [ADR 0022](../decisions/0022-reusable-data-model-and-processing.md).
  Google Play ingestion and public listing ratings are implemented (#457,
  #462). An overall cross-store rating is deliberately not computed.
  This takes priority over starting the later connector/community features;
  existing real-account/device/self-hosted acceptance gates remain open.
- Milestone 11 ([ADR 0022](../decisions/0022-reusable-data-model-and-processing.md)):
  11A is done (#440). 11B, 11D and 11E are built and tested; the
  remaining engineering work for the gates #441–#444 is designed in
  [the completion design](./11-completion-design.md). The umbrella #439
  stays open until every gate and the owner's real-account acceptance
  (hosted and self-hosted) pass.
- Priority update 2026-11-16: the owner requests an app portfolio on Apple
  TV with one slide per app and, on every number, when the next numbers are
  expected. [Milestone 11.2](./11.2-app-slides-on-tv.md) (#701–#710) is
  planned before milestone 12.
- Priority update 2026-11-23: milestone 13 is done (2026-11-21). The owner
  runs several products on Railway, Vercel, Hetzner, the App Store, Google
  Play, PostHog and Search Console and wants their operations on the TV
  next to the product numbers. The order is now
  [13.1 developer sources](./13.1-developer-sources.md) (read-only POST and
  GraphQL in the custom API connector,
  [ADR 0030](../decisions/0030-custom-api-read-only-post.md), plus native
  Railway, Vercel deployments, Hetzner Cloud and PostHog connectors, health
  checks and a status widget), then
  [13.2 quick setup and live TV](./13.2-setup-and-live-tv.md) (#783,
  #789), then 14 (alerts), then the slide design pass. Milestone 12
  (community connectors) moves after 14. The dependency map shows
  technical prerequisites; the sequence table shows the delivery order.
- Priority update 2026-12-04: a gap audit of the product goals against
  `main` (#983) filed every gap as an issue (#947–#982). The owner placed
  [13.3 data to dashboards](./13.3-data-to-dashboards.md) after 13.2 and
  before 14: widgets bound directly to tables, field formats, automatic
  previews, type inference, per-connection sync interval and dataset
  selection, and real provider logos. The remaining gaps stay in the
  backlog. Milestone 12 (#979–#982) and 15 (#973–#978) now have GitHub
  milestones. v1 keeps workspace-wide roles only (#972).
- Priority update 2026-12-06: the owner requests a redesign of the admin web
  app on a shared component set, with three areas, global search and light
  and dark themes. [Milestone 18](./18-web-ui-redesign.md) (stage 1:
  #1039–#1051) is designed in
  [ADR 0033](../decisions/0033-web-ui-foundation.md) and delivered on the
  integration branch `redesign/web-ui`; `main` keeps the current UI until
  all five stages are done.
- Tracking: GitHub milestones, issues and the "netrics roadmap" project
  board; hosted-service steps are tracked in the private cloud repository

The MVP target is an Apple TV showing demo and Vercel metrics. See
[ADR 0007](../decisions/0007-native-tvos-tiles.md) for the native-tiles
decision.

## Milestone completion record

When a milestone is done, add a short completion block to its file:

```md
## Completion

- Completed: YYYY-MM-DD
- Release: v0.x.0
- Pull requests: ...
- Material deviations: ...
```

Do not pre-fill completion sections. The roadmap describes intended work; the
Git history and completion record describe what actually shipped.
