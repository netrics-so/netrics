// The Studio's measure fields only (Finding 8 of the Data area plan): its
// tile's look is in styles/studio.css, which the Studio page imports.
import { connectorInitials, logoDataUri } from "@/lib/sources";

/**
 * A connector's icon: its logo on a light tile when the manifest has one
 * (#965), else its initials on a tile of its brand colour, neutral without
 * one (#306). The logo is an `<img>` of the SVG, so nothing in it runs or
 * loads; the light tile keeps it legible on dark surfaces too. Decorative,
 * the name sits next to it.
 */
export function ConnectorIcon({
  name,
  brandColor,
  logo,
  size,
}: {
  name: string;
  brandColor: string | null;
  logo?: string | null;
  size: "small" | "large";
}) {
  if (logo) {
    return (
      <span
        className={`connector-icon connector-icon--${size} connector-icon--logo`}
        aria-hidden="true"
      >
        <img src={logoDataUri(logo)} alt="" draggable={false} />
      </span>
    );
  }
  return (
    <span
      className={`connector-icon connector-icon--${size}`}
      style={iconTileStyle(brandColor)}
      aria-hidden="true"
    >
      {connectorInitials(name)}
    </span>
  );
}

/**
 * The icon tile's colours: the brand colour behind white initials, or
 * near-black ones on light colours where white falls below the 3:1 WCAG
 * contrast for large bold text; a neutral chip tile without a brand colour.
 */
export function iconTileStyle(brandColor: string | null): {
  background: string;
  color: string;
} {
  const match = brandColor ? /^#([0-9a-f]{6})$/i.exec(brandColor) : null;
  if (!match) {
    return { background: "var(--chip)", color: "var(--text-2)" };
  }
  const value = parseInt(match[1]!, 16);
  const channel = (shift: number) => {
    const c = ((value >> shift) & 0xff) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0);
  const withWhite = 1.05 / (luminance + 0.05);
  return {
    background: brandColor!,
    color: withWhite >= 3 ? "#ffffff" : "var(--text)",
  };
}
