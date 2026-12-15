import type { Catalog } from "@netrics/domain";

import type { goalsEn } from "./en";

/** The Goals page in German; glossary in ../de.ts (goal → Ziel). */
export const goalsDe: Catalog<typeof goalsEn> = {
  goals: {
    metaTitle: "Ziele · netrics",
    title: "Ziele",
    noMetrics:
      "Noch keine deiner Quellen hat eine Metrik, der ein Ziel folgen kann. Verbinde zuerst eine Quelle.",
    list: {
      description:
        "{count, plural, =0 {Noch keine Ziele} one {# Ziel} other {# Ziele}}",
      descriptionReached:
        "{count, plural, one {# Ziel} other {# Ziele}}, {reached} erreicht",
      newGoal: "Neues Ziel",
      cannotCreate: "Deine Rolle kann in diesem Workspace keine Ziele anlegen.",
      cannotDelete: "Nur Inhaber und Admins können Ziele löschen.",
      tilesLabel: "Ziele zeigen",
      tiles: {
        all: "Alle",
        reached: "Erreicht",
        running: "Laufend",
        nodata: "Keine Daten",
      },
      tileDescriptions: {
        all: "Ziele in diesem Zeitraum",
        reached: "Zielwert erreicht oder übertroffen",
        running: "Auf dem Weg zum Zielwert",
        nodata: "Noch kein Wert in diesem Zeitraum",
      },
      toolbarLabel: "Ziele filtern",
      searchLabel: "Ziele durchsuchen",
      searchPlaceholder: "Name des Ziels",
      clearSearch: "Suche leeren",
      count: "{count, plural, one {# Ziel} other {# Ziele}}",
      countOf: "{shown} von {total}",
      loading: "Ziele werden geladen",
      tableLabel: "Ziele",
      columns: {
        goal: "Ziel",
        period: "Zeitraum",
        progress: "Fortschritt",
        value: "Wert",
        status: "Status",
        usedOn: "Verwendet auf",
      },
      sortBy: {
        label: "Sortieren nach",
        ascending: "aufsteigend",
        descending: "absteigend",
      },
      progressLabel: "Fortschritt von {name}",
      targetOnly: "Zielwert {target}",
      filterInLine: "{name}: {value}",
      emptyReadOnly:
        "Ein Ziel ist ein Zielwert für eine Metrik in einem Zeitraum, etwa 15.000 Downloads in diesem Monat. Bearbeiter, Admins und Inhaber können Ziele anlegen.",
      valueOfTarget: "{value} von {target}",
      approximate: "Ungefähr: zu EZB-Referenzkursen umgerechnet",
      status: {
        reached: "Erreicht",
        reachedOn: "Erreicht am {date}",
        toGo: "noch {amount}",
        noData: "Keine Daten",
        unavailable: "Nicht lesbar",
      },
      usedOn: "{count, plural, =0 {–} one {# Dashboard} other {# Dashboards}}",
      menuLabel: "Aktionen für {name}",
      edit: "Bearbeiten",
      delete: "Löschen",
      emptyTitle: "Noch keine Ziele",
      emptyDescription:
        "Ein Ziel ist ein Zielwert für eine Metrik in einem Zeitraum, etwa 15.000 Downloads in diesem Monat. Anzeigen auf deinen Dashboards zeigen, wie weit es ist.",
      filteredTitle: "Kein Ziel passt",
      filteredDescription: "Kein Ziel passt zu diesem Filter und dieser Suche.",
      clearFilters: "Filter zurücksetzen",
      deleteTitle: "{name} löschen?",
      deleteUsedOn:
        "Anzeigen auf {names} zeigen es. Sie zeigen danach „Ziel gelöscht“.",
      deleteNotUsed: "Kein Dashboard verwendet es.",
      deleteConfirm: "Ziel löschen",
      deleted: "{name} gelöscht",
      created: "{name} angelegt",
      saved: "{name} gespeichert",
      goalGone: "Dieses Ziel gibt es nicht mehr.",
    },
    flyout: {
      sections: {
        counts: "Was es zählt",
        where: "Wo es zählt",
        target: "Zielwert je Zeitraum",
      },
      newTitle: "Neues Ziel",
      newDescription:
        "Ein Zielwert für eine Metrik, der jeden Zeitraum neu beginnt.",
      editDescription: "{metric} · {source}",
      name: "Name",
      namePlaceholder: "Downloads im Monat",
      source: "Quelle",
      searchSources: "Quellen durchsuchen",
      noSource: "Keine Quelle passt",
      metric: "Metrik",
      searchMetrics: "Metriken durchsuchen",
      noMetric: "Keine Metrik passt",
      unavailable: "Nicht mehr verfügbar",
      aggregation: "Aggregation",
      currency: "Währung",
      currencyPlaceholder: "Währung wählen",
      convertedTo: "In {currency} umgerechnet (≈)",
      currencyHelp:
        "Ein Zielwert steht in einer Währung: Wähle die, in der gezählt wird.",
      currencyHelpOnly: "Zählt nur Beträge in {currency}.",
      currencyHelpConverted:
        "Alle Beträge zu EZB-Referenzkursen in {currency} umgerechnet.",
      currencyLoading: "Die Währungen dieses Zeitraums werden geladen …",
      filtersHelp: "Zähle nur, was diese Werte hat.",
      addFilter: "Filter hinzufügen",
      tooManyFilters:
        "Ein Ziel hat höchstens 10 Filter, App oder Website und Währung eingerechnet.",
      everyDimension: "Jede Dimension dieser Metrik hat schon einen Filter.",
      filterDimension: "Filter {number}: Dimension",
      filterValue: "Filter {number}: Wert",
      valuePlaceholder: "Wert wählen",
      searchValues: "Wert suchen oder eingeben",
      noValue: "Kein Wert passt",
      valuesLoading: "Werte werden geladen …",
      valuesStatus:
        "{count, plural, =0 {Keine Werte in diesem Zeitraum} one {Der eine Wert in diesem Zeitraum} other {Die # größten Werte in diesem Zeitraum}}",
      useValue: "„{value}“ verwenden",
      removeFilter: "Filter {number} entfernen",
      period: "Zeitraum",
      target: "Zielwert",
      targetIn: "Zielwert in {unit}",
      targetHelp: "Was die Metrik bis zum Ende jedes Zeitraums erreichen soll.",
      targetHelpLast:
        "Was der neueste Wert der Metrik in jedem Zeitraum erreichen soll.",
      errors: {
        nameTooLong: "Nimm höchstens 60 Zeichen.",
        nameRequired: "Gib dem Ziel einen Namen.",
        currencyRequired:
          "Wähle eine Währung: Der Zielwert eines Betrags steht in einer Währung.",
        targetRequired: "Gib einen Zielwert ein.",
        targetRange: "Gib einen Zielwert über null ein.",
        targetFormat: "Gib den Zielwert als Zahl ein, etwa {example}.",
        targetAmbiguous:
          "„{text}“ kann {small} oder {large} heißen: Schreib {smallText} oder {large}.",
        targetAmbiguousLarge:
          "„{text}“ kann {small} oder {large} heißen, und {small} hat hier zu viele Nachkommastellen: Schreib {large}.",
        invalid:
          "So lässt sich das Ziel nicht speichern: Wähle Quelle, Metrik und Zeitraum noch einmal.",
        filtersInvalid: "Prüf die Filter: Ein Wert ist zu lang.",
        targetPrecision:
          "{count, plural, =0 {Gib einen ganzen Betrag ein.} one {Gib höchstens # Nachkommastelle ein.} other {Gib höchstens # Nachkommastellen ein.}}",
        targetTooLarge: "Gib einen kleineren Zielwert ein.",
        targetRangePercent: "Gib einen Zielwert über 0 und bis 100 % ein.",
        tooManyFilters:
          "Entferne Filter: Ein Ziel hat höchstens 10, App oder Website und Währung eingerechnet.",
      },
      conflictTitle: "Jemand anderes hat dieses Ziel geändert",
      conflictText:
        "Lade neu, um die andere Fassung zu sehen. Was du hier eingegeben hast, geht dann verloren.",
      reload: "Neu laden",
      create: "Ziel anlegen",
      save: "Ziel speichern",
      delete: "Ziel löschen",
      discardTitle: "Deine Änderungen verwerfen?",
      discardText: "Was du eingegeben hast, geht verloren.",
      discard: "Verwerfen",
      keepEditing: "Weiter bearbeiten",
    },
    form: {
      createTitle: "Neues Ziel",
      editTitle: "Ziel bearbeiten",
      name: "Name",
      namePlaceholder: "Downloads im Monat",
      target: "Zielwert",
      targetHelp: "Was die Metrik bis zum Ende jedes Zeitraums erreichen soll.",
      targetHelpLast:
        "Was der neueste Wert der Metrik in jedem Zeitraum erreichen soll.",
      create: "Ziel anlegen",
      save: "Ziel speichern",
      versionConflict:
        "Jemand anderes hat dieses Ziel inzwischen geändert. Lade die Seite neu, um die Änderungen zu sehen.",
    },
  },
};
