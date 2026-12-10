import { connectorInitials, logoDataUri } from "@/lib/sources";

/**
 * A connector's mark for the icon tile of a table's name cell
 * (DataTableName `icon`): its logo when the manifest has one (an `<img>`
 * of the SVG, so nothing in it runs or loads, #965), else its initials.
 * Decorative: the name sits next to it. The catalogue's ConnectorIcon
 * keeps its own look until the wizard is rebuilt.
 */
export function ConnectorMark({
  name,
  logo,
}: {
  name: string;
  logo?: string | null;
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
  return (
    <span
      aria-hidden="true"
      className="text-[11px] leading-none font-bold text-ink-muted select-none"
    >
      {connectorInitials(name)}
    </span>
  );
}
