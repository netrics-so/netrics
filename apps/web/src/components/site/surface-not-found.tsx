import type { ReactElement } from "react";

import { getT } from "@/lib/i18n/server";

import { SurfaceState } from "./surface-state";

/**
 * Not found on a screen surface's address (TV mode, the Studio, a kiosk
 * address): what Next's own 404 said, "404" and one line, in the
 * request's language, with no frame, link, button or notice (stage 3's
 * rule: a wall screen shows no admin chrome).
 */
export async function SurfaceNotFound(): Promise<ReactElement> {
  const t = await getT("shell.surfaceNotFound");
  return (
    <SurfaceState
      data-testid="surface-not-found"
      title={t("code")}
      text={t("text")}
    />
  );
}
