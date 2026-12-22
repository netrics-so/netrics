import type { ReactElement } from "react";

/**
 * What a screen surface's address shows when it has nothing to show (not
 * found, a failed render): a title and at most one line, centred on the
 * page's background. No frame, link, button or notice: a wall screen shows
 * no admin chrome (lib/screen-surface). `alert`: said once by screen
 * readers when it replaces a page (an error).
 */
export function SurfaceState({
  title,
  text,
  alert = false,
  ...rest
}: {
  title: string;
  text?: string;
  alert?: boolean;
  "data-testid"?: string;
}): ReactElement {
  return (
    <div
      {...rest}
      className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background px-4 text-center font-sans text-ink"
    >
      <div
        role={alert ? "alert" : undefined}
        className="flex flex-col items-center gap-2"
      >
        <h1 className="m-0 text-2xl leading-[1.25] font-semibold">{title}</h1>
        {text ? <p className="m-0 text-sm text-ink-muted">{text}</p> : null}
      </div>
    </div>
  );
}
