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
 * data-force-focus in gallery.css). Not interactive.
 */
export function FilterTileStates({
  label,
  pressed,
  focused,
  focusedPressed,
  value,
}: {
  label: string;
  pressed: string;
  focused: string;
  focusedPressed: string;
  value: string;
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
    </StatTileGroup>
  );
}
