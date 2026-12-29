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
      roleChanged: "Deine Rolle erlaubt das nicht mehr.",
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
  saveConflict: {
    title: "Jemand anders hat das inzwischen gespeichert",
    description:
      "Deine Änderungen sind noch nicht gespeichert. Verwirf sie und lade die andere Fassung, oder speichere deine trotzdem darüber.",
    loadTheirs: "Andere laden",
    saveMine: "Trotzdem speichern",
    loadTitle: "Deine Änderungen verwerfen und die andere Fassung laden?",
    loadText:
      "Was du hier geändert hast, wird verworfen. Das lässt sich nicht rückgängig machen.",
    loadConfirm: "Verwerfen und laden",
    loadCancel: "Meine Änderungen behalten",
    loaded: "Die andere Fassung ist geladen",
    publishedTitle: "Gespeichert, aber nicht veröffentlicht",
    publishedDescription:
      "Jemand anders hat das vor dem Veröffentlichen gespeichert. Verwirf deine Fassung und lade die andere, oder speichere deine trotzdem darüber und veröffentliche erneut.",
    goneTitle: "Jemand anders hat das inzwischen gelöscht",
    goneDescription:
      "Es lässt sich nicht mehr speichern. Deine Änderungen bleiben sichtbar, damit du sie kopieren kannst; geh danach zurück.",
    loadSavedTitle: "Die andere Fassung laden?",
    loadSavedText:
      "Die andere Speicherung hat deinen gespeicherten Entwurf ersetzt. Beim Laden siehst du hier die andere Fassung, und deine ist weg. Das lässt sich nicht rückgängig machen.",
    fixFirst: "Nicht gespeichert: Behebe zuerst, was markiert ist.",
  },
  errors: {
    generic: "Etwas ist schiefgelaufen. Versuch es noch einmal.",
  },
};
