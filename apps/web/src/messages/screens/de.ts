import type { Catalog } from "@netrics/domain";

import type { screensEn } from "./en";

/** The Screens page in German; glossary in ../de.ts. */
export const screensDe: Catalog<typeof screensEn> = {
  screens: {
    title: "Bildschirme",
    description: "{online} von {total} online",
    descriptionNone: "Noch keine Bildschirme gekoppelt",
    pairScreen: "Bildschirm koppeln",
    cannotManage:
      "Nur Inhaber und Admins koppeln, ändern und widerrufen Bildschirme.",
    tilesLabel: "Nach Zustand filtern",
    tiles: {
      all: "Alle",
      online: "Online",
      offline: "Offline",
      revoked: "Widerrufen",
    },
    tileDescriptions: {
      all: "Gekoppelte Bildschirme",
      online: "In den letzten 15 Minuten gesehen",
      offline: "Nicht gesehen oder gerade nicht offen",
      revoked: "Nicht mehr gekoppelt",
    },
    toolbarLabel: "Bildschirme filtern",
    searchLabel: "Bildschirme durchsuchen",
    searchPlaceholder: "Name oder Dashboard",
    clearSearch: "Suche leeren",
    count: "{count, plural, one {# Bildschirm} other {# Bildschirme}}",
    countOf: "{shown} von {total}",
    loading: "Bildschirme werden geladen",
    tableLabel: "Bildschirme",
    columns: {
      screen: "Bildschirm",
      status: "Status",
      dashboard: "Dashboard",
      lastSeen: "Zuletzt gesehen",
      app: "App",
      display: "Anzeige",
    },
    sortBy: {
      label: "Sortieren nach",
      ascending: "aufsteigend",
      descending: "absteigend",
    },
    status: {
      online: "Online",
      offline: "Offline",
      revoked: "Widerrufen",
      lastOpened: "Zuletzt geöffnet {time}",
      neverOpened: "Nie geöffnet",
    },
    noDashboard: "Kein Dashboard",
    screenSize: "{width} × {height}",
    menuLabel: "Aktionen für {name}",
    menu: {
      edit: "Bearbeiten",
      view: "Ansehen",
      openDashboard: "Dashboard öffnen",
      revoke: "Widerrufen",
    },
    revokeTitle: "„{name}“ widerrufen?",
    revokeText:
      "Er zeigt dann keine Dashboards mehr und muss neu gekoppelt werden.",
    revokeConfirm: "Bildschirm widerrufen",
    revoked: "{name} ist widerrufen.",
    notFound: "Diesen Bildschirm gibt es nicht mehr.",
    emptyTitle: "Noch keine Bildschirme",
    emptyDescription:
      "Ein Bildschirm ist ein TV, Tablet oder Browser, der ein Dashboard zeigt. Öffne netrics darauf und kopple dann den Code, den er zeigt.",
    emptyViewer:
      "Ein Bildschirm ist ein TV, Tablet oder Browser, der ein Dashboard zeigt. Inhaber und Admins koppeln sie; sobald einer gekoppelt ist, erscheint er hier.",
    filteredTitle: "Keine Bildschirme gefunden",
    filteredDescription:
      "Kein Bildschirm passt zu diesem Filter und dieser Suche.",
    clearFilters: "Filter zurücksetzen",
    flyout: {
      revokedNote:
        "Widerrufen {time}. Dieser Bildschirm zeigt keine Daten mehr.",
      readOnly:
        "Nur Inhaber und Admins ändern die Einstellungen eines Bildschirms.",
      health: "Zustand",
      settings: "Einstellungen",
      lastSeen: "Zuletzt gesehen",
      lastOpened: "Zuletzt geöffnet",
      never: "Nie",
      platform: "Gerät",
      notReported: "Nicht gemeldet",
      dashboard: "Dashboard",
      scope: "Fester Bereich",
      wholeDashboard: "Ganzes Dashboard",
      app: "App",
      appReported: "{version}, gemeldet {time}",
      noHeartbeat: "Noch kein Lebenszeichen",
      display: "Anzeige",
      paired: "Gekoppelt am",
      lastError: "Letzter Fehler",
      noError: "Keiner gemeldet",
      discardTitle: "Änderungen an diesem Bildschirm verwerfen?",
      discardText: "Was du geändert und nicht gespeichert hast, geht verloren.",
      discard: "Verwerfen",
      keepEditing: "Weiter bearbeiten",
    },
  },
};
