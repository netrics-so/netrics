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
    states: {
      focused: "Fokussiert",
      disabled: "Deaktiviert",
      loading: "Lädt",
      narrow: "Langer Text in schmaler Box",
    },
    buttons: {
      heading: "Schaltflächen",
      variants: "Varianten",
      small: "Klein",
      states: "Zustände",
      link: "Als Link",
      primary: "Quelle hinzufügen",
      secondary: "Sekundär",
      ghost: "Dezent",
      danger: "Löschen",
      save: "Speichern",
      docs: "Anleitung öffnen",
      restricted: "Workspace-Einstellungen",
      long: "Weitere Search-Console-Property verbinden",
    },
    iconButtons: {
      heading: "Symbolschaltflächen",
      surface: "Fläche",
      ghost: "Dezent",
      edit: "Bearbeiten",
      refresh: "Jetzt synchronisieren",
      settings: "Einstellungen",
      more: "Weitere Aktionen",
      close: "Schließen",
      remove: "Entfernen",
    },
    tooltip: {
      heading: "Tooltip",
      hint: "Mit der Maus über die Schaltfläche fahren oder sie fokussieren.",
      trigger: "Suche",
      content: "Alles durchsuchen",
    },
    kbd: {
      heading: "Tasten",
      search: "Suche öffnen",
      menu: "Menü ein- oder ausblenden",
    },
    icons: {
      heading: "Symbole",
      sizes: "Größen",
      set: "Satz",
    },
    statusChips: {
      heading: "Status-Chips",
      ok: "In Ordnung",
      warning: "Verzögert",
      error: "Fehlgeschlagen",
      neutral: "Pausiert",
      long: "Warten, bis der Anbieter den ersten Import abgeschlossen hat",
    },
    banners: {
      heading: "Banner",
      warningTitle: "Apple Ads ist 2 Stunden im Rückstand",
      warningText:
        "Der Anbieter drosselt die Anfragen. Nächster Versuch in 12 Minuten.",
      errorTitle: "Synchronisierung fehlgeschlagen",
      errorText:
        "Die Orders-API hat den Schlüssel abgelehnt. Prüfe ihn und versuche es erneut.",
      retry: "Erneut versuchen",
      infoTitle: "Umsätze werden in Euro angezeigt",
      longTitle:
        "Die Google Search Console antwortet seit über sechs Stunden nicht",
      longAction: "Konto erneut verbinden",
    },
    skeleton: {
      heading: "Platzhalter",
    },
    spinner: {
      heading: "Ladeanzeige",
      label: "Quellen werden geladen",
    },
    emptyState: {
      heading: "Leerer Zustand",
      title: "Noch keine Quellen",
      description:
        "Verbinde deine erste Quelle, um Dashboards mit Daten zu füllen.",
      action: "Quelle hinzufügen",
      bareTitle: "Keine Benachrichtigungen",
      longTitle:
        "Für diese Quelle gibt es noch keinen Synchronisierungsverlauf",
    },
    avatars: {
      heading: "Avatare",
      person: "Mira Feld",
      other: "Tom Brandt",
      workspace: "Acme",
    },
    statTiles: {
      heading: "Kennzahlen",
      sources: "Quellen",
      sourcesValue: "24",
      sourcesNote: "in 9 Kategorien",
      revenue: "Umsatz",
      revenueValue: "12.480 €",
      revenueNote: "letzte 30 Tage",
      revenueTrend: "+12 %",
      failing: "Fehlerhaft",
      failingValue: "2",
      failingTrend: "Braucht Aufmerksamkeit",
      long: "Durchschnittlicher Bestellwert über alle Shops",
      longValue: "1.234.567.890,12 €",
    },
    tabs: {
      heading: "Tabs",
      label: "Quelle",
      overview: "Übersicht",
      history: "Synchronisierungsverlauf",
      settings: "Einstellungen",
      overviewText: "Stripe Produktion, stündlich synchronisiert.",
      historyText: "Die letzten 30 Synchronisierungen, neueste zuerst.",
      settingsText: "Name, Zeitplan und Zugangsdaten.",
      advanced: "Erweitert",
      advancedText: "Nur für Workspace-Inhaber.",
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
