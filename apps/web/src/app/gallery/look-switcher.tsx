"use client";

import { useEffect, useState } from "react";

import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";

/*
 * The look switcher (spec "Theme options stay open"): a decision aid for
 * the owner, not a user feature. It previews the candidate typefaces and
 * accents by setting --font-sans, --accent and --on-accent on <html>, and
 * marks <html data-accent-buttons> when the accent should colour primary
 * buttons too. The choice is kept in this browser (localStorage). The
 * visual checks hide it (data-visual-hide) and run with the defaults:
 * Manrope, no accent.
 */

export interface Typeface {
  name: string;
  /** The next/font family; null for the token's own stack (Manrope). */
  family: string | null;
}

type AccentName = "none" | "blue" | "teal" | "violet" | "orange";

/* eslint-disable no-restricted-syntax -- The accent candidates are raw
   colours by nature: they are what the owner chooses between, before one
   becomes the --accent token in tokens.css. This list is the only place
   outside tokens.css allowed to hold them. */
const ACCENTS: { name: AccentName; colour: string | null }[] = [
  { name: "none", colour: null },
  { name: "blue", colour: "#2f6bff" },
  { name: "teal", colour: "#0b8a85" },
  { name: "violet", colour: "#6d5bf6" },
  { name: "orange", colour: "#f0641e" },
];
const ON_ACCENT = "#fff";
/* eslint-enable no-restricted-syntax */

interface Look {
  typeface: string;
  accent: AccentName;
  accentOnButtons: boolean;
}

const DEFAULT_LOOK: Look = {
  typeface: "Manrope",
  accent: "none",
  accentOnButtons: false,
};
const STORAGE_KEY = "netrics.gallery.look";

function storedLook(): Look {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const stored = raw ? (JSON.parse(raw) as Partial<Look>) : {};
    return {
      typeface:
        typeof stored.typeface === "string"
          ? stored.typeface
          : DEFAULT_LOOK.typeface,
      accent: ACCENTS.some((accent) => accent.name === stored.accent)
        ? (stored.accent as AccentName)
        : DEFAULT_LOOK.accent,
      accentOnButtons: stored.accentOnButtons === true,
    };
  } catch {
    return DEFAULT_LOOK;
  }
}

function applyLook(look: Look, typefaces: Typeface[]) {
  const root = document.documentElement;
  const family = typefaces.find((face) => face.name === look.typeface)?.family;
  if (family) {
    root.style.setProperty(
      "--font-sans",
      `${family}, ui-sans-serif, system-ui, sans-serif`,
    );
  } else {
    root.style.removeProperty("--font-sans");
  }
  const colour = ACCENTS.find((accent) => accent.name === look.accent)?.colour;
  if (colour) {
    root.style.setProperty("--accent", colour);
    root.style.setProperty("--on-accent", ON_ACCENT);
  } else {
    root.style.removeProperty("--accent");
    root.style.removeProperty("--on-accent");
  }
  root.toggleAttribute("data-accent-buttons", !!colour && look.accentOnButtons);
}

function clearLook() {
  const root = document.documentElement;
  for (const name of ["--font-sans", "--accent", "--on-accent"]) {
    root.style.removeProperty(name);
  }
  root.removeAttribute("data-accent-buttons");
}

/*
 * globals.css still styles bare buttons (unlayered, so it beats Tailwind's
 * layers): the ! marks win over it until that file goes (Task 8).
 */
const BUTTON =
  "h-7! cursor-pointer rounded-full! border-0! px-3! text-xs! font-medium! outline-offset-2! focus-visible:outline-2! focus-visible:outline-on-ink!";
const OFF = "bg-on-ink/10! text-on-ink! hover:bg-on-ink/20!";
const ON = "bg-on-ink! text-ink! hover:bg-on-ink!";

export function LookSwitcher({ typefaces }: { typefaces: Typeface[] }) {
  const t = useT("gallery.look");
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    // localStorage exists only in the browser: read it after hydration.
    setLook(storedLook());
    setLoaded(true);
    return clearLook;
  }, []);

  useEffect(() => {
    if (!loaded) return;
    applyLook(look, typefaces);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(look));
  }, [look, loaded, typefaces]);

  const update = (change: Partial<Look>) =>
    setLook((current) => ({ ...current, ...change }));

  // Stacked with the layers (z --z-layer) but earlier in the document, so
  // an open flyout or modal covers it.
  return (
    <div
      data-visual-hide=""
      role="group"
      aria-label={t("label")}
      className="fixed bottom-4 left-1/2 z-(--z-layer) flex w-max max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-layer bg-ink px-4 py-2.5 text-xs text-on-ink shadow-xl"
    >
      <div
        role="group"
        aria-label={t("typeface")}
        className="flex flex-wrap items-center gap-1"
      >
        <span aria-hidden="true" className="mr-1 text-on-ink/70">
          {t("typeface")}
        </span>
        {typefaces.map((face) => (
          <button
            key={face.name}
            type="button"
            aria-pressed={look.typeface === face.name}
            onClick={() => update({ typeface: face.name })}
            className={cn(BUTTON, look.typeface === face.name ? ON : OFF)}
          >
            {face.name}
          </button>
        ))}
      </div>
      <div
        role="group"
        aria-label={t("accent")}
        className="flex flex-wrap items-center gap-1.5"
      >
        <span aria-hidden="true" className="mr-1 text-on-ink/70">
          {t("accent")}
        </span>
        {ACCENTS.map((accent) => (
          <button
            key={accent.name}
            type="button"
            aria-pressed={look.accent === accent.name}
            aria-label={t(`accents.${accent.name}`)}
            title={t(`accents.${accent.name}`)}
            onClick={() => update({ accent: accent.name })}
            className={cn(
              "size-6! cursor-pointer rounded-full! border-0! p-0! ring-1 ring-on-ink/30 outline-offset-2! focus-visible:outline-2! focus-visible:outline-on-ink!",
              look.accent === accent.name &&
                "ring-2 ring-on-ink ring-offset-2 ring-offset-ink",
            )}
            style={{
              background:
                accent.colour ??
                "linear-gradient(135deg, var(--ink) 50%, var(--on-ink) 50%)",
            }}
          />
        ))}
        <button
          type="button"
          aria-pressed={look.accentOnButtons}
          onClick={() => update({ accentOnButtons: !look.accentOnButtons })}
          className={cn(BUTTON, "ml-1", look.accentOnButtons ? ON : OFF)}
        >
          {t("accentOnButtons")}
        </button>
      </div>
    </div>
  );
}
