"use client";

import { BUILTIN_THEMES, type BuiltinThemeKey } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { CardGrid } from "@netrics/ui/components/card-grid";
import {
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@netrics/ui/components/dropdown-menu";
import { EmptyState } from "@netrics/ui/components/empty-state";
import { IconButton } from "@netrics/ui/components/icon-button";
import { MediaCard } from "@netrics/ui/components/media-card";
import {
  SlideThumbnail,
  type SlideColors,
  type SlideStub,
} from "@netrics/ui/components/slide-thumbnail";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GalleryGroup, GalleryState } from "../section";

/*
 * The media card examples: SlideThumbnail in its cases, MediaCard in its
 * states inside a CardGrid, and grids of 1, 5 and 12 cards, loading and
 * empty. A dashboard's colours are data: they come from the built-in
 * dashboard themes, as a page passes a dashboard's theme. The links go to
 * the page-frame demo and do not prefetch (each would load a page).
 */

/** A dashboard theme's colours, as the Dashboards page passes them. */
function themeColors(key: BuiltinThemeKey): SlideColors {
  const { background, surface, border, accent } = BUILTIN_THEMES[key].tokens;
  return { background, surface, border, accent };
}

const DARK = themeColors("netrics_dark");
const LIGHT = themeColors("light");

/** A 16:9 slide: four figures over a chart and bars. */
const MIXED: readonly SlideStub[] = [
  { left: 0, top: 0, width: 25, height: 28 },
  { left: 25, top: 0, width: 25, height: 28 },
  { left: 50, top: 0, width: 25, height: 28 },
  { left: 75, top: 0, width: 25, height: 28, kind: "text", quiet: true },
  { left: 0, top: 28, width: 60, height: 72, kind: "chart" },
  { left: 60, top: 28, width: 40, height: 72, kind: "bars" },
];

/** A 9:16 slide: a title, two figures, a chart and bars stacked. */
const TALL: readonly SlideStub[] = [
  { left: 0, top: 0, width: 100, height: 14, kind: "text", quiet: true },
  { left: 0, top: 14, width: 50, height: 18 },
  { left: 50, top: 14, width: 50, height: 18 },
  { left: 0, top: 32, width: 100, height: 34, kind: "chart" },
  { left: 0, top: 66, width: 100, height: 34, kind: "bars" },
];

/** A slide of one big chart, for the grids. */
const CHART: readonly SlideStub[] = [
  { left: 0, top: 0, width: 100, height: 22, kind: "text", quiet: true },
  { left: 0, top: 22, width: 100, height: 78, kind: "chart" },
];

const LINK = "/gallery/page-frame";

/** Every case of SlideThumbnail, each with its caption. */
export function ThumbnailExamples() {
  const t = useT("gallery.mediaCards");
  const cases = [
    {
      caption: t("thumbMixed"),
      thumb: (
        <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={MIXED} />
      ),
    },
    {
      caption: t("thumbTall"),
      thumb: <SlideThumbnail aspectRatio={9 / 16} colors={DARK} stubs={TALL} />,
    },
    {
      caption: t("thumbEmpty"),
      thumb: <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={[]} />,
    },
    {
      caption: t("thumbEmptyMarked"),
      thumb: (
        <SlideThumbnail
          aspectRatio={16 / 9}
          colors={DARK}
          stubs={[]}
          markEmpty
        />
      ),
    },
    {
      caption: t("thumbBadge"),
      thumb: (
        <SlideThumbnail
          aspectRatio={16 / 9}
          colors={DARK}
          stubs={MIXED}
          badge={t("slides")}
        />
      ),
    },
    {
      caption: t("thumbOverlay"),
      thumb: (
        <SlideThumbnail
          aspectRatio={16 / 9}
          colors={DARK}
          stubs={MIXED}
          overlayLabel={t("offline")}
        />
      ),
    },
    {
      caption: t("thumbDark"),
      thumb: (
        <SlideThumbnail aspectRatio={21 / 9} colors={DARK} stubs={CHART} />
      ),
    },
    {
      caption: t("thumbLight"),
      thumb: (
        <SlideThumbnail
          aspectRatio={16 / 9}
          colors={LIGHT}
          stubs={MIXED}
          badge={t("slides")}
        />
      ),
    },
  ];
  return (
    <div className="grid min-w-0 grid-cols-[repeat(auto-fill,minmax(min(12rem,100%),1fr))] gap-4">
      {cases.map(({ caption, thumb }) => (
        <div key={caption} className="min-w-0 [&>figure]:items-stretch">
          <GalleryState caption={caption}>{thumb}</GalleryState>
        </div>
      ))}
      <GalleryState caption={t("thumbSmall")}>
        <div className="flex items-center gap-3">
          <SlideThumbnail
            aspectRatio={16 / 9}
            colors={DARK}
            stubs={MIXED}
            size="small"
          />
          <SlideThumbnail
            aspectRatio={9 / 16}
            colors={LIGHT}
            stubs={TALL}
            size="small"
            overlayLabel={t("offline")}
          />
        </div>
      </GalleryState>
    </div>
  );
}

