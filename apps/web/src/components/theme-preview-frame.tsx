import type { ThemeTokens } from "@netrics/domain";

import { ThemePreview } from "./theme-preview";

/**
 * ThemePreview in the size container its spacing needs: the preview sizes
 * its padding and gaps in `cqw`, which resolve against the nearest
 * container above it, not itself (in the shell, the page), so a bare
 * preview in a card or a pane draws with the page's margins. Here they
 * follow the preview's own width, as on a TV canvas. The frame also draws
 * the line around the preview, in the package's line colour, so it follows
 * the admin's light or dark theme like every other edge (#1256); the
 * preview, a dashboard surface, draws none. Admin pages show the preview
 * through this frame.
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
    <div
      className="@container overflow-hidden rounded-small border border-line"
      data-slot="theme-preview-frame"
    >
      <ThemePreview tokens={tokens} accent={accent ?? null} />
    </div>
  );
}
