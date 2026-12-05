import type {
  CheckResult,
  ConfigOptionsResult,
  Connector,
  ConnectorManifest,
  ManifestTranslation,
  Resource,
  SyncRequest,
  SyncResult,
} from "@netrics/connector-sdk";

import { readsDataset } from "@netrics/connector-sdk";

import { POSTHOG_LOGO } from "../logos/index.js";
import {
  EU_HOST,
  PostHogApiError,
  US_HOST,
  createPostHogClient,
  type ClientOptions,
} from "./api.js";
import {
  POSTHOG_DATASETS,
  insightResultsDataset,
  insightsDataset,
  topEventsDataset,
} from "./datasets.js";
import { PROBE_BODY } from "./queries.js";
import {
  HOST_INVALID_CODE,
  HOST_INVALID_MESSAGE,
  INSIGHTS_INVALID_CODE,
  INSIGHTS_INVALID_MESSAGE,
  INSIGHTS_KEY,
  KEY_REJECTED_CODE,
  KEY_REJECTED_MESSAGE,
  MAX_INSIGHTS,
  MAX_PROJECT_IDS,
  PROJECTS_INVALID_CODE,
  PROJECTS_INVALID_MESSAGE,
  PROJECTS_REQUIRED_CODE,
  PROJECTS_REQUIRED_MESSAGE,
  SCOPE_MISSING_CODE,
  SCOPE_MISSING_MESSAGE,
  apiKeyOf,
  hostOf,
  insightsOf,
  isRefused,
  listInsightOptions,
  listProjects,
  organizationsPage,
  canonicalProjectId,
  projectIdsOf,
  storedSelectionOf,
  projectsPage,
  rethrow,
} from "./reading.js";
import {
  ANALYTICS_STREAM,
  INSIGHTS_STREAM,
  METRICS,
  PAGE_DEADLINE_MS,
  syncPage,
} from "./sync.js";

export { PostHogApiError, createPostHogClient } from "./api.js";
export {
  HOST_INVALID_CODE,
  HOST_INVALID_MESSAGE,
  INSIGHTS_INVALID_CODE,
  INSIGHTS_INVALID_MESSAGE,
  INSIGHTS_UNAVAILABLE_CODE,
  INSIGHTS_UNAVAILABLE_MESSAGE,
  KEY_REJECTED_CODE,
  KEY_REJECTED_MESSAGE,
  MAX_INSIGHT_OPTIONS,
  MAX_INSIGHT_PAGES,
  PROJECTS_INVALID_CODE,
  PROJECTS_INVALID_MESSAGE,
  PROJECTS_REQUIRED_CODE,
  PROJECTS_REQUIRED_MESSAGE,
  REQUIRED_SCOPES,
  SCOPE_MISSING_CODE,
  SCOPE_MISSING_MESSAGE,
} from "./reading.js";
export {
  ANALYTICS_STREAM,
  INSIGHTS_STREAM,
  MAX_INSIGHT_ROWS,
  MAX_REQUESTS_PER_PAGE,
  METRICS,
} from "./sync.js";

/** How far a first sync reads back. */
export const BACKFILL_DAYS = 90;

// ─── Manifest ───────────────────────────────────────────────────────────────

/**
 * German texts of the manifest (ADR 0016, #257): "du" where the text
 * addresses the reader; PostHog's own labels stay as they appear there.
 */
