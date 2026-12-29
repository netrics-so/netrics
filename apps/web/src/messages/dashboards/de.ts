import type { Catalog } from "@netrics/domain";

import type { dashboardsEn } from "./en";

/** The dashboards page in German; glossary in ../de.ts. */
export const dashboardsDe: Catalog<typeof dashboardsEn> = {
  storeTemplate: {
    googlePlay: "Google Play",
    appStoreConnect: "App Store Connect",
    title: "App-Portfolio",
    subtitle:
      "Downloads, Erlöse und Store-Bewertungen mit gemeinsamen Filtern und bearbeitbaren Kennzahlen.",
    defaultName: "App-Portfolio",
    cachedFallback:
      "Einige App-Listen konnten nicht aktualisiert werden. Bekannte Namen und aufbewahrte Daten bleiben verfügbar; prüfe die betroffene Verbindung, wenn eine App fehlt.",
    appDashboard: "App-Dashboard erstellen",
    useIcon: "App-Icon verwenden",
    iconLoading: "Icon wird geholt …",
    iconsMissing:
      "{count, plural, one {# App-Icon konnte nicht geladen werden.} other {# App-Icons konnten nicht geladen werden.}}",
    iconsRetry: "Erneut versuchen",
    iconsRetrying: "Icons werden geladen …",
    pricingAutoPaid: "Automatisch: kostenpflichtig",
    pricingAutoFree: "Automatisch: kostenlos",
    pricingPaid: "Kostenpflichtig",
    pricingFree: "Kostenlos",
    websiteNone: "Keine Website",
    websiteMissing: "Projekt nicht mehr verfügbar",
    websiteUseNamed: "{name} übernehmen (für {product})",
  },

  developerTemplate: {
    title: "Developer-Portfolio",
    defaultName: "Developer-Portfolio",
    connectors: {
      railway: "Railway",
      vercel: "Vercel",
      "hetzner-cloud": "Hetzner Cloud",
      "http-check": "HTTP-Checks",
      posthog: "PostHog",
      "google-search-console": "Search Console",
      "app-store-connect": "App Store Connect",
      "google-play": "Google Play",
    },
  },
  developerInstall: {
    title: "Developer-Portfolio installieren",
    description:
      "Was nicht läuft, was heute ausgeliefert wurde, die Kosten dieses Monats und aktive Nutzer, mit einer Folie je Projekt. Die Zahlen bleiben bearbeitbare Kennzahlen.",
    back: "Zurück zu Vorlagen",
    stepper: {
      label: "Installationsschritte",
      compact: "Schritt {current} von {total}",
      completed: "erledigt",
      upcoming: "noch nicht begonnen",
      steps: {
        sources: "Quellen",
        review: "Prüfen",
        done: "Fertig",
      },
    },
    footer: {
      back: "Zurück",
      continue: "Weiter",
      create: "Dashboard erstellen",
      creating: "Dashboard wird erstellt…",
    },
    sources: {
      title: "Benenne es und wähle seine Quellen",
      name: "Dashboard-Name",
      nameHelp:
        "Steht auf dem Dashboard und auf jedem Bildschirm, der es zeigt.",
      nameMissing: "Gib einen Namen für das Dashboard ein.",
      label: "Quellen",
      help: "Jede Auswahl funktioniert: Eine Quelle, die du weglässt, lässt nur ihre Zahlen weg. {count, plural, =0 {Keine gewählt} one {# gewählt} other {# gewählt}}, höchstens {max}.",
      tooMany:
        "Wähle höchstens {max} Quellen: Ein Dashboard liest bis zu {max}.",
      none: "Wähle mindestens eine Quelle.",
      noneReady: "Richte zuerst eine Quelle fertig ein.",
      row: "{connector} · {count, plural, one {# Ressource} other {# Ressourcen}} · {project}",
      inProject: "Projekt: {name}",
      noProject: "Kein Projekt",
      pending: "Einrichtung offen",
      pendingReason: "Richte sie fertig ein, bevor du sie wählst.",
      finishSetup: "{name} fertig einrichten",
      loading: "Deine Quellen werden geladen…",
      loadFailed: "Deine Quellen konnten nicht geladen werden.",
      retry: "Erneut versuchen",
      emptyTitle: "Verbinde zuerst eine Quelle",
      emptyText:
        "Das Developer-Portfolio liest Railway, Vercel, Hetzner Cloud, HTTP-Checks, PostHog, Search Console, App Store Connect oder Google Play. Füge eine davon als Quelle hinzu und komm dann über Vorlagen und Developer-Portfolio hierher zurück.",
      emptyNoRole:
        "Das Developer-Portfolio liest Railway, Vercel, Hetzner Cloud, HTTP-Checks, PostHog, Search Console, App Store Connect oder Google Play. Ein Workspace-Editor, Admin oder Inhaber kann eine davon als Quelle hinzufügen.",
      addSource: "Quelle hinzufügen",
    },
    review: {
      title: "Prüfen und erstellen",
      facts: {
        name: "Dashboard",
        sources: "Quellen",
        slides: "Folien",
      },
      source: "{name} ({connector})",
      slidesProjects:
        "Eine Übersicht, danach eine Folie je Projekt: {projects}",
      slidesOverview:
        "Nur die Übersicht: Keine der gewählten Quellen gehört zu einem Projekt.",
      slidesNoProject: "Quellen ohne Projekt zählen nur in der Übersicht.",
      creates: "Was das Erstellen bewirkt",
      createsDashboard:
        "Erstellt das Dashboard „{name}“ und unter Daten & Kennzahlen seine Aufbereitungen und Kennzahlen, veröffentlicht, damit die Zahlen sofort erscheinen.",
      createsReads:
        "Liest, was die gewählten Quellen schon sammeln; an den Quellen selbst ändert sich nichts.",
      createsScreens:
        "Ändert keinen Bildschirm: Das Dashboard erscheint erst auf einem Bildschirm, wenn du es dort zeigst.",
      createsUndo:
        "Alles bleibt änderbar: die Produkte und ihre Folien unter Vorlagen, das Projekt einer Ressource in der Zuordnungstabelle unter Daten, Folien und Widgets im Studio. Löschst du das Dashboard auf seiner Seite, bleiben die Daten.",
      issues: "Bevor du es erstellst",
      issueName: "Gib einen Namen für das Dashboard ein.",
      blocked:
        "{count, plural, one {Fülle zuerst # Angabe aus.} other {Fülle zuerst # Angaben aus.}}",
      failed: "Das Dashboard konnte nicht erstellt werden",
      failedText: "Deine Auswahl bleibt erhalten. {reason}",
      openDashboards: "Dashboards öffnen",
      newSetup: "Neue Einrichtung starten",
    },
    done: {
      title: "{name} ist bereit",
      text: "Das Dashboard hat seine Übersicht und Folien. Füge ein Produkt hinzu, damit seine App, Website, Dienste und Checks eine eigene Folie bekommen. Noch zeigt es kein Bildschirm: Zeig es auf einem, wann du willst.",
      omitted:
        "Ein Dashboard zeigt höchstens 12 Folien und 48 Daten-Widgets, daher erscheinen diese Projekte nur in der Übersicht: {projects}.",
      open: "Dashboard öffnen",
      products: "Produkte hinzufügen",
      another: "Weiteres Developer-Portfolio installieren",
    },
    errors: {
      sourceUnusable:
        "{count, plural, one {{names} lässt sich nicht mehr nutzen. Richte die Quelle fertig ein oder installiere mit den anderen Quellen.} other {{names} lassen sich nicht mehr nutzen. Richte die Quellen fertig ein oder installiere mit den anderen Quellen.}}",
      sourceGone:
        "Eine gewählte Quelle wurde inzwischen gelöscht. Prüfe die Quellen und mach weiter.",
    },
  },
  /** Die Produkte eines Developer-Portfolios (#879; Stufe 3, Plan Task 25). */
  developerProducts: {
    title: "Produkte",
    breadcrumbLabel: "Wo du bist",
    templates: "Vorlagen",
    description:
      "{count, plural, one {# Produkt, jedes mit eigener Folie} other {# Produkte, jedes mit eigener Folie}}",
    add: "Produkt hinzufügen",
    tableLabel: "Produkte",
    product: "Produkt",
    sourceColumn: "{connector} · {source}",
    noResource: "Keines",
    archived: "Archiviert: Seine Folie bleibt, bis du die Verknüpfung aufhebst",
    archivedReason:
      "Dieses Projekt ist archiviert: Stelle es in den Workspace-Einstellungen wieder her, um es zu ändern oder umzubenennen. Die Verknüpfung aufheben geht trotzdem.",
    cannotRename: "Deine Rolle kann Projekte nicht umbenennen.",
    busyReason: "Warte, bis die Dashboards aktualisiert sind.",
    leaveRunning:
      "Die Dashboards werden noch aktualisiert. Trotzdem verlassen? Wie es ausgeht, siehst du dann hier nicht.",
    menuLabel: "Aktionen für {name}",
    change: "Ändern",
    rename: "Umbenennen",
    unlink: "Verknüpfung aufheben",
    emptyTitle: "Noch keine Produkte",
    emptyDescription:
      "Ein Produkt ist ein Projekt des Workspace mit dem, was in jeder Quelle dazugehört: App, Website, Dienste und Checks. Jedes bekommt eine eigene Folie.",
    productGone:
      "Dieses Produkt ist (nicht mehr) mit diesem Dashboard verknüpft, oder es ist archiviert.",
    unlinkTitle: "Verknüpfung von „{name}“ aufheben?",
    unlinkText:
      "Seine Folie verschwindet aus den Dashboards, wenn sie aktualisiert werden, und seine Ressourcen lassen sich wieder verknüpfen. Das Projekt selbst bleibt.",
    unlinkStores:
      "Im App-Portfolio wird das Produkt, das seine Apps verbindet, ebenfalls aufgelöst: Jede App ist wieder ein eigenes Produkt.",
    unlinkConfirm: "Verknüpfung aufheben",
    discardTitle: "Änderungen verwerfen?",
    discardText: "Was du hier gewählt hast, geht verloren.",
    flyout: {
      addTitle: "Produkt hinzufügen",
      editTitle: "{name} ändern",
      addDescription: "Ein Projekt und was in jeder Quelle dazugehört.",
      editDescription: "Was in jeder Quelle dazugehört.",
      project: "Projekt",
      projectNew: "Ein neues Projekt",
      projectExisting: "Ein Projekt dieses Workspace",
      projectName: "Name",
      projectPick: "Projekt",
      projectSearch: "Projekte durchsuchen",
      projectNone: "Kein Projekt passt.",
      projectTaken:
        "Ein Projekt mit diesem Namen gibt es schon: Wähle es unter „Ein Projekt dieses Workspace“.",
      nameMissing: "Gib dem Produkt zuerst einen Namen.",
      cannotCreate:
        "Deine Rolle kann keine Projekte anlegen: Wähle ein Projekt dieses Workspace.",
      resources: "Was dazugehört",
      resourcesHelp:
        "Wähle je Quelle eines oder keines. Vorschläge kommen zuerst von einer passenden Website-Domain, dann von einem passenden Namen; prüfe jeden.",
      resourceSearch: "Suchen",
      resourceNone: "Nichts passt.",
      currentMembers: "Wie bisher: {names}",
      resourceIn: "Jetzt in {project}",
      suggestedDomain: "Vorschlag: gleiche Website-Domain.",
      suggestedName: "Vorschlag: benannt wie das Produkt.",
      alsoStores: "Seine Apps auch im App-Portfolio als ein Produkt verknüpfen",
      saveHelp:
        "Speichern verknüpft sie und bereitet die aktualisierten Dashboards vor, wenn darin nichts zu entscheiden ist; bevor sie auf deine Bildschirme kommen, bestätigst du einmal.",
      save: "Produkt hinzufügen",
      saveChanges: "Änderungen speichern",
      nothingChosen: "Wähle zuerst mindestens eine Ressource.",
      nothingChanged: "Ändere zuerst eine Quelle.",
    },
    renameFlyout: {
      title: "{name} umbenennen",
      description:
        "Benennt das Projekt des Workspace um, seine Folie und, wo seine Apps verknüpft sind, das Produkt im App-Portfolio.",
      name: "Name",
      save: "Umbenennen",
      nameMissing: "Gib zuerst einen Namen ein.",
      nameSame: "Gib zuerst einen neuen Namen ein.",
    },
    notice: {
      working: "Speichere und aktualisiere die Dashboards …",
      saved: "Gespeichert.",
      unlinked: "Die Verknüpfung von {name} ist aufgehoben.",
      needYou:
        "{count, plural, one {Ein Update eines Dashboards braucht dich.} other {# Updates von Dashboards brauchen dich.}}",
      notLinked:
        "{count, plural, one {Die Apps eines App-Portfolios wurden nicht verknüpft.} other {Die Apps von # App-Portfolios wurden nicht verknüpft.}}",
      ready:
        "{count, plural, one {Ein aktualisiertes Dashboard ist bereit zum Veröffentlichen.} other {# aktualisierte Dashboards sind bereit zum Veröffentlichen.}}",
      upToDate: "Die Dashboards waren schon aktuell.",
      publishing: "Veröffentliche die aktualisierten Dashboards …",
      published: "Die aktualisierten Dashboards sind veröffentlicht.",
      notSwitched:
        "{count, plural, one {Bring es über sein Update auf deine Bildschirme.} other {Bring sie über ihre Updates auf deine Bildschirme.}}",
      publishStopped:
        "{count, plural, one {Ein Update eines Dashboards hat vor dem Ende angehalten.} other {# Updates von Dashboards haben vor dem Ende angehalten.}}",
      failed: "Nicht gespeichert: {message}",
      stale:
        "Nicht gespeichert: Die Produkte haben sich inzwischen geändert (in einem anderen Tab oder in der Verknüpfungstabelle unter Daten).",
    },
    lastChange: {
      title: "Letzte Änderung",
      description: "Was die letzte Änderung in jedem Dashboard bewirkt hat.",
      clear: "Ausblenden",
      state: {
        working: "Läuft",
        upToDate: "Aktuell",
        ready: "Bereit zum Veröffentlichen",
        onScreens: "Auf deinen Bildschirmen",
        published: "Veröffentlicht",
        needsYou: "Braucht dich",
        failed: "Nicht verknüpft",
      },
      preparing: "Bereite das Update des Dashboards vor …",
      publishing: "Veröffentliche und wechsle die Bildschirme …",
      store: "Seine Apps sind das Produkt „{product}“.",
      storeUnlinked: "Die Verknüpfung seiner Apps ist aufgehoben.",
      storeFailed: "Die Apps wurden nicht verknüpft ({message}).",
      upToDate: "Das Dashboard war schon aktuell.",
      onScreens: "Das aktualisierte Dashboard ist auf deinen Bildschirmen.",
      copyReady:
        "Das aktualisierte Dashboard ist bereit; bring es über sein Update auf deine Bildschirme.",
      ready:
        "Das Update ist als Entwürfe vorbereitet; noch ist nichts veröffentlicht.",
      drafts:
        "Das Update betrifft einen unveröffentlichten Entwurf von dir; prüfe es dort.",
      decisions: "Das Update braucht eine Entscheidung von dir.",
      stopped: "Das Update hat vor dem Ende angehalten.",
      conflict:
        "Das Update ließ sich nicht anwenden; öffne es, um es noch einmal zu versuchen.",
    },
    decision: {
      one: "{install}: Das Update des Dashboards braucht dich",
      several: "{count} Updates von Dashboards brauchen dich",
      open: "Update öffnen",
      openOf: "Update von {install} öffnen",
    },
    publish: {
      title:
        "Veröffentlichen und die aktualisierten Dashboards auf deine Bildschirme bringen?",
      titleNoSwap: "Die aktualisierten Dashboards veröffentlichen?",
      description:
        "{count, plural, one {Ein Update eines Dashboards ist bereit.} other {# Updates von Dashboards sind bereit.}} Jedes nennt, was das Veröffentlichen ändert.",
      nothing: "Nichts zu veröffentlichen, nur das Dashboard ändert sich.",
      confirm: "Veröffentlichen und wechseln",
      confirmNoSwap: "Veröffentlichen",
      later: "Jetzt nicht",
    },
  },
  dashboardsPage: {
    description:
      "{count, plural, =0 {Noch keine Dashboards} one {# Dashboard} other {# Dashboards}}",
    descriptionInProject:
      "{count, plural, =0 {In {project}} one {# Dashboard in {project}} other {# Dashboards in {project}}}",
    activeProjectMeta: "In {project}",
    newDashboard: "Neues Dashboard",
    newGone: "Diese Art, ein Dashboard zu beginnen, gibt es nicht.",
    list: "Dashboards",
    tilesLabel: "Zeigen",
    tiles: {
      all: "Alle",
      onscreens: "Auf Bildschirmen",
      notshown: "Nicht gezeigt",
      update: "Update verfügbar",
      archived: "Archiviert",
    },
    tileDescriptions: {
      all: "Alle Dashboards hier",
      onscreens: "Von mindestens einem Bildschirm gezeigt",
      notshown: "Noch auf keinem Bildschirm",
      update: "Ihre Vorlage hat eine neuere Version",
      archived: "Aufbewahrt, solange die aktualisierte Kopie läuft",
    },
    loading: "Dashboards werden geladen …",
    toolbarLabel: "Dashboards finden",
    searchLabel: "Dashboards durchsuchen",
    searchPlaceholder: "Nach Namen suchen",
    clearSearch: "Suche leeren",
    sortLabel: "Sortieren nach",
    sort: { changed: "Zuletzt geändert", name: "Name", screens: "Bildschirme" },
    count: "{count, plural, one {# Dashboard} other {# Dashboards}}",
    countOf: "{shown} von {total}",
    card: {
      archivedOther:
        "Von einem Vorlagen-Update archiviert. Es ist schreibgeschützt.",
      description:
        "{count, plural, one {# Folie} other {# Folien}} · Geändert {time}",
      onScreens:
        "{count, plural, one {Auf # Bildschirm} other {Auf # Bildschirmen}}",
      notShown: "Nicht gezeigt",
      archived: "Archiviert",
    },
    moreActions: "Weitere Aktionen",
    browseTemplates: "Vorlagen ansehen",
    installsFailed: {
      title: "Vorlagen-Updates konnten nicht geladen werden",
      text: "Alle Dashboards sind aufgeführt; welche Vorlage ein Update hat und der Weg zurück für archivierte erscheinen wieder, sobald sie laden. Lade die Seite neu, um es noch einmal zu versuchen.",
    },
    installsFailedArchived: {
      title: "Vorlagen-Updates konnten nicht geladen werden",
      text: "Dieses Dashboard ist archiviert; der Weg zu seinem Update erscheint wieder, sobald sie laden. Lade die Seite neu, um es noch einmal zu versuchen.",
    },
    menuLabel: "Aktionen für {name}",
    menu: {
      open: "Öffnen",
      studio: "Im Studio öffnen",
      screens: "Auf Bildschirmen zeigen",
      tv: "TV-Modus",
      duplicate: "Duplizieren",
      delete: "Löschen",
      switchBack: "Zurückwechseln",
    },
    duplicating: "{name} wird dupliziert …",
    duplicated: "{name} ist dupliziert.",
    open: "Öffnen",
    deleting: "{name} wird gelöscht …",
    deleteTitle: "„{name}“ löschen?",
    deleteOnScreens:
      "{count, plural, one {Der Bildschirm, der es zeigt, zeigt dann nichts mehr.} other {Die # Bildschirme, die es zeigen, zeigen dann nichts mehr.}} Das lässt sich nicht rückgängig machen.",
    deleteNotShown:
      "Kein Bildschirm zeigt es. Das lässt sich nicht rückgängig machen.",
    deleteScreensUnknown:
      "Jeder Bildschirm, der es zeigt, zeigt dann nichts mehr. Das lässt sich nicht rückgängig machen.",
    deleteConfirm: "Dashboard löschen",
    deleted: "{name} ist gelöscht.",
    empty: {
      title: "Noch keine Dashboards",
      text: "Ein Dashboard ist eine Reihe von Folien mit deinen Zahlen, die auf deinen Bildschirmen läuft. Beginne leer oder mit deinen Quellen.",
      readOnly:
        "In diesem Workspace hat noch niemand ein Dashboard angelegt. Deine Rolle kann Dashboards ansehen, aber nicht anlegen.",
      hiddenInArchived:
        "{count, plural, one {# Dashboard liegt in einem archivierten Projekt.} other {# Dashboards liegen in archivierten Projekten.}}",
    },
    emptyProject: {
      title: "Noch keine Dashboards in {project}",
      text: "Dashboards anderer Projekte findest du im Menü unter Alle Projekte.",
      readOnly:
        "Dashboards anderer Projekte findest du im Menü unter Alle Projekte. Deine Rolle kann Dashboards ansehen, aber nicht anlegen.",
    },
    filteredTitle: "Keine passenden Dashboards",
    filteredDescription:
      "Versuch einen anderen Namen oder zeig alle Dashboards.",
    clearFilters: "Filter zurücksetzen",
    projects: {
      summary: "Projekte verwalten",
      overview:
        "Projekte: {active, plural, =0 {keine aktiven} other {# aktiv}}{archived, plural, =0 {} other { · # archiviert}}.",
      archived: "Archiviert",
      savedTo: "In {name} gespeichert",
      savedNone: "Gespeichert: kein Projekt",
      project: "Projekt",
      noProject: "Kein Projekt",
    },
  },
  showOnScreens: {
    title: "Auf Bildschirmen zeigen",
    description: "Wähle die Bildschirme, die {name} zeigen.",
    intro:
      "Ein Bildschirm zeigt immer nur ein Dashboard: Hakst du ihn hier an, zeigt er dieses statt des bisherigen.",
    screens: "Bildschirme",
    loading: "Bildschirme werden geladen …",
    loadFailed: "Die Bildschirme konnten nicht geladen werden",
    empty: {
      title: "Noch keine Bildschirme",
      text: "Ein Bildschirm ist ein Fernseher, Kiosk oder Tablet, das ein Dashboard zeigt. Kopple einen, dann kann er {name} zeigen.",
      pair: "Bildschirm koppeln",
    },
    row: {
      showsOther: "Zeigt jetzt {name}",
      showsAnother: "Zeigt jetzt ein anderes Dashboard",
      showsNone: "Zeigt jetzt kein Dashboard",
      leaves: "Zeigt nach dem Speichern kein Dashboard",
    },
    limitRemoved: "Seine Beschränkung auf {limit} wird entfernt",
    save: "Speichern",
    saveCount:
      "{count, plural, =0 {Auf keinem Bildschirm zeigen} one {Auf # Bildschirm zeigen} other {Auf # Bildschirmen zeigen}}",
    saving: "Bildschirme für {name} werden geändert …",
    saved:
      "{count, plural, =0 {{name} ist jetzt auf keinem Bildschirm} one {{name} ist jetzt auf # Bildschirm} other {{name} ist jetzt auf # Bildschirmen}}",
    partial:
      "{done} von {total, plural, one {# Bildschirm} other {# Bildschirmen}} geändert",
    willShow: "{screen} zeigt dann {dashboard}",
    willShowNone: "{screen} zeigt dann kein Dashboard",
    outstanding:
      "Noch nicht gespeichert: {list}. Speichere noch einmal, um es zu versuchen.",
    nothingLeft:
      "Es ist nichts mehr zu speichern: Die Bildschirme sind so, wie du sie gewählt hast.",
    unread:
      "Die Bildschirme konnten nicht neu gelesen werden, die Liste ist also vielleicht nicht aktuell. Beim nächsten Speichern werden sie zuerst gelesen.",
    repeated: "Das Ändern von {name} schlug wieder aus demselben Grund fehl",
    repeatedText:
      "Noch einmal speichern hilft gerade nicht. Ändere deine Auswahl oder schließe und versuche es später.",
    revoked: "Inzwischen widerrufen und deshalb ausgelassen: {names}",
    gone: {
      title: "{name} wurde inzwischen archiviert oder gelöscht",
      text: "Seine Bildschirme lassen sich hier nicht mehr wählen. Bildschirme, die vorher geändert wurden, bleiben geändert.",
    },
    discardTitle: "Deine Auswahl der Bildschirme verwerfen?",
    discardText: "Die Bildschirme zeigen weiter, was sie jetzt zeigen.",
    notFound: "Dieses Dashboard gibt es nicht mehr.",
    noAccess:
      "Nur Inhaber und Admins wählen, welche Bildschirme ein Dashboard zeigen.",
  },
  storeUpdate: {
    badge: "Update verfügbar",
    studioAvailable: "Die Vorlage hat ein Update für dieses Dashboard.",
    studioCopy:
      "Das ist die aktualisierte Kopie. Vergleiche sie mit dem Original und nutze sie dann auf deinen Bildschirmen.",
    studioArchivedCopy:
      "Diese aktualisierte Kopie ist archiviert, weil du zurückgewechselt hast. Nutze sie über die Update-Seite wieder.",
    studioArchived:
      "Archiviert, solange die aktualisierte Kopie auf deinen Bildschirmen läuft. Wechsle zurück, um es wieder zu nutzen und zu bearbeiten.",
    review: "Update prüfen",
    changeApps: "Apps ändern",
    openUpdate: "Update öffnen",
    dataBanner: "Vorlagen-Update für {name}",
    dataProgress:
      "{count, plural, one {# Entwurf aus dem Vorlagen-Update wartet auf die Veröffentlichung.} other {# Entwürfe aus dem Vorlagen-Update warten auf die Veröffentlichung.}}",
    dataMark: "Update",
    copyChip: "Aktualisierte Kopie",
    progressChip: "Update läuft",
    /** What an update calls for (updateAction), wherever it is offered. */
    actions: {
      review: "Update prüfen",
      continue: "Update fortsetzen",
    },
    previousUpdate: "Vorheriges Update: zurückwechseln oder erneut verwenden",
    bulk: {
      label:
        "{count, plural, one {# Teil zum Entfernen vorgeschlagen} other {# Teile zum Entfernen vorgeschlagen}}",
      removeAll: "Alle vorgeschlagenen entfernen",
      keepAll: "Alle behalten",
    },
    withWidgets:
      "{count, plural, one {Gilt auch für sein Widget: {names}} other {Gilt auch für seine # Widgets: {names}}}",
    title: "{name} aktualisieren",
    back: "Zurück zu den Vorlagen",
    versions: "Vorlagenversion {from} → {to}",
    appsChanged:
      "Vorlagenversion {version}: Die App-Folien folgen deinen Apps und ihren Einstellungen.",
    unavailableTitle: "Für dieses Dashboard sind keine Updates verfügbar",
    unavailable:
      "Es wurde eingerichtet, bevor Vorlagen Versionen hatten, und eine seiner Store-Verbindungen wurde seitdem gelöscht. Deshalb kann netrics deine Änderungen nicht von denen der Vorlage unterscheiden. Das Dashboard funktioniert weiter wie bisher.",
    upToDate: "Dieses Dashboard ist auf dem Stand seiner Vorlage.",
    scopeIntro:
      "Nichts ändert sich, bevor du es sagst. Was sich aus deinen Apps ergibt, wird aus deinen Apps neu erzeugt; wir fragen nur dort, wo du etwas geändert hast. Datenänderungen werden Entwürfe, die du in den Dateneinstellungen veröffentlichst; ein neuer App-Filter kommt als aktualisierte Dashboard-Kopie, die du vergleichst, bevor sie auf deine Bildschirme kommt.",
    intro:
      "Nichts ändert sich, bevor du es willst. Datenänderungen werden zu Entwürfen, die du in den Dateneinstellungen veröffentlichst. Dashboard-Änderungen kommen als aktualisierte Kopie, die du vergleichst, bevor sie auf deine Bildschirme kommt; dein Original wird archiviert, damit du zurückwechseln kannst.",
    reviewTitle: "Änderungen prüfen",
    stepper: {
      label: "Schritte des Updates",
      compact: "Schritt {current} von {total}",
      finished: "Alle Schritte erledigt",
      done: "erledigt",
      upcoming: "noch nicht verfügbar",
      review: "Prüfen",
      publish: "Veröffentlichen",
      copy: "Kopie erstellen",
      compare: "Vergleichen",
      switch: "Bildschirme wechseln",
    },
    issues: {
      title: "Bevor du weitermachst",
      decide: "Wähle, was mit {item} in {record} passiert.",
      detach: "Bestätige, dass {record} abgelöst wird.",
    },
    steps: {
      label: "Fortschritt",
      publish: "Datenentwürfe veröffentlichen",
    },
    summary: {
      measures: {
        changed:
          "{count, plural, one {# Kennzahl geändert} other {# Kennzahlen geändert}}",
        added:
          "{count, plural, one {# Kennzahl hinzugefügt} other {# Kennzahlen hinzugefügt}}",
        removed:
          "{count, plural, one {# Kennzahl entfernt} other {# Kennzahlen entfernt}}",
      },
      steps: {
        changed:
          "{count, plural, one {# Schritt geändert} other {# Schritte geändert}}",
        added:
          "{count, plural, one {# Schritt hinzugefügt} other {# Schritte hinzugefügt}}",
        removed:
          "{count, plural, one {# Schritt entfernt} other {# Schritte entfernt}}",
      },
      widgets: {
        changed:
          "{count, plural, one {# Widget geändert} other {# Widgets geändert}}",
        added:
          "{count, plural, one {# Widget hinzugefügt} other {# Widgets hinzugefügt}}",
        removed:
          "{count, plural, one {# Widget entfernt} other {# Widgets entfernt}}",
      },
      changed: "{count} geändert",
      added: "{count} hinzugefügt",
      removed: "{count} entfernt",
      conflicts: "{count} zu entscheiden",
      removals: "{count} zum Entfernen vorgeschlagen",
      none: "Keine Änderungen an Kennzahlen, Schritten oder Widgets",
    },
    scopeNote:
      "{count, plural, one {# Teil folgt} other {# Teile folgen}} deiner App-Auswahl (die zusammengeführten App-Daten und der App-Filter). Sie werden aus deinen Apps neu erzeugt, nicht geprüft.",
    groups: {
      choose: "Deine Entscheidung",
      removal: "Zum Entfernen vorgeschlagen",
      template: "Aus der Vorlage",
      customer: "Von dir behalten",
    },
    kinds: {
      preparation: "Aufbereitung",
      model: "Kennzahlen",
      dashboard: "Dashboard",
    },
    newRecord: "Neu in dieser Version",
    unpublishedDraft: "Enthält deine unveröffentlichten Änderungen",
    useTemplate: "Version der Vorlage übernehmen",
    keepMine: "Meine behalten",
    remove: "Entfernen",
    keep: "Behalten",
    detach: "Ablösen (bleibt unter Daten & Kennzahlen)",
    templateValue: "Vorlage: {text}",
    yourValue: "Deine: {text}",
    absent: "entfernt",
    change: {
      added: "hinzugefügt",
      changed: "geändert",
      removed: "entfernt",
    },
    why: {
      both: "Du und die Vorlage habt das beide geändert.",
      templateRemoved: "Die Vorlage hat das entfernt; du hattest es geändert.",
      customerRemoved: "Du hast das entfernt; die Vorlage hat es geändert.",
      bothAdded:
        "Du und die Vorlage habt das beide hinzugefügt, aber unterschiedlich.",
      removedDataset:
        "Wenn du die Version der Vorlage übernimmst, kommt {dataset} zurück, das du aus diesen Kennzahlen entfernt hast.",
      removedDatasetUnknown:
        "Wenn du die Version der Vorlage übernimmst, kommen Daten zurück, die du aus diesen Kennzahlen entfernt hast.",
      scopeRemoval:
        "Diese Verbindung gehört nicht mehr zum Dashboard. Ihre Aufbereitung wird von der Vorlage abgelöst und bleibt mit deinen Änderungen unter Daten & Kennzahlen; sie wird nie gelöscht.",
      proposeRemoval:
        "Die neue Vorlage hat das nicht mehr. Du hast es nie geändert: Entferne es oder behalte es als deins.",
    },
    item: {
      measure: "Kennzahl {name} · {how}",
      dimension: "Dimension {name}",
      step: "{type} · {name}",
      stepUnnamed: "{type}",
      output: "Ergebnis {name}",
      relationship: "Eine Beziehung zwischen Datensätzen",
      widget: "Widget {title} · {type}",
      widgetUntitled: "Widget {type}",
      filter: "Gemeinsamer Filter {name}",
      slide: "Folie {name}",
      slideUntitled: "Eine Folie",
      setting: "Dashboard-Einstellung {name}",
      formula: "Formel",
      rolling: "gleitendes Fenster",
      period_offset: "früherer Zeitraum",
      other: "berechnet",
    },
    widgetTypes: {
      measure: "Kennzahl",
      metric: "Metrik",
      line: "Liniendiagramm",
      bar: "Balkendiagramm",
      table: "Tabelle",
      compare: "Vergleich",
      gauge: "Tacho",
      image: "Bild",
      text: "Text",
      clock: "Uhr",
      status: "Status",
      countdown: "Countdown",
      review: "Bewertung",
      widget: "Widget",
    },
    changes: {
      column: {
        added: "{count, plural, one {# neue Spalte} other {# neue Spalten}}",
        changed:
          "{count, plural, one {# geänderte Spalte} other {# geänderte Spalten}}",
        removed:
          "{count, plural, one {# Spalte entfernt} other {# Spalten entfernt}}",
      },
      step: {
        added:
          "{count, plural, one {# neuer Verarbeitungsschritt} other {# neue Verarbeitungsschritte}}",
        changed:
          "{count, plural, one {# geänderter Verarbeitungsschritt} other {# geänderte Verarbeitungsschritte}}",
        removed:
          "{count, plural, one {# Verarbeitungsschritt entfernt} other {# Verarbeitungsschritte entfernt}}",
      },
      result: {
        added:
          "{count, plural, one {# neues Ergebnis} other {# neue Ergebnisse}}",
        changed:
          "{count, plural, one {# geändertes Ergebnis} other {# geänderte Ergebnisse}}",
        removed:
          "{count, plural, one {# Ergebnis entfernt} other {# Ergebnisse entfernt}}",
      },
      measure: {
        added:
          "{count, plural, one {# neue Kennzahl} other {# neue Kennzahlen}}",
        changed:
          "{count, plural, one {# geänderte Kennzahl} other {# geänderte Kennzahlen}}",
        removed:
          "{count, plural, one {# Kennzahl entfernt} other {# Kennzahlen entfernt}}",
      },
      dimension: {
        added:
          "{count, plural, one {# neue Dimension} other {# neue Dimensionen}}",
        changed:
          "{count, plural, one {# geänderte Dimension} other {# geänderte Dimensionen}}",
        removed:
          "{count, plural, one {# Dimension entfernt} other {# Dimensionen entfernt}}",
      },
      widget: {
        added: "{count, plural, one {# neues Widget} other {# neue Widgets}}",
        changed:
          "{count, plural, one {# geändertes Widget} other {# geänderte Widgets}}",
        removed:
          "{count, plural, one {# Widget entfernt} other {# Widgets entfernt}}",
      },
      slide: {
        added: "{count, plural, one {# neue Folie} other {# neue Folien}}",
        changed:
          "{count, plural, one {# geänderte Folie} other {# geänderte Folien}}",
        removed:
          "{count, plural, one {# Folie entfernt} other {# Folien entfernt}}",
      },
      filter: {
        added:
          "{count, plural, one {# neuer gemeinsamer Filter} other {# neue gemeinsame Filter}}",
        changed:
          "{count, plural, one {# geänderter gemeinsamer Filter} other {# geänderte gemeinsame Filter}}",
        removed:
          "{count, plural, one {# gemeinsamer Filter entfernt} other {# gemeinsame Filter entfernt}}",
      },
      other: {
        added:
          "{count, plural, one {# weitere Änderung} other {# weitere Änderungen}}",
        changed:
          "{count, plural, one {# weitere Änderung} other {# weitere Änderungen}}",
        removed:
          "{count, plural, one {# weitere Änderung} other {# weitere Änderungen}}",
      },
      fromTemplate: "Aus der Vorlage: {changes}",
      kept: "{count, plural, one {Deine eigene Änderung bleibt erhalten.} other {Deine # eigenen Änderungen bleiben erhalten.}}",
      details: "Änderungen im Detail anzeigen ({count})",
      times: "×{count}",
    },
    confirm: {
      cancel: "Abbrechen",
      swapTitle: "Aktualisiertes Dashboard nutzen?",
      swapBackTitle: "Zu deinem Original zurückwechseln?",
      closeTitle: "Dieses Update abbrechen?",
    },
    decided: "{done} von {total} entschieden",
    apply: "Als Entwürfe anwenden",
    applying: "Wird angewendet …",
    applyReason:
      "{count, plural, one {Entscheide zuerst noch über # Eintrag.} other {Entscheide zuerst noch über # Einträge.}}",
    applyReasonFailed:
      "Das Update konnte nicht geladen werden. Versuch es zuerst erneut.",
    nothingToDecide: "Du musst nichts entscheiden.",
    reloaded:
      "Das Update hat sich geändert, seit du es geöffnet hast, deshalb wurde die Prüfung neu geladen. Prüf deine Entscheidungen und wende es dann erneut an.",
    loading: "Update wird geladen …",
    retry: "Erneut versuchen",
    done: {
      applied: "Als Entwürfe angewendet. Veröffentliche sie als Nächstes.",
      published: "Alle Entwürfe sind veröffentlicht.",
      copy: "Aktualisierte Kopie erstellt. Vergleiche sie als Nächstes im Studio.",
      swap: "Bildschirme auf das aktualisierte Dashboard verschoben.",
      swapBack: "Bildschirme zurück auf dein Original verschoben.",
      close:
        "Update abgebrochen. Seine Entwürfe bleiben als normale Entwürfe erhalten.",
    },
    progress: {
      confirmSwapUnknown:
        "Alle Bildschirme, die das Original zeigen, auf das aktualisierte Dashboard verschieben? Das Original wird archiviert, und du kannst zurückwechseln.",
      confirmSwapBackUnknown:
        "Alle Bildschirme, die die aktualisierte Kopie zeigen, zurück auf dein Original verschieben? Die aktualisierte Kopie wird archiviert, und du kannst sie wieder nutzen.",
      viewArchivedCopy: "Archivierte aktualisierte Kopie ansehen",
      confirmSwap:
        "{count, plural, =0 {Das aktualisierte Dashboard nutzen? Noch kein Bildschirm zeigt das Original.} one {# Bildschirm ({screens}) auf das aktualisierte Dashboard verschieben?} other {# Bildschirme ({screens}) auf das aktualisierte Dashboard verschieben?}} Das Original wird archiviert, und du kannst zurückwechseln.",
      confirmSwapBack:
        "{count, plural, =0 {Zu deinem Original zurückwechseln?} one {# Bildschirm ({screens}) zurück auf dein Original verschieben?} other {# Bildschirme ({screens}) zurück auf dein Original verschieben?}} Die aktualisierte Kopie wird archiviert, und du kannst sie wieder nutzen.",
      publishIntro:
        "Veröffentliche alle Entwürfe in der angezeigten Reihenfolge, nach einem Blick darauf, was davon abhängt; jeder liest die Entwürfe darüber. Oder öffne einen Entwurf in den Dateneinstellungen, um ihn dort in der Vorschau zu prüfen und zu veröffentlichen.",
      publishAll: "Alle der Reihe nach veröffentlichen",
      publishingAll: "Wird veröffentlicht …",
      publishAllName:
        "{count, plural, one {den Entwurf dieses Updates} other {die # Entwürfe dieses Updates}}",
      publishFailed: "Veröffentlichen bei {name} angehalten",
      publishDone:
        "{count, plural, =0 {Kein Entwurf darüber ist veröffentlicht.} one {Der Entwurf darüber ist veröffentlicht.} other {Die # Entwürfe darüber sind veröffentlicht.}}",
      publishFix:
        "Behebe das Problem in den Dateneinstellungen und veröffentliche dann den Rest.",
      publishAgain:
        "Veröffentliche erneut alle der Reihe nach, um die Änderungen zu prüfen.",
      publishedAll:
        "Alle Entwürfe sind veröffentlicht, und deine Daten lesen sie jetzt. Hier ist nichts mehr zu tun.",
      noDrafts: "Dieses Update ändert keine Daten.",
      draftsLabel:
        "Entwürfe dieses Updates, in der Reihenfolge der Veröffentlichung",
      columns: { item: "Entwurf", kind: "Art", state: "Status" },
      published: "Veröffentlicht",
      draft: "Noch nicht veröffentlicht",
      stale: "Erneut veröffentlichen",
      staleDetail:
        "Er wurde vor den Entwürfen darüber veröffentlicht und liest noch deren frühere Versionen.",
      openDraft: "In den Dateneinstellungen öffnen",
      busyReason: "Warte, bis der laufende Schritt fertig ist.",
      stepDone: "Erledigt",
      liveOriginal: "Deine Bildschirme zeigen das Original.",
      checkAgain: "Erneut prüfen",
      copyWaiting:
        "Veröffentliche zuerst alle Entwürfe: Das aktualisierte Dashboard zeigt nur veröffentlichte Daten.",
      createCopy: "Aktualisiertes Dashboard erstellen",
      creating: "Wird erstellt …",
      copyHint:
        "Eine Kopie von {name} mit den Änderungen der Vorlage und deinen Entscheidungen. Sie ist auf keinem Bildschirm, bis du sie nutzt.",
      copyCreated: "Aktualisierte Kopie erstellt.",
      noDashboards: "Dieses Update ändert kein Dashboard.",
      openCopy: "Aktualisierte Kopie im Studio öffnen",
      openOriginal: "Original öffnen",
      afterCopy: "Verfügbar, sobald das aktualisierte Dashboard existiert.",
      compareHint:
        "Vergleiche die Kopie mit deinem Original. Änderungen, die du an der Kopie machst, bleiben erhalten.",
      screens:
        "{count, plural, =0 {Noch kein Bildschirm zeigt dieses Dashboard.} one {Verschiebt # Bildschirm: {screens}} other {Verschiebt # Bildschirme: {screens}}}",
      swap: "Auf meinen Bildschirmen nutzen",
      switchScreens:
        "{count, plural, =0 {Aktualisiertes Dashboard nutzen} one {# Bildschirm wechseln} other {# Bildschirme wechseln}}",
      swapping: "Bildschirme werden verschoben …",
      swapHint:
        "Alle Bildschirme wechseln in einem Schritt. Das Original wird archiviert, nicht gelöscht.",
      swapCannot:
        "Ein Admin oder Inhaber des Workspaces kann Bildschirme verschieben.",
      copyCannot:
        "Ein Bearbeiter, Admin oder Inhaber des Workspaces kann das aktualisierte Dashboard erstellen.",
      swapped:
        "Das aktualisierte Dashboard läuft auf deinen Bildschirmen. Das Original ist archiviert.",
      switchBack: "Zurückwechseln",
      switchingBack: "Wird zurückgewechselt …",
      switchBackHint:
        "Bringt dein Original auf alle Bildschirme zurück und archiviert die aktualisierte Kopie.",
      switchedBack:
        "Dein Original ist wieder auf deinen Bildschirmen. Die aktualisierte Kopie ist archiviert.",
      swapAgain: "Aktualisiertes Dashboard wieder nutzen",
      scopeProblems:
        "Kein Bildschirm wurde verschoben: {screens} {count, plural, one {hat einen festen Bereich} other {haben einen festen Bereich}}, den das aktualisierte Dashboard nicht zeigen kann. Ändere den Bereich unter Bildschirme und versuch es dann erneut.",
      reviewChanged:
        "Dein Dashboard hat sich geändert, seit du das Update geprüft hast. Brich dieses Update ab und prüf es erneut, um über diese Einträge zu entscheiden:",
      close: "Dieses Update abbrechen",
      closing: "Wird abgebrochen …",
      closeConfirm:
        "Dieses Update abbrechen? Seine Datenentwürfe bleiben als normale Entwürfe erhalten, und auf deinen Bildschirmen ändert sich nichts.",
      recreate: "Kopie erneut erstellen",
      discardEdits:
        "Meine Änderungen an der Kopie verwerfen und sie neu erstellen",
      doneTitle: "Update abgeschlossen",
      doneOnScreens:
        "Alle Schritte sind erledigt. Wechsle unten jederzeit zurück, um dein Original wieder auf die Bildschirme zu bringen.",
      closeUpdate: "Update schließen",
      unmergeable:
        "Das aktualisierte Dashboard lässt sich mit diesen Widgets nicht erstellen: {names}. Brich dieses Update ab, prüf es erneut und behalte für sie deine Version.",
      unmergeableData:
        "{name} lässt sich mit diesen Entscheidungen nicht aktualisieren: {names}. Entscheide für sie anders und wende es dann erneut an.",
    },
  },
  /** The Templates index (spec "Templates", plan Task 21). */
  templatesPage: {
    title: "Vorlagen",
    description:
      "Starte ein Dashboard mit einer Vorlage und halte installierte Vorlagen aktuell.",
    start: {
      title: "Mit einer Vorlage starten",
      label: "Vorlagen zum Starten",
    },
    roleCannot:
      "Ein Workspace-Editor, Admin oder Inhaber kann Dashboards mit Vorlagen starten.",
    cards: {
      /** A template whose source the workspace does not have yet. */
      needsSource: "Braucht eine Quelle",
      installed: "{count, plural, one {# installiert} other {# installiert}}",
      setupPending: "Einrichtung offen",
      finishSetup: "Richte zuerst {source} fertig ein.",
      stores: {
        description:
          "Downloads, Erlöse und Bewertungen aus App Store Connect oder Google Play.",
        connectFirst:
          "Füge zuerst App Store Connect oder Google Play als Quelle hinzu.",
      },
      developer: {
        description:
          "Verfügbarkeit, Deploys, Kosten und Nutzer aus deinem Hosting und Analytics, mit einer Folie pro Projekt.",
        connectFirst:
          "Füge zuerst eine Hosting-, Verfügbarkeits- oder Analytics-Quelle hinzu.",
      },
      overview: {
        title: "Übersicht",
        description: "Eine Folie pro verbundener Quelle.",
        connectFirst: "Füge zuerst eine Quelle hinzu.",
      },
      brand: {
        title: "Marke",
        description:
          "Eine App oder Website aus deinen Quellen, mit Icon und Farbe.",
        connectFirst:
          "Füge zuerst eine Quelle mit einer App oder Website hinzu.",
      },
      blank: {
        title: "Leer",
        description: "Eine leere Folie im Format deiner Wahl.",
      },
    },
    retry: "Erneut versuchen",
    installed: {
      title: "Installiert",
      summary:
        "{count, plural, one {# installiert} other {# installiert}}{updates, plural, =0 {} one { · # braucht dich} other { · # brauchen dich}}",
    },
    table: {
      label: "Installierte Vorlagen",
      name: "Name",
      template: "Vorlage",
      dashboards: "Dashboards",
      status: "Status",
    },
    status: {
      upToDate: "Aktuell",
      update: "Update verfügbar",
      progress: "Update läuft",
      problem: "Problem",
    },
    attention: {
      update: "{name} hat ein Update zum Prüfen",
      progress: "{name} hat ein laufendes Update",
      several:
        "{count, plural, one {# Vorlage hat ein Update für dich} other {# Vorlagen haben ein Update für dich}}",
      actionLabel: "{action}: {name}",
    },
    menuLabel: "Aktionen für {name}",
    menu: {
      changeApps: "Apps ändern",
      products: "Produkte",
      openDashboard: "Dashboard öffnen",
    },
    empty: "Noch nichts installiert.",
    unread: {
      title: "Ein Teil dieser Seite konnte nicht geladen werden",
      text: "{parts} konnten nicht geladen werden. Alle Vorlagen sind aufgeführt, ebenso jede Installation, die gelesen wurde. Versuche es gleich noch einmal.",
      line: "{parts} konnten nicht geladen werden.",
      sources: "deine Quellen",
      stores: "die installierten App-Portfolios",
      developer: "die installierten Developer-Portfolios",
    },
  },
  /** The dashboard page's and the Studio's shared filter bar (stage 5, Task 18). */
  filterBar: {
    label: "Filter",
    summary: "{name}: {value}",
    all: "Alle",
    count: "{count, plural, one {# Wert} other {# Werte}}",
    range: "{from} – {to}",
    open: "…",
    reset: "Filter zurücksetzen",
    done: "Fertig",
    filters: "Filter",
    filtersSet: "Filter ({count})",
    sheetDescription:
      "Vorschauwerte: Sie ändern, was diese Seite zeigt, nicht das Dashboard.",
    close: "Schließen",
    fixedScope: "Eine feste Eingrenzung gilt außerdem.",
  },
  /** The dashboard page's slide tabs in screen view (stage 5, Task 18). */
  slideTabs: {
    label: "Folien",
    hidden: "(ausgeblendet)",
    fullScreen: "Vollbild",
    exitFullScreen: "Vollbild beenden",
    empty: "Diese Folie hat noch keine Widgets.",
  },
  /**
   * A format's device, short enough for a card in two columns: New
   * dashboard's format cards and the Studio's format tabs (one source,
   * #1220).
   */
  formatNames: {
    "16x9": "TV",
    "9x16": "Hochformat",
    "21x9": "Ultrabreit",
    "4x3": "Klassisch",
    "3x4": "Tablet",
    scroll: "Smartphone",
  },
  createDashboard: {
    inProject: "Startet in {project}",
    startWith: "Starten mit",
    choices: {
      blank: {
        title: "Leer",
        description: "Eine leere Folie im Format deiner Wahl.",
      },
      overview: {
        title: "Übersicht",
        description: "Eine Folie pro verbundener Quelle.",
      },
      brand: {
        title: "Marke",
        description: "Eine App oder Website mit ihrem Icon und ihrer Farbe.",
      },
    },
    format: "Bildschirmformat",
    formatLabel: "{name}, {ratio}",
    formatHelp:
      "Das Format, in dem du gestaltest. Alle anderen Formate werden automatisch daraus angeordnet, und du kannst es später im Studio ändern.",
    templateFormat:
      "Vorlagen starten im TV-Format (16:9) und werden für jedes andere Format automatisch angeordnet.",
    loadingSources: "Deine Quellen werden geladen…",
    loadFailed: "Deine Quellen konnten nicht geladen werden.",
    retry: "Erneut versuchen",
    overviewFrom: "Aus {sources}. Es wird nur gezeigt, was verbunden ist.",
    overviewEmpty: {
      title: "Verbinde zuerst eine Quelle",
      text: "Die Übersicht zeigt die Zahlen deiner Verbindungen.",
    },
    brandEmpty: {
      title: "Noch keine Apps oder Websites",
      text: "Sie erscheinen, sobald eine Verbindung synchronisiert wurde.",
    },
    addSource: "Quelle hinzufügen",
    appOrSite: "App oder Website",
    chooseApp: "App oder Website auswählen",
    searchApps: "Apps und Websites durchsuchen",
    noAppMatches: "Keine App oder Website passt",
    appGone: "Nicht mehr verfügbar",
    noIcon: "Kein Icon verfügbar; du kannst im Studio ein Logo hochladen.",
    iconSlow:
      "Das Icon hat zu lange gebraucht; die Akzentfarbe des Designs wird verwendet. Ein Logo kannst du im Studio hinzufügen.",
    accent: "Akzentfarbe",
    pickAccent: "Akzentfarbe wählen",
    accentInvalid: "Gib eine Farbe als #rrggbb ein.",
    accentFromIcon: "Aus dem Icon, {ratio}:1 auf dem Design.",
    accentChosen: "{ratio}:1 auf dem Design.",
    accentBelowAa:
      "{ratio}:1 auf dem Design, unter AA: aus der Ferne schwer zu lesen.",
    themeAccent: "Die Akzentfarbe des Designs wird verwendet.",
    tooLowContrast:
      "Auf einem TV zu schwer zu lesen: {ratio}:1, nötig sind mindestens 3:1.",
    name: "Name",
    placeholders: {
      blank: "z. B. Vertrieb",
      overview: "Standard: Übersicht",
      brand: "Standard: der Name der App",
    },
    nameRequired: "Gib dem Dashboard einen Namen.",
    nameTooLong: "Verwende höchstens 100 Zeichen.",
    create: "Dashboard erstellen",
    reasons: {
      loading: "Deine Quellen werden noch geladen.",
      loadFailed: "Deine Quellen konnten nicht geladen werden.",
      noSource: "Verbinde zuerst eine Quelle.",
      chooseApp: "Wähle zuerst eine App oder Website aus.",
      fetchingIcon: "App-Icon wird geladen…",
      readingColour: "Farbe des Icons wird ermittelt…",
      accentInvalid: "Gib die Akzentfarbe als #rrggbb ein.",
      tooLow: "Wähle eine Akzentfarbe, die besser lesbar ist.",
    },
    created: {
      title: "{name} ist erstellt",
      text: "Das Öffnen im Studio hat länger gedauert als erwartet. Öffne es von hier, oder schließ dies, um ein weiteres Dashboard zu beginnen.",
      open: "{name} öffnen",
    },
    failed: "Das Dashboard konnte nicht erstellt werden",
    discardTitle: "Dieses Dashboard verwerfen?",
    discardText: "Was du eingegeben hast, ist nicht gespeichert.",
  },
  storeInstall: {
    title: "App-Portfolio installieren",
    description:
      "Downloads, Erlöse und Store-Bewertungen deiner Apps auf einem Dashboard, mit gemeinsamen Filtern und Kennzahlen, die du bearbeiten kannst.",
    back: "Zurück zu Vorlagen",
    stepper: {
      label: "Installationsschritte",
      compact: "Schritt {current} von {total}",
      completed: "erledigt",
      upcoming: "noch nicht begonnen",
      steps: {
        sources: "Quellen",
        scope: "Umfang",
        products: "Produkte",
        review: "Prüfen",
        done: "Fertig",
      },
    },
    footer: {
      back: "Zurück",
      continue: "Weiter",
      create: "Dashboard erstellen",
      creating: "Dashboard wird erstellt…",
    },
    sources: {
      title: "Benenne es und wähle seine Quellen",
      name: "Dashboard-Name",
      nameHelp:
        "Steht auf dem Dashboard und auf jedem Bildschirm, der es zeigt.",
      nameMissing: "Gib einen Namen für das Dashboard ein.",
      label: "Store-Quellen",
      help: "Eine Quelle kann viele Apps enthalten. Bereits gesammelte Daten bleiben, auch für eine Quelle, die du weglässt.",
      none: "Wähle mindestens eine Quelle.",
      noneReady: "Richte zuerst eine Quelle fertig ein.",
      appsKnown:
        "{connector} · {count, plural, =0 {noch keine Apps bekannt} one {# App bekannt} other {# Apps bekannt}}",
      pending: "Einrichtung offen",
      pendingReason: "Richte sie fertig ein, bevor du sie wählst.",
      finishSetup: "{name} fertig einrichten",
      refresh: "Apps aktualisieren",
      refreshHelp: "Fragt die Stores nach neuen Apps und geänderten Namen.",
      refreshed: "Die App-Namen sind aktuell.",
      loading: "Deine Store-Quellen werden geladen…",
      loadFailed: "Deine Store-Quellen konnten nicht geladen werden.",
      retry: "Erneut versuchen",
      emptyTitle: "Verbinde zuerst einen Store",
      emptyText:
        "Das App-Portfolio liest App Store Connect oder Google Play. Füge eins als Quelle hinzu und komm dann über Vorlagen und App-Portfolio hierher zurück.",
      emptyNoRole:
        "Das App-Portfolio liest App Store Connect oder Google Play. Ein Workspace-Editor, Admin oder Inhaber kann eins als Quelle hinzufügen.",
      addSource: "Quelle hinzufügen",
    },
    scope: {
      title: "Was das Dashboard zeigt",
      label: "Zeigt",
      portfolio: "Alle Apps dieser Quellen",
      portfolioHelp: "Eine Übersicht aller Apps, danach eine Folie je App.",
      single: "Eine App oder ein verknüpftes Produkt",
      singleHelp: "Die Zahlen einer App, auf einer Folie.",
      app: "App",
      appPlaceholder: "App auswählen",
      appHelp:
        "Verknüpfst du diese App im nächsten Schritt mit ihren anderen Stores, zeigt das Dashboard das ganze Produkt. Bewertungen bleiben je Store-Eintrag getrennt.",
      appMissing: "Wähle die App, die das Dashboard zeigt.",
    },
    products: {
      title: "Dasselbe Produkt über Stores hinweg verknüpfen",
      help: "Apps behalten getrennte Identitäten, bis du sie verknüpfst. Verknüpfe Einträge nur, wenn sie zum selben Produkt gehören; gleiche Namen sind Vorschläge und werden nie von selbst verknüpft.",
      suggestions: "Vorgeschlagene Verknüpfungen",
      suggestion: "„{name}“ über Stores hinweg verknüpfen",
      moreSuggestions: "Weitere Vorschläge",
      label: "Produktverknüpfungen",
      optional: "optional",
      none: "Keine Verknüpfungen: Jede App zählt als eigenes Produkt. Das passt für eine App, die es nur in einem Store gibt.",
      card: "Produktverknüpfung {index}",
      name: "Produktname",
      nameMissing: "Gib einen Namen für dieses Produkt ein.",
      apps: "Apps",
      appsSummary:
        "{count, plural, =0 {Apps auswählen} one {# App} other {# Apps}}",
      appsMissing: "Wähle mindestens eine App.",
      appsShared:
        "Eine App hier steckt auch in einer anderen Verknüpfung: Behalte sie in einer.",
      add: "Verknüpfung hinzufügen",
      remove: "Verknüpfung {index} entfernen",
    },
    apps: {
      search: "Apps nach Name, ID oder Quelle suchen",
      empty:
        "Keine App passt. Fehlt eine, aktualisiere die Apps im ersten Schritt.",
      status: "{shown} von {total} Apps",
      more: "{count} weitere zeigen",
      loading: "Die Stores werden nach Apps gefragt…",
      refreshFailed:
        "Einige App-Listen konnten nicht aktualisiert werden. Bekannte Namen werden gezeigt; prüfe die Quelle, wenn eine App fehlt.",
      retry: "Erneut versuchen",
      selectShown: "Alle gezeigten auswählen",
      clearShown: "Gezeigte abwählen",
      option: "{account} · {id}",
      optionLinked: "{account} · {id} · in einer anderen Verknüpfung",
    },
    review: {
      title: "Prüfen und erstellen",
      facts: {
        name: "Dashboard",
        sources: "Quellen",
        shows: "Zeigt",
        links: "Produktverknüpfungen",
        noLinks: "Keine",
        slides: "Folien",
      },
      showsProduct: "{name} (verknüpftes Produkt)",
      slidesPortfolio:
        "{count, plural, one {Eine Übersicht und # App-Folie} other {Eine Übersicht und # App-Folien}}",
      slidesApp: "Eine Folie für {name}",
      tooManyApps:
        "{count} Apps: Ein Dashboard zeigt höchstens 12 Folien. Die ersten Apps nach Name erhalten eine eigene Folie, die übrigen erscheinen nur in der Übersicht.",
      creates: "Was das Erstellen bewirkt",
      createsDashboard:
        "Erstellt das Dashboard „{name}“ und unter Daten & Kennzahlen seine Aufbereitungen und Kennzahlen, veröffentlicht, damit die Zahlen sofort erscheinen.",
      createsScreens:
        "Ändert keinen Bildschirm: Das Dashboard erscheint erst auf einem Bildschirm, wenn du es dort zeigst.",
      createsUndo:
        "Alles bleibt änderbar: die Apps unter Vorlagen, Folien und Widgets im Studio, Aufbereitungen und Kennzahlen unter Daten & Kennzahlen. Löschst du das Dashboard auf seiner Seite, bleiben die Daten.",
      allHistory:
        "Es nutzt alle gesammelten Daten; sein Datumsfilter grenzt den Zeitraum ein.",
      definitions: "So werden die Zahlen gezählt",
      issues: "Bevor du es erstellst",
      issueName: "Gib einen Namen für das Dashboard ein.",
      issueGroupName: "Gib einen Namen für Produktverknüpfung {index} ein.",
      issueGroupApps: "Wähle die Apps von Produktverknüpfung {index}.",
      issueGroupShared:
        "Produktverknüpfung {index} hat eine App einer anderen Verknüpfung: Behalte sie in einer.",
      blocked:
        "{count, plural, one {Fülle zuerst # Angabe aus.} other {Fülle zuerst # Angaben aus.}}",
      failed: "Das Dashboard konnte nicht erstellt werden",
      failedText: "Deine Auswahl bleibt erhalten. {reason}",
      openDashboards: "Dashboards öffnen",
      newSetup: "Neue Einrichtung starten",
    },
    definitions: {
      downloads:
        "Apple: als erste Downloads klassifizierte Einheiten. Google: tägliche Nutzerinstallationen. Der Store bleibt getrennt, weil die Definitionen unterschiedlich sind.",
      proceeds:
        "Apple: Einheiten × Entwicklererlös je Einheit. Google: alle vorzeichenbehafteten Händlerbeträge einschließlich Gebühren, Rückerstattungen und Anpassungen. Währungen bleiben getrennt.",
      ratings:
        "Neueste Bewertung je Store-Eintrag und Land, nie über Apps oder Stores gemittelt. Apple: Bewertung und Anzahl aus dem App Store für dein Land. Google Play: die Bewertung aus den Bewertungsberichten der Play Console (alle Länder), Stand des letzten Berichtstags; der Bericht enthält keine Anzahl. Der öffentliche Play-Store-Eintrag liefert nur App-Namen und Symbole.",
      missing:
        "Berichte können später eintreffen. Bekannte Werte bleiben als unvollständig sichtbar; ausstehende und fehlende Werte werden nicht als 0 behandelt. Nicht zugeordnete Kontozeilen bleiben von Apps getrennt.",
      slides:
        "Eine Übersichtsfolie aller Apps, danach eine Folie je App mit ihrem Symbol: Erlöse bei kostenpflichtigen Apps, Downloads, Bewertungen, die neueste App-Store-Rezension und die Besucher der verknüpften Website. Bildschirme wechseln die Folien von selbst.",
    },
    definitionTerms: {
      downloads: "Downloads",
      proceeds: "Erlöse",
      ratings: "Bewertungen",
      missing: "Späte und fehlende Berichte",
      slides: "Folien",
    },
    done: {
      title: "{name} ist bereit",
      text: "Das Dashboard hat seine Folien und Zahlen. Noch zeigt es kein Bildschirm: Zeig es auf einem, wann du willst.",
      omitted:
        "Ein Dashboard zeigt höchstens 12 Folien und 48 Daten-Widgets, daher erscheinen diese Apps nur in der Übersicht: {apps}.",
      open: "Dashboard öffnen",
      templates: "Zurück zu Vorlagen",
      another: "Weiteres App-Portfolio installieren",
    },
    errors: {
      sourceUnusable:
        "{count, plural, one {{names} lässt sich nicht mehr nutzen. Richte die Quelle fertig ein oder installiere mit den anderen Quellen.} other {{names} lassen sich nicht mehr nutzen. Richte die Quellen fertig ein oder installiere mit den anderen Quellen.}}",
      sourceGone:
        "Eine gewählte Quelle wurde inzwischen gelöscht. Prüfe die Quellen und mach weiter.",
      scopeInvalid:
        "Die App gehört nicht mehr zu den gewählten Quellen. Wähle die App neu.",
      mappingDuplicate:
        "Eine App steckt in zwei Verknüpfungen, oder ihre Quelle ist nicht mehr gewählt. Prüfe die Verknüpfungen.",
    },
  },
  installedPortfolio: {
    breadcrumbLabel: "Brotkrumen",
    templates: "Vorlagen",
    moreActions: "Weitere Aktionen",
    openDashboard: "Dashboard öffnen",
    tabsLabel: "Teile dieses App-Portfolios",
    tabs: { apps: "Apps", products: "Produkte", identity: "Identität" },
    tabLoading: "{tab} wird geladen …",
    unsaved:
      "Die Änderungen auf diesem Tab sind nicht gespeichert. Ohne Speichern verlassen?",
    leaveSaving:
      "Deine Änderungen werden noch gespeichert. Trotzdem verlassen? Ob es geklappt hat, siehst du dann hier nicht.",
    banner: {
      updateFirst:
        "Die Vorlage hat ein Update für dieses Dashboard. Prüfe es zuerst und ändere danach die Apps.",
      unpublished:
        "Das Update dieses Dashboards hat noch unveröffentlichte Entwürfe. Veröffentliche sie im Update oder schließe das Update, um sie als Entwürfe zu behalten, und ändere danach die Apps.",
      unavailable:
        "Dieses App-Portfolio lässt sich hier nicht ändern: Es wurde eingerichtet, bevor Vorlagen Versionen hatten, und eine Store-Quelle, die es genutzt hat, wurde inzwischen gelöscht. Sein Dashboard funktioniert weiter wie bisher.",
      appsFollow:
        "Die App-Folien übernehmen die hier gespeicherten Apps und Einstellungen, sobald du das Dashboard-Update anwendest.",
    },
    held: {
      apps: "Seine Apps lassen sich nicht ändern",
      products: "Seine Produkt-Verknüpfungen lassen sich nicht ändern",
      identity: "Seine App-Identität lässt sich nicht ändern",
      description:
        "Um andere Apps zu zeigen, Produkte zu verknüpfen oder ihre Identität festzulegen, installiere über Vorlagen ein neues App-Portfolio.",
      install: "App-Portfolio installieren",
    },
    loadFailed: {
      apps: "Die Quellen dieses App-Portfolios konnten nicht geladen werden.",
      products:
        "Die Produkte dieses App-Portfolios konnten nicht geladen werden.",
      identity: "Die App-Identität konnte nicht geladen werden.",
    },
    tooLarge:
      "Diese Quellen haben mehr Apps oder Website-Projekte, als das Zeilenlimit dieses Workspaces erlaubt. Auf dem Tab Apps kannst du die Apps weiter ändern, zum Beispiel eine Quelle weglassen.",
    retry: "Erneut versuchen",
    apps: {
      sourcesHelp:
        "Füge Store-Quellen hinzu oder entferne sie und wähle die App, die das Dashboard zeigt, ohne etwas neu zu verbinden. Deine eigenen Änderungen an Aufbereitungen, Kennzahlen und Widgets bleiben; was sich aus den Apps ergibt, wird neu erzeugt: Neue Quellen kommen als Entwürfe, entfernte werden abgelöst und bleiben erhalten.",
      appHelp:
        "Ein verknüpftes Produkt zeigt jede App, die auf dem Tab Produkte mit ihm verknüpft ist. Bewertungen bleiben für jeden Store-Eintrag getrennt.",
      openSources: "Quellen unter Daten öffnen",
      noApps:
        "Keine App passt. Aktualisiere die Apps oben oder schließe die Einrichtung ihrer Quelle ab.",
      reloadedDropped:
        "{count, plural, one {Deine Entscheidung zu {records} gilt nicht mehr: entscheide sie neu.} other {Deine Entscheidungen zu {records} gelten nicht mehr: entscheide sie neu.}}",
      reloadedKept:
        "Deine Entscheidungen gelten weiter: prüfe sie und wende sie erneut an.",
      review: "Änderungen prüfen",
      reviewing: "Wird verglichen …",
      unchangedReason: "Ändere zuerst eine Quelle oder die App.",
      reviewTitle: "Was sich ändert",
      facts: { sources: "Quellen", shows: "Zeigt" },
      unchanged:
        "Das sind die Apps, die das Dashboard schon nutzt. Ändere zuerst eine Quelle oder die App.",
      edit: "Auswahl ändern",
    },
    products: {
      title: "Dasselbe Produkt über Stores hinweg verknüpfen",
      description:
        "Apps bleiben getrennt, bis du sie verknüpfst. Apps auf derselben Website oder mit gleichem Namen in verschiedenen Stores werden vorgeschlagen und sind angehakt; speichere die, die zusammengehören.",
      linked: "Verknüpfte Produkte",
      linkedDescription:
        "Entferne den Haken bei einem Produkt, um seine Apps beim Speichern zu trennen.",
      none: "Noch keine Apps verknüpft.",
      suggestions: "Vorgeschlagene Verknüpfungen",
      suggestion: "„{name}“ über Stores hinweg verknüpfen",
      suggestionDomain:
        "„{name}“ über Stores hinweg verknüpfen (gleiche Website)",
      noSuggestions: "Keine weiteren Apps, die ein Produkt zu sein scheinen.",
      storeLine: "{store} · {account}",
      tooManyApps:
        "{count} Apps mit diesem Namen: höchstens {max} auf einmal, in der Zuordnungstabelle.",
      overflow:
        "{count} Vorschläge: Die ersten {max} werden mit diesem Speichern verknüpft, die übrigen danach.",
      notEditable: "Die ID dieses Produkts lässt sich hier nicht verknüpfen.",
      fixedApp:
        "Dieses Dashboard zeigt eine App, daher bleiben seine Produkt-Verknüpfungen hier, wie sie sind. Bearbeite sie in der Zuordnungstabelle.",
      mapping: "Zuordnungstabelle in Daten & Kennzahlen bearbeiten",
      save: "Verknüpfungen speichern",
      saving: "Verknüpfungen werden gespeichert …",
      unlinkedLine:
        "{apps} · Beim Speichern getrennt: Jede App bekommt wieder ihre eigene Preisart und Website.",
      changedMeanwhile:
        "Jemand hat {names} inzwischen geändert, daher wurde nichts gespeichert. Lade ihre Fassung, um die Verknüpfungen so zu sehen, wie sie jetzt sind.",
      nothingReason:
        "Hake zuerst einen Vorschlag an oder entferne den Haken bei einem verknüpften Produkt.",
      summary:
        "{link, plural, =0 {} one {Verknüpft # Produkt.} other {Verknüpft # Produkte.}} {unlink, plural, =0 {} one {Trennt # Produkt.} other {Trennt # Produkte.}}",
      saved: "Verknüpfungen sind gespeichert.",
      savedDetail:
        "Die App-Folien folgen, sobald du das Dashboard-Update anwendest.",
      review: "Update prüfen",
    },
    identity: {
      useWebsite: "{name} übernehmen",
      description:
        "Icon, kostenpflichtig oder kostenlos und Website jeder App, für die App-Folien; die Folie einer kostenlosen App lässt den Umsatz weg. Automatisch zählt eine App als kostenpflichtig, solange sie in den letzten 90 Tagen Erlöse hatte. Wird direkt gespeichert, ohne Prüfung.",
      table: "App-Identität",
      app: "App",
      pricing: "Kostenpflichtig oder kostenlos",
      website: "Website",
      pricingOf: "Kostenpflichtig oder kostenlos für {name}",
      websiteOf: "Website für {name}",
      websiteSearch: "Website-Projekte suchen",
      websiteEmpty: "Kein Projekt passt.",
      websiteConnect:
        "Um Besucher pro App zu zeigen, verbinde zuerst Vercel Web Analytics.",
      connect: "Vercel Web Analytics verbinden",
      suggested: "Vorschlag: {name}, benannt wie diese App.",
      suggestedDomain: "Vorschlag: {name}, auf der Website-Domain dieser App.",
      save: "App-Identität speichern",
      saving: "Wird gespeichert …",
      saved: "App-Identität ist gespeichert.",
      nothingReason:
        "Ändere zuerst bei einer App die Preisart oder die Website.",
      empty:
        "Noch keine Apps. Sie erscheinen, sobald eine Quelle synchronisiert hat.",
    },
  },
};
