import type { ThemeTokens } from "@netrics/domain";

import { ThemePreview } from "./theme-preview";

/**
 * ThemePreview in the size container its spacing needs: the preview sizes
 * its padding and gaps in `cqw`, which resolve against the nearest
 * container above it, not itself (in the shell, the page), so a bare
 * preview in a card or a pane draws with the page's margins. Here they
 * follow the preview's own width, as on a TV canvas. ThemePreview and its
 * CSS (a dashboard surface) stay as they are; admin pages show the
 * preview through this frame.
 */
export function ThemePreviewFrame({
  tokens,
  accent,
}: {
  tokens: ThemeTokens;
  /** A brand accent that overrides the theme's. */
  accent?: string | null;
}) {
  return (
    <div className="@container" data-slot="theme-preview-frame">
      <ThemePreview tokens={tokens} accent={accent ?? null} />
    </div>
  );
}
