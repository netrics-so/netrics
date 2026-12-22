"use client";

import { usePathname } from "next/navigation";
import type { ReactElement, ReactNode } from "react";

import { screenSurface } from "@/lib/screen-surface";

/**
 * The not-found page's choice by the address it answers (app/not-found.tsx
 * renders both on the server; one is mounted): the chrome-free `surface`
 * on a screen surface's address (TV mode, the Studio, `/kiosk/…`; also
 * when no address can be read: fail towards no chrome), the site frame's
 * `page` everywhere else (lib/screen-surface).
 */
export function NotFoundByPath({
  surface,
  page,
}: {
  surface: ReactNode;
  page: ReactNode;
}): ReactElement {
  const pathname = usePathname();
  return <>{screenSurface(pathname) === null ? page : surface}</>;
}
