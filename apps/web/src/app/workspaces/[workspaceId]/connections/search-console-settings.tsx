"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";

import type { ConnectionDetail } from "@netrics/contracts";
import { Actions } from "@netrics/ui/components/actions";
import { Banner } from "@netrics/ui/components/banner";
import { Button } from "@netrics/ui/components/button";
import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { Toolbar } from "@netrics/ui/components/toolbar";

import {
  LoadErrorBanner,
  errorDetail,
  type ErrorDetail,
} from "@/components/page/load-error-banner";
import { useRouteRefresh } from "@/components/page/use-route-refresh";
import {
  ApiError,
  apiErrorMessage,
  listConnectionResources,
  updateConnection,
} from "@/lib/api";
import {
  DEFAULT_ROW_LIMIT,
  MAX_BREAKDOWN_DIMENSIONS,
  MAX_ROW_LIMIT,
  SEARCH_CONSOLE_DIMENSIONS,
  dimensionLabel,
  fromDimensionsValue,
  parseRowLimit,
  propertyView,
  toDimensionsValue,
  type PropertyView,
  type SearchConsoleDimension,
} from "@/lib/oauth-connection";
import { useLocale, useT } from "@/lib/i18n/client";
import { useLeaveGuard } from "@/lib/leave-guard";
import { useNotify } from "@/lib/notify/notify-provider";
import { useSourcesChanged } from "@/lib/sources-changed";

interface SearchConsoleSettingsProps {
  workspaceId: string;
  connection: ConnectionDetail;
  connectorName: string;
  /** "finish": the first config of a new connection; "edit": later changes. */
  mode: "finish" | "edit";
  /** Where a finished setup goes (Add source's done step); else its page. */
  finishedHref?: string;
}

type Properties =
  | { status: "loading" }
  | { status: "error"; detail: ErrorDetail | null; reconnect: boolean }
  | { status: "ready"; properties: PropertyView[] };

/** Beyond this many properties the list gets a search field. */
export const SEARCH_FROM = 8;
/** At most this many properties are listed at once; search for the rest. */
export const SHOWN_AT_MOST = 50;

/**
 * The Search Console property, breakdown and rows per day of a
 * connection (the connector's card on Settings, plan Task 18; or
 * FinishSetup). Properties come from the discovery route, which asks
 * Google with the connection's own authorization, and are chosen as
 * cards; a long list gets a search field and shows at most 50 at once
 * (the chosen one always). Saving runs the connector check, and for a
 * new connection it starts the first sync (ADR 0012). The name is
 * General's.
 *
 * A list that could not be loaded says so in the viewer's language,
 * what to do, then the server's words, with "Try again".
 */
