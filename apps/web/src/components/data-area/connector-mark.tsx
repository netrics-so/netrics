import { connectorInitials, logoDataUri } from "@/lib/sources";

/**
 * A connector's mark for the icon tile of a table's name cell
 * (DataTableName `icon`): its logo when the manifest has one (an `<img>`
 * of the SVG, so nothing in it runs or loads, #965), else its initials.
 * Decorative: the name sits next to it. In a slot without a tile of its
 * own (a Combobox option's mark), `tile` draws one.
 */
export function ConnectorMark({
  name,
  logo,
  tile = false,
}: {
  name: string;
  logo?: string | null;
  /**
   * Draws the initials on a tile of their own, for a slot that has none
   * (a Combobox option's `leading`, a line of text); a DataTableName's
   * icon tile draws its own.
   */
  tile?: boolean;
}) {
  // Logos are drawn for light backgrounds: in the dark theme they sit on
  // a light plate (ink is the light colour there).
  if (logo)
    return (
      <span
        aria-hidden="true"
        className="grid size-7 place-items-center rounded-small dark:bg-ink"
      >
        <img
          src={logoDataUri(logo)}
          alt=""
          draggable={false}
          className="block size-5"
        />
      </span>
    );
  const initials = (
    <span
      aria-hidden="true"
      className="text-[11px] leading-none font-bold text-ink-muted select-none"
    >
      {connectorInitials(name)}
    </span>
  );
  if (!tile) return initials;
  return (
    <span
      aria-hidden="true"
      className="grid size-7 place-items-center rounded-small bg-fill"
    >
      {initials}
    </span>
  );
}
