import type { Catalog } from "@netrics/domain";

import type { commonEn } from "./en";

export const commonDe: Catalog<typeof commonEn> = {
  common: {
    save: "Speichern",
    saving: "Wird gespeichert…",
    cancel: "Abbrechen",
    leave: "Verlassen",
    stay: "Bleiben",
    leaveUnsaved:
      "Es gibt ungespeicherte Änderungen. Verlassen und sie verwerfen?",
    discard: "Verwerfen",
    keepEditing: "Weiter bearbeiten",
    nothingToSave: "Keine Änderungen zu speichern.",
    close: "Schließen",
    back: "Zurück",
    continue: "Weiter",
    edit: "Bearbeiten",
    delete: "Löschen",
    deleting: "Wird gelöscht…",
    remove: "Entfernen",
    removing: "Wird entfernt…",
    create: "Erstellen",
    creating: "Wird erstellt…",
    add: "Hinzufügen",
    copy: "Kopieren",
    copied: "Kopiert",
    done: "Fertig",
    loading: "Wird geladen…",
    retry: "Erneut versuchen",
    headerLine: "{subject}. Deine Rolle: {role}.",
    refused: {
      roleChanged:
        "Deine Rolle erlaubt das nicht mehr. Die Seite ist wieder aktuell.",
      workspaceGone:
        "Dieser Workspace ist für dich nicht mehr verfügbar. Wechsle in einen anderen Workspace.",
    },
    optional: "optional",
    none: "Keine",
    showSecret: "{label} anzeigen",
    roles: {
      owner: "Inhaber",
      admin: "Admin",
      editor: "Bearbeiter",
      viewer: "Betrachter",
    },
    roleSentences: {
      owner: "Alles, auch den Workspace löschen und andere Inhaber verwalten.",
      admin:
        "Alles außer den Workspace löschen: Mitglieder, Quellen, Bildschirme, Daten, Dashboards.",
      editor:
        "Baut Dashboards, verbindet Quellen, bearbeitet und veröffentlicht Daten. Sieht Bildschirme, ändert sie und das Team nicht.",
      viewer: "Sieht Dashboards, Quellen und Daten. Ändert nichts.",
    },
  },
  errors: {
    generic: "Etwas ist schiefgelaufen. Versuch es noch einmal.",
  },
};