/** The menu of a dashboard card. */
function DashboardMenu() {
  const t = useT("gallery.mediaCards");
  return (
    <>
      <DropdownMenuItem icon="pencil">{t("openStudio")}</DropdownMenuItem>
      <DropdownMenuItem icon="screen">{t("showOnScreens")}</DropdownMenuItem>
      <DropdownMenuItem icon="copy">{t("duplicate")}</DropdownMenuItem>
      <DropdownMenuSeparator />
      <DropdownMenuItem icon="trash" tone="danger">
        {t("delete")}
      </DropdownMenuItem>
    </>
  );
}

/** A title of 200 characters without a space (Review Focus 5). */
const UNBROKEN = "Umsatzübersicht_".repeat(13).slice(0, 200);

/** MediaCard in its states, in a CardGrid as on a page. */
export function CardExamples() {
  const t = useT("gallery.mediaCards");
  const menuLabel = (name: string) => t("menuLabel", { name });
  return (
    <CardGrid
      label={t("cardsLabel")}
      minColumnWidth="medium"
      data-testid="gallery-media-cards-grid"
    >
      <MediaCard
        media={
          <SlideThumbnail
            aspectRatio={16 / 9}
            colors={DARK}
            stubs={MIXED}
            badge={t("slides")}
          />
        }
        title={t("revenue")}
        render={<Link href={`${LINK}?dashboard=revenue`} prefetch={false} />}
        description={t("changed")}
        badges={
          <>
            <StatusChip tone="ok">{t("onScreens")}</StatusChip>
            <StatusChip tone="neutral">{t("themeMidnight")}</StatusChip>
            <StatusChip tone="warning">{t("updateAvailable")}</StatusChip>
          </>
        }
        menu={<DashboardMenu />}
        menuLabel={menuLabel(t("revenue"))}
        headingLevel={4}
      />
      <MediaCard
        media={
          <SlideThumbnail
            aspectRatio={9 / 16}
            colors={LIGHT}
            stubs={TALL}
            badge={t("slides")}
          />
        }
        title={t("longTitle")}
        render={<Link href={`${LINK}?dashboard=long`} prefetch={false} />}
        description={t("changedYesterday")}
        badges={<StatusChip tone="neutral">{t("notShown")}</StatusChip>}
        menu={<DashboardMenu />}
        menuLabel={menuLabel(t("longTitle"))}
        headingLevel={4}
      />
      <MediaCard
        media={
          <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={CHART} />
        }
        title={UNBROKEN}
        render={<Link href={`${LINK}?dashboard=unbroken`} prefetch={false} />}
        description={t("changed")}
        menu={<DashboardMenu />}
        menuLabel={menuLabel(UNBROKEN)}
        headingLevel={4}
      />
      <MediaCard
        media={
          <SlideThumbnail aspectRatio={16 / 9} colors={LIGHT} stubs={MIXED} />
        }
        title={t("noMenu")}
        render={<Link href={`${LINK}?dashboard=support`} prefetch={false} />}
        description={t("noMenuDescription")}
        headingLevel={4}
      />
      <MediaCard
        media={
          <SlideThumbnail aspectRatio={16 / 9} colors={LIGHT} stubs={MIXED} />
        }
        title={t("builtIn")}
        description={t("builtInDescription")}
        footer={
          <Button variant="secondary" size="small">
            {t("customize")}
          </Button>
        }
        headingLevel={4}
      />
      <MediaCard
        media={
          <SlideThumbnail aspectRatio={16 / 9} colors={DARK} stubs={TALL} />
        }
        title={t("locked")}
        render={<Link href={`${LINK}?template=apps`} prefetch={false} />}
        description={t("lockedDescription")}
        disabled
        disabledReason={t("lockedReason")}
        headingLevel={4}
      />
    </CardGrid>
  );
}

