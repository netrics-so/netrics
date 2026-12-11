// Its tile's look (the Studio's measure fields): no page imports the
// stylesheet any more since Add source was rebuilt (plan Task 19).
import "@/app/styles/sources.css";
import { connectorInitials, iconTileStyle, logoDataUri } from "@/lib/sources";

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
