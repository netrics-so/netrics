import type { ReactElement } from "react";

import { getT } from "@/lib/i18n/server";

/**
 * Not found on a screen surface's address (TV mode, the Studio, a kiosk
 * address): what Next's own 404 said, "404" and one line, on the page's
 * background, with no frame, no link, no button and no notice of the app
 * (stage 3's rule: a wall screen shows no admin chrome). The words are
 * the request's language.
 */
export async function SurfaceNotFound(): Promise<ReactElement> {
  const t = await getT("shell.surfaceNotFound");
  return (
    <div
      data-testid="surface-not-found"
      className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-background px-4 text-center font-sans text-ink"
    >
      <h1 className="m-0 text-2xl leading-[1.25] font-semibold">{t("code")}</h1>
      <p className="m-0 text-sm text-ink-muted">{t("text")}</p>
    </div>
  );
}