/** `n` plain dashboard cards for the grid examples, of mixed heights. */
function cards(prefix: string, n: number, mixed = false) {
  return Array.from({ length: n }, (_, index) => ({
    id: `${prefix}-${index + 1}`,
    n: index + 1,
    tall: mixed && index % 2 === 1,
  }));
}

/** Grids of 1, 5 and 12 cards at each column width, loading and empty. */
export function GridExamples() {
  const t = useT("gallery.mediaCards");
  const card = ({ id, n, tall }: { id: string; n: number; tall: boolean }) => {
    const title = t("dashboard", { n: String(n) });
    return (
      <MediaCard
        key={id}
        media={
          <SlideThumbnail
            aspectRatio={16 / 9}
            colors={n % 2 === 0 ? LIGHT : DARK}
            stubs={n % 3 === 0 ? CHART : MIXED}
          />
        }
        title={title}
        render={<Link href={`${LINK}?dashboard=${id}`} prefetch={false} />}
        description={tall ? t("noMenuDescription") : undefined}
        badges={
          tall ? <StatusChip tone="ok">{t("onScreens")}</StatusChip> : undefined
        }
        headingLevel={4}
      />
    );
  };
  return (
    <>
      <GalleryGroup label={t("gridOne")}>
        <CardGrid
          label={t("gridOne")}
          minColumnWidth="medium"
          data-testid="gallery-card-grid-one"
        >
          {cards("one", 1).map(card)}
        </CardGrid>
      </GalleryGroup>
      <GalleryGroup label={t("gridFive")}>
        <CardGrid
          label={t("gridFive")}
          minColumnWidth="large"
          data-testid="gallery-card-grid-five"
        >
          {cards("five", 5, true).map(card)}
        </CardGrid>
      </GalleryGroup>
      <GalleryGroup label={t("gridTwelve")}>
        <CardGrid
          label={t("gridTwelve")}
          minColumnWidth="small"
          data-testid="gallery-card-grid-twelve"
        >
          {cards("twelve", 12).map(card)}
        </CardGrid>
      </GalleryGroup>
      <GalleryGroup label={t("loading")}>
        <CardGrid
          label={t("loadingLabel")}
          minColumnWidth="medium"
          loading
          loadingCards={3}
          data-testid="gallery-card-grid-loading"
        >
          {[]}
        </CardGrid>
      </GalleryGroup>
      <GalleryGroup label={t("empty")}>
        <CardGrid
          label={t("cardsLabel")}
          minColumnWidth="medium"
          data-testid="gallery-card-grid-empty"
          empty={
            <EmptyState
              icon="dashboard"
              title={t("emptyTitle")}
              description={t("emptyDescription")}
              action={<Button icon="plus">{t("newDashboard")}</Button>}
            />
          }
        >
          {[]}
        </CardGrid>
      </GalleryGroup>
    </>
  );
}

/**
 * Cards as a choice made in one press (Choose image, stage 5 Task 13):
 * each title a pressable button, the chosen one ringed, its one action in
 * the footer (Delete, refused with its reason for the one in use).
 */
export function ChoiceExamples() {
  const t = useT("gallery.mediaCards");
  const [chosen, setChosen] = useState("dark");
  const choices = [
    {
      id: "dark",
      colors: DARK,
      stubs: MIXED,
      title: t("choiceDark"),
      used: true,
    },
    {
      id: "light",
      colors: LIGHT,
      stubs: CHART,
      title: t("choiceLight"),
      used: false,
    },
  ] as const;
  return (
    <CardGrid
      label={t("choiceLabel")}
      minColumnWidth="xsmall"
      data-testid="gallery-media-cards-choice"
    >
      {choices.map((choice) => (
        <MediaCard
          key={choice.id}
          media={
            <SlideThumbnail
              aspectRatio={16 / 9}
              colors={choice.colors}
              stubs={choice.stubs}
            />
          }
          title={choice.title}
          description={t("choiceSize")}
          selected={chosen === choice.id}
          render={
            <button
              type="button"
              aria-pressed={chosen === choice.id}
              onClick={() => setChosen(choice.id)}
            />
          }
          footer={
            <IconButton
              icon="trash"
              variant="ghost"
              label={t("choiceDelete", { name: choice.title })}
              disabled={choice.used}
              {...(choice.used ? { disabledReason: t("choiceInUse") } : {})}
            />
          }
          headingLevel={4}
        />
      ))}
    </CardGrid>
  );
}
