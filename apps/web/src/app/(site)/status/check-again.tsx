"use client";

import { useRouter } from "next/navigation";
import { useTransition, type ReactElement } from "react";

import { Button } from "@netrics/ui/components/button";

import { useT } from "@/lib/i18n/client";

/**
 * The status page's "Check again": the server reads the health anew
 * (`router.refresh()`), and "Checked at" moves with it. Busy until the
 * new page is in; it sends nothing but the page's own read. A stateless
 * trigger otherwise, as PageHeader's primary action must be (it renders
 * twice, in the header and in the pinned bar).
 */
export function CheckAgain(): ReactElement {
  const t = useT("shell.status");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <Button
      variant="secondary"
      icon="refresh"
      loading={pending}
      onClick={() => startTransition(() => router.refresh())}
    >
      {t("checkAgain")}
    </Button>
  );
}
