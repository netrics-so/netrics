import type { Metadata } from "next";
import type { ReactNode } from "react";

import { getT } from "@/lib/i18n/server";

import "./gallery.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("gallery");
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default function GalleryLayout({ children }: { children: ReactNode }) {
  return (
    <div
      data-gallery
      className="min-h-dvh bg-background font-sans text-sm text-ink antialiased"
    >
      {children}
    </div>
  );
}
