import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";

/*
 * The design tokens of @netrics/ui (tokens.css): every colour, the radii
 * and the type scale. Token names are code, so they come from these lists,
 * not from the catalog. No values are written out: the swatches and
 * samples show what the tokens are, so they cannot fall out of step.
 */

const COLOUR_GROUPS = [
  { group: "surfaces", tokens: ["background", "surface", "subtle", "fill"] },
  { group: "ink", tokens: ["ink", "ink-muted", "ink-faint", "on-ink"] },
  { group: "lines", tokens: ["line", "line-soft", "line-strong"] },
  { group: "accent", tokens: ["accent", "on-accent"] },
  {
    group: "status",
    tokens: [
      "ok",
      "ok-tint",
      "warn",
      "warn-tint",
      "warn-ink",
      "bad",
      "bad-tint",
    ],
  },
] as const;

/**
 * The Studio canvas's grid lines (the editing overlay): colours drawn on
 * the dashboard's, shown as what they are, lines around cells, resting
 * (solid) and while dragging (dashed).
 */
const CANVAS_TOKENS = [
  { token: "canvas-grid", border: "border-solid" },
  { token: "canvas-grid-strong", border: "border-dashed" },
] as const;

const RADII = [
  { name: "rounded-control", className: "rounded-control" },
  { name: "rounded-card", className: "rounded-card" },
  { name: "rounded-layer", className: "rounded-layer" },
] as const;

const TYPE_SCALE = [
  { name: "text-3xl", className: "text-3xl font-bold" },
  { name: "text-2xl", className: "text-2xl font-bold" },
  { name: "text-xl", className: "text-xl font-semibold" },
  { name: "text-lg", className: "text-lg font-semibold" },
  { name: "text-base", className: "text-base" },
  { name: "text-sm", className: "text-sm" },
  { name: "text-xs", className: "text-xs" },
] as const;

function CanvasSwatch({ token, border }: (typeof CANVAS_TOKENS)[number]) {
  return (
    <li className="flex min-w-0 flex-col gap-2">
      <span
        aria-hidden="true"
        className="grid h-14 grid-cols-4 grid-rows-2 gap-1 rounded-control p-1 ring-1 ring-line ring-inset"
      >
        {Array.from({ length: 8 }, (_, cell) => (
          <span
            key={cell}
            className={`block border ${border}`}
            style={{ borderColor: `var(--${token})` }}
          />
        ))}
      </span>
      <code className="truncate font-mono text-xs text-ink-muted">{token}</code>
    </li>
  );
}

function Swatch({ token }: { token: string }) {
  return (
    <li className="flex min-w-0 flex-col gap-2">
      <span
        aria-hidden="true"
        className="block h-14 rounded-control ring-1 ring-line ring-inset"
        style={{ background: `var(--${token})` }}
      />
      <code className="truncate font-mono text-xs text-ink-muted">{token}</code>
    </li>
  );
}

export async function TokensSection() {
  const t = await getT("gallery.tokens");
  return (
    <GallerySection name="tokens" heading={t("heading")}>
      <GalleryGroup label={t("colours")}>
        <div className="flex flex-col gap-5">
          {COLOUR_GROUPS.map(({ group, tokens }) => (
            <div key={group} className="flex flex-col gap-2">
              <p className="m-0 text-xs text-ink-muted">
                {t(`groups.${group}`)}
              </p>
              <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 phone:grid-cols-4 wide:grid-cols-7">
                {tokens.map((token) => (
                  <Swatch key={token} token={token} />
                ))}
              </ul>
            </div>
          ))}
          <div className="flex flex-col gap-2">
            <p className="m-0 text-xs text-ink-muted">{t("groups.canvas")}</p>
            <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 phone:grid-cols-4 wide:grid-cols-7">
              {CANVAS_TOKENS.map((canvas) => (
                <CanvasSwatch key={canvas.token} {...canvas} />
              ))}
            </ul>
          </div>
        </div>
      </GalleryGroup>

      <div className="grid gap-6 narrow:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <GalleryGroup label={t("radii")}>
          <ul className="m-0 grid list-none grid-cols-2 gap-3 p-0 phone:grid-cols-3">
            {RADII.map((radius) => (
              <li key={radius.name} className="flex min-w-0 flex-col gap-2">
                <span
                  aria-hidden="true"
                  className={`block h-16 border border-line-strong bg-subtle ${radius.className}`}
                />
                <code className="truncate font-mono text-xs text-ink-muted">
                  {radius.name}
                </code>
              </li>
            ))}
          </ul>
        </GalleryGroup>

        <GalleryGroup label={t("type")}>
          <ul className="m-0 flex list-none flex-col p-0">
            {TYPE_SCALE.map((size) => (
              <li
                key={size.name}
                className="flex min-w-0 flex-col gap-1 border-t border-line-soft py-3 first:border-t-0 first:pt-0 phone:flex-row phone:items-baseline phone:gap-4"
              >
                <code className="w-20 flex-none font-mono text-xs whitespace-nowrap text-ink-muted">
                  {size.name}
                </code>
                <span
                  className={`min-w-0 leading-tight break-words text-ink ${size.className}`}
                >
                  {t("sample")}
                </span>
              </li>
            ))}
          </ul>
        </GalleryGroup>
      </div>
    </GallerySection>
  );
}
