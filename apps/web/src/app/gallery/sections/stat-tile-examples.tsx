"use client";

import {
  StatTile,
  StatTileGroup,
  type StatTileTone,
} from "@netrics/ui/components/stat-tile";
import { useState } from "react";

export type FilterTileText = {
  id: string;
  label: string;
  value: string;
  description?: string;
  tone?: StatTileTone;
};

/**
 * Filter tiles as the Connected list uses them: a single choice of
 * aria-pressed toggles. `all` (the first tile) is pressed while no status
 * filter is active; pressing a status tile chooses it, pressing the
 * chosen one again (or All) goes back to All, so exactly one tile is
 * pressed at any time. Journeys: e2e/shell-link-tabs.spec.ts.
 */
export function FilterTiles({
  label,
  all,
  statuses,
}: {
  label: string;
  all: FilterTileText;
  statuses: FilterTileText[];
}) {
  const [active, setActive] = useState<string | null>(null);
  return (
    // A page's tiles at their own size (no zoom: a fractional height
    // would shift every later section by a pixel). In the section's
    // gutter a phone's group is under 340 px wide, so it shows one tile
    // per row, as the states group below; the two-per-row compact layout
    // is a page's (the Connected list's), pictured by its own baselines.
    <StatTileGroup label={label} data-testid="gallery-filter-tiles">
      <StatTile
        label={all.label}
        value={all.value}
        description={all.description}
        pressed={active === null}
        onPressedChange={() => setActive(null)}
      />
      {statuses.map((tile) => (
        <StatTile
          key={tile.id}
          label={tile.label}
          value={tile.value}
          description={tile.description}
          tone={tile.tone}
          pressed={active === tile.id}
          onPressedChange={(on) => setActive(on ? tile.id : null)}
        />
      ))}
    </StatTileGroup>
  );
}

const noop = () => {};

/**
 * A filter tile's states side by side, for the snapshots: pressed,
 * focused, and focused while pressed (focus drawn without focus,
 * data-force-focus in gallery.css), and a tile whose value is an element
 * (a `<time>`, as a page's relative time), cut, with `valueText` as its
 * title. Not interactive.
 */
export function FilterTileStates({
  label,
  pressed,
  focused,
  focusedPressed,
  value,
  element,
}: {
  label: string;
  pressed: string;
  focused: string;
  focusedPressed: string;
  value: string;
  element: { label: string; value: string; dateTime: string };
}) {
  return (
    <StatTileGroup label={label}>
      <StatTile label={pressed} value={value} pressed onPressedChange={noop} />
      <StatTile
        label={focused}
        value={value}
        onPressedChange={noop}
        data-force-focus
      />
      <StatTile
        label={focusedPressed}
        value={value}
        tone="error"
        pressed
        onPressedChange={noop}
        data-force-focus
      />
      <StatTile
        label={element.label}
        value={<time dateTime={element.dateTime}>{element.value}</time>}
        valueText={element.value}
        onPressedChange={noop}
      />
    </StatTileGroup>
  );
}