const posthogDe: ManifestTranslation = {
  name: "PostHog",
  description:
    "Events, Seitenaufrufe und aktive Nutzer pro Tag aus PostHog, pro Projekt, dazu die Ergebnisse ausgewählter gespeicherter Insights.",
  resourceNoun: { singular: "Projekt", plural: "Projekte" },
  credentials: {
    token: {
      title: "Personal API Key",
      description:
        "Ein Personal API Key mit den Lese-Scopes Organization, Project, Query und Insight. netrics liest damit nur und ändert nichts. Der Key wird verschlüsselt gespeichert und nie wieder angezeigt.",
    },
  },
  setupSteps: [
    "Öffne in PostHog Settings → Personal API keys (oben rechts über dein Profil).",
    "Klicke auf „Create personal API key“, gib ihm einen Namen (zum Beispiel „netrics“) und wähle die Organisation oder die Projekte, die netrics lesen soll.",
    "Wähle die Scopes Organization: Read, Project: Read, Query: Read und Insight: Read, klicke auf Create und kopiere den Key. PostHog zeigt ihn nur einmal an.",
    "Trag unten den Host deines PostHog ein (us.posthog.com, eu.posthog.com oder deine eigene Instanz) und füge den Key ein. Ist der Key auf Projekte beschränkt, trag auch ihre Projekt-IDs ein.",
  ],
  config: {
    host: {
      title: "Host",
      description:
        "us.posthog.com für PostHog Cloud US (ohne Eingabe), eu.posthog.com für PostHog Cloud EU, oder der Host-Name deiner eigenen Instanz, zum Beispiel posthog.example.com: öffentlich erreichbar über https. Der Host bleibt für die Verbindung fest; ein anderer Host ist eine neue Verbindung.",
    },
    projects: {
      title: "Projekt-IDs",
      description:
        "Nur für einen Key, der auf Projekte beschränkt ist: die IDs dieser Projekte (PostHog: Project settings → Project ID), getrennt durch Leerzeichen oder Kommas, höchstens 50. Ohne Eingabe liest netrics die Projekte der Organisationen des Keys.",
    },
    insights: {
      title: "Gespeicherte Insights",
      description:
        "Optional: gespeicherte Trends-Insights, deren Ergebnisse netrics liest, höchstens 20. Wähle sie nach der Prüfung des Keys pro Projekt aus; zu Beginn ist keines ausgewählt.",
    },
  },
  metrics: {
    [METRICS.events]: {
      name: "Events",
      description: "Alle Events pro Tag (UTC) und Projekt.",
    },
    [METRICS.pageviews]: {
      name: "Seitenaufrufe",
      description: "$pageview-Events pro Tag (UTC) und Projekt.",
    },
    [METRICS.dau]: {
      name: "Täglich aktive Nutzer",
      description:
        "Verschiedene Personen mit mindestens einem Event an einem Tag (UTC), pro Projekt.",
    },
    [METRICS.wau]: {
      name: "Wöchentlich aktive Nutzer",
      description:
        "Verschiedene Personen mit mindestens einem Event in den 7 Tagen bis zu einem Tag (UTC), pro Projekt.",
    },
    [METRICS.mau]: {
      name: "Monatlich aktive Nutzer",
      description:
        "Verschiedene Personen mit mindestens einem Event in den 30 Tagen bis zu einem Tag (UTC), pro Projekt.",
    },
  },
  dimensions: { resource: "Projekt" },
  freshnessStreams: {
    [ANALYTICS_STREAM]: "Tageszahlen",
    [INSIGHTS_STREAM]: "Insights",
  },
};

const ACTIVE_USERS = {
  kind: "gauge",
  unit: "users",
  granularity: "day",
  dimensions: ["resource"],
  aggregations: ["last", "avg", "min", "max"],
  better: "higher",
} as const;

