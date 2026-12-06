import { getT } from "@/lib/i18n/server";

import { TokensSection } from "./sections/tokens";

/**
 * The component gallery (ADR 0033, spec "Gallery"): every component of
 * @netrics/ui in every state, in the request's language and theme. No
 * session needed and linked from nowhere; ?theme and ?locale force the
 * look for the visual checks (lib/gallery-request).
 *
 * A new section: a component in ./sections/ that renders a GallerySection
 * with its own name, listed here, and a snapshot of
 * `gallery-<name>` in e2e/visual/gallery.visual.spec.ts.
 */
export default async function GalleryPage() {
  const t = await getT("gallery");
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pt-8 pb-40 phone:px-8 phone:pt-12">
      <header className="flex max-w-2xl flex-col gap-2">
        {/* The ! wins over globals.css's bare h1 rule until that file goes
            (ADR 0033 stage 1, Task 8). */}
        <h1 className="m-0! text-2xl! leading-tight! font-bold! tracking-tight! text-ink phone:text-3xl!">
          {t("title")}
        </h1>
        <p className="m-0 text-sm text-ink-muted phone:text-base">
          {t("intro")}
        </p>
      </header>
      <TokensSection />
    </main>
  );
}
