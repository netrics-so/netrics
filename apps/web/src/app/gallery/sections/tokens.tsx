import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";

/*
 * The design tokens of @netrics/ui (tokens.css): every colour, the radii
 * and the type scale. Token names are code, so they come from these lists,
 * not from the catalog.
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

const RADII = [
  { name: "rounded-control", value: "12px", className: "rounded-control" },
  { name: "rounded-card", value: "16px", className: "rounded-card" },
  { name: "rounded-layer", value: "22px", className: "rounded-layer" },
] as const;

const TYPE_SCALE = [
  { name: "text-3xl", value: "30px", className: "text-3xl font-bold" },
  { name: "text-2xl", value: "24px", className: "text-2xl font-bold" },
  { name: "text-xl", value: "20px", className: "text-xl font-semibold" },
  { name: "text-lg", value: "18px", className: "text-lg font-semibold" },
  { name: "text-base", value: "16px", className: "text-base" },
  { name: "text-sm", value: "14px", className: "text-sm" },
  { name: "text-xs", value: "12px", className: "text-xs" },
] as const;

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
                <code className="font-mono text-xs text-ink-muted">
                  {radius.value}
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
                <code className="w-28 flex-none font-mono text-xs text-ink-muted">
                  {size.name} · {size.value}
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