export const posthogManifest: ConnectorManifest = {
  id: "posthog",
  version: "0.1.1",
  // 0.2.21: per-request `timeoutMs` (#888, #901 item 1); 0.2.24: the
  // insight picker, `configOptions` (#891); 0.2.26: `logo` (#965); 0.2.28:
  // `optionalDatasets`, saved insights turned off per connection (#964).
  sdkVersion: "^0.2.28",
  category: "web",
  brandColor: "#1d4aff",
  logo: POSTHOG_LOGO,
  name: "PostHog",
  description:
    "Events, pageviews and active users per day from PostHog, per project, and the results of saved insights you choose.",
  url: "https://posthog.com",
  docsUrl:
    "https://github.com/netrics-so/netrics/blob/main/docs/connectors/posthog.md",
  authStrategies: [
    {
      strategy: "token",
      credentialsSchema: {
        type: "object",
        properties: {
          token: {
            type: "string",
            title: "Personal API key",
            description:
              "A personal API key with the read scopes Organization, Project, Query and Insight. netrics only reads with it and changes nothing. It is stored encrypted and never shown again.",
          },
        },
        required: ["token"],
        additionalProperties: false,
      },
      setup: {
        steps: [
          "In PostHog, open Settings → Personal API keys (top right, through your profile).",
          "Click “Create personal API key”, name it (for example “netrics”) and choose the organization or the projects netrics should read.",
          "Choose the scopes Organization: Read, Project: Read, Query: Read and Insight: Read, click Create and copy the key. PostHog shows it only once.",
          "Below, enter your PostHog's host (us.posthog.com, eu.posthog.com or your own instance) and paste the key. For a key limited to projects, also enter their project IDs.",
        ],
        url: "https://us.posthog.com/settings/user-api-keys",
      },
    },
  ],
  configSchema: {
    type: "object",
    properties: {
      host: {
        type: "string",
        title: "Host",
        description:
          "us.posthog.com for PostHog Cloud US (the default), eu.posthog.com for PostHog Cloud EU, or your own instance's host name, such as posthog.example.com: reachable from the internet over https. The host stays fixed for the connection; another host is another connection.",
        default: US_HOST,
        maxLength: 253,
      },
      projects: {
        type: "string",
        title: "Project IDs",
        description: `Only for a key limited to projects: their IDs (PostHog: Project settings → Project ID), separated by spaces or commas, at most ${MAX_PROJECT_IDS}. Without them netrics reads the projects of the key's organizations.`,
        maxLength: 1000,
      },
      insights: {
        type: "string",
        title: "Saved insights",
        description: `Optional: saved trends insights whose results netrics reads, at most ${MAX_INSIGHTS}. Choose them per project once the key is checked; none is chosen at first.`,
        maxLength: 4000,
      },
    },
    additionalProperties: false,
  },
  datasets: [...POSTHOG_DATASETS],
  // Saved insights are optional (#964): with both turned off a run asks
  // nothing about insights.
  optionalDatasets: [insightsDataset.key, insightResultsDataset.key],
  metrics: [
    {
      key: METRICS.events,
      name: "Events",
      description: "All events per day (UTC) and project.",
      kind: "delta",
      unit: "events",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
    },
    {
      key: METRICS.pageviews,
      name: "Pageviews",
      description: "$pageview events per day (UTC) and project.",
      kind: "delta",
      unit: "pageviews",
      granularity: "day",
      dimensions: ["resource"],
      aggregations: ["sum", "avg", "min", "max"],
      better: "higher",
    },
    {
      key: METRICS.dau,
      name: "Daily active users",
      description:
        "Distinct people with at least one event on a day (UTC), per project.",
      ...ACTIVE_USERS,
      aggregations: [...ACTIVE_USERS.aggregations],
      dimensions: [...ACTIVE_USERS.dimensions],
    },
    {
      key: METRICS.wau,
      name: "Weekly active users",
      description:
        "Distinct people with at least one event in the 7 days through a day (UTC), per project.",
      ...ACTIVE_USERS,
      aggregations: [...ACTIVE_USERS.aggregations],
      dimensions: [...ACTIVE_USERS.dimensions],
    },
    {
      key: METRICS.mau,
      name: "Monthly active users",
      description:
        "Distinct people with at least one event in the 30 days through a day (UTC), per project.",
      ...ACTIVE_USERS,
      aggregations: [...ACTIVE_USERS.aggregations],
      dimensions: [...ACTIVE_USERS.dimensions],
    },
  ],
  minRefreshIntervalSeconds: 900,
  supportsBackfill: true,
  backfillDays: BACKFILL_DAYS,
  outboundDomains: [US_HOST, EU_HOST],
  // A self-hosted connection reaches its own host, and only that one.
  configuredHosts: ["host"],
  // Saved insights are chosen per project from PostHog's insight list
  // (#891), stored as "project/shortId" (pasted links still read).
  configOptions: [
    { key: INSIGHTS_KEY, per: "resource", maxSelected: MAX_INSIGHTS },
  ],
  resourceNoun: { singular: "project", plural: "projects" },
  supportsResourceSelection: true,
  // Discovery is the organization and project lists: a few cheap requests.
  discoversBeforeFirstSync: true,
  translations: { de: posthogDe },
  // Some PostHog plans allow 120 queries an hour (most 2,400).
  rateLimit: { maxRequests: 120, windowSeconds: 3600 },
  freshnessStreams: [
    {
      key: ANALYTICS_STREAM,
      name: "Daily numbers",
      kind: "periodic",
      period: "day",
      timeZone: "UTC",
      metrics: Object.values(METRICS),
      datasets: [topEventsDataset.key],
    },
    {
      key: INSIGHTS_STREAM,
      name: "Insights",
      kind: "continuous",
      datasets: [insightResultsDataset.key, insightsDataset.key],
    },
  ],
};

