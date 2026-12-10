"use client";

import type { ConnectionCustomApiRequest } from "@netrics/contracts";
import { Banner } from "@netrics/ui/components/banner";
import { Card } from "@netrics/ui/components/card";
import { CodeBlock } from "@netrics/ui/components/code-block";

import { useT } from "@/lib/i18n/client";

type Request = ConnectionCustomApiRequest;

/**
 * What a custom-api connection sends (ADR 0030 §2), on its Sync tab,
 * shown to everyone who can see the connection: each stream's method and
 * path and, for POST, the body template with its `{{ placeholders }}`
 * (never a value or a secret) in a code block that scrolls inside itself.
 * A JSON body says that its read-only promise is the author's.
 */
export function CustomApiConnectionRequests({
  requests,
}: {
  requests: readonly Request[];
}) {
  const t = useT("customApi.connectionRequests");
  if (requests.length === 0) return null;
  const copy = {
    copyLabel: t("copy"),
    copiedLabel: t("copied"),
    copyFailedLabel: t("copyFailed"),
    maxHeight: "small" as const,
  };
  return (
    <Card
      id="custom-api-requests"
      title={t("title")}
      description={t("help")}
      headingLevel={2}
    >
      <div className="flex min-w-0 flex-col gap-4">
        {requests.map((request) => (
          <Card
            key={request.stream}
            as="div"
            title={request.name}
            headingLevel={3}
            data-testid={`custom-api-request-${request.stream}`}
          >
            <div className="flex min-w-0 flex-col gap-3">
              <p className="m-0 min-w-0 text-[13px] leading-5 break-all text-ink">
                <span className="sr-only">{t("request")}: </span>
                <code className="font-mono">
                  {request.method} {request.path}
                </code>
              </p>
              {request.body?.kind === "graphql" ? (
                <>
                  <p className="m-0 text-[13px] leading-5 text-ink-muted">
                    {t("graphql")}
                  </p>
                  <CodeBlock
                    code={request.body.query}
                    label={t("query", { name: request.name })}
                    {...copy}
                  />
                  <CodeBlock
                    code={JSON.stringify(request.body.variables, null, 2)}
                    label={t("variablesOf", { name: request.name })}
                    {...copy}
                  />
                </>
              ) : null}
              {request.body?.kind === "json" ? (
                <>
                  <Banner
                    tone="warning"
                    role="note"
                    title={t("jsonReadOnly")}
                  />
                  <CodeBlock
                    code={JSON.stringify(request.body.value, null, 2)}
                    label={t("body", { name: request.name })}
                    {...copy}
                  />
                </>
              ) : null}
            </div>
          </Card>
        ))}
      </div>
    </Card>
  );
}
