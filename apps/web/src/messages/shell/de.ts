import type { Catalog } from "@netrics/domain";

import type { shellEn } from "./en";

/** The app shell in German; glossary in ../de.ts. */
export const shellDe: Catalog<typeof shellEn> = {
  shell: {
    home: "netrics-Startseite",
    sidebar: "Workspace",
    rail: "Bereiche des Workspaces",
    topBar: "Kopfleiste",
    openMenu: "Menü öffnen",
    closeMenu: "Menü schließen",
    workspace: {
      switcher: "Workspace wechseln (aktuell: {name})",
      list: "Deine Workspaces",
      current: "aktuell",
      new: "Neuer Workspace",
    },
    projectSwitcher: "Projekt",
    manageProjects: "Projekte verwalten",
    allProjects: "Alle Projekte",
    projectSwitchFailed:
      "Projekt konnte nicht gewechselt werden. Versuch es noch einmal.",
    projectArchived:
      "Dieses Projekt ist archiviert und kann nicht gewählt werden.",
    areas: {
      build: "Erstellen",
      data: "Daten",
      admin: "Verwaltung",
    },
    groups: {
      display: "Anzeige",
      sources: "Quellen",
      processing: "Verarbeitung",
      workspace: "Workspace",
    },
    sections: {
      dashboards: "Dashboards",
      sources: "Quellen",
      screens: "Bildschirme",
    },
    items: {
      overview: "Übersicht",
      dashboards: "Dashboards",
      templates: "Vorlagen",
      goals: "Ziele",
      themes: "Designs",
      screens: "Bildschirme",
      sources: "Verbunden",
      addSource: "Quelle hinzufügen",
      customApis: "Eigene APIs",
      data: "Daten & Kennzahlen",
      syncHealth: "Sync-Status",
      team: "Team",
      projects: "Projekte",
      settings: "Einstellungen",
    },
    /** @deprecated — deleted in Task 8 (the old shell's row labels). */
    legacyItems: {
      home: "Start",
      dashboards: "Alle Dashboards",
      goals: "Ziele",
      themes: "Designs",
      sources: "Verbunden",
      data: "Daten & Kennzahlen",
      addSource: "Quelle hinzufügen",
      screens: "Alle Bildschirme",
      team: "Team",
      settings: "Einstellungen",
    },
    railItems: {
      home: "Start",
      dashboards: "Dashboards",
      goals: "Ziele",
      themes: "Designs",
      sources: "Quellen",
      data: "Daten & Kennzahlen",
      addSource: "Quelle hinzufügen",
      screens: "Bildschirme",
      team: "Team",
      settings: "Einstellungen",
    },
    attentionDot: "braucht Aufmerksamkeit",
    health: {
      fresh: "Alle Quellen aktuell",
      none: "Noch keine Quellen",
      attention:
        "{count, plural, one {# Quelle braucht Aufmerksamkeit} other {# Quellen brauchen Aufmerksamkeit}}",
    },
    account: {
      menu: "Kontomenü für {name}",
      settings: "Kontoeinstellungen",
      status: "Status",
      signOut: "Abmelden",
      signingOut: "Wird abgemeldet…",
    },
  },
};
