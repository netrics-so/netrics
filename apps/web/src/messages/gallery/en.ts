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
    states: {
      focused: "Focused",
      disabled: "Disabled",
      loading: "Loading",
    },
    buttons: {
      heading: "Buttons",
      variants: "Variants",
      small: "Small",
      states: "States",
      link: "As a link",
      primary: "Add source",
      secondary: "Secondary",
      ghost: "Ghost",
      danger: "Delete",
      save: "Save",
      docs: "Open the guide",
    },
    iconButtons: {
      heading: "Icon buttons",
      surface: "Surface",
      ghost: "Ghost",
      edit: "Edit",
      refresh: "Sync now",
      settings: "Settings",
      more: "More actions",
      close: "Close",
      remove: "Remove",
    },
    tooltip: {
      heading: "Tooltip",
      hint: "Hover or focus the button.",
      trigger: "Search",
      content: "Search everything",
    },
    kbd: {
      heading: "Keys",
      search: "Open search",
      menu: "Show or hide the menu",
    },
    icons: {
      heading: "Icons",
      sizes: "Sizes",
      set: "Set",
    },
    statusChips: {
      heading: "Status chips",
      ok: "Healthy",
      warning: "Delayed",
      error: "Failed",
      neutral: "Paused",
    },
    banners: {
      heading: "Banners",
      warningTitle: "Apple Ads is 2 hours behind",
      warningText: "The provider is rate-limiting. Next attempt in 12 minutes.",
      errorTitle: "Sync failed",
      errorText: "The Orders API rejected the key. Check it and try again.",
      retry: "Retry",
      infoTitle: "Revenue is shown in euros",
    },
    skeleton: {
      heading: "Skeleton",
    },
    spinner: {
      heading: "Spinner",
      label: "Loading sources",
    },
    emptyState: {
      heading: "Empty state",
      title: "No sources yet",
      description: "Connect your first source to start filling dashboards.",
      action: "Add source",
      bareTitle: "No notifications",
    },
    avatars: {
      heading: "Avatars",
      person: "Mira Feld",
      other: "Tom Brandt",
      workspace: "Acme",
    },
    statTiles: {
      heading: "Stat tiles",
      sources: "Sources",
      sourcesValue: "24",
      sourcesNote: "across 9 categories",
      revenue: "Revenue",
      revenueValue: "€12,480",
      revenueNote: "last 30 days",
      revenueTrend: "+12%",
      failing: "Failing",
      failingValue: "2",
      failingTrend: "Needs attention",
    },
    tabs: {
      heading: "Tabs",
      label: "Source",
      overview: "Overview",
      history: "Sync history",
      settings: "Settings",
      overviewText: "Stripe production, synced every hour.",
      historyText: "The last 30 syncs, newest first.",
      settingsText: "Name, schedule and credentials.",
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
