import type { Catalog } from "@netrics/domain";

import type { shellEn } from "./en";

/** The app shell in German; glossary in ../de.ts. */
export const shellDe: Catalog<typeof shellEn> = {
  shell: {
    brand: "netrics",
    areasNav: "Bereiche",
    menuNav: "Menü {area}",
    logoToggle: "{brand}, {action}",
    minimizeMenu: "Menü minimieren",
    expandMenu: "Menü erweitern",
    openMenu: "Menü öffnen",
    closeMenu: "Menü schließen",
    workspaceKind: "Workspace",
    signedInAs: "Angemeldet als {name}",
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
    attention:
      "{count, plural, one {# Quelle braucht Aufmerksamkeit} other {# Quellen brauchen Aufmerksamkeit}}",
  },
};
