/**
 * The name of a group of fields (a <legend>), in the look of a Field's
 * label: a connection's list of checks, an entry of it, a picker. The
 * optional marker is quieter, as in Field.
 */
export function GroupLegend({
  label,
  optionalLabel,
}: {
  label: string;
  optionalLabel?: string;
}) {
  return (
    <legend className="m-0 p-0 pb-1.5 text-[13px] leading-5 font-[560] break-words hyphens-auto text-ink">
      {label}
      {optionalLabel ? (
        <>
          {" "}
          <span className="ml-0.5 font-normal text-ink-muted">
            {optionalLabel}
          </span>
        </>
      ) : null}
    </legend>
  );
}
