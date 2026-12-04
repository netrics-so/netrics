"use client";
import {
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import {
  formatDataDate,
  type DashboardDataFilter,
  type DashboardFilterMapping,
  type DashboardFilterValue,
} from "@netrics/domain";
import {
  loadDimensionValues,
  type FilterValuesFrom,
} from "@/lib/dashboard-data-api";
import { enteredValue } from "@/lib/data-editing";
import { useLocale, useT } from "@/lib/i18n/client";
import { useViewerTimeZone } from "@/lib/viewer-time-zone";

/**
 * A filter value as shown: days and timestamps in the locale's format; a
 * timestamp in the viewer's zone (#749), a day as it is.
 */
/**
 * Whether a mapping's values can have display names to look up: a model
 * dimension's can (its label field); a table field's values are their own
 * labels (#947 review), so the chosen values need no lookups.
 */
export function hasValueLabels(mapping: DashboardFilterMapping): boolean {
  return "modelId" in mapping;
}
export function filterValueText(
  filter: Pick<DashboardDataFilter, "type">,
  value: unknown,
  locale: string,
  timeZone: string,
): string {
  return formatDataDate(value, filter.type, locale, timeZone) ?? String(value);
}
export function DashboardFilterInput({
  filter,
  workspaceId,
  valuesFrom,
  initialBrowse = false,
  value,
  onChange,
  onLabels,
}: {
  filter: DashboardDataFilter;
  workspaceId?: string;
  /** Where its table values are read (#947 review); see FilterValuesFrom. */
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
  initialBrowse?: boolean;
  value: DashboardFilterValue;
  onChange: (value: DashboardFilterValue) => void;
  onLabels?: (labels: Record<string, string>) => void;
}) {
  const id = useId(),
    t = useT("data.dashboard"),
    locale = useLocale(),
    timeZone = useViewerTimeZone(),
    [text, setText] = useState(""),
    [error, setError] = useState(false);
  const [browse, setBrowse] = useState(initialBrowse),
    [search, setSearch] = useState(""),
    [offset, setOffset] = useState(0),
    [revision, setRevision] = useState(0);
  const [choices, setChoices] = useState<{
      values: unknown[];
      labels?: string[];
      total: number;
    } | null>(null),
    [choicesError, setChoicesError] = useState(false),
    [choicesLoading, setChoicesLoading] = useState(false);
  const [labelCache, setLabelCache] = useState<Record<string, string>>({});
  const searchRef = useRef<HTMLInputElement>(null),
    focusSearch = useRef(false);
  const mapping = filter.mappings[0];
  const mappingKey = JSON.stringify(mapping ?? null);
  const valuesFromKey = JSON.stringify(valuesFrom ?? null);
  // "Browse values" only expands the list (#624); focus then moves to its
  // search field, since the button that had it is gone.
  useEffect(() => {
    if (browse && focusSearch.current) {
      focusSearch.current = false;
      searchRef.current?.focus();
    }
  }, [browse]);
  useEffect(() => {
    setLabelCache({});
  }, [mappingKey]);
  useEffect(() => {
    if (!browse || !workspaceId || !mapping || filter.mode !== "values") return;
    let alive = true;
    setChoices(null);
    setChoicesError(false);
    setChoicesLoading(true);
    const timer = setTimeout(() => {
      loadDimensionValues(workspaceId, mapping, search, offset, {
        ...valuesFrom,
        filterId: filter.id,
      })
        .then((response) => {
          if (alive) {
            setChoices(response);
            if (response.labels)
              onLabels?.(
                Object.fromEntries(
                  response.values.map((value, index) => [
                    JSON.stringify(value),
                    response.labels![index]!,
                  ]),
                ),
              );
            if (response.labels)
              setLabelCache((current) => ({
                ...current,
                ...Object.fromEntries(
                  response.values.map((value, index) => [
                    JSON.stringify(value),
                    response.labels![index]!,
                  ]),
                ),
              }));
          }
        })
        .catch(() => {
          if (alive) setChoicesError(true);
        })
        .finally(() => {
          if (alive) setChoicesLoading(false);
        });
    }, 150);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [
    browse,
    workspaceId,
    mappingKey,
    valuesFromKey,
    filter.mode,
    search,
    offset,
    revision,
    onLabels,
  ]);
  function parse(text: string) {
    return enteredValue(filter.type, text, false);
  }
  const inputType = filter.type === "date" ? "date" : "text";
  const inputValue = (raw: unknown) => String(raw ?? "");
  if (filter.mode === "range")
    return (
      <div className="dashboard-filter-range">
        {(["from", "to"] as const).map((edge) => (
          <div className="field" key={edge}>
            <label htmlFor={`${id}-${edge}`}>{t(edge)}</label>
            <input
              id={`${id}-${edge}`}
              type={inputType}
              value={value?.kind === "range" ? inputValue(value[edge]) : ""}
              onChange={(event) => {
                try {
                  onChange({
                    kind: "range",
                    from: value?.kind === "range" ? value.from : null,
                    to: value?.kind === "range" ? value.to : null,
                    [edge]: event.target.value
                      ? parse(event.target.value)
                      : null,
                  });
                  setError(false);
                } catch {
                  setError(true);
                }
              }}
            />
          </div>
        ))}
        {error ? (
          <p className="error" role="alert">
            {t("invalidValue")}
          </p>
        ) : null}
      </div>
    );
  const selected = value?.kind === "values" ? value.values : [];
  return (
    <div className="dashboard-filter-values">
      {workspaceId && mapping ? (
        <div className="dashboard-filter-browser">
          {browse ? null : (
            <button
              type="button"
              aria-expanded={false}
              aria-controls={`${id}-choices`}
              onClick={() => {
                focusSearch.current = true;
                setBrowse(true);
              }}
            >
              {t("browseValues")}
            </button>
          )}
          {browse ? (
            <div id={`${id}-choices`}>
              <label htmlFor={`${id}-search`}>{t("searchValues")}</label>
              <input
                ref={searchRef}
                id={`${id}-search`}
                type="search"
                value={search}
                maxLength={200}
                onChange={(event) => {
                  setSearch(event.target.value);
                  setOffset(0);
                }}
              />
              {choicesLoading ? (
                <p role="status">{t("loadingValues")}</p>
              ) : null}
              {choicesError ? (
                <p className="error" role="status">
                  {t("choicesFailed")}{" "}
                  <button
                    type="button"
                    onClick={() => setRevision((value) => value + 1)}
                  >
                    {t("retry")}
                  </button>
                </p>
              ) : null}
              <ul className="dashboard-filter-options">
                {choices?.values.map((raw, index) => (
                  <li key={index}>
                    <button
                      type="button"
                      aria-pressed={selected.includes(raw)}
                      onClick={() =>
                        onChange({
                          kind: "values",
                          values: selected.includes(raw)
                            ? selected.filter((value) => value !== raw)
                            : [...selected, raw],
                        })
                      }
                    >
                      {choices.labels?.[index] ||
                        (raw === null
                          ? t("unmatched")
                          : typeof raw === "boolean"
                            ? t(raw ? "yes" : "no")
                            : filterValueText(filter, raw, locale, timeZone))}
                    </button>
                  </li>
                ))}
              </ul>
              {choices?.total === 0 ? <p>{t("noValues")}</p> : null}
              {choices && choices.total > 100 ? (
                <div className="actions">
                  <button
                    type="button"
                    disabled={offset === 0}
                    onClick={() => setOffset(Math.max(0, offset - 100))}
                  >
                    {t("previousValues")}
                  </button>
                  <button
                    type="button"
                    disabled={offset + 100 >= choices.total}
                    onClick={() => setOffset(offset + 100)}
                  >
                    {t("nextValues")}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="dashboard-filter-chips">
        {selected.map((raw, index) => (
          <button
            type="button"
            key={index}
            onClick={() =>
              onChange({
                kind: "values",
                values: selected.filter((_, at) => at !== index),
              })
            }
            aria-label={t("removeValue", {
              value:
                raw === null
                  ? t("unmatched")
                  : filterValueText(filter, raw, locale, timeZone),
            })}
          >
            {labelCache[JSON.stringify(raw)] ||
              (raw === null
                ? t("unmatched")
                : typeof raw === "boolean"
                  ? t(raw ? "yes" : "no")
                  : filterValueText(filter, raw, locale, timeZone))}{" "}
            ×
          </button>
        ))}
      </div>
      <div className="dashboard-filter-entry">
        <label className="visually-hidden" htmlFor={id}>
          {filter.name}
        </label>
        {filter.type === "boolean" ? (
          <select
            id={id}
            value={text}
            onChange={(event) => setText(event.target.value)}
          >
            <option value="">{t("chooseValue")}</option>
            <option value="true">{t("yes")}</option>
            <option value="false">{t("no")}</option>
          </select>
        ) : (
          <input
            id={id}
            type={inputType}
            value={text}
            placeholder={t("enterValue")}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                const button =
                  event.currentTarget.parentElement?.querySelector<HTMLButtonElement>(
                    "button",
                  );
                button?.click();
              }
            }}
          />
        )}
        <button
          type="button"
          disabled={text === ""}
          onClick={() => {
            try {
              const next = parse(text);
              onChange({
                kind: "values",
                values: [...selected.filter((value) => value !== next), next],
              });
              setText("");
              setError(false);
            } catch {
              setError(true);
            }
          }}
        >
          {t("addValue")}
        </button>
      </div>
      <div className="actions">
        <button type="button" onClick={() => onChange(null)}>
          {t("allValues")}
        </button>
        <button
          type="button"
          onClick={() =>
            onChange({
              kind: "values",
              values: [...selected.filter((raw) => raw !== null), null],
            })
          }
        >
          {t("unmatched")}
        </button>
      </div>
      {error ? (
        <p className="error" role="alert">
          {t("invalidValue")}
        </p>
      ) : null}
    </div>
  );
}
function CompactFilter({
  filter,
  value,
  workspaceId,
  valuesFrom,
  open,
  onOpenChange,
  sheet,
  onChange,
}: {
  filter: DashboardDataFilter;
  value: DashboardFilterValue;
  workspaceId?: string;
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
  /** One popover at a time (#624): the filter bar owns which is open. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /**
   * Where the popover opens as a full-width sheet in the page flow, below
   * the filter bar, when the bar wraps or is narrow: anchored under its
   * trigger it would cover the triggers of the next row (#624).
   */
  sheet: HTMLElement | null;
  onChange: (value: DashboardFilterValue) => void;
}) {
  const t = useT("data.dashboard"),
    locale = useLocale(),
    timeZone = useViewerTimeZone(),
    id = useId(),
    [left, setLeft] = useState(0);
  const controlRef = useRef<HTMLDivElement>(null),
    triggerRef = useRef<HTMLButtonElement>(null),
    popoverRef = useRef<HTMLDivElement>(null);
  const close = useCallback(
    (restoreFocus: boolean) => {
      onOpenChange(false);
      if (restoreFocus) triggerRef.current?.focus();
    },
    [onOpenChange],
  );
  // A press anywhere outside the control closes the popover, also where
  // pressing does not move focus (Safari buttons, plain page areas).
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (
        !controlRef.current?.contains(target) &&
        !popoverRef.current?.contains(target)
      )
        close(false);
    };
    document.addEventListener("pointerdown", outside, true);
    return () => document.removeEventListener("pointerdown", outside, true);
  }, [open, close]);
  // Opening moves focus into the popover: to its first control, or, on
  // touch screens, to the popover itself, so that no on-screen keyboard
  // covers the values.
  useEffect(() => {
    const popover = popoverRef.current;
    if (!open || !popover) return;
    if (window.matchMedia?.("(pointer: coarse)").matches) popover.focus();
    else
      popover
        .querySelector<HTMLElement>(
          "input:not([disabled]), select:not([disabled]), button:not([disabled]):not(.dashboard-filter-done)",
        )
        ?.focus();
  }, [open, sheet]);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const receiveLabels = useCallback(
    (next: Record<string, string>) =>
      setLabels((current) => ({ ...current, ...next })),
    [],
  );
  const mapping = filter.mappings[0];
  const mappingKey = JSON.stringify(mapping ?? null);
  const valuesFromKey = JSON.stringify(valuesFrom ?? null);
  const selectedKey = JSON.stringify(
    value?.kind === "values" ? value.values : [],
  );
  useEffect(() => {
    if (!workspaceId || !mapping || !hasValueLabels(mapping)) return;
    let alive = true;
    const selected = JSON.parse(selectedKey) as unknown[];
    const load = async () => {
      for (let offset = 0; offset < selected.length && alive; offset += 4) {
        const results = await Promise.allSettled(
          selected.slice(offset, offset + 4).map(async (value) => {
            if (value === null) return {};
            const response = await loadDimensionValues(
              workspaceId,
              mapping,
              String(value),
              0,
              { ...valuesFrom, filterId: filter.id },
            );
            const index = response.values.findIndex(
              (candidate) =>
                JSON.stringify(candidate) === JSON.stringify(value),
            );
            return index >= 0 && response.labels?.[index]
              ? { [JSON.stringify(value)]: response.labels[index]! }
              : {};
          }),
        );
        if (alive)
          for (const result of results)
            if (result.status === "fulfilled") receiveLabels(result.value);
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, [workspaceId, mappingKey, valuesFromKey, selectedKey, receiveLabels]);
  const label =
    value === null
      ? t("allValues")
      : value.kind === "range"
        ? `${value.from == null ? "…" : filterValueText(filter, value.from, locale, timeZone)} – ${value.to == null ? "…" : filterValueText(filter, value.to, locale, timeZone)}`
        : value.values.length
          ? value.values
              .map(
                (value) =>
                  labels[JSON.stringify(value)] ||
                  (value === null
                    ? t("unmatched")
                    : typeof value === "boolean"
                      ? t(value ? "yes" : "no")
                      : filterValueText(filter, value, locale, timeZone)),
              )
              .join(", ")
          : t("allValues");
  return (
    <div
      ref={controlRef}
      className="dashboard-filter-control"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) {
          close(true);
          event.stopPropagation();
        }
      }}
      onBlur={(event) => {
        if (
          open &&
          event.relatedTarget &&
          !event.currentTarget.contains(event.relatedTarget as Node) &&
          !popoverRef.current?.contains(event.relatedTarget as Node)
        )
          close(false);
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className="dashboard-filter-trigger"
        aria-expanded={open}
        aria-controls={id}
        title={`${filter.name}: ${label}`}
        onClick={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          setLeft(
            Math.min(
              0,
              window.innerWidth -
                rect.left -
                Math.min(340, window.innerWidth - 40) -
                20,
            ),
          );
          onOpenChange(!open);
        }}
      >
        <span>{filter.name}</span>
        <strong>{label}</strong>
        <svg
          aria-hidden="true"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>
      {open ? (
        <Sheet target={sheet}>
          <div
            ref={popoverRef}
            id={id}
            className={
              sheet
                ? "dashboard-filter-popover dashboard-filter-sheet"
                : "dashboard-filter-popover"
            }
            style={sheet ? undefined : { left }}
            role="group"
            aria-label={filter.name}
            tabIndex={-1}
          >
            {/* Done sits above the values (#835): below them, every chip a
                chosen value adds pushed it down, and a press where it was
                landed on nothing. */}
            <div className="dashboard-filter-popover-head">
              <button
                type="button"
                className="primary dashboard-filter-done"
                onClick={() => close(true)}
              >
                {t("done")}
              </button>
            </div>
            <DashboardFilterInput
              initialBrowse
              workspaceId={workspaceId}
              valuesFrom={valuesFrom}
              filter={filter}
              value={value}
              onChange={onChange}
              onLabels={receiveLabels}
            />
            {filter.fixedValue ? (
              <p className="help">{t("fixedScopeActive")}</p>
            ) : null}
          </div>
        </Sheet>
      ) : null}
    </div>
  );
}
/** Children in `target` (a portal) when given, else in place. */
function Sheet({
  target,
  children,
}: {
  target: HTMLElement | null;
  children: ReactNode;
}) {
  return target ? createPortal(children, target) : <>{children}</>;
}
export function DashboardFilters({
  workspaceId,
  valuesFrom,
  filters,
  values,
  onChange,
}: {
  workspaceId?: string;
  /**
   * Where table values are read (#947 review): a saved dashboard's own
   * filters (viewers), or the tables at the versions its widgets pin.
   */
  valuesFrom?: Omit<FilterValuesFrom, "filterId">;
  filters: DashboardDataFilter[];
  values: Record<string, DashboardFilterValue>;
  onChange: (value: Record<string, DashboardFilterValue>) => void;
}) {
  const t = useT("data.dashboard"),
    // The open popover, by the same key as its control: a filter whose
    // mapping changes mounts anew, closed.
    [openKey, setOpenKey] = useState<string | null>(null);
  const barRef = useRef<HTMLElement>(null),
    [sheet, setSheet] = useState<HTMLDivElement | null>(null),
    [stacked, setStacked] = useState(false);
  // Popovers anchor under their trigger only while the triggers and the
  // reset button share one row; otherwise they open as a sheet below the
  // bar, pushing the dashboard down, and never cover another trigger.
  useEffect(() => {
    const bar = barRef.current;
    if (!bar) return;
    const measure = () => {
      const boxes = Array.from(
        bar.querySelectorAll<HTMLElement>(
          ".dashboard-filter-trigger, .dashboard-filter-reset",
        ),
        (element) => element.getBoundingClientRect(),
      );
      // Wrapped: some control starts below where another one ends.
      const lowestTop = Math.max(...boxes.map((box) => box.top)),
        highestBottom = Math.min(...boxes.map((box) => box.bottom));
      setStacked(
        bar.clientWidth < 480 ||
          (boxes.length > 1 && lowestTop >= highestBottom - 1),
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [filters.length]);
  return filters.length ? (
    <section
      ref={barRef}
      className="dashboard-shared-filters"
      aria-label={t("sharedFilters")}
    >
      <div className="dashboard-filter-controls">
        {filters.map((filter) => {
          const key = filter.id + JSON.stringify(filter.mappings[0]);
          return (
            <CompactFilter
              key={key}
              filter={filter}
              workspaceId={workspaceId}
              valuesFrom={valuesFrom}
              open={openKey === key}
              sheet={stacked ? sheet : null}
              onOpenChange={(open) =>
                setOpenKey((current) =>
                  open ? key : current === key ? null : current,
                )
              }
              value={
                Object.hasOwn(values, filter.id)
                  ? values[filter.id]!
                  : filter.defaultValue
              }
              onChange={(value) => onChange({ ...values, [filter.id]: value })}
            />
          );
        })}
      </div>
      <button
        type="button"
        className="dashboard-filter-reset"
        onClick={() => onChange({})}
      >
        {t("resetFilters")}
      </button>
      <div ref={setSheet} className="dashboard-filter-sheet-slot" />
    </section>
  ) : null;
}
