import type { Catalog } from "@netrics/domain";

import type { sourcesEn } from "./en";

/** The Sources page and connector catalogue in German; glossary in ../de.ts. */
export const sourcesDe: Catalog<typeof sourcesEn> = {
  sources: {
    categories: {
      all: "Alle",
      seo: "SEO",
      web: "Web",
      apps: "Apps",
      ads: "Werbung",
      revenue: "Umsatz",
      other: "Sonstige",
    },
    customApi: {
      name: "Eigene API",
      description: "Mach deine eigene JSON-API zur Quelle, ganz ohne Code.",
      buildName: "Eigene API bauen",
      connectExistingName: "Vorhandene eigene API verbinden",
      connectExistingDescription:
        "{count, plural, one {Der Workspace hat # eigene API.} other {Der Workspace hat # eigene APIs.}}",
      access:
        "netrics liest nur von der API, die du in den nächsten Schritten beschreibst, und ändert dort nichts. Anmeldedaten werden verschlüsselt gespeichert; wenn du die Quelle löschst, werden sie entfernt.",
    },
    addSource: {
      pageTitle: "Quelle hinzufügen · netrics",
      title: "Quelle hinzufügen",
      description:
        "Verbinde einen Dienst, und netrics synchronisiert seine Daten nach Plan.",
      cancel: "Abbrechen",
      backToSources: "Zurück zu den Quellen",
      back: "Zurück",
      stepsLabel: "Schritte",
      stepOf: "Schritt {current} von {total}",
      stateDone: "erledigt",
      stateUpcoming: "noch nicht verfügbar",
      steps: {
        choose: "Quelle wählen",
        connect: "Verbinden",
        pick: "Daten auswählen",
        done: "Fertig",
      },
      projectUnassigned:
        "Das Projekt wurde archiviert, während du beim Anbieter warst, daher gehört diese Quelle zu keinem Projekt. Du kannst auf ihrer Seite ein Projekt wählen, sobald die Einrichtung abgeschlossen ist.",
      toolbarLabel: "Connectoren filtern",
      searchLabel: "Connectoren durchsuchen",
      searchPlaceholder: "Name oder was er liest",
      clearSearch: "Suche leeren",
      categoryLabel: "Kategorie",
      count: "{count, plural, one {# Connector} other {# Connectoren}}",
      countOf: "{shown} von {total}",
      gridLabel: "Connectoren",
      filteredTitle: "Keine Quelle passt",
      filteredDescription:
        "Kein Connector passt zu dieser Suche und Kategorie.",
      clearFilters: "Filter zurücksetzen",
      chooseHint: "Wähle eine Quelle, um weiterzumachen.",
      continueWith: "Weiter mit {name}",
      standing: "{count} verbunden",
      standingAttention: "{count} verbunden, braucht Aufmerksamkeit",
      preview: "Vorschau",
      previewDescription:
        "Noch nicht fertig: Dieser Connector kann sich noch ändern.",
      unavailable: "Auf dieser Instanz nicht verfügbar",
      connectTitle: "{name} verbinden",
      connectNeedsToken:
        "Füge ein Zugriffstoken von {name} ein. netrics prüft es bei {name}, bevor etwas gespeichert wird.",
      connectNeedsTokenAndSettings:
        "Füge ein Zugriffstoken von {name} ein und fülle die Einstellungen unten aus. netrics prüft sie bei {name}, bevor etwas gespeichert wird.",
      connectNeedsKey:
        "Füge deinen {name}-Schlüssel hinzu. netrics prüft ihn bei {name}, bevor etwas gespeichert wird.",
      connectNeedsKeyAndSettings:
        "Füge deinen {name}-Schlüssel hinzu und fülle die Einstellungen unten aus. netrics prüft sie bei {name}, bevor etwas gespeichert wird.",
      connectNeedsSettings:
        "Fülle die Einstellungen unten aus. netrics prüft sie, bevor etwas gespeichert wird.",
      connectNeedsNothing:
        "Gib der Quelle einen Namen. netrics prüft die Verbindung, bevor etwas gespeichert wird.",
      oauthDescription:
        "Du meldest dich bei {provider} an und erlaubst netrics lesenden Zugriff auf deine {connector}-Daten. netrics sieht dein {provider}-Passwort nie. Danach wählst du, was diese Quelle liest.",
      accessOAuth:
        "Du kannst den Zugriff jederzeit widerrufen: Trenne die Quelle in netrics oder entferne netrics in deinem Konto bei {provider}.",
      accessToken: "Wenn du die Quelle löschst, entfernt netrics das Token.",
      accessKey:
        "netrics liest nur Kennzahlen von {name}. Wenn du die Quelle löschst, entfernt netrics den Schlüssel.",
      accessNone:
        "netrics liest nur Kennzahlen von {name} und ändert dort nichts. Du kannst die Quelle jederzeit löschen.",
      accessDemo:
        "Demodaten erzeugt netrics selbst: kein Konto und kein Zugriff auf deine Daten. Du kannst sie jederzeit unter Quellen entfernen.",
      nameLabel: "Name",
      nameDescription: "Wie die Quelle in netrics heißt.",
      checkAndContinue: "Prüfen und weiter",
      checkAndCreate: "Prüfen und anlegen",
      checkFailed: "{connector} hat die Prüfung abgelehnt",
      checkFailedDescription:
        "Ändere die Anmeldung oder die genannte Einstellung und prüfe erneut. Es wurde nichts gespeichert.",
      checkError: "Die Prüfung wurde nicht abgeschlossen",
      checkErrorDescription:
        "netrics hat keine Antwort von {connector} bekommen. Versuch es gleich noch einmal. Es wurde nichts gespeichert.",
      pickTitle: "Wählen, was synchronisiert wird",
      checkPassed: "{connector} hat die Anmeldung akzeptiert.",
      resourcesLabel: "Was synchronisiert wird",
      resourcesDescription:
        "Entferne den Haken bei allem, was nicht synchronisiert werden soll.",
      configResources:
        "{count, plural, one {# Eintrag aus den Einstellungen, synchronisiert.} other {# Einträge aus den Einstellungen, jeder synchronisiert.}}",
      noResources:
        "{connector} hat nichts zur Auswahl gelistet. Alles wird synchronisiert.",
      selectResource: "Wähle mindestens einen Eintrag zum Synchronisieren.",
      create: "Quelle anlegen",
      createFailed: "Die Quelle wurde nicht angelegt",
      createFailedDescription:
        "Deine Auswahl bleibt erhalten. Versuch es noch einmal; schlägt es wieder fehl, prüfe die Anmeldung im vorigen Schritt.",
      finishLater: "Später abschließen",
      doneTitle: "{name} ist verbunden",
      doneTitleMany:
        "{count, plural, one {# Quelle ist verbunden} other {# Quellen sind verbunden}}",
      doneDescription:
        "netrics hat die Quelle {name} aus {connector} angelegt.",
      doneDescriptionMany:
        "netrics hat {count, plural, one {# Quelle} other {# Quellen}} aus {connector} angelegt, eine für jedes gewählte Konto.",
      factsLabel: "Was angelegt wurde",
      factSource: "Quelle",
      factConnector: "Connector",
      factProject: "Projekt",
      factProjectNone: "Kein Projekt",
      factProjectUnknown: "Projekte konnten nicht geladen werden",
      doneDescriptionExisting:
        "Die Quelle {name} liest ihre Daten aus {connector}.",
      factLastSync: "Letzte Synchronisierung",
      syncDone: "Synchronisiert. Die Daten stehen auf der Seite der Quelle.",
      syncWaiting:
        "Wartet auf die erste Synchronisierung. Die Daten erscheinen auf der Seite der Quelle, sobald sie ankommen.",
      factFirstSync: "Erste Synchronisierung",
      syncStarted:
        "Gestartet. Die Daten erscheinen auf der Seite der Quelle, sobald sie ankommen.",
      syncNotStarted:
        "Nicht gestartet: {state}. Die Seite der Quelle sagt, was zu tun ist.",
      openSource: "Quelle öffnen",
      openSources: "Quellen öffnen",
      addAnother: "Weitere Quelle hinzufügen",
      buildDashboard: "Dashboard bauen",
    },
    connectedList: {
      description:
        "Jede Quelle, die dieser Workspace synchronisiert, und wie es ihr geht.",
      tilesLabel: "Nach Zustand filtern",
      tiles: {
        all: "Alle",
        healthy: "In Ordnung",
        attention: "Braucht Aufmerksamkeit",
        setup: "Wird eingerichtet",
      },
      tileDescriptions: {
        all: "Verbundene Quellen",
        healthy: "Synchronisiert nach Plan",
        attention: "Jemand muss handeln",
        setup: "Noch nicht synchronisiert",
      },
      toolbarLabel: "Quellen filtern",
      searchLabel: "Quellen durchsuchen",
      searchPlaceholder: "Name oder Connector",
      clearSearch: "Suche leeren",
      count: "{count, plural, one {# Quelle} other {# Quellen}}",
      countOf: "{shown} von {total}",
      loading: "Quellen werden geladen",
      tableLabel: "Verbundene Quellen",
      columns: {
        name: "Name",
        connector: "Connector",
        status: "Status",
        lastSuccess: "Zuletzt erfolgreich",
        nextSync: "Nächste Synchronisierung",
      },
      menuLabel: "Aktionen für {name}",
      sortBy: {
        label: "Sortieren nach",
        ascending: "aufsteigend",
        descending: "absteigend",
      },
      menu: {
        open: "Öffnen",
        sync: "Synchronisierung",
        settings: "Einstellungen",
      },
      addSource: "Quelle hinzufügen",
      emptyTitle: "Noch keine Quellen",
      emptyDescription:
        "Füge eine Quelle hinzu, und netrics synchronisiert ihre Daten regelmäßig.",
      filteredTitle: "Keine Quelle passt",
      filteredDescription:
        "Keine Quelle passt zu diesem Filter und dieser Suche.",
      clearFilters: "Filter zurücksetzen",
      pagesLabel: "Seiten der Quellen",
      range: "{from}–{to} von {total}",
      previous: "Zurück",
      next: "Weiter",
      page: "Seite {page}",
      nextSyncPaused: "Pausiert",
      notices: {
        deleted: "Verbindung gelöscht",
        deletedDetail:
          "Die Daten und der Synchronisierungsverlauf der Quelle sind entfernt. Dashboards, die sie gezeigt haben, sagen, dass die Verbindung fehlt.",
        reauthorized: "{name} neu verbunden",
        reauthorizedDetail:
          "Die Synchronisierung läuft sofort weiter; die bisher gesammelten Daten bleiben.",
        disconnected: "Verbindung zu {name} getrennt",
        disconnectedRevoked:
          "netrics hat keinen Zugriff mehr auf dein {name}-Konto.",
        disconnectedKept:
          "Der Zugriff bleibt in deinem {name}-Konto eingetragen, solange andere netrics-Verbindungen ihn nutzen.",
        keyRemoved: "Verbindung gelöscht",
        keyRemovedShared:
          "Andere Verbindungen nutzen ihren Schlüssel noch: Lass ihn in {name}, bis die letzte davon gelöscht ist.",
        keyRemovedSharedUnnamed:
          "Andere Verbindungen nutzen ihren Schlüssel noch: Lass ihn beim Anbieter, bis die letzte davon gelöscht ist.",
      },
      banners: {
        dismiss: "Schließen",
        oauthFailed: "Nicht mit {name} verbunden",
        disconnectUnconfirmed: "Getrennt, von {name} nicht bestätigt",
        disconnectUnconfirmedDetail:
          "Damit netrics sicher keinen Zugriff mehr hat, entferne es aus den Apps mit Zugriff auf dein {name}-Konto.",
        openPermissions: "{name}-Kontoberechtigungen öffnen",
        keyRemoved: "Verbindung gelöscht",
        keyRemovedNamed:
          "Die Kopie ihres {name}-Schlüssels bei netrics ist gelöscht, der Schlüssel selbst bleibt gültig, bis du ihn widerrufst.",
        keyRemovedUnnamed:
          "Die Kopie ihres Anbieter-Schlüssels bei netrics ist gelöscht, der Schlüssel selbst bleibt gültig, bis du ihn widerrufst.",
        keyRemovedAppleAds:
          "Die Kopie ihres privaten Schlüssels bei netrics ist gelöscht. Entfern jetzt den öffentlichen Schlüssel unter Account Settings → API in Apple Ads, es sei denn, eine andere Verbindung nutzt denselben Schlüssel.",
        revokeAtProvider: "Beim Anbieter widerrufen",
        revokeIn: "In {name} widerrufen",
        openAppleAds: "Apple Ads öffnen",
      },
    },
    syncHealth: {
      description:
        "Jede Synchronisierung der Quellen dieses Workspace, die neueste zuerst.",
      tilesLabel: "Nach Ergebnis filtern",
      tiles: {
        runs: "Läufe",
        sourcesFailing: "Quellen mit Fehlern",
        sourcesFailingDescription:
          "Mit einem fehlgeschlagenen Lauf in diesem Zeitraum",
      },
      toolbarLabel: "Läufe filtern",
      rangeFilter: "Zeitraum",
      ranges: {
        "24h": "Letzte 24 Stunden",
        "7d": "Letzte 7 Tage",
        "30d": "Letzte 30 Tage",
      },
      sourceFilter: "Quelle",
      allSources: "Alle Quellen",
      loading: "Läufe werden geladen",
      count: "{count, plural, one {# Lauf} other {# Läufe}}",
      tableLabel: "Synchronisierungsläufe",
      columns: {
        source: "Quelle",
        result: "Ergebnis",
        mode: "Modus",
        started: "Gestartet",
        duration: "Dauer",
        rows: "Geschriebene Zeilen",
      },
      results: {
        succeeded: "Erfolgreich",
        failed: "Fehlgeschlagen",
        running: "Läuft",
        rateLimited: "Limit erreicht",
      },
      modes: {
        incremental: "Inkrementell",
        backfill: "Nachladen",
      },
      duration: {
        seconds: "{s} s",
        minutes: "{m} Min. {s} s",
        hours: "{h} Std. {m} Min.",
      },
      pagesLabel: "Seiten der Läufe",
      range: "{from}–{to} von {total}",
      previous: "Zurück",
      next: "Weiter",
      page: "Seite {page}",
      noSourcesTitle: "Noch keine Quellen",
      noSourcesDescription:
        "Verbinde eine Quelle, dann erscheint hier jede ihrer Synchronisierungen.",
      addSource: "Quelle hinzufügen",
      noRunsTitle: "Keine Läufe in diesem Zeitraum",
      noRunsDescription:
        "Wähle einen längeren Zeitraum oder warte auf die nächste geplante Synchronisierung der Quellen.",
      noRunsLongestDescription:
        "Keine Quelle hat in den letzten 30 Tagen synchronisiert. Jeder Lauf erscheint hier, sobald eine es tut.",
      filteredTitle: "Keine passenden Läufe",
      filteredDescription: "Kein Lauf passt zu diesen Filtern.",
      clearFilters: "Filter zurücksetzen",
    },
    connectionPage: {
      breadcrumbLabel: "Brotkrümelnavigation",
      moreActions: "Weitere Aktionen",
      tabsLabel: "Bereiche der Quelle",
      tabs: {
        overview: "Übersicht",
        datasets: "Datensätze",
        sync: "Synchronisierung",
        settings: "Einstellungen",
      },
      tabLoading: "{tab} wird geladen",
      loading: "Die Quelle wird geladen",
      menu: {
        reloadHistory: "Verlauf neu laden",
        disconnect: "Trennen …",
        delete: "Verbindung löschen …",
      },
      reasons: {
        cannotUpdate:
          "Deine Rolle kann Quellen nicht ändern. Frag eine Person mit der Rolle Inhaber, Admin oder Bearbeiter.",
        cannotDelete:
          "Deine Rolle kann Quellen nicht entfernen. Frag eine Person mit der Rolle Inhaber oder Admin.",
        finishSetupFirst:
          "Schließ zuerst die Einrichtung ab: Bis dahin wird nichts synchronisiert.",
        signInFirst:
          "Melde dich zuerst erneut an: Die Synchronisierung wartet darauf.",
        repairSignInFirst:
          "Repariere zuerst die Anmeldung: Die Synchronisierung wartet darauf.",
        reconnectFirst:
          "Verbinde zuerst {name} neu: Die Synchronisierung wartet darauf.",
      },
      problems: {
        setupTitle: "Einrichtung abschließen",
        setupDetail:
          "Diese Quelle ist angemeldet, synchronisiert aber nichts, bis ihre Einstellungen gespeichert sind.",
        setupDetailCustomApi:
          "Melde dich an, um die Einrichtung abzuschließen: Bis dahin wird nichts synchronisiert.",
        setupDetailReconnect:
          "Verbinde sie neu und speichere ihre Einstellungen, um die Einrichtung abzuschließen: Bis dahin wird nichts synchronisiert.",
        setupAction: "Einrichtung abschließen",
        fixKey: "Neuen {name}-Schlüssel hochladen",
        fixToken: "Neuen Token eingeben",
        fixLogin: "Anmeldung erneut eingeben",
        signInAgain: "Erneut anmelden",
        reloadHistory: "Verlauf neu laden",
        outageTitle:
          "{count, plural, one {Die letzte Synchronisierung ist fehlgeschlagen} other {Die letzten # Synchronisierungen sind fehlgeschlagen}}",
        outageSince: "Fehlgeschlagen seit {time}.",
        outageLastError: "Letzter Fehler",
        outageRetry: "netrics versucht es weiter. Nächster Versuch: {time}.",
        outageRetryDue:
          "netrics versucht es weiter. Der nächste Versuch steht jetzt an.",
        outageNever:
          "Seit der Verbindung {time} ist keine Synchronisierung gelungen.",
        outageAdvice:
          "Hat der Anbieter eine Störung, ist nichts zu tun. Sonst versuche es jetzt erneut und sieh dir die Fehler in den Läufen an.",
        seeRuns: "Läufe ansehen",
      },
      notices: {
        setupFinished: "Einrichtung abgeschlossen",
        updated: "Aktualisierung abgeschlossen",
      },
      tilesLabel: "Auf einen Blick",
      tiles: {
        lastSuccess: "Letzte erfolgreiche Synchronisierung",
        rows: "Zeilen",
        rowsInDatasets:
          "In {count, plural, one {# Datensatz} other {# Datensätzen}}",
        rowsLastRun:
          "Von der letzten erfolgreichen Synchronisierung geschrieben",
        interval: "Intervall",
        nextSync: "Nächste Synchronisierung",
        intervalDefault: "Standard",
        intervalChosen: "Für diese Verbindung gewählt",
        intervalRaised: "Minimum des Connectors, länger als das gewählte",
        paused: "Pausiert",
      },
      account: {
        title: "Konto",
      },
      about: {
        title: "Über diese Quelle",
      },
      runs: {
        title: "Letzte Läufe",
        description: "Die fünf neuesten Synchronisierungen dieser Quelle.",
        allRuns: "Alle Läufe",
        tableLabel: "Letzte Synchronisierungsläufe",
        columns: {
          result: "Ergebnis",
          started: "Gestartet",
          mode: "Modus",
          rows: "Geschriebene Zeilen",
        },
      },
      /** Der Tab Datensätze (Plan Task 14). */
      datasets: {
        title: "Datensätze",
        titleStreams: "Streams",
        tableLabel: "Datensätze dieser Quelle",
        tableLabelStreams: "Streams dieser Quelle",
        columns: {
          dataset: "Datensatz",
          stream: "Stream",
          synced: "Synchronisiert",
          rows: "Zeilen",
        },
        switchLabel: "Synchronisieren",
        switchName: "{name} synchronisieren",
        notCollected: "Noch nicht abgerufen",
        historyIncomplete: "Verlauf unvollständig",
        keptFor: "Aufbewahrt: {days, plural, one {# Tag} other {# Tage}}",
        keptForever: "Aufbewahrt bis zur Löschung",
        rowsFailed:
          "Die Zeilenzahlen konnten nicht geladen werden. Lade die Seite neu, um es noch einmal zu versuchen.",
        emptyDescriptionNoMetrics:
          "Diese Quelle hat keine eigenen Datentabellen.",
        menuLabel: "Aktionen für {name}",
        changeRetention: "Aufbewahrung ändern…",
        removeData: "Gespeicherte Daten entfernen…",
        emptyTitle: "Keine Datentabellen",
        emptyDescription:
          "Die Werte dieser Quelle sind Metriken. Die neuesten stehen unter „Neueste Messwerte“.",
        retentionTitle: "Aufbewahrung von {name}",
        retentionDescription:
          "Wie lange netrics die Daten dieser Tabelle aufbewahrt.",
        retentionSaveFailed: "Aufbewahrung nicht gespeichert",
        close: "Schließen",
        observationsTableLabel: "Neueste Messwerte dieser Quelle",
      },
      /** Der Tab Synchronisierung (Plan Task 14). */
      settings: {
        generalTitle: "Allgemein",
        generalDescription:
          "Der Name dieser Quelle, das Projekt, zu dem sie gehört, und was sie liest.",
        name: "Name",
        projectsFailed: "Projekte konnten nicht geladen werden",
        projectsFailedDetail:
          "Das Projekt wird nicht angezeigt und kann erst geändert werden, wenn sie geladen sind. Die anderen Einstellungen funktionieren.",
        environment: "Umgebung",
        signInTitle: "Anmeldung",
        signInDescription:
          "Wie sich netrics für diese Quelle bei {connector} anmeldet. Gespeicherte Geheimnisse werden nie angezeigt.",
        replaceToken: "Token ersetzen",
        saveToken: "Token speichern",
        enterToken: "Gib zuerst das neue Token ein.",
        tokenSaved:
          "Neues Token gespeichert. Die Synchronisierung läuft damit weiter.",
        providerTitle: "Einstellungen für {connector}",
        dangerTitle: "Gefahrenbereich",
        disconnect: "Trennen…",
        delete: "Verbindung löschen…",
        typeName: "Gib zur Bestätigung den Namen der Quelle „{name}“ ein",
        impactPreparations:
          "{count, plural, one {Die Aufbereitung {names} liest} other {Die Aufbereitungen {names} lesen}} ihre Daten.",
        impactModels:
          "{count, plural, one {Das Modell {names} liest} other {Die Modelle {names} lesen}} ihre Daten.",
        impactDashboards:
          "{count, plural, one {Das Dashboard} other {Die Dashboards}} {names} {count, plural, one {zeigt} other {zeigen}} ihre Daten.",
        impactScreens:
          "{count, plural, one {Der Bildschirm} other {Die Bildschirme}} {names} {count, plural, one {zeigt} other {zeigen}} sie.",
        impactHidden:
          "{count, plural, one {# weiteres Element, das du nicht sehen kannst, nutzt} other {# weitere Elemente, die du nicht sehen kannst, nutzen}} sie.",
        impactHiddenUpTo:
          "Bis zu {count, plural, one {# weiteres Element, das du nicht sehen kannst, nutzt} other {# weitere Elemente, die du nicht sehen kannst, nutzen}} sie.",
        openKeys: "{name}-Schlüssel öffnen",
        removeFailed: "Nicht entfernt",
        generalDescriptionBasic:
          "Der Name dieser Quelle und das Projekt, zu dem sie gehört.",
        providerEmpty: "Noch keine Einstellungen gespeichert.",
      },
      sync: {
        scheduleTitle: "Zeitplan",
        every: "Synchronisiert",
        historyTitle: "Verlauf",
        historyDescription:
          "„Verlauf neu laden“ liest die letzten {days, plural, one {# Tag} other {# Tage}} noch einmal vom Anbieter.",
        historyBusy: "Der Verlauf wird gerade geladen.",
        runsTitle: "Synchronisierungsläufe",
        runsDescription:
          "Jede Synchronisierung dieser Quelle, die neueste zuerst.",
        runsTableLabel: "Synchronisierungsläufe dieser Quelle",
      },
    },
    recordSkips: {
      title: "Übersprungene Einträge",
      summary:
        "{stream}: {count, plural, one {# Eintrag} other {# Einträge}} bei der letzten Synchronisierung übersprungen · {time}",
      none: "{stream}: keine Einträge bei der letzten Synchronisierung übersprungen · {time}",
      field:
        "{path} war in {count, plural, one {# Eintrag} other {# Einträgen}} leer oder nicht lesbar",
      help: "Ein Feld, das nicht leer sein darf, überspringt den ganzen Eintrag. Damit diese Einträge bleiben, lass das Feld in einer neuen Version der eigenen API leer sein.",
    },
    itemImages: {
      title: "Bilder",
      summary:
        "{stored, plural, one {# Bild} other {# Bilder}} für {stream} gespeichert · geprüft {time}",
      skipped:
        "{skipped, plural, one {# Bild übersprungen} other {# Bilder übersprungen}}",
      reasons: {
        invalid_url: "Kein gültiger https-Link",
        host_not_allowed: "Host steht nicht in den Bild-Hosts der Definition",
        fetch_failed: "Konnte nicht geladen werden",
        too_large: "Größer als 2 MB",
        unsupported_type: "Kein PNG-, JPEG- oder WebP-Bild",
        invalid_image: "Beschädigt, animiert oder zu viele Pixel",
        quota_exceeded:
          "Der Bildspeicher deines Workspace für eigene APIs ist voll",
      },
    },
  },
};
