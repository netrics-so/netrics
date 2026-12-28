"use client";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Verbatim } from "@netrics/ui/components/verbatim";
import type { WebTranslator } from "@/lib/i18n/catalogs";

/**
 * The rows a cast step could not read (#1182): their count, and behind a
 * disclosure up to 5 of the texts. The texts are the workspace's own
 * data: shown as plain text only, never logged or put anywhere else.
 */
export function RejectedRows({
  count,
  examples,
  t,
}: {
  count: number;
  examples: string[];
  t: WebTranslator<"data">;
}) {
  const line = t("rejectedRows", { count });
  if (!examples.length) return <p className="m-0 text-sm text-ink">{line}</p>;
  return (
    <Disclosure label={line}>
      <p>{t("rejectedRowsHint")}</p>
      <ul
        aria-label={t("rejectedExamples")}
        className="m-0 flex list-disc flex-col gap-1 ps-4"
      >
        {examples.map((example, index) => (
          <li key={index}>
            <Verbatim>{example}</Verbatim>
          </li>
        ))}
      </ul>
    </Disclosure>
  );
}
