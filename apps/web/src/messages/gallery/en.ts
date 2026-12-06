/**
 * The component gallery (/gallery, ADR 0033): an internal page that shows
 * every component of @netrics/ui in the current language and theme, and
 * the look switcher that previews typeface and accent candidates. Token
 * and component names are code, not text: they are not in the catalog.
 */
export const galleryEn = {
  gallery: {
    title: "Component gallery",
    intro:
      "The building blocks every admin page is made of, in the current language and theme. Nothing links here.",
    tokens: {
      heading: "Tokens",
      colours: "Colours",
      groups: {
        surfaces: "Surfaces",
        ink: "Text",
        lines: "Lines",
        accent: "Accent",
        status: "Status",
      },
      radii: "Radii",
      type: "Type scale",
      sample: "Revenue grew 12% this week",
    },
    look: {
      label: "Look",
      typeface: "Typeface",
      accent: "Accent",
      accents: {
        none: "None",
        blue: "Blue",
        teal: "Teal",
        violet: "Violet",
        orange: "Orange",
      },
      accentOnButtons: "Accent on primary buttons",
    },
  },
} as const;
