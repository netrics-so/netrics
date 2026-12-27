"use client";

import { Button } from "@netrics/ui/components/button";
import { Logo } from "@netrics/ui/components/logo";
import { PageState } from "@netrics/ui/components/page-state";

import { fontVariables } from "@/fonts/fonts";
import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";

import "./admin.css";

/** Its words in both languages: there is no catalog provider here. */
const EN = shellEn.shell.globalError;
const DE = shellDe.shell.globalError;
type Words = keyof typeof EN;

/**
 * One of its texts in English, then in German, each in an element of its
 * own language; `block` puts the German on a line of its own (with a
 * space between, for a reading without styles).
 */
function Both({ words, block = false }: { words: Words; block?: boolean }) {
  return (
    <>
      <span lang="en" className={block ? "block" : undefined}>
        {EN[words]}
      </span>
      {/* A space between the blocks, so the two never run together
          when the stylesheet is missing or the text is read plain. */}
      {block ? " " : " / "}
      <span lang="de" className={block ? "mt-1 block" : undefined}>
        {DE[words]}
      </span>
    </>
  );
}

/**
 * The last boundary (spec "Not found and errors outside the shell"): what
 * neither a route's own `error.tsx` nor `(site)`'s or `(entry)`'s
 * catches, a failure of the root layout or of a layout above every
 * boundary (the workspace layout, the kiosk's page). It replaces the root
 * layout, so it brings its own `<html>` with the theme the system asks
 * for, the admin stylesheet and the fonts, and no provider, frame, notice
 * bar or script of the app: the logo and one error state with "Reload".
 *
 * It speaks English and German at once (#1393): the usual way here is a
 * failure while the server renders the first load, when there is no
 * earlier document whose language it could keep, and no catalog
 * provider. So the heading, the line, the button and the reference's
 * label each say it in English, then in German, each part marked with its
 * language; the reference itself, a value of no language, once.
 *
 * "Reload" is Next's `retry`: the route's server components are read
 * again and the tree re-rendered (`reset` within it), so a failure on the
 * server can recover; nothing is sent again. Nothing about the error is
 * shown but Next's digest (a reference without content) and nothing is
 * logged here.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  // As every page's: "{title} · netrics", both titles.
  const documentTitle = `${EN.title} / ${DE.title} · ${shellEn.shell.brand}`;
  return (
    <html lang="en" className={fontVariables} data-theme="system">
      <body>
        <title>{documentTitle}</title>
        <div
          data-testid="global-error"
          className="grid min-h-dvh grid-rows-[auto_minmax(0,1fr)] bg-background font-sans text-sm text-ink antialiased"
        >
          <header className="flex items-center px-5 py-3 max-phone:px-4">
            <Logo
              variant="horizontal"
              label={shellEn.shell.brand}
              className="w-31.5 max-phone:hidden"
            />
            <Logo
              variant="symbol"
              label={shellEn.shell.brand}
              className="w-9.5 phone:hidden"
            />
          </header>
          <main className="flex min-w-0 flex-col">
            <PageState
              kind="error"
              headingLevel={1}
              title={<Both words="title" block />}
              description={<Both words="description" block />}
              action={
                <Button icon="refresh" onClick={() => retry()}>
                  <Both words="reload" />
                </Button>
              }
              {...(error.digest
                ? {
                    detailLabel: <Both words="reference" />,
                    detail: error.digest,
                  }
                : {})}
            />
          </main>
        </div>
      </body>
    </html>
  );
}
