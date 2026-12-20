import type { Catalog } from "@netrics/domain";
import type { dataEn } from "./en";
export const dataDe: Catalog<typeof dataEn> = {
  data: {
    /** A shared filter's values in the Build area (useFilterValues). */
    filterValues: {
      forbidden: "Deine Rolle kann diese Werte nicht laden.",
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
    impact: {
      title: "{name} veröffentlichen?",
      loading: "Prüfe, was das verwendet …",
      failed:
        "Konnte nicht prüfen, was das verwendet. Du kannst trotzdem veröffentlichen.",
      none: "Noch nichts verwendet das.",
      scope: "Umfasst alle Projekte, nicht nur das, das du gerade ansiehst.",
      preparations:
        "{count, plural, one {# Aufbereitung} other {# Aufbereitungen}}",
      models: "{count, plural, one {# Modell} other {# Modelle}}",
      measures: "{count, plural, one {# Kennzahl} other {# Kennzahlen}}",
      dashboards: "{count, plural, one {# Dashboard} other {# Dashboards}}",
      screens:
        "{count, plural, one {# gekoppelter Bildschirm} other {# gekoppelte Bildschirme}}",
      hidden:
        "{count, plural, one {# weiteres, das du nicht öffnen kannst} other {# weitere, die du nicht öffnen kannst}}",
      pinned:
        "Nutzt Version {version}, bis das Modell erneut veröffentlicht wird.",
      pinnedSection:
        "Was es über ein Modell mit fester Version liest, ändert sich erst, wenn das Modell erneut veröffentlicht wird, und Widgets mit fester Version behalten sie; nur Widgets, die der zuletzt veröffentlichten Version folgen, ändern sich sofort.",
      viaFilter: "Über einen gemeinsamen Filter",
      untitledWidget: "Widget ohne Titel",
      changed: "Geändert",
      failedRequired:
        "Was das verwendet, konnte nicht geprüft werden, daher kann es hier noch nicht veröffentlicht werden. Versuche es erneut.",
      retry: "Erneut versuchen",
      confirm: "Veröffentlichen",
      cancel: "Abbrechen",
    },
    delete: {
      action: "Löschen",
      actionNamed: "{name} löschen",
      preparationTitle: "Die Aufbereitung „{name}“ löschen?",
      modelTitle: "Das Modell „{name}“ löschen?",
      text: "Damit werden alle veröffentlichten Versionen und der Entwurf gelöscht. Das lässt sich nicht rückgängig machen.",
      confirm: "Löschen",
      cancel: "Abbrechen",
      deleting: "Wird gelöscht …",
      deleted: "„{name}“ wurde gelöscht.",
      alreadyDeleted: "„{name}“ war bereits gelöscht.",
      busy: "Gerade werden Daten gespeichert. Versuche das Löschen gleich noch einmal.",
      forbidden:
        "Nur Inhaber und Admins des Workspaces können Aufbereitungen und Modelle löschen.",
      inUse:
        "„{name}“ wird noch verwendet und lässt sich deshalb nicht löschen. Entferne es zuerst hier:",
      preparation: "Aufbereitung „{name}“",
      model: "Modell „{name}“",
      dashboard: "Dashboard „{name}“",
      storeTemplate: "Vorlage „{name}“",
      storeTemplateUnnamed: "Eine Vorlage",
      hidden:
        "{count, plural, one {# weiteres, das du nicht öffnen kannst} other {# weitere, die du nicht öffnen kannst}}",
    },
    dashboard: {
      sourceReconnect: "Verbinde {name} erneut, um Importe fortzusetzen.",
      sourceAccess:
        "Aktualisiere den Zugriff für {name}, um Importe fortzusetzen.",
      sourcePaused:
        "Die App-Erfassung für {name} ist pausiert. Aufbewahrte Daten bleiben verfügbar.",
      sourcePending: "Der erste vollständige Import von {name} steht noch aus.",
      sourceOutage:
        "Die Importe von {name} sind unterbrochen. Prüfe die Verbindung.",

      perDateMeasure:
        "{name} hat einen Wert pro Datum. Zeige die Kennzahl als Tabelle oder Diagramm nach {dimensions}.",
      requiresScope:
        "Getrennt anzeigen oder auf genau einen Wert filtern: {dimensions}.",
      pendingResult:
        "Einige Quellenberichte stehen noch aus. Bekannte Werte werden als unvollständig angezeigt; fehlende Werte werden nicht als 0 angezeigt.",
      partialResult:
        "Einige Quelldaten fehlen. Prüfe das Modell, bevor du dieses Ergebnis verwendest.",
      done: "Fertig",
      applyBeforeSave:
        "Übernimm oder verwirf den offenen Widget-Filter, bevor du das Dashboard speicherst.",
      discardFilter: "Filteränderungen verwerfen",
      filterTableProblem:
        "{name}: Ordne den Filter {filter} einem Feld dieser Tabelle zu oder begründe, warum er hier nicht gilt.",
      /** A measure widget bound directly to a table (#947, ADR 0032). */
      table: {
        legend: "Tabellenwerte",
        source: "Datenquelle",
        models: "Veröffentlichte Modelle",
        datasets: "Connector-Daten",
        manual: "Manuelle Tabellen",
        prepared: "Aufbereitungen",
        missing: "Tabelle nicht verfügbar",
        tablesFailed:
          "Tabellen konnten nicht geladen werden. Veröffentlichte Modelle stehen weiter zur Wahl.",
        tooManyRows: "{name} (zu viele Zeilen)",
        tooManyRowsHelp:
          "Tabellen mit mehr Zeilen, als eine Abfrage lesen darf, lassen sich nicht direkt anzeigen. Bereite zuerst eine kleinere Tabelle auf.",
        connection: "Verbindung: {name}.",
        kindManual: "Manuelle Tabelle.",
        kindPrepared: "Ausgabe einer Aufbereitung.",
        readsDirectly:
          "Liest die Tabelle direkt: Connector-Daten wie zuletzt importiert, manuelle Tabellen wie zuletzt gespeichert, Aufbereitungen wie veröffentlicht.",
        editData: "Tabellen und Aufbereitungen bearbeiten",
        version: "Version",
        followLatest:
          "Neueste veröffentlichte Version (jetzt Version {version})",
        pinned: "Version {version}",
        pinnedAt: "Version {version}, veröffentlicht am {date}",
        versionHelp:
          "Eine festgelegte Version zeigt weiter dieselben Zeilen, wenn die Aufbereitung erneut veröffentlicht wird.",
        versionsFailed:
          "Veröffentlichte Versionen konnten nicht geladen werden. Ohne festgelegte Version folgt das Widget der neuesten.",
        values: "Werte",
        valueNumber: "Wert {number}",
        field: "Feld",
        rows: "Zeilen",
        numberFields: "Zahlen",
        otherFields: "Andere Felder",
        fieldWithFormat: "{name} ({format})",
        aggregation: "Berechnung",
        ops: {
          sum: "Summe",
          avg: "Durchschnitt",
          min: "Minimum",
          max: "Maximum",
          count: "Anzahl",
          distinct_count: "Anzahl verschiedener Werte",
        },
        addValue: "Wert hinzufügen",
        removeValue: "Wert {number} entfernen",
        valuesHelp:
          "Jeder Wert heißt wie sein Feld, eine Zeilenanzahl wie ihre Tabelle. Eine Tabelle zeigt bis zu 10 Werte, ein einzelner Wert oder ein Diagramm den ersten.",
        period: "Eigener Zeitraum",
        periodFilters: "Wie die Filter des Dashboards",
        dateField: "Datum für den Zeitraum",
        dateFieldDefault: "Berichtsdatum: {name}",
        dateFieldNone: "Kein Datumsfeld",
        periodHelp:
          "Ein Zeitraum liest ein Datumsfeld der Tabelle. Nur Datumsfelder stehen zur Wahl.",
        periodNeedsDate:
          "Wähle ein Datumsfeld: Diese Tabelle hat kein Berichtsdatum, das der Zeitraum lesen kann.",
        mappings: "Gemeinsame Filter auf dieser Tabelle",
        mappingsHelp:
          "Wähle das Feld, das jeder Filter eingrenzt. Ein Filter ohne Feld muss für dieses Widget mit Begründung ausgeschaltet werden.",
        missingField: "{name} (nicht in der Tabelle)",
        olderVersions: "Ältere Versionen laden",
        followLatestUnavailable:
          "Neueste veröffentlichte Version (die neueste Version hat diese Tabelle nicht mehr)",
        pinnedInvalid: "Version {version} (hat diese Tabelle nicht)",
        pinLoading: "Die Felder von Version {version} werden geladen…",
        pinFailed:
          "Die Felder von Version {version} konnten nicht geladen werden. Versuch es erneut oder wähle eine andere Version.",
        mapTables: "Felder in jeder Tabelle",
      },
      /** Das Zeilen-Widget (#948, ADR 0032 §7). */
      rows: {
        legend: "Zeilen",
        defaultTitle: "Zeilen",
        sourceHelpTable:
          "Zeigt die Zeilen der Tabelle. Wo die Tabelle keine Schlüssel hat oder zu viele zum Gruppieren, erscheinen gleiche Zeilen einmal.",
        sourceHelpPrepared:
          "Zeigt unterschiedliche Kombinationen der gewählten Spalten: Die Ausgabe einer Aufbereitung hat keine Schlüssel.",
        sourceHelpModel:
          "Zeigt unterschiedliche Kombinationen der gewählten Spalten, nicht einzelne Zeilen.",
        columns: "Spalten",
        columnsHelp:
          "Bis zu 8 Spalten, in dieser Reihenfolge. Ein Bildschirm kürzt langen Text mit „…“.",
        columnNumber: "Spalte {number}",
        field: "Feld",
        personalOption: "{name} (personenbezogen)",
        missingField: "{name} (nicht in der Quelle)",
        label: "Überschrift",
        labelPlaceholder: "Wie das Feld: {name}",
        moveUp: "Spalte {number} nach oben",
        moveDown: "Spalte {number} nach unten",
        remove: "Spalte {number} entfernen",
        add: "Spalte hinzufügen",
        sort: "Sortieren nach",
        direction: "Reihenfolge",
        ascending: "Aufsteigend",
        descending: "Absteigend",
        sortHelp: "Zeilen ohne Wert kommen zuletzt.",
        limit: "Zeilen",
        limitHelp:
          "Höchstens {max}. Ein Bildschirm zeigt die Zeilen, die passen, und sagt, wie viele.",
        filter: "Zeilenfilter",
        addFilter: "Zeilenfilter hinzufügen",
        removeFilter: "Zeilenfilter entfernen",
        applyFilter: "Filter anwenden",
        discardFilter: "Filteränderungen verwerfen",
        personal: "Personenbezogene Felder",
        personalShown:
          "Nach deiner Bestätigung auf TVs und Kiosken sichtbar: {names}.",
        personalPending:
          "Erst nach deiner Bestätigung auf TVs und Kiosken sichtbar: {names}.",
        noColumnsOption: "{name} (keine Spalten zum Zeigen)",
        noColumnsHelp:
          "Quellen ohne ein Feld, das eine Spalte zeigen kann (nur JSON-Felder oder ein Modell ohne Dimensionen), können nicht gewählt werden.",
        personalUnknown:
          "Spalten eines Modells können als personenbezogen eingestufte Felder lesen. Bestätige, um sie auf Bildschirmen zu zeigen.",
        personalAllow: "Personenbezogene Felder erlauben …",
        personalTitle: "Personenbezogene Felder auf Bildschirmen zeigen?",
        personalText:
          "{list} {count, plural, one {ist als personenbezogen eingestuft} other {sind als personenbezogen eingestuft}}. Jeder TV und Kiosk, der dieses Dashboard zeigt, zeigt {count, plural, one {es} other {sie}} allen im Raum. Bestätige nur, wenn das für die Betroffenen in Ordnung ist.",
        personalTextUnknown:
          "Die Spalten dieses Modells können als personenbezogen eingestufte Felder lesen. Jeder TV und Kiosk, der dieses Dashboard zeigt, zeigt sie allen im Raum. Bestätige nur, wenn das für die Betroffenen in Ordnung ist.",
        personalSaveAgain:
          "Bestätigt. Speichere erneut, um sie auf Bildschirmen zu zeigen.",
        personalConfirm: "Auf Bildschirmen zeigen",
        personalCancel: "Abbrechen",
        distinct: "Unterschiedliche Kombinationen",
        empty: "Keine passenden Zeilen.",
        shownRows: "{shown} von {total} Zeilen",
        shownCombinations: "{shown} von {total} Kombinationen",
      },
      filterProblem:
        "{name}: Ordne den Filter {filter} diesem Modell zu oder begründe, warum er hier nicht gilt.",
      slideScopeConflict:
        "{name}: Es zeigt eine andere App als die, um die es auf dieser Folie geht. Zeig im Widget alle Apps oder schalte den Filter dafür aus.",
      receivedAt: "Älteste Quellenaktualisierung: {at}",
      browseValues: "Werte durchsuchen",
      searchValues: "Verfügbare Werte suchen",
      loadingValues: "Werte werden geladen…",
      choicesFailed: "Verfügbare Werte konnten nicht geladen werden.",
      noValues: "Keine passenden Werte.",
      previousValues: "Vorherige Werte",
      nextValues: "Weitere Werte",

      shownRows: "{shown} von {total} Gruppen werden angezeigt.",
      binding: "Veröffentlichte Kennzahl",
      numberFormats: "Zahlenformat",
      numberFormatsHelp:
        "Wie dieses Widget seine Werte zeigt. Ohne eigenes Format wird ein Wert so gezeigt, wie seine Kennzahl oder Spalte formatiert ist.",
      inheritedFormat: "Wie Kennzahl oder Spalte ({format})",
      defaultFormat: "Wie Kennzahl oder Spalte",
      model: "Modell",
      missingModel: "Modell nicht verfügbar",
      publishedOnly:
        "Verwendet die veröffentlichte Definition. Entwürfe wirken sich erst nach der Veröffentlichung aus.",
      editModels: "Modelle bearbeiten",
      view: "Darstellung",
      measures: "Kennzahlen",
      groupBy: "Gruppieren nach",
      splitBy: "Aufteilen nach",
      splitByHelp:
        "Zeigt eine Zeile pro Gruppe, darüber die Summe, wenn sich die Kennzahl addieren lässt. Ohne Auswahl bleibt es ein einzelner Wert.",
      grain: {
        label: "{name}: eine Gruppe pro",
        none: "Zeitpunkt",
        day: "Tag",
        week: "Woche",
        month: "Monat",
        fixed:
          "Die gewählten Kennzahlen werden für jeden Wert von {name} berechnet; größere Zeiträume sind deshalb nicht möglich.",
      },
      limit: "Maximale Zeilen",
      widgetFilter: "Zusätzlicher Widget-Filter",
      formulaPlaceholder: '[Land] = "DE"',
      applyFilter: "Filter anwenden",
      applicability: "Anwendbarkeit gemeinsamer Filter",
      applicabilityHint:
        "Deaktiviere Filter nur für unabhängige Ergebnisse und begründe es. Feste Bereiche gelten immer.",
      independentTotal:
        "Unabhängiger Gesamtwert; dieser Filter gilt hier nicht.",
      exclusionReason: "Warum {name} hier nicht gilt",
      sharedFilters: "Gemeinsame Filter",
      sharedFiltersHint:
        "Ordne jedem Filter eine passende Dimension je Modell zu. Widgets teilen diese Auswahl.",
      filterNumber: "Filter {number}",
      name: "Name",
      type: "Werttyp",
      control: "Bedienelement",
      values: "Werte auswählen",
      range: "Bereich",
      mapModels: "Dimensionen je Modell",
      notMapped: "Nicht zugeordnet",
      defaultValue: "Standardauswahl",
      fixedScope: "Fester Bereich",
      fixedScopeHint:
        "Gilt immer zusätzlich zur Auswahl der Betrachter, auch auf verbundenen Bildschirmen.",
      removeFilter: "Filter entfernen",
      addFilter: "Gemeinsamen Filter hinzufügen",
      from: "Von",
      to: "Bis (einschließlich)",
      invalidValue: "Gib einen gültigen Wert für diesen Filter ein.",
      removeValue: "{value} entfernen",
      unmatched: "Nicht zugeordnet / fehlend",
      yes: "Wahr",
      no: "Falsch",
      chooseValue: "Wert auswählen",
      enterValue: "Wert eingeben",
      addValue: "Hinzufügen",
      allValues: "Alle Werte",
      fixedScopeActive: "Zusätzlich gilt ein fester Bereich.",
      resetFilters: "Filter zurücksetzen",
      interaction: "Klick auf einen Wert setzt",
      interactionNone: "Nichts (nicht interaktiv)",
      interactionHelp:
        "Im Browser können Betrachter auf einen Balken, Punkt oder Zeilenwert klicken, um diesen gemeinsamen Filter zu setzen. Aufgeführt sind nur Filter, denen dieses Widget über eine seiner Gruppierungen folgt. Gekoppelte Bildschirme bleiben nicht interaktiv.",
      interactionUnavailable:
        "Kein gemeinsamer Filter ist einer Gruppierung dieses Widgets zugeordnet. Gruppiere nach einer gefilterten Dimension oder lege zuerst einen gemeinsamen Filter an.",
      interactionProblem:
        "{name}: Ein Klick kann den Filter {filter} nicht setzen. Gruppiere Diagramm oder Tabelle nach der Dimension, der der Filter zugeordnet ist, nimm den Filter nicht mehr aus oder schalte die Interaktion aus.",
      interactionHint: "Wähle einen Wert, um nach {filter} zu filtern.",
      interactionChoice: "Nach {filter} filtern: {value}",
      catalogFailed: "Veröffentlichte Modelle konnten nicht geladen werden.",
      retry: "Erneut versuchen",
      staleModel:
        "Letzte gültige Daten werden angezeigt. Prüfe das Modell und seine Quellen.",
      resultWarnings:
        "{count, plural, one {# Datenhinweis. Prüfe die Modellvorschau.} other {# Datenhinweise. Prüfe die Modellvorschau.}}",
      historyIncomplete:
        "Verlauf unvollständig: Eine Quelle lädt noch frühere Tage, sie können daher fehlen.",
      notSynced:
        "Nicht synchronisiert: Eine Datentabelle dieses Widgets ist in ihrer Verbindung ausgeschaltet. Es zeigt die zuvor gespeicherten Daten.",
      viewer: {
        noData: "Noch keine Daten",
        stale: "Letzte gültige Daten",
        partial: "Einige Quelldaten fehlen.",
        historyIncomplete: "Verlauf unvollständig. Frühere Tage können fehlen.",
        notSynced: "Nicht synchronisiert. Zeigt frühere Daten.",
        warnings:
          "{count, plural, one {# Datenhinweis} other {# Datenhinweise}}",
        sourceOutage: "Die Importe von {name} sind unterbrochen.",
        sourcePaused: "Die Importe von {name} sind pausiert.",
        pending: "Daten noch nicht verfügbar",
        unavailable: "Daten nicht verfügbar",
      },
      views: {
        value: "Wert",
        table: "Tabelle",
        bar: "Balkendiagramm",
        line: "Liniendiagramm",
      },
      types: {
        string: "Text",
        boolean: "Wahr / falsch",
        date: "Berichtsdatum",
        timestamp: "UTC-Zeitstempel",
        integer: "Ganze Zahl",
        decimal: "Exakte Dezimalzahl",
        number: "Zahl",
      },
    },
    loadingInputVersions: "Eingabeversionen des Entwurfs werden geladen…",
    versionHistory: "Veröffentlichte Versionen",
    historyHint:
      "Stelle veröffentlichte Schritte oder Modelldefinitionen als neuen gespeicherten Entwurf wieder her. Der gespeicherte Entwurf wird ersetzt. Der aktuelle Name, Quelldaten und Live-Dashboards bleiben erhalten. Prüfe die Vorschau und veröffentliche den Entwurf, wenn er bereit ist.",
    historyUnsaved:
      "Speichere deine Änderungen, bevor du eine Version wiederherstellst oder Eingabeversionen änderst.",
    historyLoading: "Veröffentlichte Versionen werden geladen…",
    historyEmpty:
      "Veröffentliche diesen Entwurf, um den Versionsverlauf zu beginnen.",
    historyVersion: "Version {version}",
    historyActive: "Aktuell veröffentlicht",
    historyNewest: "Neueste Versionen",
    historyOlder: "Ältere Versionen",
    restoreDraft: "Als Entwurf wiederherstellen",
    restoredNotice:
      "Die veröffentlichte Definition wurde als Entwurf wiederhergestellt. Prüfe die Vorschau vor dem Veröffentlichen. Live-Dashboards nutzen weiterhin die aktuelle Veröffentlichung.",
    restoredInputs:
      "Basiert auf der veröffentlichten Version {version}. Die damaligen Vorbereitungsversionen bleiben festgelegt; Korrekturen der Quelldaten gelten weiterhin.",
    adoptLatestInputs: "Neueste veröffentlichte Eingaben verwenden",
    latestInputsNotice:
      "Der Entwurf verwendet jetzt die neuesten veröffentlichten Eingaben. Prüfe die Vorschau vor dem Veröffentlichen.",
    title: "Daten & Kennzahlen",
    subtitle:
      "Bereite deine Daten vor und definiere wiederverwendbare Kennzahlen.",
    list: {
      new: "Neu",
      newItems: {
        model: "Modell",
        preparation: "Aufbereitung",
        reference: "Referenztabelle",
      },
      tabsLabel: "Listen von Daten & Kennzahlen",
      tabs: {
        datasets: "Tabellen",
        preparations: "Aufbereitungen",
        models: "Modelle",
      },
      toolbarLabels: {
        datasets: "Tabelle suchen",
        preparations: "Aufbereitung suchen",
        models: "Modell suchen",
      },
      searchPlaceholder: "Name",
      clearSearch: "Suche leeren",
      counts: {
        datasets: "{count, plural, one {# Tabelle} other {# Tabellen}}",
        preparations:
          "{count, plural, one {# Aufbereitung} other {# Aufbereitungen}}",
        models: "{count, plural, one {# Modell} other {# Modelle}}",
      },
      countOf: "{shown} von {total}",
      columns: {
        name: "Name",
        source: "Quelle",
        rows: "Zeilen",
        updated: "Geändert",
        status: "Status",
        tables: "Tabellen",
        measures: "Kennzahlen",
      },
      inputs: "{count, plural, one {# Eingabe} other {# Eingaben}}",
      phoneRows: "{count, plural, one {# Zeile} other {# Zeilen}}",
      phoneMeasures: "{count, plural, one {# Kennzahl} other {# Kennzahlen}}",
      menuLabel: "Aktionen für {name}",
      sortBy: {
        label: "Sortieren nach",
        ascending: "aufsteigend",
        descending: "absteigend",
      },
      menu: {
        preview: "Vorschau",
        prepare: "Aufbereiten",
        editReference: "Referenztabelle bearbeiten",
        open: "Öffnen",
        history: "Versionen",
        delete: "Löschen",
        update: "Vorlagen-Update",
      },
      deleting: "{name} wird gelöscht…",
      empty: {
        datasetsAction: "Quelle verbinden",
        referenceAction: "Referenzdaten eingeben",
        preparationsAction: "Neue Aufbereitung",
        modelsAction: "Neues Modell",
      },
      filteredTitle: "Nichts gefunden",
      filteredDescription: "Kein Name enthält deine Suche.",
      clearSearchAction: "Suche leeren",
      pagesLabel: "Seiten",
      range: "{from}–{to} von {total}",
      previous: "Zurück",
      next: "Weiter",
      page: "Seite {page}",
      loading: "Listen werden geladen",
      referenceLoading: "Referenztabelle wird geladen",
      referenceFailed: "Die Referenztabelle konnte nicht geladen werden.",
      preview: {
        prepare: "Neue Aufbereitung aus dieser Tabelle",
        editReference: "Referenztabelle bearbeiten",
        back: "Zurück zu den Tabellen",
        failed: "Die Vorschau konnte nicht geladen werden.",
        size: "{count, plural, one {# Zeile} other {# Zeilen}} · {fields, plural, one {# Spalte} other {# Spalten}}",
      },
      dismiss: "Schließen",
      recordFailed: "Dieses Element konnte nicht geladen werden.",
      backToList: "Zurück zur Liste",
    },
    referenceEditHint:
      "Beim Speichern wird die Tabelle erst ersetzt, wenn alle Seiten angenommen wurden. Abhängige Kennzahlen und Dashboards lesen danach die neuen Daten.",
    referenceCellHint:
      'Eine leere Zelle mit erlaubten Leerwerten bedeutet „fehlend“. Gib "" für leeren Text ein. Text, der mit einem Anführungszeichen beginnt, kann die JSON-Zeichenfolgenschreibweise verwenden, um die Zeichen zu erhalten.',
    referenceLoadProgress: "Tabelle wird geladen: {loaded} von {total} Zeilen.",
    referenceSaved: "Referenztabelle gespeichert",
    referenceSaveProgress:
      "Tabelle wird gespeichert: {saved} von {total} Zeilen.",
    back: "Zurück zu den Daten",
    source: "Quelle",
    name: "Name",
    field: "Spalte",
    type: "Typ",
    rows: "Zeilen",
    columns: "Spalten",
    noColumn: "Keine",
    choose: "Auswählen…",
    chooseSource: "Datensatz auswählen",
    sourceName: "Datensatz",
    raw: "Quelldatensätze",
    resources: "Ressourcennamen der Verbindung",
    observations: "Bereits aggregiert",
    prepared: "Aufbereitet",
    manual: "Referenztabelle",
    allProjects: "in allen Projekten",
    aggregatedHint:
      "Dieser Datensatz enthält bereits aggregierte Werte. Prüfe ihre Granularität, bevor du gruppierst oder Summen berechnest.",
    sample: "Datenvorschau",
    sampleHint:
      "Zeigt jeweils 100 Zeilen. Aufbereitungsschritte verwenden alle verfügbaren Zeilen.",
    emptyDatasets: "Beginne mit deinen Daten",
    emptyDatasetsHint:
      "Verbinde einen Dienst oder gib eine Referenztabelle ein, um Apps, Kampagnen oder andere gemeinsame Entitäten zuzuordnen.",
    emptyPreparations: "Daten einmal aufbereiten",
    emptyPreparationsHint:
      "Wähle einen Datensatz und bereinige, berechne oder verbinde seine Spalten. Prüfe jeden Schritt vor der Veröffentlichung.",
    emptyModels: "Bringe deine Daten zusammen",
    emptyModelsHint:
      "Ein Modell verbindet Datensätze über gemeinsame Dimensionen und definiert die Kennzahlen deiner Dashboards.",
    previewRows: "Vorschauzeilen",
    noRows: "Keine Zeilen in dieser Vorschau.",
    loading: "Vorschau wird geladen…",
    retry: "Erneut versuchen",
    refresh: "Daten aktualisieren",
    samplePages: "Seiten der Stichprobe",
    previous: "Zurück",
    next: "Weiter",
    rowRange: "Zeilen {from}–{to} von {count}",
    draft: "Entwurf",
    published: "Veröffentlicht v{version}",
    unpublished: "Nicht veröffentlicht",
    changed: "Unveröffentlichte Änderungen",
    save: "Entwurf speichern",
    saving: "Wird gespeichert…",
    saved: "Entwurf gespeichert",
    publish: "Veröffentlichen",
    publishing: "Wird veröffentlicht…",
    publishedNotice:
      "Veröffentlicht. Die geprüfte Version steht jetzt zur Verfügung.",
    preview: "Vorschau",
    previewing: "Vorschau wird vorbereitet…",
    undo: "Rückgängig",
    redo: "Wiederholen",
    close: "Schließen",
    cancel: "Abbrechen",
    remove: "Entfernen",
    unsaved:
      "Du hast ungespeicherte Änderungen. Speichere deinen Entwurf, bevor du die Seite verlässt.",
    preparationName: "Name der Aufbereitung",
    modelName: "Modellname",
    defaultPreparation: "Unbenannte Aufbereitung",
    defaultModel: "Unbenanntes Modell",
    /** Why Save, Publish or the latest inputs wait: the name is empty. */
    nameFirst: "Gib zuerst einen Namen ein.",
    steps: "Angewendete Schritte",
    stepStatus: {
      failed: "Fehlgeschlagen",
      affected: "Betroffen",
    },
    stepFailed: "Dieser Schritt ist fehlgeschlagen. {message}",
    stepFailedColumn: "Spalte: {column}",
    sampleOutdated:
      "Veraltet: Das ist die letzte Vorschau, die funktioniert hat. Sie wird aktualisiert, sobald der fehlgeschlagene Schritt funktioniert.",
    autoPreview: "Vorschau automatisch aktualisieren",
    stepIncomplete:
      "Der Schritt ist noch nicht vollständig. Die Vorschau zeigt die letzte vollständige Fassung.",
    sampleRows: "{count, plural, one {# Zeile} other {# Zeilen}}",
    sampleRowsAtLeast: "Mehr als {count} Zeilen",
    stepAffected:
      "Nicht geprüft: Dieser Schritt verwendet das Ergebnis eines fehlgeschlagenen Schritts. Frühere Schritte kannst du weiter ansehen.",
    editStep: "Schritt bearbeiten",
    applyStepChanges: "Änderungen prüfen und anwenden",
    moveStepUp: "Schritt früher ausführen",
    moveStepDown: "Schritt später ausführen",
    removeStep: "Schritt entfernen",
    finishStep:
      "Wende diesen Schritt an oder brich ihn ab, bevor du einen anderen Schritt auswählst oder speicherst.",
    outputRemovalHint:
      "Die Ausgabe behält ihre veröffentlichte Identität. Beim Entfernen dieses letzten Vorgangs übernimmt der vorherige Schritt die Ausgabe; alle abhängigen Ausgaben werden geprüft.",
    removeStepHint:
      "Entferne diesen Vorgang und behalte die anderen Schritte. Ihre Vorschauen werden vor dem Anwenden geprüft. Rückgängig stellt diesen Vorgang wieder her.",
    continueInput: "Mit diesen Daten fortfahren",
    stepInput: "Schritt {number}: {name}",
    appendInput: "Eingabe {number}",
    matchAppendColumns: "Spalten vor dem Anfügen zuordnen",
    appendMatchHint:
      "Prüfe die anhand der Namen vorgeschlagenen Zuordnungen. Nur zugeordnete Spalten bleiben erhalten. Fehlende Spalten einer Eingabe ergeben null, wenn eine andere Eingabe sie bereitstellt. Ordne Geldbeträgen auch ihre Währungsspalten zu. Jede Eingabe benötigt mindestens eine Zuordnung.",
    noMatchingColumn: "Keine passende Spalte",
    addInput: "Eingabe hinzufügen",
    addJoinKey: "Weitere Spalten zuordnen",
    addRename: "Weitere Spalte umbenennen",
    mergedNamePrefix: "Präfix für Namen verbundener Spalten (optional)",
    aggregateFilter: "Vor der Aggregation filtern (optional)",
    preparationAdoptionHint:
      "Veröffentlichte Modelle behalten ihre gewählte Aufbereitungsversion. Nach dem Veröffentlichen dieser Änderungen prüfst und veröffentlichst du die aktualisierten Eingaben in jedem Modell, das sie übernehmen soll.",
    republish: "Aktualisierte Eingaben veröffentlichen",
    previewBeforePublish:
      "Veröffentlicht wird nur, was eine Vorschau geprüft hat: Zeige zuerst die Vorschau des aktuellen Entwurfs.",
    inputsWaiting: "Verfügbar, sobald die Eingabeversionen geladen sind.",
    unit: "Einheit",
    unitHint:
      "Optionale Einheit, zum Beispiel visits oder currency. Verwende für Geldbeträge eine Währungsspalte.",
    currencyColumn: "Währungsspalte",
    noCurrencyColumn: "Kein Geldbetrag",
    decimalScale: "Nachkommastellen (optional)",
    typeMetadataHint:
      "Entferne Währung oder Nachkommastellen unter Spaltenoptionen, bevor du einen anderen Typ auswählst.",
    currencyTypeHint:
      "Diese Spalte kennzeichnet Währungen. Löse ihre Verknüpfung mit Geldbeträgen, bevor du ihren Typ änderst.",
    removeColumn: "Spalte entfernen",
    allowMissing: "Fehlende Werte erlauben",
    editErrors: {
      missingStep:
        "Dieser Schritt oder eine seiner Eingaben fehlt. Lade die Aufbereitung neu.",
      outputIdentity:
        "Veröffentlichte Ausgabeidentitäten bleiben erhalten. Bearbeite die Optionen dieser Ausgabe; Entfernen oder Verschieben könnte abhängige Modelle beschädigen.",
      sourceInUse:
        "Andere Schritte verwenden diese Quelle. Ändere ihren Datensatz oder entferne zuerst die abhängigen Vorgänge.",
      chooseInput:
        "Wähle, welche Eingabe nach dem Entfernen der Verbindung oder Anfügung weiterverwendet werden soll.",
      branchMove:
        "Diese Verschiebung überschreitet eine Quelle, Verbindung oder gemeinsam genutzte Verzweigung. Verschiebe nur benachbarte Schritte einer einzelnen Verarbeitungskette.",
      noNeighbour: "In dieser Richtung gibt es keinen benachbarten Schritt.",
      cycle:
        "Diese Eingabe würde eine Schleife erzeugen. Wähle einen früheren oder unabhängigen Schritt.",
      identityChanged:
        "Behalte beim Bearbeiten die Identitäten bestehender Schritte, berechneter und verbundener Spalten.",
      appendDuplicate:
        "Dadurch würde derselbe Schritt zweimal angefügt und seine Zeilen verdoppelt. Ändere oder entferne zuerst die Anfügung.",
    },
    addStep: "Schritt hinzufügen",
    stepForm: {
      searchDatasets: "Datensätze durchsuchen",
      searchColumns: "Spalten durchsuchen",
      searchInputs: "Schritte und Datensätze durchsuchen",
      noDataset: "Kein Datensatz passt zur Suche.",
      noColumn: "Keine Spalte passt zur Suche.",
      noInput: "Kein Schritt und kein Datensatz passt zur Suche.",
      columnsChosen:
        "{count, plural, =0 {Keine} other {#}} von {total} Spalten gewählt",
      selectShown: "Alle angezeigten wählen",
      clearShown: "Angezeigte abwählen",
      earlierStep: "Früherer Schritt dieser Aufbereitung",
      datasetFrom: "Datensatz · {source}",
      required: "Gib einen Wert ein.",
      chooseColumn: "Wähle eine Spalte.",
      chooseColumns: "Wähle mindestens eine Spalte.",
      chooseInput: "Wähle einen Schritt oder einen Datensatz.",
      chooseDataset: "Wähle einen Datensatz.",
      numberInvalid: "Gib eine Zahl ein, etwa 12 oder 3,5.",
      booleanInvalid: "Gib true oder false ein.",
      jsonInvalid: "Gib JSON ein, etwa [1, 2] oder true.",
      renameRow: "Umbenennung {number}",
      joinKeyRow: "Abgleichende Spalten {number}",
      aggregateRow: "Aggregation {number}",
      removeItem: "{name} entfernen",
      columnMapping: "Spalten von Eingabe {number}",
      allRenamed: "Jede Spalte steht schon in der Liste.",
      joinKeysMax: "Ein Zusammenführen gleicht bis zu 10 Spaltenpaare ab.",
      inputsMax: "Ein Anhängen liest bis zu 20 Eingaben.",
      columnGone: "Nicht mehr in diesen Daten",
      datasetGone: "Nicht mehr verfügbar",
      datasetGoneError:
        "Dieser Datensatz ist nicht mehr verfügbar. Wähle einen anderen.",
      inputGoneError:
        "Dieser Schritt oder Datensatz ist nicht mehr verfügbar. Wähle einen anderen.",
      integerInvalid: "Gib eine ganze Zahl ein, etwa 12.",
      preparedFrom: "Aufbereitet · {name}",
      columnGoneError:
        "Diese Spalte gibt es in diesen Daten nicht mehr. Wähle eine andere.",
      columnsGone:
        "{count, plural, one {# gewählte Spalte gibt} other {# gewählte Spalten gibt}} es in diesen Daten nicht mehr.",
      columnsGoneError:
        "{count, plural, one {# gewählte Spalte gibt} other {# gewählte Spalten gibt}} es in diesen Daten nicht mehr. Entferne sie oder wähle neu.",
      dropGoneColumns:
        "{count, plural, one {Fehlende Spalte entfernen} other {Die # fehlenden Spalten entfernen}}",
      datasetColumnNames: "{kind} · {names}",
      moreColumns: "+{count}",
      sameAsAnother:
        "gleicher Name und gleiche Spalten wie ein anderer Datensatz",
      nameColumn: "Gib der neuen Spalte einen Namen.",
      dateInvalid: "Gib ein vollständiges Datum ein.",
      timestampInvalid: "Gib ein vollständiges Datum mit Uhrzeit ein.",
      loadingColumns: "Verfügbar, sobald die Spalten gelesen sind.",
    },
    preparationEditor: {
      panes: "Schritte und Vorschau",
      divider: "Breite von Schritten und Vorschau ändern",
      edit: "Schritte",
      editShort: "Bearbeiten",
      preview: "Vorschau",
      more: "Weitere Aktionen",
      history: "Versionsverlauf",
      historyNeedsSave:
        "Speichere zuerst den Entwurf: Die Versionen beginnen damit.",
      stepActions: "Aktionen für {name}",
      waitForCheck: "Verfügbar, sobald die Vorschau bereit ist.",
      previewNeedsSource:
        "Die Vorschau erscheint, sobald ein Datensatz gewählt ist.",
      changeDataset: "Datensatz ändern",
      duplicateStep: "Schritt duplizieren",
      duplicateUnavailable:
        "Nur ein Schritt mit einer Eingabe kann hier dupliziert werden.",
      copyName: "{name} (Kopie)",
      addStepOutputOnly:
        "Wähle zuerst den letzten Schritt: Neue Schritte folgen auf ihn.",
      nothingToSave: "Keine ungespeicherten Änderungen.",
      publishFixStep: "Behebe zuerst den fehlgeschlagenen Schritt.",
      chooseSourceFirst: "Wähle zuerst einen Datensatz.",
    },
    modelEditor: {
      panes: "Modell und Vorschau",
      divider: "Breite von Modell und Vorschau ändern",
      edit: "Modell",
      preview: "Vorschau",
      more: "Weitere Aktionen",
      history: "Versionsverlauf",
      historyNeedsSave:
        "Speichere zuerst den Entwurf: Die Versionen beginnen damit.",
      parts: "Teile des Modells",
      tabs: {
        tables: "Tabellen",
        relationships: "Beziehungen",
        measures: "Kennzahlen",
        dimensions: "Dimensionen",
      },
      problem: "braucht Aufmerksamkeit",
      nothingToSave: "Keine ungespeicherten Änderungen.",
      measureFirst: "Füge zuerst eine Kennzahl hinzu.",
      nothingToPublish: "Dieser Entwurf ist die veröffentlichte Version.",
      publishFixTab: "Behebe zuerst, was im Tab {tab} markiert ist.",
      addTable: "Tabelle hinzufügen",
      noTableMatch: "Keine Tabelle passt.",
      noTables: "Noch keine Tabellen",
      noTablesHint:
        "Füge die Tabellen hinzu, die dieses Modell liest: Kennzahlen zählen ihre Zeilen.",
      tableActions: "Aktionen für {name}",
      removeTable: "Tabelle entfernen",
      tableInUse:
        "Von Beziehungen, Dimensionen oder Kennzahlen verwendet: Entferne diese zuerst.",
      tableGone:
        "Diese Tabelle ist nicht mehr verfügbar. Entferne sie aus dem Modell.",
      relationshipActions: "Aktionen für {name}",
      editRelationship: "Bearbeiten",
      doneRelationshipNamed: "Fertig: {name}",
      keyRequired: "Wähle eine Spalte.",
      keyTypeMismatch: "Wähle eine Spalte vom selben Typ wie {column}.",
      chooseTable: "Tabelle auswählen",
      allTablesAdded: "Alle Tabellen sind im Modell.",
      nothingToUndo: "Nichts rückgängig zu machen.",
      nothingToRedo: "Nichts zu wiederholen.",
      editRelationshipNamed: "{name} bearbeiten",
      doneRelationship: "Fertig",
      removeRelationship: "Beziehung entfernen",
      incomplete: "Unvollständig",
      relationshipNeedsTables:
        "Füge zuerst eine zweite Tabelle hinzu: Eine Beziehung verbindet zwei.",
      noRelationships: "Noch keine Beziehungen",
      noRelationshipsHint:
        "Verbinde zwei Tabellen über einen gemeinsamen Schlüssel, wenn eine Kennzahl die eine liest und nach der anderen gruppiert.",
      keyMissing: "…",
      previewNeedsTable:
        "Die Vorschau erscheint, sobald eine Tabelle gewählt ist.",
      previewNeedsMeasure:
        "Die Vorschau erscheint, sobald das Modell eine Kennzahl hat.",
      previewNotRun: "Wähle, was die Vorschau zeigen soll, dann Vorschau.",
      measuresTable: "Kennzahlen des Modells",
      dimensionsTable: "Dimensionen des Modells",
      newMeasure: "Neue Kennzahl",
      table: "Tabelle",
      newDimension: "Neue Dimension",
      noMeasures: "Noch keine Kennzahlen",
      noMeasuresHint:
        "Eine Kennzahl ist eine Zahl, die deine Dashboards zeigen: eine Summe, eine Anzahl oder eine Berechnung aus anderen Kennzahlen.",
      noDimensionsTitle: "Noch keine Dimensionen",
      needsTableMeasure:
        "Füge zuerst eine Tabelle hinzu: Eine Kennzahl liest eine.",
      needsTableDimension:
        "Füge zuerst eine Tabelle hinzu: Eine Dimension liest eine ihrer Spalten.",
      columnName: "Name",
      columnFormat: "Format",
      columnStatus: "Status",
      columnType: "Typ",
      formatAuto: "Automatisch",
      error: "Fehler",
      itemActions: "Aktionen für {name}",
      editItem: "Bearbeiten",
      duplicate: "Duplizieren",
      copyName: "{name} (Kopie)",
      inUseBy: "Wird verwendet von {names}: Entferne oder ändere diese zuerst.",
      sharedFilterUse: "dem gemeinsamen Filter",
      changeMeasuresExist: "Beide Veränderungskennzahlen gibt es schon.",
      computesCount: "Anzahl der Zeilen in {table}",
      computesAggregate: "{aggregate} von {column} in {table}",
      computesNoColumn: "{aggregate} in {table}: Wähle eine Spalte",
      computesRolling: "{base} über {window}",
      computesOffset: "{output} von {base}, {comparison}",
      dimensionReads: "{column} in {table}",
      timeGrain: "Datumsinterpretation: {grain}",
      measureOf: "Kennzahl in {model}",
      dimensionOf: "Dimension in {model}",
      applyChanges: "Änderungen übernehmen",
      removeTitle: "{name} entfernen?",
      removeText:
        "Diese lesen die Kennzahl. Nach dem nächsten Veröffentlichen zeigen ihre Widgets einen Fehler, bis sie eine andere Kennzahl verwenden.",
      removeFailed:
        "Nicht feststellbar, welche Dashboards diese Kennzahl lesen. Sie können nach dem nächsten Veröffentlichen einen Fehler zeigen.",
      removeMeasure: "Kennzahl entfernen",
      removeChecking: "Prüfe, welche Dashboards diese Kennzahl lesen …",
      removeWaits: "Warte, bis die Prüfung von {name} fertig ist.",
      problems: {
        name: "Gib einen Namen ein.",
        tableNotInModel:
          "Diese Tabelle gehört nicht zu den Tabellen des Modells. Wähle eine andere.",
        tableUnavailable:
          "Diese Tabelle ist nicht mehr verfügbar. Wähle eine andere.",
        columnRequired: "Wähle eine Spalte.",
        columnGone:
          "Diese Spalte ist nicht mehr in den Daten. Wähle eine andere.",
        columnUnfit:
          "{name} passt nicht zu {aggregate}. Wähle eine andere Spalte oder Aggregation.",
        snapshotRequired: "Wähle ein Datum des Stands.",
        baseRequired: "Wähle eine Ausgangskennzahl.",
        timeRequired: "Wähle eine Datumsdimension.",
        lengthInvalid: "Das Fenster ist länger als erlaubt. Verkürze es.",
        labelGone:
          "Diese Spalte für Anzeigenamen ist nicht mehr in den Daten. Wähle eine andere oder keine.",
      },
    },
    // The flyout of one item (a measure, a dimension, a field): its
    // question when unapplied input would be lost.
    itemFlyout: {
      discardTitle: "Änderungen verwerfen?",
      discardText: "Was du hier geändert hast, wird nicht behalten.",
      discard: "Verwerfen",
      keepEditing: "Weiter bearbeiten",
    },
    referenceEditor: {
      untitled: "Unbenannte Tabelle",
      panes: "Felder und Zeilen",
      divider: "Größe von Feldern und Zeilen ändern",
      edit: "Felder",
      preview: "Zeilen",
      more: "Weitere Aktionen",
      nameRequired: "Gib einen Namen ein.",
      nothingToSave: "Keine ungespeicherten Änderungen.",
      fieldsLabel: "Felder der Tabelle",
      addField: "Feld hinzufügen",
      fieldColumn: "Feld",
      typeColumn: "Typ",
      typeOf: "Typ von {name}",
      key: "Schlüssel",
      fieldActions: "Aktionen für {name}",
      editField: "Feld bearbeiten",
      makeKey: "Als Schlüssel verwenden",
      addToKey: "Zum Schlüssel hinzufügen",
      removeFromKey: "Aus dem Schlüssel entfernen",
      removeField: "Feld entfernen",
      lastField: "Eine Tabelle braucht mindestens ein Feld.",
      onlyKey: "Mache zuerst ein anderes Feld zum Schlüssel.",
      jsonKey: "Strukturierte Daten können kein Schlüssel sein.",
      keyLimit: "Ein Schlüssel hat höchstens 10 Felder.",
      currencyInUse: "{name} verwendet es als Währung: Ändere das zuerst.",
      newField: "Neues Feld",
      fieldName: "Name",
      fieldOf: "Feld von {table}",
      apply: "Änderungen übernehmen",
      changeTypeTitle: "{name} zu {type} ändern?",
      changeTypeText:
        "{count, plural, one {# Wert lässt} other {# Werte lassen}} sich nicht als {type} lesen. Sie bleiben, wie sie sind, werden markiert, und Speichern wartet, bis sie korrigiert sind.",
      changeType: "Typ ändern",
      keepType: "{type} behalten",
      removeFieldTitle: "{name} entfernen?",
      removeFieldText:
        "{count, plural, one {# Zeile hat} other {# Zeilen haben}} einen Wert in diesem Feld. Die Werte gehen mit ihm.",
      pasteTitle: "Tabelle einfügen",
      pasteDescription:
        "Die erste Zeile enthält die Spaltennamen. Die eingefügte Tabelle ersetzt Felder und Zeilen; jede Spalte erhält den Typ, als den sich ihre Werte lesen lassen.",
      rowsLabel: "Zeilen der Tabelle",
      rowCount: "{count, plural, one {# Zeile} other {# Zeilen}}",
      noRows: "Noch keine Zeilen",
      noRowsDescription:
        "Füge eine Zeile hinzu oder füge Zellen aus einer Tabellenkalkulation in das Raster ein.",
      gridKeys:
        "Pfeiltasten wechseln die Zelle. Eingabe oder F2 bearbeitet eine Zelle, Escape bricht ab, Entf leert sie.",
      gridMore: "Mehr zum Einfügen und zu besonderen Werten",
      gridPaste:
        "Füge Zellen aus einer Tabellenkalkulation in eine Zelle ein: Sie füllen die Zellen ab dort, und Zeilen kommen nach Bedarf hinzu.",
      cell: "{column}, Zeile {row}",
      selectRow: "Zeile {row} auswählen",
      rowActions: "Aktionen für Zeile {row}",
      removeRow: "Zeile entfernen",
      removeRows: "{count, plural, one {# Zeile} other {# Zeilen}} entfernen",
      clearSelection: "Auswahl aufheben",
      selected:
        "{count, plural, one {# Zeile ausgewählt} other {# Zeilen ausgewählt}}",
      pastedPastEnd:
        "{count, plural, one {# eingefügte Spalte passte} other {# eingefügte Spalten passten}} nicht: Füge zuerst Felder hinzu.",
      cellProblem: "Zeile {row}, {field}: {problem}",
      problems: {
        precision: "Verwende höchstens 38 Ziffern.",
        tooLarge:
          "Diese ganze Zahl ist zu groß, um sie exakt zu speichern. Ändere das Feld in {exact}.",
        twoReadings:
          "Dieser Wert lässt sich auf zwei Arten lesen. Beantworte die Frage unter seinem Feld oder gib ihn neu ein.",
        inexact:
          "Ein Feld vom Typ {type} behält etwa 15 Stellen: Kürze die Zahl oder ändere das Feld in {exact}.",
        numberExample: "Gib eine Zahl ein, etwa {example}.",
        scale:
          "{scale, plural, =0 {Gib eine ganze Zahl ein: Dieses Feld hat keine Nachkommastellen.} one {Verwende höchstens # Nachkommastelle.} other {Verwende höchstens # Nachkommastellen.}}",
        currency:
          "Gib einen Währungscode aus drei Großbuchstaben ein, etwa EUR.",
        keyLong: "Dieser Schlüssel ist zu lang zum Speichern (höchstens 1 KB).",
        rowLong: "Diese Zeile ist zu lang zum Speichern (höchstens 64 KB).",
        integerNotation: "Gib eine ganze Zahl ohne Tausendertrennzeichen ein.",
        numberNotation:
          "Gib eine Zahl wie {example} ein, ohne Tausendertrennzeichen.",
        keyMissing: "Gib einen Schlüssel ein.",
        keyTaken: "„{value}“ steht auch in Zeile {row}.",
        missing:
          "Gib einen Wert ein: Dieses Feld erlaubt keine fehlenden Werte.",
        integer: "Gib eine ganze Zahl ein.",
        number: "Gib eine Zahl ein.",
        date: "Gib ein Datum wie 2026-02-01 ein.",
        timestamp: "Gib Datum und Uhrzeit wie 2026-02-01T09:30:00Z ein.",
        boolean: "Gib true oder false ein.",
        json: "Gib gültige strukturierte Daten (JSON) ein.",
      },
      jsonKeyOption: "Strukturierte Daten (nicht als Schlüssel)",
      jsonKeyProblem:
        "{field}: Strukturierte Daten können kein Schlüssel sein.",
      sharedFieldId:
        "{field} und {other} haben dieselbe interne ID, ihre Werte lassen sich nicht auseinanderhalten. Nichts wurde gespeichert: Entferne eines der beiden Felder oder lade die Tabelle neu.",
      cellsDisagree:
        "Zeile {row} hat bei {field} nicht für jedes Feld einen Wert. Nichts wurde gespeichert: Lade die Tabelle neu, um von vorn zu beginnen.",
      pastedUnread:
        "{count, plural, one {# eingefügter Wert lässt} other {# eingefügte Werte lassen}} sich nicht als Typ {count, plural, one {seines Felds} other {ihrer Felder}} lesen: im Raster markiert.",
      blankRowsSkipped:
        "{count, plural, one {# leere Zeile wurde} other {# leere Zeilen wurden}} nicht gespeichert.",
      readingQuestion:
        "{count, plural, one {# Wert lässt} other {# Werte lassen}} sich auf zwei Arten lesen und {count, plural, one {bleibt} other {bleiben}} markiert, bis du sagst, was gemeint ist. Was ist „{value}“?",
      readingAnswer: "{field}: „{value}“ ist {meaning}",
      readingInUse:
        "{count, plural, one {# Wert wird} other {# Werte werden}} so gelesen, wie du gesagt hast: „{value}“ ist {meaning}.",
      readingByValues:
        "{count, plural, one {# Wert wird} other {# Werte werden}} so gelesen, wie die anderen Werte des Felds geschrieben sind: „{value}“ ist {meaning}.",
      readingSwitch: "Stattdessen als {meaning} lesen",
      readingSwitchLabel: "{field}: „{value}“ stattdessen als {meaning} lesen",
      readingAnnounce: "{field}: {question}",
      scaleMarked:
        "{count, plural, one {# Wert hat} other {# Werte haben}} jetzt mehr Nachkommastellen, als {field} erlaubt: im Raster markiert.",
      retentionLocked: "Beim Anlegen der Tabelle festgelegt.",
      scaleInvalid: "Gib eine ganze Zahl von 0 bis 18 ein.",
      daysInvalid: "Gib eine ganze Zahl von Tagen ein, mindestens 1.",
    },
    moveToProject: {
      action: "In Projekt verschieben",
      title: "{name} in ein Projekt verschieben",
      move: "Verschieben",
      cancel: "Abbrechen",
    },
    applyStep: "Schritt anwenden",
    operation: "Was soll dieser Schritt tun?",
    select: "Spalten auswählen",
    rename: "Spalte umbenennen",
    cast: "Spaltentyp ändern",
    replace: "Werte ersetzen",
    filter: "Zeilen filtern",
    calculate: "Spalte berechnen",
    deduplicate: "Duplikate entfernen",
    append: "Zeilen anfügen",
    join: "Spalten zusammenführen",
    group: "Gruppieren und aggregieren",
    format: "Format einer Spalte festlegen",
    fieldFormat: {
      label: "Format",
      none: "Wie ihr Typ sie zeigt",
      fromField: "Wie ihre Spalte sie zeigt",
      kinds: {
        number: "Zahl",
        count: "Anzahl",
        percentRatio: "Prozent eines Anteils (0,25 zeigt 25 %)",
        percentPoints: "Prozent in Punkten (25 zeigt 25 %)",
        currency: "Geldbetrag",
        duration: "Dauer",
      },
      decimals: "Nachkommastellen",
      decimalsAuto: "Automatisch",
      currency: "Währung",
      currencyFromField: "Aus ihrer Währungsspalte",
      currencyInvalid:
        "Gib einen dreistelligen Währungscode wie EUR ein oder lass das Feld leer, um die Währungsspalte zu verwenden.",
      durationUnit: "Werte sind in",
      units: {
        ms: "Millisekunden",
        s: "Sekunden",
        min: "Minuten",
        h: "Stunden",
        d: "Tage",
      },
      formatHint:
        "Ändert nur, wie Zahlen angezeigt werden, nie ihre Werte. Widgets können weiterhin ein eigenes wählen.",
    },
    newName: "Neuer Name",
    formula: "Formel",
    formulaHelp:
      "Verwende Spaltennamen in eckigen Klammern, zum Beispiel [Umsatz] / [Downloads]. IF, AND, OR und COALESCE werden unterstützt.",
    insertColumn: "Spalte einfügen",
    formulaPlaceholder: "Formel eingeben…",
    keep: "Behalten",
    first: "Erste Zeile",
    last: "Letzte Zeile",
    keys: "Schlüsselspalten",
    groupKeys: "Gruppieren nach",
    aggregate: "Aggregation",
    aggregateName: "Ergebnisname",
    addAggregate: "Aggregation hinzufügen",
    from: "Wert suchen",
    to: "Ersetzen durch",
    nullValue: "Leer (null)",
    onError: "Bei fehlgeschlagener Konvertierung",
    reject: "Anhalten und Fehler anzeigen",
    useNull: "Leeren Wert verwenden",
    otherDataset: "Anderer Datensatz",
    leftKey: "Spalte in diesen Daten",
    rightKey: "Passende Spalte",
    joinMode: "Zu behaltende Zeilen",
    leftJoin: "Alle Zeilen dieser Daten",
    innerJoin: "Nur passende Zeilen",
    cardinality: "Erwartete Treffer",
    manyToOne: "Ein Treffer pro Quellzeile",
    oneToOne: "Eindeutige Schlüssel auf beiden Seiten",
    output: "Ausgabe",
    prefix: "Präfix für zusammengeführte Spalten",
    joinHint:
      "Doppelte Zuordnungsschlüssel stoppen die Zusammenführung, damit Summen nicht versehentlich vervielfacht werden.",
    outputHint:
      "Die Veröffentlichung stellt diese Ausgabe für Modelle und weitere Aufbereitungen bereit.",
    warnings: "Hinweise zur Vorschau",
    warningLabels: {
      data_source_pending:
        "Schema geprüft. Die erste vollständige Datenlieferung dieser Quelle steht noch aus; diese Vorschau enthält deshalb keine berechneten Werte.",
      aggregate_missing_inputs:
        "Eine Zusammenfassung enthält fehlende Eingabewerte. Das Ergebnis verwendet die gemeldeten Werte und kann unvollständig sein.",
      decimal_rounded:
        "Einige Dezimalergebnisse wurden auf 18 Nachkommastellen gerundet.",
      division_by_zero: "Eine Division durch null ergibt einen leeren Wert.",
      retained_source_history_incomplete:
        "Einige ältere Quelldatensätze werden nicht mehr aufbewahrt.",
      source_history_incomplete:
        "Verlauf unvollständig: Eine Quelle lädt noch frühere Tage, sie können daher fehlen. Ihre Verbindungsseite zeigt den Fortschritt.",
      data_source_not_synced:
        "Nicht synchronisiert: Eine Quelle ist in ihrer Verbindung ausgeschaltet. Ihre gespeicherten Daten werden gelesen, wie sie sind; Neues kommt erst, wenn sie wieder eingeschaltet ist.",
      model_window_history_incomplete:
        "Einige Zeitfenster oder frühere Zeiträume beginnen vor den ältesten aufbewahrten Daten. Ihre Werte sind daher unvollständig.",
      prepared_cache_capacity_reached:
        "Die Aufbereitung wurde ohne Zwischenspeicherung ausgewertet, weil die Speicherrichtlinie erreicht wurde.",
      using_last_valid_source_snapshot:
        "Die neueste Aktualisierung konnte nicht verarbeitet werden. Dies sind die letzten gültigen aufbewahrten Daten.",
      model_filter_value_unknown:
        "Ein Filter nennt etwas, das weder ein Wert noch ein Anzeigename seiner Dimension ist, und trifft daher nichts.",
      generic: "Prüfe diese Vorschau vor der Veröffentlichung.",
    },
    filterValueUnknown:
      "„{value}“ ist weder ein Wert noch ein Anzeigename von {dimension}, daher trifft der Filter nichts.",
    filterValueSuggestion: "Meintest du „{suggestion}“?",
    sourcePending: "Noch keine abgeschlossene Aktualisierung",
    sum: "Summe",
    count: "Anzahl",
    distinct_count: "Eindeutige Anzahl",
    avg: "Durchschnitt",
    min: "Minimum",
    max: "Maximum",
    lastAggregate: "Neuester Wert",
    any: "Mindestens einmal wahr",
    all: "Alle wahr",
    orderBy: "Datum des Stands",
    measures: "Kennzahlen",
    addRelationship: "Beziehung hinzufügen",
    addDimension: "Dimension hinzufügen",
    addMeasure: "Kennzahl hinzufügen",
    factDataset: "Daten mit wiederholten Schlüsseln",
    dimensionDataset: "Daten mit eindeutigen Schlüsseln",
    dimensionLabel: "Spalte für Anzeigenamen (optional)",
    dimensionLabelNone: "Den Wert selbst anzeigen",
    dimensionName: "Dimensionsname",
    dimensionNamePlaceholder: "z. B. Land",
    unnamedDimension: "Unbenannte Dimension {number}",
    requiredScope: "Diese Dimensionen getrennt halten",
    requiredScopeHelp:
      "Diese Kennzahl erfordert eine Gruppierung nach jeder gewählten Dimension oder einen Filter auf genau einen Wert. Geeignet für Bewertungen, Momentaufnahmen und andere nicht kombinierbare Werte.",
    measureName: "Kennzahlname",
    measureNamePlaceholder: "z. B. Umsatz",
    unnamedMeasure: "Unbenannte Kennzahl {number}",
    unfitColumn: "{name} (passt nicht)",
    unfitColumnHint:
      "{name} passt nicht zu {aggregate}. Wähle eine andere Spalte oder Aggregation; bis dahin schlägt die Vorschau dieser Kennzahl fehl.",
    measureKind: "Art der Kennzahl",
    aggregateMeasure: "Spalte aggregieren",
    formulaMeasure: "Aus Kennzahlen berechnen",
    measureFormulaHelp:
      "Verwende Kennzahlnamen, zum Beispiel [Ertrag] - [Ausgaben]. Alle Operanden verwenden dieselben Filter.",
    measureFilter: "Nur Zeilen einbeziehen, bei denen",
    addMeasureFilter: "Filter hinzufügen",
    removeMeasureFilter: "Filter entfernen",
    rollingMeasure: "Gleitender Zeitraum",
    offsetMeasure: "Vergleich mit früherem Zeitraum",
    baseMeasure: "Ausgangskennzahl",
    rollingHelp:
      "Jedes Zeitfenster wird aus den zugrunde liegenden Zeilen neu berechnet, damit Durchschnitte und eindeutige Anzahlen exakt bleiben. Gleitend berechnen lassen sich nur Kennzahlen, die eine Spalte aggregieren.",
    offsetHelp:
      "Monats- und Jahresvergleiche behalten den Kalendertag bei. Ist der frühere Monat kürzer, zählt sein letzter Tag: Der 31. März wird also mit dem 28. oder 29. Februar verglichen.",
    timeDimension: "Datumsdimension",
    timeDimensionHelp:
      "Die Ergebnisse werden nach diesem Datum gruppiert. Zur Auswahl stehen nur Datumsdimensionen mit dem Berichtsdatum des Anbieters.",
    noTimeDimension:
      "Lege zuerst eine Dimension auf einer Datumsspalte an. Zeitstempel eignen sich nicht als Bezug für ein Zeitfenster.",
    windowLength: "Fensterlänge",
    windowLengthLimit: "Bis zu {max} {unit}.",
    windowLengthInvalid: "Gib 1 bis {max} {unit} ein.",
    windowUnit: "Einheit",
    windowUnits: {
      day: "{count, plural, one {Tag} other {Tage}}",
      week: "{count, plural, one {Woche} other {Wochen}}",
      month: "{count, plural, one {Monat} other {Monate}}",
    },
    compareWith: "Vergleichen mit",
    offsetPresets: {
      previousDay: "Vortag",
      previousWeek: "Vorwoche",
      previousMonth: "Vormonat",
      lastYear: "Gleicher Zeitraum im Vorjahr",
      previousPeriod: "Vorheriger Zeitraum gleicher Länge",
      custom: "Eigene Verschiebung",
    },
    offsetLength: "Zurück um",
    offsetOutput: "Anzeigen",
    offsetOutputs: {
      value: "Früherer Wert",
      change: "Veränderung",
      percent_change: "Veränderung in %",
    },
    addChangeMeasures: "Veränderungen als Kennzahlen hinzufügen",
    changeMeasureName: "{name} (Veränderung)",
    percentChangeMeasureName: "{name} (Veränderung in %)",
    measureInUse:
      "Dient als Ausgangskennzahl für {names}. Entferne oder ändere zuerst diese Kennzahlen.",
    dimensionInUse:
      "Dient als Datum für {names}. Entferne oder ändere zuerst diese Kennzahlen.",
    sharedFilter: "Gemeinsamer Filter",
    sharedFilterHelp:
      "Verwende Dimensionsnamen in eckigen Klammern. Der Filter gilt für jede angeforderte Kennzahl.",
    groupBy: "Ergebnisse anzeigen nach",
    queryMeasures: "Kennzahlen für die Vorschau",
    noDimensions:
      "Füge Dimensionen hinzu, um Kennzahlen zu filtern und zu gruppieren.",
    reportingDate: "Berichtsdatum des Anbieters",
    instant: "Exakter Zeitstempel",
    stale:
      "Der letzte gültige Datenstand wird angezeigt, weil die neueste Aktualisierung nicht verarbeitet werden konnte.",
    missing: "Fehlend",
    partial: "Teilweise",
    true: "Wahr",
    false: "Falsch",
    referenceName: "Name der Referenztabelle",
    referenceHint:
      "Ordne gemeinsame Entitäten wie Apps oder Kampagnen zu. Füge eine Tabelle mit Spaltenüberschriften ein oder gib Zeilen im Raster ein.",
    pasteTable: "CSV oder tabulatorgetrennte Tabelle einfügen",
    importTable: "Eingefügte Tabelle verwenden",
    addRow: "Zeile hinzufügen",
    retention: "Daten behalten",
    forever: "Bis zur Löschung",
    days: "Für eine Anzahl von Tagen",
    retentionDays: "Tage",
    retentionHint:
      "Die Aufbewahrungsrichtlinie deines Workspaces gilt ebenfalls. Eine Verkürzung lässt sich nicht rückgängig machen, um abgelaufene Daten wiederherzustellen.",
    saveReference: "Referenztabelle speichern",
    tableRequired:
      "Gib eine Tabelle mit Überschriften und mindestens einer Zeile ein.",
    value: "Wert",
    previewCurrent: "Gespeicherten Entwurf anzeigen",
    freshPreview: "Die Vorschau entspricht deinem aktuellen Entwurf.",
    previewInitial:
      "Wähle Kennzahlen und prüfe diesen Entwurf vor der Veröffentlichung.",
    previewOutdated:
      "Der Entwurf wurde geändert. Prüfe ihn vor der Veröffentlichung erneut.",
    previewScope:
      "Deine Kennzahlen halten {dimensions} getrennt. Zeige die Ergebnisse nach {dimensions} an oder filtere auf einen Wert, um diesen Entwurf zu prüfen und zu veröffentlichen.",
    previewScopeFix: "Nach {dimensions} gruppieren und Vorschau zeigen",
    previewScopeDate:
      "Gleitende Werte und Vergleiche mit Vortag oder Vorwoche haben einen Wert pro Datum. Zeige die Ergebnisse nach {dimensions} an, um diesen Entwurf zu prüfen und zu veröffentlichen.",
    builder: {
      keepWhen: "Zeilen behalten, wenn",
      newValue: "Wert der neuen Spalte",
      view: "Bearbeiten als",
      visual: "Visuell",
      all: "Alle treffen zu",
      any: "Mindestens eine trifft zu",
      join: "Bedingungen verknüpfen",
      condition: "Bedingung {number}",
      group: "Gruppe {number}",
      addCondition: "Bedingung hinzufügen",
      addGroup: "Gruppe hinzufügen",
      groupDepth: "Eine Gruppe enthält nur Bedingungen, eine Ebene tief.",
      remove: "Entfernen",
      column: "Spalte",
      measure: "Kennzahl",
      operator: "Vergleich",
      value: "Wert",
      otherColumn: "Andere Spalte",
      compareWith: "Vergleichen mit",
      addValue: "Wert hinzufügen",
      removeValue: "Wert {number} entfernen",
      literal: "Vergleichswert",
      source: "Quelle",
      fixedValue: "Fester Wert",
      secondValue: "Zweiter Wert",
      negated: "Trifft nicht zu",
      operators: {
        eq: "ist",
        ne: "ist nicht",
        lt: "ist kleiner als",
        lte: "ist höchstens",
        gt: "ist größer als",
        gte: "ist mindestens",
        in: "ist eines von",
        contains: "enthält",
        starts_with: "beginnt mit",
        is_null: "ist leer",
      },
      kind: "Berechnung",
      kinds: {
        value: "Wert",
        if: "Wenn … dann … sonst",
        boolean: "Wahr, wenn",
      },
      operation: "Rechenart",
      arithmetic: {
        none: "Keine",
        add: "plus",
        subtract: "minus",
        multiply: "mal",
        divide: "geteilt durch",
      },
      result: "Ergebnis",
      wrap: {
        none: "Unverändert",
        round: "Runden",
        abs: "Betrag",
        coalesce: "Wenn leer, verwende",
      },
      digits: "Nachkommastellen",
      then: "Dann",
      else: "Sonst",
      true: "Wahr",
      false: "Falsch",
      currency: "Währung",
      utc: "UTC",
      missing: "Fehlende Spalte {id}",
      invalidValue: "Gib einen gültigen Wert ein ({type}).",
      notVisual: {
        function:
          "Diese Formel verwendet eine Funktion, die der visuelle Editor nicht darstellen kann. Bearbeite sie als Formel.",
        nesting:
          "Diese Formel verschachtelt Berechnungen tiefer, als der visuelle Editor darstellen kann. Bearbeite sie als Formel.",
        operand:
          "Diese Formel vergleicht links etwas anderes als eine Spalte. Bearbeite sie als Formel.",
        literal:
          "Diese Formel verwendet einen Wert, den der visuelle Editor nicht darstellen kann, etwa einen leeren Wert oder strukturierte Daten. Bearbeite sie als Formel.",
        negation:
          "Diese Formel verneint mehr als eine einzelne Bedingung. Bearbeite sie als Formel.",
        arity:
          "Diese Formel ruft eine Funktion mit einer ungewöhnlichen Anzahl von Argumenten auf. Bearbeite sie als Formel.",
      },
    },
    errors: {
      formatType:
        "Ein Format lässt sich nur für eine Zahlenspalte festlegen. Wähle eine Spalte mit Zahlen.",
      grainUnsupported:
        "Eine Kennzahl dieses Widgets wird für jeden Wert eines Datums oder Zeitpunkts berechnet, den das Widget nach Woche, Monat oder Tag gruppiert. Gruppiere nach der Dimension selbst oder wähle eine andere Kennzahl.",
      grainInvalid:
        "Tag, Woche oder Monat lassen sich nur für eine Datums- oder Zeitdimension wählen, nach der das Widget gruppiert ist.",
      interactionGrain:
        "Ein Klick kann keinen Filter aus einer Gruppe mehrerer Tage setzen. Gruppiere nach der Dimension selbst oder schalte die Interaktion aus.",
      window:
        "Prüfe die gleitenden und vergleichenden Kennzahlen. Jede braucht eine Ausgangskennzahl, eine Datumsdimension mit dem Berichtsdatum des Anbieters und eine Länge im erlaubten Bereich.",
      windowGrouping:
        "Gleitende und vergleichende Kennzahlen haben einen Wert pro Datum. Zeige sie nach ihrer Datumsdimension, zum Beispiel als Liniendiagramm oder Tabelle. Nur Vergleiche mit dem Vormonat, Vorjahr oder gleich langen Vorzeitraum können einen einzelnen Wert zeigen, und nur für einen geschlossenen Zeitraum.",
      windowRange:
        "Dieser Vergleich braucht einen vollständigen Zeitraum. Wähle ein Start- und ein Enddatum.",
      windowRangeDefault:
        "Dieser Vergleich braucht einen Zeitraum. Füge einen gemeinsamen Datumsfilter mit der Steuerung „Bereich“ auf seinem Datum hinzu, mit einem Standard-Start- und Enddatum, oder gruppiere die Kennzahl nach diesem Datum.",
      periodUnsupported:
        "Dieses Widget liest einen eigenen Zeitraum, aber sein Modell hat keine Berichtsdatum-Dimension. Wähle ein Modell mit Berichtsdatum oder entferne den Zeitraum.",
      windowFilterMode:
        "Gleitende und vergleichende Kennzahlen können nur einem Datumsfilter folgen, der einen Zeitraum auswählt. Stelle sein Bedienelement auf „Bereich“ um oder nimm dieses Widget davon aus.",
      windowFilter:
        "Filtere das Datum gleitender und vergleichender Kennzahlen nur mit Von- und Bis-Bedingungen, verbunden mit AND, und nutze für alle dieselbe Datumsdimension.",
      history:
        "Diese veröffentlichte Version ist nicht verfügbar. Lade den Verlauf neu und wähle eine andere Version.",
      unavailable:
        "Eine benötigte Quelle oder Eingabeversion ist nicht verfügbar. Prüfe die Verbindung und veröffentlichte Vorbereitungen vor dem Wiederherstellen oder Veröffentlichen.",
      pinConflict:
        "Diese Eingaben hängen von unterschiedlichen veröffentlichten Versionen derselben Vorbereitung ab. Verwende die neuesten veröffentlichten Eingaben oder entferne die Eingabe, die eine neuere Version benötigt.",
      scope:
        "Gruppiere nach den erforderlichen Dimensionen oder wähle für jede genau einen Wert aus, bevor du diese Kennzahl verwendest.",
      labelSeveral:
        "Der Name in diesem Filter gehört zu mehreren Werten einer Dimension, die diese Kennzahl getrennt hält. Gruppiere nach dieser Dimension oder filtere nach einem ihrer Werte.",
      labelSeveralCount:
        "Der Name in diesem Filter gehört zu {count} verschiedenen Werten von {dimension}, und diese Kennzahl hält jeden Wert von {dimension} getrennt. Gruppiere nach {dimension}, um jeden einzeln zu sehen, oder filtere nach einem seiner Werte.",
      label:
        "Wähle eine Textspalte für Anzeigenamen. Jede Identität braucht einen eindeutigen, konsistenten Namen.",
      pending:
        "Die erste vollständige Datenlieferung dieser Quelle steht noch aus. Prüfe den Synchronisierungsstatus der Verbindung; die Daten erscheinen, sobald der Anbieterbericht vorliegt.",
      notSynced:
        "Diese Quelle ist in ihrer Verbindung ausgeschaltet und hat keine gespeicherten Daten. Schalte sie in den Einstellungen der Verbindung ein, um sie zu synchronisieren.",
      generic:
        "Der Vorgang konnte nicht abgeschlossen werden. Versuche es erneut.",
      conflict:
        "Jemand hat diese Daten geändert. Lade die Seite vor dem Speichern neu.",
      formula:
        "Prüfe Namen, Funktionen und Klammern der Formel und versuche es erneut.",
      builderIncomplete:
        "Vervollständige jede Bedingung oder entferne die leeren.",
      field:
        "Eine referenzierte Spalte ist nicht verfügbar. Prüfe Datensatz und Spaltenauswahl.",
      cardinality:
        "Die Zuordnungsseite enthält doppelte Schlüssel. Wähle einen eindeutigen Schlüssel oder entferne vor der Zusammenführung Duplikate.",
      units:
        "Die Werte haben inkompatible Typen, Einheiten oder Währungen. Gleiche sie vor der Berechnung ausdrücklich an.",
      currencyUnit:
        "Ein Betrag mit Währungsspalte braucht eine Einheit (currency, oder currency_minor für Beträge in Cent). Lege die Einheit fest und versuche es erneut.",
      limit:
        "Der Vorgang überschreitet die Verarbeitungs- oder Speicherrichtlinie deines Workspaces. Grenze die Daten ein oder bitte deinen Administrator um eine Anpassung.",
      expired:
        "Die aufbewahrten Daten dieser Quelle sind abgelaufen. Aktualisiere die Quelle oder wähle einen anderen Datensatz.",
      unpublished:
        "Veröffentliche die referenzierte Aufbereitung, bevor du sie hier verwendest.",
      invalid: "Prüfe die eingegebenen Werte und Pflichtfelder.",
      conversion:
        "Einige Werte dieser Spalte lassen sich nicht in den gewählten Typ umwandeln. Wähle für sie „Leeren Wert verwenden“ oder einen anderen Typ.",
      numeric:
        "Hier wird eine Zahl benötigt. Verwende hier eine Zahlenspalte oder einen Zahlenwert, oder ändere zuerst den Typ der Spalte.",
      cycle:
        "Diese Abhängigkeiten bilden einen Kreis. Entferne die Beziehung oder den Schritt, der auf sich selbst zurückverweist.",
      interaction:
        "Ein Klick auf dieses Widget kann den gewählten Filter nicht setzen. Verwende eine Tabelle oder ein Diagramm, gruppiert nach der Dimension, der dieser Filter zugeordnet ist, oder schalte die Interaktion aus.",
      filter:
        "Die Kennzahl kann die gewählte Dimension oder den Filter nicht verwenden. Füge eine kompatible Beziehung hinzu oder wähle eine andere Dimension.",
    },
    completion: {
      label: "Vorschläge",
      kinds: {
        function: "Funktion",
        field: "Spalte",
        measure: "Kennzahl",
        operator: "Operator",
        keyword: "Wert",
      },
      params: {
        value: "Wert",
        number: "Zahl",
        digits: "Nachkommastellen",
        text: "Text",
        search: "Suchtext",
        condition: "Bedingung",
        then: "wenn wahr",
        else: "wenn falsch",
        fallback: "Ersatzwert",
        list: "Liste",
        date: "Datum",
        json: "strukturierte Daten",
        key: "Schlüssel",
        left: "links",
        right: "rechts",
      },
    },
    inference: {
      detected: "Erkannt aus {count, plural, one {# Wert} other {# Werten}}.",
      assumed:
        "Angenommen aus {count, plural, one {# Wert} other {# Werten}}; bitte prüfen.",
      empty: "Keine Werte, aus denen sich ein Typ erkennen lässt; bleibt Text.",
      detectedType: "Erkannter Typ: {type}.",
      decimalComma: "Mit Dezimalkomma gelesen: 1.234,5 ist 1234,5.",
      decimalPoint: "Mit Dezimalpunkt gelesen: 1,234.5 ist 1234,5.",
      dayFirst: "Tag vor Monat gelesen: 01.02.2026 ist der 1. Februar 2026.",
      monthFirst: "Monat vor Tag gelesen: 01/02/2026 ist der 2. Januar 2026.",
      booleanDigits: "1 und 0 werden als wahr und falsch gelesen.",
      timeZone: "Uhrzeiten ohne Zeitzone werden als UTC gelesen.",
      nearMiss:
        "Bleibt Text: Zeile {row} „{value}“ lässt sich nicht als {type} lesen.",
      ambiguousDates:
        "Bleibt Text: Daten wie 01/02/2026 können Tag oder Monat zuerst haben. Wähle Datum, um sie mit Monat zuerst zu lesen.",
      ambiguousDatesAsk:
        "Bleibt Text: Daten wie 01/02/2026 können Tag oder Monat zuerst haben. Wähle Datum und sag dann, was gemeint ist.",
      failure: "Zeile {row}: „{value}“ lässt sich nicht als {type} lesen.",
    },
    detect: "Spaltentypen erkennen",
    detectHint:
      "Textspalten, deren Werte sich in den ersten 100 Zeilen alle als anderer Typ lesen lassen. Ändere einen Typ oder setze ihn auf Text, um eine Spalte zu lassen, wie sie ist. Jede Spalte wird ein Schritt, der den Typ ändert.",
    detectLoading: "Stichprobe wird gelesen …",
    detectNone: "Keine Textspalten zum Erkennen.",
    detectNothing:
      "Keine Textspalte lässt sich als anderer Typ lesen. Wähle einen Typ, um eine zu ändern.",
    readValues: "Werte lesen, wie Menschen sie schreiben",
    readValuesHint:
      "Tausendertrennzeichen, Ja/Nein-Wörter, Daten wie 31.12.2026 und Uhrzeiten ohne Zeitzone (als UTC gelesen). Leerer Text wird zu einem leeren Wert.",
    decimalSeparator: "Dezimaltrennzeichen",
    decimalPointOption: "Punkt (1,234.5)",
    decimalCommaOption: "Komma (1.234,5)",
    dateOrder: "Daten mit . oder /",
    dayFirstOption: "Tag zuerst (31.12.2026)",
    monthFirstOption: "Monat zuerst (12/31/2026)",
    types: {
      string: "Text",
      boolean: "Wahr / falsch",
      integer: "Ganze Zahl",
      number: "Gleitkommazahl",
      decimal: "Exakte Dezimalzahl",
      date: "Datum",
      timestamp: "Zeitstempel",
      json: "Strukturierte Daten",
    },
  },
};