// ─── Connector ──────────────────────────────────────────────────────────────

/** Projects the check queries at most, within its 15-second deadline. */
export const CHECK_PROBES = 3;

/** A refusal of one organization or project, not of the key. */
function isProjectRefusal(error: unknown): boolean {
  return (
    error instanceof PostHogApiError &&
    (error.kind === "forbidden" ||
      error.kind === "not_found" ||
      error.kind === "query")
  );
}

export interface PostHogConnectorOptions extends ClientOptions {
  /** The clock of the sync windows; replaced in tests. */
  now?: () => number;
}

/**
 * PostHog (#873), over its private API with a personal API key, on PostHog
 * Cloud US or EU or a self-hosted host. Read only (see api.ts).
 *
 * Resources are projects (the `resource` dimension), chosen after
 * connecting. Per project and UTC day: events, pageviews and active users
 * (one TrendsQuery per window) and the top events (one HogQL query per
 * window); per configured saved insight, its last results.
 */
export function createPostHogConnector(
  options: PostHogConnectorOptions = {},
): Connector {
  const now = options.now ?? Date.now;

  function client(
    context: Parameters<Connector["check"]>[0],
    runtime: Parameters<Connector["check"]>[1],
    call: Pick<ClientOptions, "deadline"> = {},
  ) {
    const apiKey = apiKeyOf(context);
    if (!apiKey) throw new Error("PostHog connection has no API key");
    const host = hostOf(context);
    if (!host) throw new Error(HOST_INVALID_MESSAGE);
    return createPostHogClient(runtime, host, apiKey, { ...options, ...call });
  }

  return {
    manifest: posthogManifest,

    async check(context, runtime): Promise<CheckResult> {
      if (!apiKeyOf(context)) {
        return {
          ok: false,
          message: "Add a PostHog personal API key to this connection.",
        };
      }
      if (!hostOf(context)) {
        return {
          ok: false,
          message: HOST_INVALID_MESSAGE,
          code: HOST_INVALID_CODE,
        };
      }
      const { insights, invalid } = insightsOf(context);
      if (invalid > 0) {
        return {
          ok: false,
          message: INSIGHTS_INVALID_MESSAGE,
          code: INSIGHTS_INVALID_CODE,
        };
      }
      const projectIds = projectIdsOf(context);
      if (projectIds.invalid > 0) {
        return {
          ok: false,
          message: PROJECTS_INVALID_MESSAGE,
          code: PROJECTS_INVALID_CODE,
        };
      }
      try {
        const api = client(context, runtime);
        if (projectIds.ids) {
          // A key limited to projects: the first named projects the
          // connection reads answer a constant query (project endpoints
          // only, posthog/permissions.py). A named project left out of the
          // saved selection is not probed (#888 item 3). The check stays
          // within its deadline; a sync reports any other named project it
          // cannot read (logged, and stale).
          const selection = storedSelectionOf(context)?.map(canonicalProjectId);
          const read = selection
            ? projectIds.ids.filter((id) =>
                selection.includes(canonicalProjectId(id)),
              )
            : projectIds.ids;
          // An explicitly empty selection reads nothing: the first named
          // project still checks the key, and only a wrong key or a missing
          // scope fails it. A selection that names none of the Project IDs
          // (they changed since) checks them all, as without a selection,
          // so a project the key cannot read is reported (#888 review).
          const empty = selection?.length === 0;
          const probes = empty
            ? projectIds.ids.slice(0, 1)
            : read.length > 0
              ? read
              : projectIds.ids;
          for (const id of probes.slice(0, CHECK_PROBES)) {
            try {
              await api.query(canonicalProjectId(id), PROBE_BODY);
            } catch (error) {
              if (empty && isRefused(error)) break;
              if (isRefused(error)) {
                return {
                  ok: false,
                  message: PROJECTS_INVALID_MESSAGE,
                  code: PROJECTS_INVALID_CODE,
                };
              }
              throw error;
            }
          }
        } else {
          // The cheapest reads of what a sync needs: one organization, a
          // few of its projects and a constant query in the first that
          // answers. A project the key may not query (403, 404) is the
          // sync's to report, not a reason to stop every other one; a
          // wrong key or a missing scope still fails here.
          const [organization] = (await organizationsPage(api, 0))
            .organizations;
          const projects = organization
            ? await projectsPage(api, organization.id, 0, CHECK_PROBES)
                .then((page) => page.projects)
                .catch((error: unknown) => {
                  if (isProjectRefusal(error)) return [];
                  throw error;
                })
            : [];
          for (const project of projects) {
            try {
              await api.query(project.id, PROBE_BODY);
              break;
            } catch (error) {
              if (!isProjectRefusal(error)) throw error;
            }
          }
        }
        // Not with both insight datasets turned off (#964): the
        // connection asks nothing about insights then.
        const readsInsights =
          readsDataset(runtime, insightsDataset.key) ||
          readsDataset(runtime, insightResultsDataset.key);
        if (insights[0] && readsInsights) {
          await api
            .get(`/api/projects/${insights[0].project}/insights/`, {
              basic: "true",
              limit: 1,
            })
            .catch((error: unknown) => {
              // A project the key cannot see is the sync's to report.
              if (
                error instanceof PostHogApiError &&
                (error.kind === "forbidden" || error.kind === "not_found")
              ) {
                return null;
              }
              throw error;
            });
        }
      } catch (error) {
        if (error instanceof PostHogApiError && error.kind === "auth") {
          return {
            ok: false,
            message: KEY_REJECTED_MESSAGE,
            code: KEY_REJECTED_CODE,
          };
        }
        if (error instanceof PostHogApiError && error.kind === "scope") {
          return {
            ok: false,
            message: SCOPE_MISSING_MESSAGE,
            code: SCOPE_MISSING_CODE,
          };
        }
        if (
          error instanceof PostHogApiError &&
          error.kind === "project_scoped"
        ) {
          return {
            ok: false,
            message: PROJECTS_REQUIRED_MESSAGE,
            code: PROJECTS_REQUIRED_CODE,
          };
        }
        throw error;
      }
      return { ok: true };
    },

    async discover(context, runtime): Promise<Resource[]> {
      try {
        return (
          await listProjects(
            client(context, runtime),
            projectIdsOf(context).ids,
            storedSelectionOf(context),
          )
        ).map((project) => ({
          id: project.id,
          name: project.name,
          kind: "project",
          ...(project.organizationId
            ? { metadata: { organizationId: project.organizationId } }
            : {}),
        }));
      } catch (error) {
        rethrow(error);
      }
    },

    /**
     * The saved trends insights of one project for the picker (#891):
     * PostHog's insight list, a page of 100 per request and at most
     * MAX_INSIGHT_OPTIONS, never a query per insight; and the insights the
     * draft config chooses now (pasted links read into the same values).
     */
    async configOptions(
      context,
      request,
      runtime,
    ): Promise<ConfigOptionsResult> {
      if (request.key !== INSIGHTS_KEY) {
        throw new Error("PostHog lists choices for saved insights only");
      }
      try {
        return await listInsightOptions(
          client(context, runtime),
          context,
          request.resourceId,
        );
      } catch (error) {
        rethrow(error);
      }
    },

    async sync(context, request: SyncRequest, runtime): Promise<SyncResult> {
      try {
        // Every request and wait of the page ends by its deadline, well
        // before the host's, so a stalled request still returns the
        // checkpoint (#901 item 1).
        const api = client(context, runtime, {
          deadline: now() + PAGE_DEADLINE_MS,
        });
        return await syncPage(api, context, request, {
          now,
          ...(runtime.log ? { log: runtime.log } : {}),
        });
      } catch (error) {
        rethrow(error);
      }
    },
  };
}
