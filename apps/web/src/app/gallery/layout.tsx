import type { Metadata } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";

import { getT } from "@/lib/i18n/server";

import "../admin.css";
import "./gallery.css";
import { LookSwitcher, type Typeface } from "./look-switcher";

/*
 * The typeface candidates of the look switcher (spec "Theme options stay
 * open"): latin subsets of the variable fonts from Fontsource
 * (@fontsource-variable geist 5.3.0, figtree 5.3.0, onest 5.3.1), with
 * their OFL licences in fonts/candidates/. Loaded only here, not
 * preloaded: the gallery shows Manrope until one is chosen. They go once
 * the owner decides.
 */
const geist = localFont({
  src: "../../fonts/candidates/geist/geist-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  preload: false,
  adjustFontFallback: false,
});
const figtree = localFont({
  src: "../../fonts/candidates/figtree/figtree-latin-wght-normal.woff2",
  weight: "300 900",
  style: "normal",
  preload: false,
  adjustFontFallback: false,
});
const onest = localFont({
  src: "../../fonts/candidates/onest/onest-latin-wght-normal.woff2",
  weight: "100 900",
  style: "normal",
  preload: false,
  adjustFontFallback: false,
});

/** null: the token's own stack (Manrope). */
const TYPEFACES: Typeface[] = [
  { name: "Manrope", family: null },
  { name: "Geist", family: geist.style.fontFamily },
  { name: "Figtree", family: figtree.style.fontFamily },
  { name: "Onest", family: onest.style.fontFamily },
];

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
      <LookSwitcher typefaces={TYPEFACES} />
    </div>
  );
}
