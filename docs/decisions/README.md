# Decisions

Short ADR-style records for decisions that should stay stable while the
product is built.

| #                                                          | Decision                                                                                       |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| [0001](./0001-database-tooling.md)                         | Database tooling: Drizzle ORM + drizzle-kit                                                    |
| [0002](./0002-runtime-schemas.md)                          | Runtime schema library: zod                                                                    |
| [0003](./0003-toolchain-versions.md)                       | Toolchain versions: Node.js 26 LTS, pnpm 10, TypeScript 6.0                                    |
| [0004](./0004-formatting-and-linting.md)                   | Formatting and linting: Prettier + ESLint flat config                                          |
| [0005](./0005-authentication-integration.md)               | Authentication integration: Better Auth behind adapters                                        |
| [0006](./0006-postgresql-job-queue.md)                     | Job queue: hand-rolled PostgreSQL table, SKIP LOCKED                                           |
| [0007](./0007-native-tvos-tiles.md)                        | Apple TV MVP: native SwiftUI tiles from a JSON endpoint                                        |
| [0008](./0008-observation-identity-and-values.md)          | Observation identity, revisions, and value representation                                      |
| [0009](./0009-api-principals.md)                           | API principals: users, service accounts, devices                                               |
| [0010](./0010-apple-tv-server-and-pairing.md)              | Apple TV: one app for hosted and self-hosted servers                                           |
| [0011](./0011-device-pairing-and-credentials.md)           | Device pairing and credentials                                                                 |
| [0012](./0012-oauth-authorization-code-platform.md)        | OAuth authorization-code platform for connectors                                               |
| [0013](./0013-web-frontend-on-vercel.md)                   | Hosted web frontend on Vercel                                                                  |
| [0014](./0014-app-store-connect-signed-keys.md)            | App Store Connect: signed-key credentials and report sources                                   |
| [0015](./0015-dashboard-studio.md)                         | Dashboard Studio: slides, widgets, themes and images                                           |
| [0016](./0016-internationalisation.md)                     | Internationalisation: typed catalogs, no locale in URLs                                        |
| [0017](./0017-screen-formats-and-display-modes.md)         | Screen formats, adaptive layouts and display modes                                             |
| [0018](./0018-signal-design.md)                            | Signal: the netrics visual identity                                                            |
| [0019](./0019-signal-widget-types.md)                      | Widget types, goals, new periods and review text                                               |
| [0020](./0020-apple-ads-platform-api-token-exchange.md)    | Apple Ads: Platform API, token exchange and ad metrics                                         |
| [0021](./0021-netrics-tv-on-ipad-and-iphone.md)            | netrics TV on iPad and iPhone: one product, pairing only                                       |
| [0022](./0022-reusable-data-model-and-processing.md)       | Reusable datasets, preparation, semantic models and dashboard filters                          |
| [0023](./0023-connector-dataset-staging.md)                | Durable parsed dataset staging for connector continuations                                     |
| [0024](./0024-streaming-connector-staging.md)              | Incremental connector dataset staging with compressed pages                                    |
| [0025](./0025-data-freshness.md)                           | Data freshness: covered day, next expected, sync timing                                        |
| [0026](./0026-dataset-contract-v1.md)                      | Dataset contract v1: the frozen dataset transport for connectors                               |
| [0027](./0027-custom-api-connector.md)                     | The custom API connector: a manifest per connection, credentials bound to the environment host |
| [0028](./0028-group-by-time-grain.md)                      | Time grain for grouped dates and timestamps: a per-query choice, dates in the workspace zone   |
| [0029](./0029-workspace-deletion.md)                       | Workspace deletion: two steps behind a fence on every tenant transaction                       |
| [0030](./0030-custom-api-read-only-post.md)                | Read-only POST and GraphQL in the custom API connector                                         |
| [0031](./0031-live-screens.md)                             | Live screens: a waiting payload request woken by Postgres NOTIFY                               |
| [0032](./0032-table-bindings-rows-widget-field-formats.md) | Table bindings, the rows widget and field formats                                              |
| [0033](./0033-web-ui-foundation.md)                        | Web UI foundation: owned components, three areas, search                                       |
