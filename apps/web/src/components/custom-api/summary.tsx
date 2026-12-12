"use client";

import type { CustomApiDefinitionResponse } from "@netrics/contracts";
import { Card } from "@netrics/ui/components/card";
import { KeyValueList } from "@netrics/ui/components/key-value-list";

import { useT } from "@/lib/i18n/client";

import { typeOf } from "./field-mapping";

/**
 * What viewers see of a custom API, and a version opened from its
 * history (plan Task 20): the login method, the environments with their
 * addresses, and each data set's request path and fields. No draft, no
 * secrets, read only. `readOnlyNote` adds the line that changing it
 * needs another role (a viewer's page).
 */
export function CustomApiSummary({
  definition,
  readOnlyNote = true,
  headingLevel = 2,
}: {
  definition: Pick<CustomApiDefinitionResponse["definition"], "document">;
  readOnlyNote?: boolean;
  headingLevel?: 2 | 3;
}) {
  const t = useT("customApi");
  const document = definition.document;
  const sub = headingLevel === 2 ? 3 : 4;
  return (
    <div className="flex min-w-0 flex-col gap-5">
      <Card
        title={t("viewer.title")}
        {...(readOnlyNote ? { description: t("viewer.readOnly") } : {})}
        headingLevel={headingLevel}
      >
        <KeyValueList
          aria-label={t("viewer.factsLabel")}
          items={[
            {
              id: "auth",
              term: t("viewer.auth"),
              value: t(`login.methods.${document.auth.type}`),
            },
            ...document.environments.map((environment) => ({
              id: `environment-${environment.id}`,
              term:
                document.environments.length > 1
                  ? `${t("viewer.environments")}: ${environment.name}`
                  : t("viewer.environments"),
              value: environment.baseUrl,
            })),
          ]}
        />
      </Card>
      {document.streams.map((stream) => (
        <Card
          key={stream.key}
          title={stream.name}
          description={stream.request.path}
          headingLevel={sub}
        >
          <ul
            className="m-0 flex list-none flex-col gap-1 p-0"
            aria-label={t("viewer.streamFields", { name: stream.name })}
          >
            {stream.fields.map((field) => (
              <li key={field.id} className="break-words">
                {t("viewer.field", {
                  name: field.name,
                  type: t(`response.types.${typeOf(field)}`),
                })}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
