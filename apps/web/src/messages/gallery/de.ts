import type { Catalog } from "@netrics/domain";

import type { galleryEn } from "./en";

export const galleryDe: Catalog<typeof galleryEn> = {
  gallery: {
    title: "Komponenten-Galerie",
    intro:
      "Die Bausteine, aus denen jede Admin-Seite besteht, in der aktuellen Sprache und im aktuellen Design. Nichts verlinkt hierher.",
    tokens: {
      heading: "Tokens",
      colours: "Farben",
      groups: {
        surfaces: "Flächen",
        ink: "Text",
        lines: "Linien",
        accent: "Akzent",
        status: "Status",
      },
      radii: "Radien",
      type: "Schriftgrößen",
      sample: "Der Umsatz ist diese Woche um 12 % gestiegen",
    },
    look: {
      label: "Aussehen",
      typeface: "Schrift",
      accent: "Akzent",
      accents: {
        none: "Keiner",
        blue: "Blau",
        teal: "Petrol",
        violet: "Violett",
        orange: "Orange",
      },
      accentOnButtons: "Akzent auf Hauptschaltflächen",
    },
  },
};
