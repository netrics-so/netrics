"use client";

import { useState } from "react";

import { Button } from "@netrics/ui/components/button";
import { Logo } from "@netrics/ui/components/logo";
import { PageState } from "@netrics/ui/components/page-state";

import { fontVariables } from "@/fonts/fonts";
import { shellDe } from "@/messages/shell/de";
import { shellEn } from "@/messages/shell/en";

import "./admin.css";

/** Its words in both languages: there is no catalog provider here. */
const WORDS = { en: shellEn.shell, de: shellDe.shell } as const;
type Language = keyof typeof WORDS;

/**
 * The document's language as it was when the error happened: on the
 * client the root layout's `<html lang>` is still in place while this
 * renders the first time. On the server (the root layout itself failed)
 * there is no document: English, as when the language is unknown.
 */
function documentLanguage(): Language {
  if (typeof document === "undefined") return "en";
  const lang = document.documentElement.lang.toLowerCase();
  return lang === "de" || lang.startsWith("de-") ? "de" : "en";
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
 * "Reload" is Next's `retry`: the route's server components are read
 * again and the tree re-rendered (`reset` within it), so a failure on the
 * server can recover; nothing is sent again. The language is read once,
 * on the first render. Nothing about the error is shown but Next's digest
 * (a reference without content) and nothing is logged here.
 */
export default function GlobalError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  reset: () => void;
  retry: () => void;
}) {
  const [language] = useState(documentLanguage);
  const t = WORDS[language];
  // As every page's: "{title} · netrics".
  const documentTitle = [t.globalError.title, t.brand].join(" · ");
  return (
    <html lang={language} className={fontVariables} data-theme="system">
      <body>
        <title>{documentTitle}</title>
        <div
          data-testid="global-error"
          className="grid min-h-dvh grid-rows-[auto_minmax(0,1fr)] bg-background font-sans text-sm text-ink antialiased"
        >
          <header className="flex items-center px-5 py-3 max-phone:px-4">
            <Logo
              variant="horizontal"
              label={t.brand}
              className="w-31.5 max-phone:hidden"
            />
            <Logo
              variant="symbol"
              label={t.brand}
              className="w-9.5 phone:hidden"
            />
          </header>
          <main className="flex min-w-0 flex-col">
            <PageState
              kind="error"
              headingLevel={1}
              title={t.globalError.title}
              description={t.globalError.description}
              action={
                <Button icon="refresh" onClick={() => retry()}>
                  {t.globalError.reload}
                </Button>
              }
              {...(error.digest
                ? {
                    detailLabel: t.globalError.reference,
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
