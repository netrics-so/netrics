"use client";

import { usePathname } from "next/navigation";
import type { ReactElement, ReactNode } from "react";

/**
 * A screen surface's address: TV mode (`…/dashboards/<id>/tv`), the
 * Studio (`…/dashboards/<id>/studio`) and anything under `/kiosk/`. A
 * wall screen shows no admin chrome, also when its address leads
 * nowhere (a deleted dashboard, an account that left the workspace).
 */
export function isScreenSurface(pathname: string): boolean {
  const path = pathname.replace(/\/+$/, "");
  return (
    /^\/workspaces\/[^/]+\/dashboards\/[^/]+\/(tv|studio)(\/.*)?$/.test(path) ||
    /^\/kiosk\/.+/.test(path)
  );
}

/**
 * The not-found page's choice by the address it answers (app/not-found.tsx
 * renders both on the server; one is mounted): the chrome-free `surface`
 * on a screen surface's address, the site frame's `page` everywhere else.
 */
export function NotFoundByPath({
  surface,
  page,
}: {
  surface: ReactNode;
  page: ReactNode;
}): ReactElement {
  const pathname = usePathname() ?? "";
  return <>{isScreenSurface(pathname) ? surface : page}</>;
}
