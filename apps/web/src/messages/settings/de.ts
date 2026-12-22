import type { Catalog } from "@netrics/domain";

import type { settingsEn } from "./en";

/** Settings and administration in German; glossary in ../de.ts. */
export const settingsDe: Catalog<typeof settingsEn> = {
  workspaceSettings: {
    title: "{workspace} – Einstellungen",
    metaTitle: "Einstellungen · netrics",
    yourRole: "Deine Rolle: {role}",
    readOnly:
      "Nur Inhaber und Admins können die Einstellungen dieses Workspaces ändern.",
    team: {
      title: "Team",
      hint: "Mitglieder, ihre Rollen und Einladungen haben jetzt eine eigene Seite.",
      manage: "Team öffnen",
    },
    workspace: {
      title: "Workspace",
      nameLabel: "Name des Workspaces",
      rename: "Umbenennen",
      timeZone: "Zeitzone",
      timeZoneHint:
        "Dashboards zählen „heute“, Tageswerte und Ziele in dieser Zeitzone. Uhren auf Bildschirmen zeigen die Ortszeit des Geräts oder Browsers.",
    },
    currency: {
      title: "Währung",
      label: "Beträge",
      perCurrency: "Pro Währung (exakt)",
      convertedTo: "Umgerechnet in {currency} (≈)",
      off: "Beträge in mehreren Währungen werden pro Währung angezeigt. Diese Instanz ruft keine Wechselkurse ab, daher können sie nicht umgerechnet werden.",
      hint: "Umgerechnete Beträge sind Näherungswerte: jeder Tag zum {source} dieses Tages (an Wochenenden und Feiertagen der zuletzt veröffentlichte Kurs). Apples eigene Berichte verwenden andere Kurse. Währungen, die die EZB nicht veröffentlicht, bleiben unumgerechnet und werden getrennt angezeigt. Eine Kachel kann das überschreiben.",
    },
    projects: {
      title: "Projekte",
      hint: "Projekte fassen Verbindungen, Daten und Dashboards zusammen, zum Beispiel pro App oder Kunde. Wähle eins in der Seitenleiste, um nur seine Inhalte zu sehen.",
      manage: "Projekte verwalten",
    },
    themes: {
      title: "Designs",
      hint: "Farben und Textgröße von Dashboards auf TVs: fünf eingebaute Designs und deine eigenen.",
      manage: "Designs verwalten",
    },
    deletion: {
      title: "Workspace löschen",
      hint: "Löscht diesen Workspace für alle Mitglieder, mit seinen Verbindungen und deren Daten, Datasets, Dashboards, Bildern, Bildschirmen und Einladungen. Der Zugriff auf verbundene Konten wird entzogen, soweit ihn kein anderer Workspace nutzt. Das lässt sich nicht rückgängig machen.",
      button: "Workspace löschen…",
      deleting: "Wird gelöscht…",
      confirmTitle: "„{workspace}“ löschen?",
      confirmText:
        "Der Workspace wird mit allem, was darin ist, für alle Mitglieder gelöscht, und seine Bildschirme zeigen keine Dashboards mehr. Das lässt sich nicht rückgängig machen.",
      typeLabel:
        "Gib zur Bestätigung den Namen des Workspaces „{workspace}“ ein",
      confirm: "Workspace löschen",
      onlyWorkspace:
        "Das ist dein einziger Workspace, deshalb kannst du ihn nicht löschen. Lege zuerst einen weiteren Workspace an; danach kannst du diesen löschen.",
      createAnother: "Weiteren Workspace anlegen",
    },
    screenLanguage: {
      label: "Bildschirmsprache",
      automatic: "Vorgabe der Installation ({language})",
      hint: "Kiosks und Apple TVs dieses Workspaces zeigen Beschriftungen in dieser Sprache. Jedes Mitglied wählt seine eigene Sprache unter Konto.",
    },
  },
  members: {
    pendingInvitations: "Offene Einladungen",
    invitedAs: "eingeladen als {role}, läuft am {date} ab",
    invitedAsBy: "von {inviter} eingeladen als {role}, läuft am {date} ab",
    revoke: "Zurückziehen",
    revoking: "Wird zurückgezogen…",
    inviteEmail: "Per E-Mail einladen",
    role: "Rolle",
    invite: "Einladen",
    inviting: "Wird eingeladen…",
    noEmail:
      "Auf dieser Installation ist kein E-Mail-Versand eingerichtet. Schick diesen Link selbst an {email}. Er funktioniert einmal, nur für diese Adresse, und läuft in 7 Tagen ab.",
    inviteLink: "Einladungslink",
    sent: "Einladung an {email} gesendet.",
  },
  projectsPage: {
    title: "Projekte",
    metaTitle: "Projekte · netrics",
    description:
      "{active, plural, =0 {Keine aktiven Projekte} other {# aktiv}}{archived, plural, =0 {} other {, # archiviert}}",
    newProject: "Neues Projekt",
    createReason: "Deine Rolle kann keine Projekte anlegen.",
    tilesLabel: "Projekte nach Status",
    tiles: { active: "Aktiv", archived: "Archiviert" },
    tileDescriptions: {
      active: "In Listen und Auswahlen",
      archived: "In Listen und Auswahlen ausgeblendet",
    },
    tableLabel: "Projekte",
    columns: {
      project: "Projekt",
      contents: "Inhalt",
      created: "Angelegt",
      action: "Aktion",
    },
    contents:
      "{dashboards, plural, one {# Dashboard} other {# Dashboards}}, {sources, plural, one {# Quelle} other {# Quellen}}",
    contentsUnknown: "–",
    contentsUnknownLabel: "Nicht verfügbar",
    shownNow: "Jetzt gezeigt",
    menuLabel: "Aktionen für {name}",
    rename: "Umbenennen",
    showOnly: "Nur dieses Projekt zeigen",
    archive: "Archivieren",
    unarchive: "Aus dem Archiv holen",
    hint: "Ein Projekt fasst Dashboards und Quellen zusammen, für ein Produkt oder einen Kunden. Archivieren blendet seine Inhalte in Listen und Auswahlen aus; Bildschirme zeigen seine Dashboards weiter.",
    emptyTitle: "Noch keine Projekte",
    emptyDescription:
      "Projekte fassen Dashboards und Quellen zusammen, für ein Produkt oder einen Kunden.",
    noneActiveTitle: "Keine aktiven Projekte",
    noneActiveDescription:
      "Alle Projekte sind archiviert. Hol eins unter Archiviert zurück oder leg ein neues an.",
    loading: "Projekte werden geladen",
    questions: {
      archiveTitle: "{name} archivieren?",
      archiveText:
        "{dashboards, plural, one {# Dashboard} other {# Dashboards}} und {sources, plural, one {# Quelle} other {# Quellen}} dieses Projekts werden in Listen und Auswahlen ausgeblendet. Bildschirme zeigen seine Dashboards weiter. Du kannst es jederzeit aus dem Archiv holen.",
      archiveTextEmpty:
        "Es verschwindet aus dem Projektwechsler und den Auswahlen. Du kannst es jederzeit aus dem Archiv holen.",
      archiveTextUnknown:
        "Seine Dashboards und Quellen werden in Listen und Auswahlen ausgeblendet. Bildschirme zeigen seine Dashboards weiter. Du kannst es jederzeit aus dem Archiv holen.",
      archiveShownNow:
        "Du siehst gerade nur dieses Projekt: Danach siehst du Alle Projekte, auch wenn du es wieder aus dem Archiv holst.",
      archiveConfirm: "Projekt archivieren",
    },
    done: {
      created: "{name} angelegt.",
      renamed: "In {name} umbenannt.",
      archived: "{name} archiviert.",
      unarchived: "{name} ist wieder aktiv.",
      shown: "Nur noch {name} wird gezeigt.",
    },
    undo: "Rückgängig",
    failed: {
      gone: "{name} gibt es in diesem Workspace nicht mehr.",
      forbidden: "Deine Rolle kann hier keine Projekte mehr ändern.",
      switchArchived: "{name} ist archiviert. Hol es zuerst aus dem Archiv.",
      switch: "{name} konnte nicht gezeigt werden. Versuch es noch einmal.",
    },
    projectGone: "Dieses Projekt gibt es in diesem Workspace nicht mehr.",
    cannotRename: "Deine Rolle kann keine Projekte umbenennen.",
    flyout: {
      newTitle: "Neues Projekt",
      newDescription: "Ein Name für ein Produkt, einen Kunden oder ein Team.",
      renameTitle: "{name} umbenennen",
      renameDescription: "Seine Dashboards und Quellen bleiben darin.",
      name: "Name",
      create: "Projekt anlegen",
      rename: "Projekt umbenennen",
      nameEmpty: "Gib dem Projekt einen Namen.",
      nameTooLong: "Höchstens 100 Zeichen.",
      discardTitle: "Diesen Namen verwerfen?",
      discardText: "Was du eingegeben hast, ist nicht gespeichert.",
    },
  },
  themes: {
    title: "Designs",
    metaTitle: "Designs · netrics",
    copyName: "Kopie von {name}",
    copyNameNumbered: "Kopie von {name} {n}",
    builtinNames: {
      netrics_dark: "netrics Dunkel",
      light: "Hell",
      high_contrast: "Hoher Kontrast",
      midnight: "Mitternacht",
      paper: "Papier",
    },
    allThemes: "Alle Designs",
    list: {
      description:
        "Farben und Textgröße deiner Dashboards, auf Bildschirmen und im Browser.",
      custom: "Deine Designs",
      builtin: "Eingebaut",
      newTheme: "Neues Design",
      customize: "Anpassen",
      customizeNamed: "{name} anpassen",
      basedOn: "Basiert auf {name}",
      contrastAa: "AA",
      contrastBelowAa:
        "{count, plural, one {# Paar unter AA} other {# Paare unter AA}}",
      menuLabel: "Aktionen für {name}",
      edit: "Bearbeiten",
      view: "Ansehen",
      duplicate: "Duplizieren",
      delete: "Löschen",
      emptyTitle: "Noch keine eigenen Designs",
      emptyDescription: "Pass ein eingebautes Design an deine Marke an.",
      duplicated: "{name} ist angelegt.",
      deleteTitle: "„{name}“ löschen?",
      deleteText:
        "Das Design wird für alle in diesem Workspace gelöscht. Das lässt sich nicht rückgängig machen.",
      deleteConfirm: "Design löschen",
      deleted: "{name} ist gelöscht.",
      flyoutDescription:
        "Starte mit einem eingebauten Design und ändere dann Farben und Textgröße.",
      name: "Name",
      nameRequired: "Gib dem Design einen Namen.",
      startFrom: "Starten mit",
      create: "Design anlegen",
      discardTitle: "Neues Design verwerfen?",
      discardText: "Was du eingegeben hast, geht verloren.",
    },
    editor: {
      name: "Name des Designs",
      basedOn: "Basiert auf {name}",
      colourPicker: "Farbwähler für {label}",
      enterColour: "Gib eine Farbe wie #7aa2f7 ein.",
      pairTooLow: "{pair} hat {ratio}:1, weniger als 3:1.",
      pairBelowAa: "{pair} hat {ratio}:1, weniger als AA (4,5:1).",
      chipTooLow:
        "{count, plural, one {# Paar zu niedrig} other {# Paare zu niedrig}}",
      saveWarning:
        "{count, plural, one {# Paar liegt unter AA: aus der Entfernung schwer zu lesen.} other {# Paare liegen unter AA: aus der Entfernung schwer zu lesen.}}",
      pair: "{foreground} auf {background}",
      textSize: "Textgröße",
      textSizeHint:
        "Vergrößert alle Texte; sie werden nie kleiner als die Mindestgrößen für TVs.",
      scales: {
        normal: "Normal ({factor}×)",
        large: "Groß ({factor}×)",
        larger: "Größer ({factor}×)",
      },
      contrast: "Kontrast",
      contrastHint:
        "TVs werden aus der Entfernung gelesen. Unter 4,5:1 gibt es eine Warnung; unter 3:1 lässt sich das Design nicht speichern.",
      levels: {
        pass: "AA",
        warn: "Unter AA",
        fail: "Zu niedrig",
      },
      save: "Design speichern",
      resetTo: "Auf {name} zurücksetzen",
      saved: "{name} ist gespeichert.",
      readOnly: "Deine Rolle kann Designs ansehen, aber nicht ändern.",
      raiseContrast:
        "Erhöh den Kontrast der Paare mit „Zu niedrig“, um zu speichern.",
      invalidColours:
        "Vervollständige die als ungültig markierten Farben, um zu speichern.",
      nothingToSave: "Keine Änderungen zu speichern.",
      metaTitle: "{name} · Designs · netrics",
      more: "Weitere Aktionen",
      divider: "Größe von Formular und Vorschau ändern",
      panes: "Formular und Vorschau",
      edit: "Bearbeiten",
      preview: "Vorschau",
      groups: {
        canvas: "Hintergrund und Widgets",
        text: "Textfarben",
        signals: "Akzent und Zustände",
        charts: "Diagramme",
      },
      columns: {
        pair: "Paar",
        ratio: "Verhältnis",
        result: "Ergebnis",
      },
      ratio: "{ratio}:1",
      inUseTitle: "„{name}“ wird noch verwendet",
      inUseText:
        "{count, plural, one {{names} verwendet es.} other {{names} verwenden es.}} Ändere zuerst ihr Design im Studio.",
    },
    tokens: {
      background: {
        label: "Hintergrund",
        help: "Die Fläche hinter den Widgets",
      },
      surface: { label: "Fläche", help: "Hintergrund der Widgets" },
      border: { label: "Rahmen", help: "Rahmen der Widgets" },
      text: { label: "Text", help: "Werte und Überschriften" },
      label: { label: "Beschriftung", help: "Titel der Widgets" },
      muted: { label: "Gedämpft", help: "Nebenzeilen und Achsen" },
      accent: {
        label: "Akzent",
        help: "Hervorhebungen, der letzte Punkt, die Uhr",
      },
      up: { label: "Aufwärts", help: "Änderung in die gute Richtung" },
      down: { label: "Abwärts", help: "Änderung in die schlechte Richtung" },
      warning: { label: "Warnung", help: "Veraltete Daten und Fehler" },
      chartLine: {
        label: "Diagrammlinie",
        help: "Sparklines und Liniendiagramme",
      },
      chartFill: {
        label: "Diagrammfüllung",
        help: "Balken und die Fläche unter Linien",
      },
    },
  },
  statusPage: {
    title: "Status",
    subtitle: "Zustand von Web-App, API und Datenbank dieser Installation",
    webVersion: "Web-Version",
    apiVersion: "API-Version",
    apiLive: "API-Prozess (live)",
    apiReady: "API-Bereitschaft",
    database: "PostgreSQL",
    unknown: "unbekannt",
    live: "läuft",
    unreachable: "nicht erreichbar",
    ready: "bereit",
    notReady: "nicht bereit",
    up: "erreichbar",
    down: "nicht erreichbar",
    apiUnreachable: "API nicht erreichbar: {error}",
    renderedAt: "Geprüft um {time} – lade neu, um erneut zu prüfen.",
  },
  appMeta: {
    description: "netrics – Kennzahlen auf jedem Bildschirm",
  },
};
