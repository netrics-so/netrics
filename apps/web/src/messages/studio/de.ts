import type { Catalog } from "@netrics/domain";

import type { studioEn } from "./en";

/**
 * Dashboards, the web TV layout and the Studio in German; glossary in
 * ../de.ts (slide → Folie, theme → Design, Widget and Dashboard stay).
 */
export const studioDe: Catalog<typeof studioEn> = {
  studio: {
    editor: {
      imageUploaded: "Bild „{name}“ hochgeladen.",
      iconAdded: "App-Icon „{name}“ hinzugefügt.",
      imageDeleted: "Bild gelöscht.",
      untitled: "Ohne Namen",
      undo: "Rückgängig",
      redo: "Wiederholen",
      discardConfirm: "Alle ungespeicherten Änderungen verwerfen?",
      discard: "Verwerfen",
      play: "Abspielen",
      showOnTvs: "Auf Bildschirmen zeigen",
      showOnTvsCount: "Auf Bildschirmen zeigen ({count})",
      conflict: "Jemand anderes hat dieses Dashboard gespeichert",
      loadTheirsConfirm: "Die gespeicherte Version laden?",
      loadTheirsConfirmText: "Deine ungespeicherten Änderungen gehen verloren.",
      loadTheirs: "Gespeicherte Version laden",
      saveCopy: "Meine als Kopie speichern",
      stage: "Folie",
      inspector: "Eigenschaften",
      leaveConfirm:
        "Dieses Dashboard hat ungespeicherte Änderungen. Seite verlassen und Änderungen verwerfen?",
      pageTitle: "Studio · netrics",
    },
    clipboard: {
      copied: "{name} kopiert.",
      group: "Widget",
      duplicate: "Duplizieren",
      copy: "Kopieren",
      paste: "Einfügen",
      pasteNamed: "{name} einfügen",
    },
    canvas: {
      readoutOverlap: "{w} × {h} · überlappt {other}",
      readout: "{w} × {h} · Spalte {column}, Zeile {row}",
      untitled: "Ohne Namen",
      label: "Folienfläche",
      widgetLabel:
        "{name}, Spalte {column}, Zeile {row}, {w} × {h} Zellen{problem, select, yes {, hat ein Problem} other {}}",
      textCut: "Text abgeschnitten",
      labelCut: "Beschriftung abgeschnitten",
      rowsCut: "Zeilen gekürzt",
      keyboardHelp:
        "Pfeiltasten verschieben das Widget um eine Zelle, Umschalt und Pfeiltasten ändern seine Größe, Entf entfernt es, Esc kehrt zur Folie zurück. Strg oder Befehl mit D dupliziert es, mit C kopiert es und mit V fügt eine Kopie ein.",
      empty: "Diese Folie ist leer. Füg unter „Widget hinzufügen“ eins hinzu.",
      readoutNoRoom: "{w} × {h} · hier ist kein Platz",
      dragCancelled: "Ziehen abgebrochen.",
      toReview: "Zu prüfen",
      toReviewLabel: "Automatisch platziert, zu prüfen",
      keyboardHelpCustom:
        "Pfeiltasten verschieben das Widget in diesem Format um eine Zelle, Umschalt und Pfeiltasten ändern seine Größe, Entf blendet es in diesem Format aus, Esc kehrt zur Folie zurück.",
      emptyPage:
        "Auf dieser Seite ist noch nichts. Verschieb ein Widget hierher oder entfern die Seite.",
      emptyCustomSlide:
        "Diese Folie ist leer. Füg Widgets im primären Format hinzu.",
    },
    addMenu: {
      group: "Widget hinzufügen",
      add: "Widget hinzufügen",
      hint: "Klick, um es am ersten freien Platz einzufügen, oder zieh es auf die Folie",
      addType:
        "{type, select, measure {Kennzahl} items {Neueste Einträge} state {Dienststatus} rows {Zeilen} metric {Metrik} line {Liniendiagramm} bar {Balkendiagramm} table {Tabelle} review {Neueste Bewertung} compare {Vergleich} image {Bild} text {Text} clock {Uhr} status {Status} countdown {Countdown} gauge {Ziel} other {Widget}} hinzufügen",
    },
    assignTvs: {
      title: "„{name}“ auf TVs zeigen",
      unsaved:
        "TVs zeigen die gespeicherte Version. Speichere deine Änderungen, damit sie sie auch zeigen.",
      none: "Mit diesem Workspace ist noch kein TV gekoppelt.",
      connect: "TV verbinden",
      showsThis: "zeigt dieses Dashboard",
      showsOther: "zeigt {name}",
      showsAnother: "zeigt ein anderes Dashboard",
      showsNone: "zeigt kein Dashboard",
      assigning: "Wird zugewiesen…",
      apply: "Übernehmen",
    },
    play: {
      label: "{name} wird abgespielt",
      untitled: "Ohne Namen",
      allHidden:
        "Alle Folien sind ausgeblendet. Zeig mindestens eine Folie auf Bildschirmen, um das Dashboard abzuspielen.",
      position:
        "Folie {number} von {count}{paused, select, yes { · pausiert} other {}}",
      previous: "Vorherige Folie",
      resume: "Fortsetzen",
      pause: "Pausieren",
      next: "Nächste Folie",
      exit: "Beenden",
    },
    images: {
      wrongType: "Wähl ein PNG-, JPEG- oder WebP-Bild.",
      tooLarge:
        "Das Bild ist größer als 1 MiB. Exportiere es kleiner und versuch es noch einmal.",
      notOpen: "Das Studio ist nicht geöffnet.",
      appIcon: "App-Icon",
      appIconChoose: "App-Icon…",
      fetching: "Wird geladen…",
      useAppIcon: "App-Icon verwenden",
      choose: "Bild auswählen",
      untitled: "Bild ohne Namen",
      option: "{name} ({width} × {height})",
      upload: "Lade ein neues Bild hoch oder zieh eins hierher",
      uploadHint: "(PNG, JPEG oder WebP, höchstens 1 MiB)",
      uploading: "Wird hochgeladen…",
      library: "Bilder im Workspace ({count})",
      usedHere: "hier verwendet",
      usedByDashboard: "Von diesem Dashboard verwendet",
      deleteNamed: "Bild {name} löschen",
      deleteConfirm: "Das Bild „{name}“ löschen?",
    },
    rail: {
      cutOff: "{count} abgeschnitten",
      title: "Folien",
      add: "Folie hinzufügen",
      full: "Ein Dashboard hat höchstens {max} Folien.",
      summary: "{count} · {total}",
      summaryWords:
        "{count, plural, one {# Folie} other {# Folien}}, {total} pro Durchlauf",
      total: "{seconds} s",
      totalMinutes: "{minutes} min {seconds} s",
      totalWholeMinutes: "{minutes} min",
      slidePosition: "{number} von {count}",
      keys: "Pfeiltasten wechseln zwischen den Folien, Eingabe wählt eine aus. Alt mit Pfeil nach oben oder unten verschiebt sie. Entf entfernt sie, und die Meldung bietet Rückgängig an. Umschalt plus F10 öffnet ihr Menü.",
      itemLabel:
        "{number} von {count}: {title}, {seconds} Sekunden{hidden, select, yes {, auf Bildschirmen ausgeblendet} other {}}{problems, select, yes {, hat Probleme} other {}}{cutOff, plural, =0 {} one {, # Widget auf TVs abgeschnitten} other {, # Widgets auf TVs abgeschnitten}}",
      seconds: "{seconds} s",
      hidden: "Ausgeblendet",
      check: "Prüfen",
      menu: "Aktionen für {title}",
      menuMoveUp: "Nach oben",
      menuMoveDown: "Nach unten",
      menuDelete: "Löschen",
      needsOne: "Ein Dashboard braucht mindestens eine Folie.",
      deleted: "Folie gelöscht.",
      widgetsInPrimary: "Widgets fügst du im primären Format hinzu.",
      toPrimary: "Zu {name} wechseln",
      selected: "Ausgewählte Folie",
      slide: "Folie {number}",
      name: "Name",
      duration: "Dauer (Sekunden)",
      durationDefault: "{seconds} (Vorgabe des Dashboards)",
      showOnScreens: "Auf Bildschirmen zeigen",
      background: "Hintergrundbild",
      noBackground: "Kein Hintergrund",
      dim: "Hintergrund abdunkeln: {percent} %",
      logo: "Logo in der Kopfzeile",
      dashboardLogo: "Das Logo des Dashboards",
      scope: "Bereich der Folie",
      scopeHint:
        "Jedes Widget auf dieser Folie zeigt nur diese Werte, zum Beispiel eine App. Leer: die Auswahl des Dashboards.",
      scopeNoFilters:
        "Um auf dieser Folie eine App zu zeigen, füge dem Dashboard zuerst einen gemeinsamen Filter hinzu.",
      moveUp: "Folie nach oben verschieben",
      moveDown: "Folie nach unten verschieben",
      duplicate: "Duplizieren",
      keepOne: "Ein Dashboard behält mindestens eine Folie",
      delete: "Folie löschen",
      deleteConfirm:
        "{slide}{widgets, plural, =0 {} one { und ihr Widget} other { und ihre # Widgets}} löschen? Du kannst das rückgängig machen, bis du speicherst.",
    },
    settings: {
      contrastFail:
        "Kontrast {ratio} zur Widget-Fläche: zu gering, um es auf einem TV zu lesen. Unter 3:1 wird das Speichern abgelehnt.",
      contrastWarn:
        "Kontrast {ratio} zur Widget-Fläche: aus der Entfernung schwer zu lesen (4,5:1 empfohlen).",
      contrastOk: "Kontrast {ratio} zur Widget-Fläche: gut lesbar.",
      title: "Dashboard",
      name: "Name",
      look: "Aussehen",
      theme: "Design",
      builtIn: "Mitgeliefert",
      custom: "Eigene",
      editThemes: "Eigene Designs erstellen oder bearbeiten",
      accent: "Akzentfarbe der Marke",
      accentPicker: "Akzentfarbe auswählen",
      accentHex: "Akzentfarbe als #rrggbb",
      logo: "Logo",
      noLogo: "Kein Logo",
      header: "Kopfzeile mit Name, Folienname und Uhr",
      rotation: "Wechsel",
      advance: "Durch die Folien wechseln",
      firstOnly: "Bildschirme zeigen nur die erste sichtbare Folie.",
      duration: "Standarddauer (Sekunden)",
      transition: "Übergang",
      fade: "Überblenden",
      noTransition: "Keiner",
    },
    widgetPanel: {
      allResources: "Alle {plural}",
      position: "Sp. {column}, Z. {row} · {w}×{h}",
      positionInFormat: "{ratio}: Sp. {column}, Z. {row} · {w}×{h}",
      positionInFormatPage:
        "{ratio}: Seite {page} von {pages}, Sp. {column}, Z. {row} · {w}×{h}",
      positionHidden: "In {ratio} ausgeblendet",
      title: "Titel",
      titleOptional: "Titel (optional)",
      shownAs: "Angezeigt als {label}",
      delete: "Widget löschen",
      type: "Typ",
      typeHelp:
        "Beim Wechsel des Typs bleibt der Titel erhalten und zwischen Diagrammen auch die Metrik.",
      data: "Daten",
      connection: "Verbindung",
      removedConnection: "Entfernte Verbindung",
      metric: "Metrik",
      notAvailable: "{name} (nicht verfügbar)",
      barMetrics:
        "Balkendiagramme bieten Metriken an, die sich aufschlüsseln lassen.",
      tableMetrics:
        "Tabellen bieten Metriken an, die sich aufschlüsseln lassen.",
      show: "Anzeigen",
      period: "Zeitraum",
      resourceHelp:
        "Alle {count} {plural} von {connection} zusammengezählt oder eine(s) davon.",
      theConnection: "der Verbindung",
      currency: "Währung",
      convertedGroup: "Umgerechnet mit EZB-Referenzkursen (≈)",
      convertedTo: "Umgerechnet in {currency}",
      exactGroup: "Eine Währung, exakt",
      loadingCurrencies: "Währungen werden geladen…",
      pickCurrency: "Wähl eine Währung",
      pickCurrencyHelp:
        "Ein Ziel zählt Beträge in einer Währung: Wähl eine aus oder rechne in eine um.",
      onlyCurrency: "Nur Beträge in {currency}, exakt.",
      approximate:
        "Ungefähr: Jeder Tag wird zum EZB-Referenzkurs dieses Tages umgerechnet. Währungen ohne Kurs werden getrennt gezeigt.",
      largestCurrency:
        "Beträge in verschiedenen Währungen werden nicht addiert: Das Widget zeigt die größte.",
      bars: "Balken",
      groupBy: "Gruppieren nach",
      barsShown: "Angezeigte Balken: {count}",
      barsHelp: "Die größten Gruppen, der Rest zusammengefasst als „Andere“.",
      rows: "Zeilen",
      rowsShown: "Zeilen: {count}",
      rowsHelp:
        "Die größten Gruppen. Ein Bildschirm zeigt die Zeilen, die passen, und sagt, wie viele.",
      showOthers: "Zeile „Andere“ mit dem Rest zusammengefasst",
      goal: "Ziel",
      goalHelp:
        "Das Ziel und sein Fortschritt in diesem Zeitraum, wie auf der Seite Ziele.",
      goalDeleted: "Ziel gelöscht",
      goalDeletedHelp:
        "Dieses Ziel wurde gelöscht, deshalb zeigen Bildschirme „Ziel gelöscht“. Wähl ein anderes Ziel.",
      noGoals: "Noch keine Ziele: Leg eins mit „Neues Ziel …“ an.",
      newGoal: "Neues Ziel …",
      newGoalTitle: "Neues Ziel",
      editGoal: "Ziel bearbeiten",
      showTimeLeft: "Verbleibende Zeit zeigen",
      numerator: "Zähler",
      denominator: "Nenner",
      sharedPeriod: "Beide Seiten nutzen den Zeitraum des Zählers.",
      compare: "Verhältnis",
      format: "Format",
      formatPercent: "Prozent (32,7 %)",
      formatRatio: "Zahl oder Betrag (4,62; 0,42 €)",
      formatHelp:
        "Prozent braucht zwei Seiten ohne Währung; ein Betrag geteilt durch eine Anzahl ist ein Betrag pro Stück.",
      ratioLabel: "Bezeichnung",
      ratioLabelPlaceholder: "Verhältnis",
      ratioLabelHelp: "Neben dem Verhältnis, z. B. „Conversion“.",
      compareChange: "Veränderung zum vorherigen Zeitraum",
      all: "Alle",
      filter: "Filter",
      filterChip: "{name} = {value}",
      filterRemove: "Filter auf {name} entfernen",
      filterAdd: "+ hinzufügen",
      filterDone: "Fertig",
      loadingValues: "Werte werden geladen…",
      filterHelp: "Alles oder nur einer der größten Werte.",
      align: "Ausrichtung",
      alignments: {
        start: "Links",
        center: "Mitte",
        end: "Rechts",
      },
      style: "Darstellung",
      sources: "Quellen",
      allSources: "Alle Quellen",
      chosenSources: "Ausgewählte Quellen",
      sourcesHelp:
        "Bis zu {max}. Quellen, die Aufmerksamkeit brauchen, stehen oben; eine neue Quelle kommt bei „Alle Quellen“ von selbst dazu.",
      noSources: "Noch keine Quellen verbunden.",
      showAge: "Alter anzeigen",
      showChange: "Veränderung zum vorherigen Zeitraum",
      sparkline: "Sparkline",
      showPrevious: "Vorheriger Zeitraum (gestrichelt)",
      axisLabels: "Achsenbeschriftungen",
      text: "Text",
      textHelp:
        "# und ## beginnen Überschriften, **fett**, *kursiv*; eine leere Zeile beginnt einen Absatz. Links und HTML erscheinen so, wie du sie tippst.",
      characters: "{count}/{max} Zeichen",
      size: "Größe",
      sizes: {
        body: "Fließtext",
        heading: "Überschrift",
        display: "Groß",
      },
      sizeHelp: "Passt der Text nicht, werden kleinere Größen verwendet.",
      clock: "Uhr",
      countdown: "Countdown",
      countdownTarget: "Datum und Uhrzeit",
      countdownTargetHelp:
        "Zählt bis zu diesem Zeitpunkt in der Zeitzone darunter. Ein Datum in der Vergangenheit wird trotzdem gespeichert: Das Widget zeigt dann seinen Text.",
      showTarget: "Ziel anzeigen",
      doneText: "Text, wenn erreicht",
      doneTextHelp: "Bis zu 40 Zeichen. Leer zeigt „Jetzt“.",
      timeZone: "Zeitzone",
      workspaceZone: "Workspace ({zone})",
      viewerZone: "Ortszeit des Bildschirms",
      hours: "Stunden",
      hours24: "24 Stunden (14:05)",
      hours12: "12 Stunden (2:05 PM)",
      date: "Datum",
      dateStyle: "Datumsformat",
      dateShort: "Kurz (Sa., 4. Okt.)",
      dateLong: "Lang (Samstag, 4. Oktober)",
      showZone: "Zeitzone anzeigen",
      zoneHelp: "Stadt und Abstand zu UTC, etwa Berlin · UTC+2.",
      image: "Bild",
      fit: "Einpassen",
      fitContain: "Ganzes Bild (contain)",
      fitCover: "Widget füllen, beschnitten (cover)",
      preview: "Vorschau",
      review: "Bewertung",
      reviewConnection: "App-Store-Connect-Verbindung",
      reviewApp: "App",
      reviewAllApps: "Alle Apps",
      reviewAppHelp: "Die neueste Bewertung einer App oder aller Apps.",
      appIcon: "App-Icon",
      noIcon: "Kein Icon",
      minRating: "Mindestens Sterne",
      minRatingOption: "{count, plural, one {# Stern} other {# Sterne}}",
      requireText: "Bewertungen ohne Text ausblenden",
      showAuthor: "Autor zeigen",
      showAuthorHelp:
        "Der Spitzname der Person, die bewertet hat. Ausgeschaltet erreicht er keinen Bildschirm.",
      hideReview: "Diese Bewertung ausblenden",
      hideReviewHelp:
        "Blendet die gerade gezeigte Bewertung in allen Widgets aus; die nächste rückt nach.",
      hidingReview: "Wird ausgeblendet…",
      reviewHidden: "Bewertung ausgeblendet.",
      noReviewShown: "Gerade wird keine Bewertung gezeigt.",
    },
    compareMeasure: {
      legend: "Wiederverwendbare Kennzahl",
      intro:
        "Speichere dieses Verhältnis als Kennzahl unter Daten & Kennzahlen, damit andere Dashboards dieselbe Definition nutzen können.",
      nameLabel: "Name der Kennzahl",
      nameHelp:
        "Benennt das Modell, sein Verhältnis und die erzeugte Aufbereitung.",
      preview: "Als Kennzahl speichern…",
      previewing: "Wird geprüft…",
      blockedSave:
        "Zum Speichern als Kennzahl brauchst du die Berechtigung „Daten veröffentlichen“ (Bearbeiter, Admins und Inhaber haben sie). Frag jemanden mit dieser Berechtigung.",
      willCreate: "Das wird erstellt:",
      preparationLine:
        "Aufbereitung „{name}“ ({steps} Schritte), veröffentlicht",
      modelLine: "Modell „{name}“, als Entwurf gespeichert",
      measuresLine: "Kennzahlen: {names}",
      allPeriods:
        "Funktioniert mit jedem Zeitraum: Das Widget behält seinen Zeitraum, sein Format und sein Layout.",
      pinnedNote:
        "Nur Beträge in {currency} werden gezählt; andere Währungen bleiben außen vor.",
      create: "Entwurf erstellen",
      creating: "Wird erstellt…",
      back: "Zurück",
      refusedTitle:
        "Dieser Vergleich kann nicht als Kennzahl gespeichert werden",
      refusals: {
        compare_aggregation_unsupported:
          "Minimum, Maximum und letzter Wert können keine Kennzahlen sein. Zeige auf beiden Seiten die Summe oder den Durchschnitt.",
        compare_currency_unpinned:
          "Ein Betrag in mehreren Währungen wird umgerechnet oder in seiner größten Währung gezeigt; das kann eine Kennzahl nicht. Wähle eine Währung, die gezählt wird.",
        compare_granularity_unsupported:
          "Nur tägliche Metriken können Kennzahlen sein, stündliche nicht.",
        compare_source_unavailable:
          "Eine Metrik dieses Vergleichs hat noch keine Daten als Grundlage. Warte auf ihre erste Synchronisierung oder wähle eine andere Metrik.",
        compare_dimension_unknown:
          "Ein Filter dieses Vergleichs bezieht sich auf etwas, das die Daten der Metrik nicht haben. Entferne den Filter und versuche es erneut.",
        compare_units_incompatible:
          "Aus diesen beiden Metriken lässt sich dieses Verhältnis nicht als Kennzahl bilden: Eine Währung wird nur durch dieselbe Währung geteilt, und Prozent braucht zwei Seiten ohne Währung.",
        other: "Dieser Vergleich konnte nicht geprüft werden ({message}).",
      },
      pinLabel: "Gezählte Währung",
      pinLoading: "Währungen werden geladen…",
      pinReload: "Währungen erneut laden",
      pinNone:
        "In diesem Zeitraum gibt es keine Beträge, aus denen du eine Währung wählen kannst.",
      retry: "Mit {currency} erneut versuchen",
      draftTitle: "Modellentwurf „{name}“ erstellt",
      draftHelp:
        "Die Aufbereitung ist veröffentlicht, das Modell ist ein Entwurf. Öffne es unter Daten & Kennzahlen, sieh dir die Vorschau an und veröffentliche es; komm dann zurück, um es hier zu nutzen.",
      openModel: "Modell zum Veröffentlichen öffnen",
      checkAgain: "Veröffentlicht, erneut prüfen",
      startOver: "Neu beginnen",
      startOverHelp:
        "Neu beginnen vergisst dieses Modell hier, damit du den Vergleich mit einem anderen Namen oder einer anderen Währung erneut speichern kannst. Das Modell bleibt unter Daten & Kennzahlen.",
      stillDraft: "Das Modell ist noch nicht veröffentlicht.",
      publishBlocked:
        "Du kannst keine Modelle veröffentlichen: Dafür braucht es die Berechtigung „Daten veröffentlichen“ (Bearbeiter, Admins und Inhaber haben sie). Bitte jemanden mit dieser Berechtigung, „{name}“ zu veröffentlichen.",
      publishedTitle: "Modell „{name}“ ist veröffentlicht",
      publishedHelp:
        "Nutze seine Kennzahlen in diesem Widget. Bildschirme zeigen die Änderung erst, wenn du das Dashboard speicherst, und du kannst jederzeit zu den Metriken zurück.",
      bind: "Kennzahl in diesem Widget nutzen",
      boundLegend: "Kennzahl",
      boundAs: "Nutzt die Kennzahl {measure} aus {model}",
      openBoundModel: "Modell öffnen",
      boundHelp:
        "Das Widget liest die veröffentlichten Kennzahlen über seinen eigenen Zeitraum. Seine Metriken bleiben erhalten und kommen zurück, wenn du die Kennzahl nicht mehr nutzt.",
      keptDefinition: "Erhalten: {numerator} / {denominator}",
      unbind: "Wieder die Metriken nutzen",
      unbindHelp:
        "Entfernt die Bindung; nach dem Speichern zeigt das Widget wieder seine eigenen Metriken.",
      dirtyHelp: "Speichere das Dashboard, um das auf Bildschirmen zu zeigen.",
      checking: "Kennzahl wird geprüft…",
      errors: {
        unpublished:
          "Das Modell ist nicht veröffentlicht, deshalb zeigt dieses Widget keine Zahlen. Veröffentliche es unter Daten & Kennzahlen.",
        modelRemoved:
          "Das Modell dieses Widgets wurde gelöscht. Nutze wieder die Metriken oder binde eine andere Kennzahl.",
        measureRemoved:
          "Eine Kennzahl dieses Widgets wurde aus dem veröffentlichten Modell entfernt. Nutze wieder die Metriken oder stelle die Kennzahl wieder her und veröffentliche das Modell.",
        dimensionRemoved:
          "Die Datumsdimension des Modells wurde entfernt. Stelle sie wieder her und veröffentliche das Modell oder nutze wieder die Metriken.",
        dateRequired:
          "Die Datumsdimension des Modells ist kein Datum mehr. Korrigiere sie und veröffentliche das Modell oder nutze wieder die Metriken.",
        notNumeric: "Eine Kennzahl dieses Widgets liefert keine Zahl.",
        units:
          "Aus den veröffentlichten Kennzahlen lässt sich dieses Verhältnis nicht bilden. Prüfe ihre Einheiten oder das Format des Widgets.",
        invalid:
          "Die Bindung kann nicht gelesen werden. Nutze wieder die Metriken.",
      },
    },
    items: {
      legend: "Neueste Einträge",
      model: "Modell",
      image: "Bild",
      title: "Titel",
      subtitle: "Untertitel",
      none: "Keiner",
      time: "Zeit",
      layout: "Anzeigen",
      grid: "Als Raster",
      rotate: "Einzeln nacheinander",
      count: "Neueste Einträge",
      rotateSeconds: "Sekunden pro Eintrag",
      imageFit: "Bildanpassung",
      cover: "Füllen",
      contain: "Einpassen",
      showTime: "Zeit anzeigen",
      help: "Zeigt die neuesten Datensätze des Modells mit ihren Bildern. Die Bilder stammen aus den neuesten Datensätzen jedes Streams einer eigenen API.",
    },
    state: {
      legend: "Dienststatus",
      model: "Modell",
      name: "Name",
      state: "Status",
      changed: "Geändert",
      rolledBack: "Zurückgesetzt",
      none: "Keins",
      layout: "Anzeigen",
      list: "Als Liste",
      single: "Ein Eintrag",
      item: "Eintrag",
      itemWorst: "Alle (Zusammenfassung)",
      limit: "Höchstens",
      showChanged: "Änderungszeit anzeigen",
      mapping: "Werte der Quelle",
      mappingHelp:
        "Werte, die netrics nicht kennt, gelten als unbekannt. Ordne sie hier einem Status zu.",
      help: "Zeigt, ob Dienste, Server, Deployments oder Checks laufen: Probleme zuerst, jeder Status als Wort und Symbol.",
    },
    newWidget: {
      noModels:
        "Veröffentliche zuerst ein Modell oder lege eine Tabelle unter Daten & Kennzahlen an.",
      noImageModels:
        "Veröffentliche zuerst ein Modell mit einem Bildfeld, zum Beispiel aus einer eigenen API.",
      noStateModels:
        "Veröffentliche zuerst ein Modell mit einem Statusfeld, zum Beispiel aus Railway, Vercel oder Hetzner Cloud.",
      noMetrics: "Füg zuerst eine Verbindung mit Metriken hinzu.",
      noBreakdown: "Noch lässt sich keine Metrik aufschlüsseln.",
      noImage: "Lade zuerst ein Bild hoch (Dashboard-Einstellungen, Logo).",
      text: "## Überschrift\nEtwas Text",
      notBreakable: "Diese Metrik lässt sich nicht in Balken aufschlüsseln.",
      noGoals: "Leg zuerst ein Ziel an (Seite Ziele).",
      noReviews: "Verbinde zuerst App Store Connect.",
    },
    status: {
      liveOn: "Live auf {screens}",
      notLive: "Auf keinem Bildschirm",
      canvasSlide: "Folie {number} · {ratio} · Vorschau {width} × {height}",
      canvasSlideNamed:
        "Folie {number} · {name} · {ratio} · Vorschau {width} × {height}",
      gridOk: "Raster ✓",
      gridProblems: "⚠ Platzierung prüfen",
      readable: "Aus der Entfernung lesbar:",
      allFit: "alle Beschriftungen passen",
      labelsCut:
        "{count, plural, one {# Beschriftung abgeschnitten} other {# Beschriftungen abgeschnitten}}",
      theme: "Design",
      accent: "Akzent",
      headerOn: "Kopfzeile · Uhr an",
      headerOff: "Kopfzeile · Uhr aus",
      keys: "Pfeile verschieben · ⇧ Größe · ⌫ löschen",
      keysHelp:
        "Klick auf ein Widget, um es zu bearbeiten; zieh es, um es zu verschieben, und an seinen Kanten, um die Größe zu ändern (Pfeiltasten und Umschalt+Pfeiltasten tun dasselbe). Klick auf den Hintergrund der Folie für die Folien- und Dashboard-Einstellungen.",
    },
    fit: {
      labelFits: "Beschriftung passt bei 1080p",
      labelFitsValue: "Beschriftung passt bei 1080p · Wert {size} px",
      textFits: "Text passt bei 1080p",
      clockFits: "Alles, was die Uhr zeigt, passt bei 1080p",
      clockPartsHidden:
        "{hidden, select, zone {Die Zeitzone passt nicht und wird weggelassen.} date {Das Datum passt nicht und wird weggelassen.} other {Datum und Zeitzone passen nicht und werden weggelassen.}} Eine größere Uhr zeigt mehr.",
      countdownPassed:
        "Das Ziel ist vorbei: Bildschirme zeigen den Text, wenn erreicht. Wähl ein späteres Datum, um wieder herunterzuzählen.",
      countdownTargetHidden:
        "Beschriftung passt bei 1080p. Die Zielzeile passt nicht und wird weggelassen.",
    },
    readability: {
      titleCut: "Der Titel wird auf TVs abgeschnitten.",
      resourceCut: "Der Name der Ressource wird auf TVs abgeschnitten.",
      wider:
        "{title, select, shorten {Mach es {width} Zellen breit oder kürze den Titel.} set {Mach es {width} Zellen breit oder gib einen kürzeren Titel ein.} other {Mach es {width} Zellen breit.}}",
      shorterTitle:
        "{title, select, shorten {Kürze den Titel.} other {Gib einen kürzeren Titel ein.}}",
      fewerResources: "Zeig weniger Ressourcen darin.",
      rowsCut:
        "Zeigt auf TVs {shown} von {limit} Zeilen. Mach es höher oder zeig weniger Zeilen.",
      textCutResize:
        "Der Text wird auf TVs abgeschnitten. Mach es {w} × {h} Zellen groß oder kürze den Text.",
      textCut: "Der Text wird auf TVs abgeschnitten. Kürze den Text.",
      labelWarning:
        "Auf einem TV braucht diese Beschriftung bei dieser Breite {lines} Zeilen und würde abgeschnitten (höchstens {max}). Kürze den Titel oder mach das Widget breiter.",
      formatsAttentionTitle:
        "Im gespeicherten Stand, in {formats}: Eine Beschriftung oder ein Text wird abgeschnitten, der Name passt nicht in die Kopfzeile oder Widgets warten auf deine Prüfung.",
    },
    formats: {
      switcher: "Bildschirmformate",
      names: {
        "16x9": "TV",
        "21x9": "Ultrabreit",
        "4x3": "Klassisch",
        "3x4": "Tablet hochkant",
        "9x16": "Hochformat",
        scroll: "Smartphone",
      },
      scrollRatio: "Scroll-Ansicht",
      layout: {
        primary: "Primär",
        auto: "Automatisch",
        custom: "Angepasst",
      },
      attention: "{count, plural, one {# Warnung} other {# Warnungen}}",
      toReview: "{count} zu prüfen",
      screens:
        "{count, plural, one {Von # verbundenen Bildschirm genutzt} other {Von # verbundenen Bildschirmen genutzt}}",
      chipLabel:
        "{name} {ratio}, {layout}{attention, plural, =0 {} one {, # Warnung} other {, # Warnungen}}{review, plural, =0 {} other {, # zu prüfen}}{screens, plural, =0 {} one {, von # Bildschirm genutzt} other {, von # Bildschirmen genutzt}}",
      allFormats: "Alle Formate",
      devices: "Vorschau auf",
      device: {
        tv: "TV",
        "tv-portrait": "TV hochkant",
        "monitor-wide": "Ultrabreiter Monitor",
        monitor: "Monitor",
        "monitor-portrait": "Monitor hochkant",
        "tablet-landscape": "Tablet",
        "tablet-portrait": "Tablet",
        phone: "Smartphone",
      },
      frameLabel: "Vorschau: {name} {ratio}, {device}",
      scrollFrameLabel: "Vorschau: Scroll-Ansicht, {device}",
      autoNote:
        "Automatisch aus dem Layout in {primary} angeordnet: Deine ungespeicherten Änderungen dort erscheinen hier sofort. Um diese Folie in diesem Format von Hand anzuordnen, wähl „Dieses Format anpassen“.",
      customNote:
        "{count, plural, one {# Folie ist} other {# Folien sind}} in diesem Format von Hand angeordnet, die anderen automatisch. Ungespeicherte Änderungen in {primary} erscheinen hier sofort.",
      scrollNote:
        "Die Dashboard-Seite auf Smartphones und Tablets: jede Folie als Abschnitt, in Lesereihenfolge.",
      pages: "Seiten",
      page: "Seite {page} von {pages}",
      announce:
        "{name} {ratio}{pages, plural, =1 {} other {, Seite {page} von {pages}}}",
      announceScroll: "Scroll-Ansicht, {device}",
      announceOverview: "Alle Formate nebeneinander",
      warningsTitle: "Lesbarkeit in {ratio}",
      noWarnings: "In diesem Format ist alles gut lesbar.",
      warning: {
        label_cut: "{widget}: Die Beschriftung wird abgeschnitten.",
        text_cut: "{widget}: Der Text wird abgeschnitten.",
        continues: "Geht auf {pages} Seiten weiter.",
        widget_hidden: "{widget} ist in diesem Format ausgeblendet.",
        widget_to_review: "{widget} wurde automatisch platziert: Prüf es.",
        widget_too_small: "{widget} ist kleiner als seine Mindestgröße.",
        header_name_cut:
          "Der Name des Dashboards passt nicht in die Kopfzeile.",
        clock_parts_hidden:
          "{widget}: Datum oder Zeitzone passen nicht, die Uhr zeigt nur einen Teil.",
        countdown_passed:
          "{widget}: Das Ziel ist vorbei, es zeigt seinen Text, wenn erreicht.",
        rows_cut: "{widget}: Zeigt {shown} von {limit} Zeilen.",
        goal_missing:
          "{widget}: Das Ziel wurde gelöscht. Wähl ein anderes Ziel.",
      },
      showInEditor: "In {primary} auswählen",
      openFormat: "{name} {ratio} öffnen",
      overviewHelp:
        "Jedes Format mit dieser Folie; wähl eins, um es genauer anzusehen.",
      customize: "Dieses Format anpassen",
      customizeHelp:
        "Ordne diese Folie in {ratio} von Hand an, ausgehend vom automatischen Layout. Andere Folien bleiben automatisch, und Widgets, die du in {primary} hinzufügst, werden hier für dich zum Prüfen platziert.",
      backToAuto: "Zurück zu automatisch",
      backToAutoConfirm: "Diese Folie in {ratio} wieder automatisch anordnen?",
      backToAutoConfirmText:
        "Deine Anordnung für {ratio} wird entfernt (Rückgängig holt sie zurück).",
      customEditorNote:
        "Diese Folie ist in {ratio} von Hand angeordnet. Position, Größe, Seite und Sichtbarkeit gelten hier nur für {ratio}. Widgets fügst du in {primary} hinzu.",
      contentEverywhere:
        "Inhaltliche Änderungen gelten für dieses Widget in jedem Format. Position, Größe, Seite und Sichtbarkeit in {ratio} gelten nur dort.",
      addPage: "Seite hinzufügen",
      removePage: "Seite {page} entfernen",
      pageEmpty: "Nur eine leere Seite lässt sich entfernen.",
      hideIn: "In {ratio} ausblenden",
      moveToPage: "Auf Seite verschieben",
      looksGood: "Passt so",
      looksGoodAll:
        "{count, plural, one {Passt so (# Widget)} other {Passt so (alle #)}}",
      reviewNote:
        "{count, plural, one {# Widget wurde nach einer Änderung in {primary} automatisch platziert: Prüf es und wähl dann „Passt so“.} other {# Widgets wurden nach Änderungen in {primary} automatisch platziert: Prüf sie und wähl dann „Passt so“.}}",
      hiddenTitle: "In {ratio} ausgeblendet",
      showIn: "Anzeigen",
      showInLabel: "{name} in {ratio} anzeigen",
      makePrimary: "{ratio} zum primären Format machen",
      makePrimaryConfirm: "{name} {ratio} zum primären Format machen?",
      makePrimaryConfirmText:
        "Das speichert das Dashboard. Du gestaltest dann in {ratio}, und das Layout in {primary} bleibt als angepasstes Layout erhalten.",
      makePrimaryBlocked:
        "Damit {ratio} das primäre Format werden kann, muss dort jede Folie auf eine Seite passen und jedes Widget angezeigt werden.",
      blockedOverflow: "{slide} geht auf mehr als einer Seite weiter.",
      blockedHidden: "{slide} blendet Widgets aus.",
      moveOverflow: "Überlauf auf neue Folien verschieben",
      moveOverflowHelp:
        "Jede Seite nach der ersten wird eine neue Folie direkt nach ihrer Folie, mit den Widgets, die diese Seite in {ratio} zeigt. Das lässt sich rückgängig machen.",
      primaryChanged: "{ratio} ist jetzt das primäre Format.",
    },
    document: {
      noSpace: "Auf dieser Folie ist kein Platz mehr dafür.",
      spotTaken: "Dieser Platz ist belegt; das Widget wurde nicht hinzugefügt.",
      limits: {
        slides: "Ein Dashboard hat höchstens {max} Folien.",
        widgetsPerSlide: "Eine Folie hat höchstens {max} Widgets.",
        dataWidgets: "Ein Dashboard zeigt höchstens {max} Widgets mit Daten.",
      },
      problems: {
        nameMissing: "Das Dashboard braucht einen Namen.",
        nameTooLong: "Der Name des Dashboards ist länger als {max} Zeichen.",
        defaultDuration:
          "Die Standarddauer einer Folie muss zwischen {min} und {max} Sekunden liegen.",
        slideNameTooLong: "{slide}: Der Name ist länger als {max} Zeichen.",
        slideDuration:
          "{slide}: Die Dauer muss zwischen {min} und {max} Sekunden liegen.",
        slideWidgets: "{slide}: Eine Folie hat höchstens {max} Widgets.",
        atSlide: "{slide}: {message}",
        outside: "{name} liegt außerhalb des Rasters.",
        tooSmall: "{name} muss mindestens {w} × {h} Zellen groß sein.",
        overlaps: "{name} überlappt ein anderes Widget.",
        emptyTitle: "{name} hat einen leeren Titel.",
        titleTooLong: "{name}: Der Titel ist länger als {max} Zeichen.",
        textEmpty: "Ein Text-Widget braucht etwas Text.",
        textTooLong: "Ein Text-Widget fasst höchstens {max} Zeichen.",
        invalid: "{name}: {problem}",
      },
      typeName:
        "{type, select, measure {Kennzahl} items {Neueste Einträge} state {Dienststatus} rows {Zeilen} metric {Metrik} line {Liniendiagramm} bar {Balkendiagramm} table {Tabelle} review {Neueste Bewertung} compare {Vergleich} image {Bild} text {Text} clock {Uhr} status {Status} countdown {Countdown} gauge {Ziel} other {Widget}}",
      namedWidget:
        "{title} ({type, select, measure {Kennzahl} items {Neueste Einträge} state {Dienststatus} rows {Zeilen} metric {Metrik} line {Liniendiagramm} bar {Balkendiagramm} table {Tabelle} review {Neueste Bewertung} compare {Vergleich} image {Bild} text {Text} clock {Uhr} status {Status} countdown {Countdown} gauge {Ziel} other {Widget}})",
      copyOf: "{name} (Kopie)",
      continued: "{name} ({part})",
      slide: "Folie {number}",
      quoted: "„{name}“",
      announce: {
        overflowMoved:
          "{added, plural, one {Überlauf auf # neue Folie verschoben.} other {Überlauf auf # neue Folien verschoben.}}",
        slideAdded: "Folie {number} hinzugefügt.",
        slideDuplicated: "{slide} als Folie {number} dupliziert.",
        deleted: "{name} gelöscht.",
        slideMoved: "{slide} an Position {position} von {count} verschoben.",
        widgetPlaced:
          "{name} in Spalte {column}, Zeile {row} {verb, select, duplicated {dupliziert} pasted {eingefügt} other {hinzugefügt}}.",
        typeNoRoom:
          "{type, select, metric {Eine Metrik} line {Ein Liniendiagramm} bar {Ein Balkendiagramm} table {Eine Tabelle} review {Eine neueste Bewertung} compare {Ein Vergleich} image {Ein Bild} text {Ein Text} clock {Eine Uhr} status {Eine Statusübersicht} countdown {Ein Countdown} other {Ein Widget}} braucht mindestens {w} × {h} Zellen; hier ist kein Platz dafür.",
        typeChanged:
          "{name} ist jetzt {type, select, metric {eine Metrik} line {ein Liniendiagramm} bar {ein Balkendiagramm} table {eine Tabelle} review {eine neueste Bewertung} compare {ein Vergleich} image {ein Bild} text {ein Text} clock {eine Uhr} status {eine Statusübersicht} countdown {ein Countdown} other {ein Widget}}.",
        undone: "Rückgängig gemacht.",
        redone: "Wiederholt.",
        discarded: "Änderungen verworfen.",
        saved: "Gespeichert. Bildschirme zeigen die neue Version.",
        reloaded: "Gespeicherte Version neu geladen.",
        moved: "{name} nach Spalte {column}, Zeile {row} verschoben.",
        resized: "{name} auf {w} × {h} Zellen geändert.",
        resizedAt:
          "{name} auf {w} × {h} Zellen in Spalte {column}, Zeile {row} geändert.",
        cannotMove: "{name} kann nicht weiter in diese Richtung.",
        minimumSize: "{name} hat seine Mindestgröße, {w} × {h} Zellen.",
        atEdge: "{name} ist am Rand der Folie.",
        mustStay: "{name} muss auf der Folie bleiben.",
        wouldOverlap: "{name} würde {other} überlappen; es bleibt, wo es war.",
        customized:
          "Diese Folie ist in {format} jetzt von Hand angeordnet{pages, plural, =1 {} other {, auf # Seiten}}.",
        backToAuto:
          "Diese Folie wird in {format} wieder automatisch angeordnet.",
        looksGood: "{name} passt in {format}.",
        looksGoodAll:
          "Alle automatisch platzierten Widgets passen in {format}.",
        pageAdded: "Seite {page} in {format} hinzugefügt.",
        pageRemoved: "Seite {page} in {format} entfernt.",
        movedToPage: "{name} auf Seite {page} verschoben.",
        hidden: "{name} ist in {format} ausgeblendet.",
        shown: "{name} wird in {format} wieder angezeigt, auf Seite {page}.",
        noRoomIn:
          "In {format} ist kein Platz für {name}. Schaff Platz oder füg eine Seite hinzu.",
        pageLimit: "Eine Folie hat in {format} höchstens {max} Seiten.",
        lastPage: "Eine Folie behält mindestens eine Seite.",
        pageNotEmpty:
          "Auf Seite {page} sind noch Widgets: Verschieb sie zuerst auf eine andere Seite oder blende sie aus.",
      },
    },
    states: {
      loading: "Studio wird geladen",
      notFoundTitle: "Dieses Dashboard gibt es nicht",
      notFoundDescription: "Vielleicht wurde es gelöscht.",
      backToDashboards: "Zurück zu den Dashboards",
      errorTitle: "Das Studio konnte nicht geöffnet werden",
      backToDashboard: "Zurück zum Dashboard",
      projectsFailed: "Die Projekte konnten nicht geladen werden.",
      currentProject: "Aktuelles Projekt",
      devicesFailed: "Die Bildschirme konnten nicht geladen werden.",
      currencyFailed:
        "Umgerechnete Währungen konnten nicht geladen werden: Es gibt nur die Anzeigewährung und genaue Währungen.",
      goalsFailed: "Die Ziele konnten nicht geladen werden.",
    },
    bar: {
      label: "Studio",
      hideSlides: "Folien ausblenden",
      showSlides: "Folien einblenden",
      hideInspector: "Eigenschaften ausblenden",
      showInspector: "Eigenschaften einblenden",
      back: "Dashboards",
      untitled: "Ohne Namen",
      saved: "Gespeichert",
      unsaved: "Ungespeicherte Änderungen",
      checking: "Wird geprüft…",
      offline: "Offline",
      formatsToCheck:
        "{count, plural, one {# Format zu prüfen} other {# Formate zu prüfen}}",
      liveCount:
        "{count, plural, one {Live auf # Bildschirm} other {Live auf # Bildschirmen}}",
      noScreensRole: "Deine Rolle kann keine Bildschirme wählen.",
      noChanges: "Keine Änderungen zum Speichern.",
      waiting: "Wartet, bis eine Prüfung fertig ist.",
      offlineReason:
        "Du bist offline. Deine Änderungen bleiben hier, bis du speicherst.",
      more: "Mehr",
      discard: "Änderungen verwerfen",
      nothingToDiscard: "Keine Änderungen zum Verwerfen.",
      shortcuts: "Tastenkürzel",
      openPage: "Dashboard-Seite öffnen",
      templateUpdate: "Vorlagen-Update prüfen",
      inspectorWidth: "Breite der Eigenschaften",
      sheetHandle: "Eigenschaften: nach oben oder unten schieben",
      sheetExpand: "Mehr von den Eigenschaften zeigen",
      sheetCollapse: "Weniger von den Eigenschaften zeigen",
      keys: {
        save: "Speichern",
        undo: "Rückgängig",
        redo: "Wiederholen",
        copy: "Widget kopieren",
        paste: "Widget einfügen",
        duplicate: "Widget duplizieren",
        move: "Widget verschieben",
        resize: "Widgetgröße ändern",
        delete: "Widget löschen",
        deselect: "Auswahl aufheben (auf der Folie)",
        moveSlide: "Folie verschieben (in der Folienliste)",
      },
    },
    banner: {
      conflictText:
        "Deine Änderungen sind noch da. Speichere sie als Kopie oder lade die gespeicherte Version.",
      refusedTitle: "Nicht gespeichert",
      refusedText: "Behebe zuerst:",
      unreachableTitle: "netrics ist nicht erreichbar",
      unreachableText:
        "Es wurde nichts gespeichert. Deine Änderungen sind noch da.",
      tryAgain: "Erneut versuchen",
      listsTitle: "Einige Daten konnten nicht aufgelistet werden",
      listsText:
        "Felder, die ein Modell oder eine Tabelle wählen, sind vielleicht leer.",
      copyRefused: "Die Kopie wurde nicht gespeichert: {message}",
      copyUnreachable:
        "netrics ist nicht erreichbar. Die Kopie wurde nicht gespeichert.",
      copyFixFirst: "Behebe zuerst diese Punkte, dann speichere die Kopie:",
      reloadRefused:
        "Die gespeicherte Version konnte nicht geladen werden: {message}",
      reloadUnreachable:
        "netrics ist nicht erreichbar. Die gespeicherte Version wurde nicht geladen.",
    },
    session: {
      leaveSaving:
        "Deine Änderungen werden gespeichert. Trotzdem verlassen? Das Speichern läuft von selbst zu Ende.",
      leaveChecking:
        "Eine Prüfung läuft noch. Wenn du jetzt gehst, geht ihr Ergebnis verloren.",
      saved: "Gespeichert.",
      savedCopy: "Als Kopie gespeichert.",
      discarded: "Änderungen verworfen.",
      reloaded: "Die gespeicherte Version wurde geladen.",
      confirmedSave: "Bestätigt. Speichere noch einmal.",
      confirmedCopy:
        "Bestätigt. Wähle noch einmal „Meine als Kopie speichern“.",
      undo: "Rückgängig",
      unfinished: "Schließ „{label}“ ab oder leere das Feld.",
      unfinishedFormula:
        "Übernimm die Filterformel von {label} oder verwirf sie.",
      problems: "Probleme",
    },
  },
  dashboard: {
    slideShow: "Diashow",
    loadFailed: "Dieses Dashboard konnte nicht geladen werden.",
    backToWorkspaces: "Zurück zu deinen Workspaces",
    loading: "Dashboard wird geladen…",
    pageTitle: "Dashboard · netrics",
    breadcrumb: "Dashboards",
    slides: "Folien",
    slideOff: "aus",
    fullScreen: "Vollbild",
    exitFullScreen: "Vollbild beenden",
    slideEmpty: "Diese Folie hat noch keine Widgets.",
    tvPageTitle: "TV-Modus · netrics",
    source: "Quelle",
    displayMode: "Ansicht",
    screenView: "Bildschirm-Ansicht",
    scrollView: "Scroll-Ansicht",
    live: "Live",
    offline: "Offline",
    scrollSlides: "Folien von {name}",
    breadcrumbLabel: "Wo du bist",
    emptyTitle: "Dieses Dashboard ist leer",
    emptyText: "Füg im Studio Widgets hinzu, dann zeigen sie hier Live-Daten.",
    emptyReadOnly:
      "Noch hat niemand Widgets hinzugefügt. Deine Rolle kann Dashboards ansehen, nicht ändern.",
    emptyArchived:
      "Es ist archiviert und darum schreibgeschützt. Wechsle über sein Update zurück, um es zu bearbeiten.",
    emptyNeedsSource:
      "Widgets zeigen Zahlen aus deinen Quellen. Füg zuerst eine Quelle hinzu, dann baust du dieses Dashboard im Studio.",
    addSource: "Quelle hinzufügen",
  },
  themePreview: {
    label: "Vorschau einer Folie in diesem Design",
    downloads: "Downloads",
    proceeds: "Erlöse · Alle Apps",
    updated: "Aktualisiert {time}",
    clicks: "Klicks in der Suche",
    downloadsByApp: "Downloads nach App",
  },
  tileCurrency: {
    workspaceConverted: "Workspace: umgerechnet in {currency} (≈)",
    workspaceLargestNow:
      "Workspace: pro Währung, die größte (jetzt {currency})",
    workspaceLargest: "Workspace: pro Währung, die größte",
    conversionTitle:
      "Umgerechnet mit dem EZB-Referenzkurs des jeweiligen Tages (am Wochenende und an Feiertagen mit dem zuletzt veröffentlichten). Apples eigene Berichte verwenden andere Kurse.",
    ecbRates: "EZB-Referenzkurse",
  },
};