export function SearchConsoleSettings({
  workspaceId,
  connection,
  connectorName,
  mode,
  finishedHref,
}: SearchConsoleSettingsProps) {
  const locale = useLocale();
  const t = useT("connections.searchConsole");
  const common = useT("common");
  const refreshRoute = useRouteRefresh();
  const sourcesChanged = useSourcesChanged();
  const notify = useNotify();
  const maxRows = new Intl.NumberFormat(locale).format(MAX_ROW_LIMIT);
  const config = connection.config;
  const [properties, setProperties] = useState<Properties>({
    status: "loading",
  });
  const initial = useRef({
    siteUrl: typeof config.siteUrl === "string" ? config.siteUrl : "",
    dimensions: fromDimensionsValue(config.dimensions),
    rowLimit: String(
      typeof config.rowLimit === "number" ? config.rowLimit : DEFAULT_ROW_LIMIT,
    ),
  });
  const [siteUrl, setSiteUrl] = useState(initial.current.siteUrl);
  const [dimensions, setDimensions] = useState<SearchConsoleDimension[]>(
    initial.current.dimensions,
  );
  const [rowLimit, setRowLimit] = useState(initial.current.rowLimit);
  const [search, setSearch] = useState("");
  const [pending, setPending] = useState(false);
  const busy = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [rowLimitError, setRowLimitError] = useState<string | null>(null);

  const dirty =
    siteUrl !== initial.current.siteUrl ||
    toDimensionsValue(dimensions) !==
      toDimensionsValue(initial.current.dimensions) ||
    (dimensions.length > 0 && rowLimit !== initial.current.rowLimit);
  const leaveDialog = useLeaveGuard(dirty, common("leaveUnsaved"), {
    history: true,
  });

  const needsReconnect = connection.state.authState === "needs_reauthorization";

  // Only refreshes the page here: not a reason to load again.
  const refreshRef = useRef(refreshRoute);
  useEffect(() => {
    refreshRef.current = refreshRoute;
  }, [refreshRoute]);
  // The latest load wins; none lands after the card is gone.
  const loads = useRef(0);
  const load = useCallback(() => {
    const request = ++loads.current;
    const stale = () => request !== loads.current;
    if (needsReconnect) {
      // Google would refuse the stored authorization; reconnect first.
      setProperties({ status: "error", detail: null, reconnect: true });
      return;
    }
    listConnectionResources(workspaceId, connection.id)
      .then(({ resources }) => {
        if (stale()) return;
        const views = resources.map((resource) =>
          propertyView(resource, locale),
        );
        setProperties({ status: "ready", properties: views });
        // One property: nothing to choose.
        setSiteUrl((current) =>
          current === "" && views.length === 1 ? views[0]!.siteUrl : current,
        );
      })
      .catch((cause: unknown) => {
        if (stale()) return;
        const reconnect =
          cause instanceof ApiError &&
          cause.code === "oauth_reauthorization_required";
        setProperties({
          status: "error",
          detail: reconnect ? null : errorDetail(cause, locale),
          reconnect,
        });
        // The page shows the reconnect problem for the new state.
        if (reconnect) refreshRef.current();
      });
  }, [workspaceId, connection.id, needsReconnect, locale]);

  useEffect(() => {
    load();
    return () => {
      // Unmounted (or loading anew): an answer still on its way is dropped.
      loads.current += 1;
    };
  }, [load]);

  function toggleDimension(dimension: SearchConsoleDimension) {
    setDimensions((current) =>
      current.includes(dimension)
        ? current.filter((entry) => entry !== dimension)
        : [...current, dimension],
    );
  }

  const listed = properties.status === "ready" ? properties.properties : [];
  const chosen = listed.find((property) => property.siteUrl === siteUrl);
  // A stored property the account no longer lists stays selectable.
  const unlisted = siteUrl !== "" && !chosen && properties.status === "ready";
  const needle = search.trim().toLocaleLowerCase();
  const matching = listed.filter((property) =>
    `${property.name} ${property.siteUrl}`.toLocaleLowerCase().includes(needle),
  );
  const shown = matching.slice(0, SHOWN_AT_MOST);
  // The chosen property stays in view, whatever the search.
  if (chosen && !shown.includes(chosen)) shown.unshift(chosen);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    setError(null);
    setRowLimitError(null);
    if (siteUrl === "") {
      setError(t("chooseProperty"));
      return;
    }
    const limit = parseRowLimit(rowLimit);
    if (dimensions.length > 0 && limit === null) {
      setRowLimitError(t("rowLimitInvalid", { max: maxRows }));
      return;
    }
    const nextName =
      mode === "finish" && connection.name === connectorName && chosen
        ? `Search Console: ${chosen.name}`
        : connection.name;
    const nextConfig = {
      siteUrl,
      dimensions: toDimensionsValue(dimensions),
      ...(dimensions.length > 0 && limit !== null ? { rowLimit: limit } : {}),
    };
    // The server reads the last 16 months again when the collected data
    // changes (#153); omitted rows per day mean the default on both sides.
    const refetch =
      nextConfig.siteUrl !== config.siteUrl ||
      nextConfig.dimensions !==
        toDimensionsValue(fromDimensionsValue(config.dimensions)) ||
      (nextConfig.rowLimit ?? DEFAULT_ROW_LIMIT) !==
        (typeof config.rowLimit === "number"
          ? config.rowLimit
          : DEFAULT_ROW_LIMIT);
    busy.current = true;
    setPending(true);
    try {
      await updateConnection(workspaceId, connection.id, {
        ...(nextName !== connection.name ? { name: nextName } : {}),
        config: nextConfig,
      });
      initial.current = { siteUrl, dimensions, rowLimit };
      if (mode === "finish") {
        sourcesChanged({
          href:
            finishedHref ??
            `/workspaces/${workspaceId}/connections/${connection.id}?setup=finished`,
          replace: true,
        });
        return;
      }
      notify({
        kind: "success",
        title: refetch ? t("savedRefetch") : t("saved"),
      });
      sourcesChanged();
    } catch (cause) {
      setError(apiErrorMessage(cause, locale));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <form
      className="flex min-w-0 flex-col gap-5"
      aria-label={t("formLabel")}
      onSubmit={(event) => void onSubmit(event)}
      noValidate
    >
      <div className="flex min-w-0 flex-col gap-3">
        {properties.status === "loading" ? (
          <p role="status" className="m-0 text-sm text-ink-muted">
            {t("loading")}
          </p>
        ) : properties.status === "error" ? (
          properties.reconnect ? (
            <Banner tone="warning" title={t("reconnectTitle")}>
              <p className="m-0">{t("reconnect")}</p>
            </Banner>
          ) : (
            <LoadErrorBanner
              title={t("loadFailed")}
              description={t("loadFailedDescription")}
              detail={properties.detail}
              action={
                <Button
                  size="small"
                  variant="secondary"
                  onClick={() => {
                    setProperties({ status: "loading" });
                    load();
                  }}
                >
                  {common("retry")}
                </Button>
              }
            />
          )
        ) : listed.length === 0 && !unlisted ? (
          <EmptyState
            icon="inbox"
            title={t("noPropertiesTitle")}
            description={t("noProperties")}
          />
        ) : (
          <>
            {listed.length > SEARCH_FROM ? (
              <Toolbar
                label={t("searchProperties")}
                search={{
                  value: search,
                  onValueChange: setSearch,
                  label: t("searchProperties"),
                  clearLabel: t("clearSearch"),
                }}
                count={t("propertyCount", {
                  shown: matching.length,
                  count: listed.length,
                })}
              />
            ) : null}
            <CardOptionGroup
              label={t("property")}
              columns={1}
              value={siteUrl === "" ? null : siteUrl}
              onValueChange={(next) => {
                setError(null);
                setSiteUrl(next);
              }}
            >
              {shown.map((property) => (
                <CardOption
                  key={property.siteUrl}
                  value={property.siteUrl}
                  title={property.name}
                  description={
                    property.permission
                      ? `${property.kind} · ${property.permission}`
                      : property.kind
                  }
                  disabled={pending}
                />
              ))}
              {unlisted ? (
                <CardOption
                  value={siteUrl}
                  title={siteUrl}
                  description={t("noLongerListed")}
                  disabled={pending}
                />
              ) : null}
            </CardOptionGroup>
            {matching.length === 0 && needle !== "" ? (
              <p role="status" className="m-0 text-sm text-ink-muted">
                {t("noMatch")}
              </p>
            ) : matching.length > SHOWN_AT_MOST ? (
              <p role="status" className="m-0 text-sm text-ink-muted">
                {t("moreProperties", {
                  shown: SHOWN_AT_MOST,
                  count: matching.length,
                })}
              </p>
            ) : null}
          </>
        )}
        <p className="m-0 max-w-prose text-[13px] leading-5 text-ink-muted">
          {t("propertyHelp")}
        </p>
      </div>

      <FieldGroup
        label={t("breakdown")}
        description={t("breakdownHelp", { max: MAX_BREAKDOWN_DIMENSIONS })}
        disabled={pending}
      >
        <div className="flex min-w-0 flex-wrap gap-x-6 gap-y-1">
          {SEARCH_CONSOLE_DIMENSIONS.map((dimension) => {
            const checked = dimensions.includes(dimension);
            return (
              <Checkbox
                key={dimension}
                label={dimensionLabel(dimension, locale)}
                checked={checked}
                disabled={
                  pending ||
                  (!checked && dimensions.length >= MAX_BREAKDOWN_DIMENSIONS)
                }
                onCheckedChange={() => toggleDimension(dimension)}
              />
            );
          })}
        </div>
      </FieldGroup>
      {dimensions.length > 0 ? (
        <Field
          label={t("rowsPerDay")}
          description={t("rowsHelp", { max: maxRows })}
          {...(rowLimitError ? { error: rowLimitError } : {})}
        >
          <Input
            id="sc-row-limit"
            type="number"
            inputMode="numeric"
            min={1}
            max={MAX_ROW_LIMIT}
            step={1}
            value={rowLimit}
            disabled={pending}
            onChange={(event) => {
              setRowLimitError(null);
              setRowLimit(event.target.value);
            }}
          />
        </Field>
      ) : null}

      <p className="m-0 max-w-prose text-[13px] leading-5 text-ink-muted">
        {mode === "finish" ? t("finishNote") : t("editNote")}
      </p>
      {error ? (
        <Banner tone="error" role="alert" title={t("saveFailed")}>
          {error}
        </Banner>
      ) : null}
      <Actions>
        <Button
          type="submit"
          loading={pending}
          disabled={properties.status !== "ready"}
          {...(properties.status === "error"
            ? {
                disabledReason: properties.reconnect
                  ? t("reconnectTitle")
                  : t("loadFirst"),
              }
            : {})}
        >
          {mode === "finish" ? t("saveAndSync") : t("saveChanges")}
        </Button>
      </Actions>
      {leaveDialog}
    </form>
  );
}
