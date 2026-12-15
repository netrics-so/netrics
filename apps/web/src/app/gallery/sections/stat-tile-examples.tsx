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
    // A phone page's tiles, drawn at 7/8 inside the section's gutter: on
    // a 375 px phone the section's 303 px hold the group at 346 CSS px,
    // as wide as on a page (343 px), so it shows the two-per-row compact
    // layout. The states group below is drawn at its own size, under
    // 340 px: one per row. Both layouts are snapped.
    <div className="max-phone:[zoom:0.875]">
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
    </div>
  );
}

const noop = () => {};

/**
 * A filter tile's states side by side, for the snapshots: pressed,
 * focused, and focused while pressed (focus drawn without focus,
 * data-force-focus in gallery.css), and a tile whose value is an element
 * (a `<time>`, as a page's relative time), cut, with `valueText` as its
 * title. Not interactive. These tiles' lines are whole pixels (the
 * toggle's label is 20 px), so the tile adds whole pixels at any width
 * and the sections below keep their sub-pixel position.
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
