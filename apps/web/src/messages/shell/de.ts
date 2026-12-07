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
    switcher: {
      label: "{workspace}, {context}: Workspace oder Projekt wechseln",
      popover: "Workspaces und Projekte",
      workspaces: "Workspaces",
      newWorkspace: "Neuer Workspace",
      projects: "Projekte",
    },
    manageProjects: "Projekte verwalten",
    allProjects: "Alle Projekte",
    projectSwitchFailed:
      "Projekt konnte nicht gewechselt werden. Versuch es noch einmal.",
    projectArchived:
      "Dieses Projekt ist archiviert und kann nicht gewählt werden.",
    projectNotSwitched: "Wechsel zu {project} fehlgeschlagen",
    search: {
      label: "Suchen oder springen zu…",
      open: "Suchen",
    },
    notice: {
      dismiss: "Schließen: {title}",
      progress: "Läuft",
    },
    palette: {
      title: "Suche",
      placeholder: "Dashboards, Quellen, Bildschirme, Aktionen suchen…",
      coming:
        "Die Suche über Seiten, Aktionen und alles in deinem Workspace kommt bald. Bis dahin findest du alles im Menü links.",
      close: "Schließen",
    },
    account: {
      label: "Kontomenü für {name}",
      popover: "Konto",
      settings: "Kontoeinstellungen",
      status: "Statusseite",
      appearance: "Darstellung",
      themes: {
        system: "System",
        light: "Hell",
        dark: "Dunkel",
      },
      language: "Sprache",
      languageAuto: "Auto",
      signOut: "Abmelden",
      signingOut: "Wird abgemeldet…",
      signOutFailed: "Abmelden hat nicht geklappt. Versuch es noch einmal.",
    },
    bell: {
      label: "Zustand der Quellen",
      labelAttention: "Zustand der Quellen: {attention}",
      title: "Quellen, die Aufmerksamkeit brauchen",
      none: "Keine Quelle braucht Aufmerksamkeit.",
      setup: "Einrichtung nicht abgeschlossen",
      syncHealth: "Sync-Status öffnen",
    },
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
