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
      dragCancelledToSave:
        "Ziehen abgebrochen, um zu speichern. Das Widget bleibt, wo es war.",
      toReview: "Zu prüfen",
      toReviewLabel: "Automatisch platziert, zu prüfen",
      keyboardHelpCustom:
        "Pfeiltasten verschieben das Widget in diesem Format um eine Zelle, Umschalt und Pfeiltasten ändern seine Größe, Entf blendet es in diesem Format aus, Esc kehrt zur Folie zurück.",
      emptyPage:
        "Auf dieser Seite ist noch nichts. Verschieb ein Widget hierher oder entfern die Seite.",
      emptyCustomSlide:
        "Diese Folie ist leer. Füg Widgets im primären Format hinzu.",
    },
    stage: {
      formats: "Bildschirmformate",
      layout: {
        primary: "Primär",
        auto: "Automatisch",
        custom: "Angepasst",
        scroll: "Scroll-Ansicht",
      },
      screensWords:
        "{count, plural, one {Bildschirm nutzt dieses Format} other {Bildschirme nutzen dieses Format}}",
      toReviewLead: "zu prüfen:",
      needsAttention: "braucht Aufmerksamkeit",
      screens:
        "{count, plural, one {# Bildschirm nutzt dieses Format} other {# Bildschirme nutzen dieses Format}}",
      allFormats: "Alle Formate",
      previousPage: "Vorherige Seite",
      nextPage: "Nächste Seite",
      page: "Seite {page} von {pages}",
      firstPage: "Das ist die erste Seite.",
      lastPage: "Das ist die letzte Seite.",
      slide: "Folie {number}",
      slideNamed: "Folie {number} · {name}",
      check: "Prüfen",
      cutOff: "{count} abgeschnitten",
      accent: "Akzent {color}",
      headerOn: "Kopfzeile an",
      headerOff: "Kopfzeile aus",
      clipboard: "Widget",
      copy: "Widget kopieren",
      paste: "Widget einfügen",
      pasteNamed: "{name} einfügen",
      duplicate: "Widget duplizieren",
      selectFirst: "Wähl zuerst ein Widget aus.",
      nothingCopied: "Noch nichts kopiert.",
      primaryOnly: "Widgets fügst du im primären Format hinzu.",
      emptyTitle: "Diese Folie ist leer",
      emptyText: "Füg ein Widget aus der Liste hinzu oder zieh eins hierher.",
      addWidget: "Widget hinzu\u00ADfügen",
    },
    addMenu: {
      group: "Widget hinzu\u00ADfügen",
      add: "Widget hinzu\u00ADfügen",
      hint: "Klick, um es am ersten freien Platz einzufügen, oder zieh es auf die Folie",
      addType:
        "{type, select, measure {Kennzahl} items {Neueste Einträge} state {Dienststatus} rows {Zeilen} metric {Metrik} line {Liniendiagramm} bar {Balkendiagramm} table {Tabelle} review {Neueste Bewertung} compare {Vergleich} image {Bild} text {Text} clock {Uhr} status {Status} countdown {Countdown} gauge {Ziel} other {Widget}} hinzufügen",
    },
    showOnScreens: {
      unsaved:
        "Bildschirme zeigen die gespeicherte Version. Ungespeicherte Änderungen erscheinen, sobald du speicherst.",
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
      controls: "Wiedergabe steuern",
      onlyOne: "Es wird nur eine Folie gezeigt.",
      noneShown: "Es wird keine Folie gezeigt.",
    },
    images: {
      none: "Keins",
      change: "Ändern",
      remove: "Entfernen",
      unavailable: "Bild nicht verfügbar",
      unavailableHelp:
        "Es ist nicht mehr in der Bibliothek. Entferne es oder wähl ein anderes.",
      chooseTitle: "Bild auswählen",
      chooseDescription: "Für „{label}“",
      drop: "Bild hier ablegen oder Datei auswählen",
      dropHint: "PNG, JPEG oder WebP, bis 1 MiB",
      chooseFile: "Datei auswählen",
      appIcons: "App-Icons",
      libraryTitle: "Bibliothek",
      libraryEmpty: "Noch keine Bilder. Lade oben eins hoch.",
      size: "{width} × {height}",
      usedOnDashboard: "Auf diesem Dashboard verwendet.",
      undoCanRestore:
        "Rückgängig kann es noch zurückholen. Speichere zuerst, um es zu löschen.",
      removed: "Bild aus „{label}“ entfernt.",
      uploaded: "Bild hochgeladen.",
      wrongType: "Wähl ein PNG-, JPEG- oder WebP-Bild.",
      tooLarge:
        "Das Bild ist größer als 1 MiB. Exportiere es kleiner und versuch es noch einmal.",
      notOpen: "Das Studio ist nicht geöffnet.",
      fetching: "Wird geladen…",
      untitled: "Bild ohne Namen",
      option: "{name} ({width} × {height})",
      uploading: "Wird hochgeladen…",
      deleteNamed: "Bild {name} löschen",
      deleteConfirm: "{name} aus der Bibliothek löschen?",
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
      keepOne: "Ein Dashboard behält mindestens eine Folie",
      duplicate: "Duplizieren",
      delete: "Folie löschen",
    },
    widgetPanel: {
      allResources: "Alle {plural}",
      title: "Titel",
      titleOptional: "Titel (optional)",
      shownAs: "Angezeigt als {label}",
      type: "Typ",
    },
    compareMeasure: {
      intro:
        "Speichere dieses Verhältnis als Kennzahl unter Daten & Kennzahlen, damit andere Dashboards dieselbe Definition nutzen können.",
      nameLabel: "Name der Kennzahl",
      nameHelp:
        "Benennt das Modell, sein Verhältnis und die erzeugte Aufbereitung.",
      preview: "Als Kennzahl speichern…",
      previewing: "Wird geprüft…",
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
      model: "Modell",
      image: "Bild",
      title: "Titel",
      subtitle: "Untertitel",
      none: "Keiner",
      time: "Zeit",
      layout: "Anzeigen",
      grid: "Als Raster",
      rotate: "Nacheinander",
      count: "Neueste Einträge",
      rotateSeconds: "Sekunden pro Eintrag",
      imageFit: "Bildanpassung",
      cover: "Füllen",
      contain: "Einpassen",
      showTime: "Zeit anzeigen",
      help: "Zeigt die neuesten Datensätze des Modells mit ihren Bildern. Die Bilder stammen aus den neuesten Datensätzen jedes Streams einer eigenen API.",
    },
    state: {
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
      noImage:
        "Lade zuerst ein Bild hoch: beim Logo im Tab „Dashboard“ oder beim Hintergrund einer Folie.",
      text: "## Überschrift\nEtwas Text",
      notBreakable: "Diese Metrik lässt sich nicht in Balken aufschlüsseln.",
      noGoals: "Leg zuerst ein Ziel an (Seite Ziele).",
      noReviews: "Verbinde zuerst App Store Connect.",
    },
    status: {
      liveOn: "Live auf {screens}",
      notLive: "Auf keinem Bildschirm",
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
      scrollRatio: "Scroll-Ansicht",
      toReview: "{count} zu prüfen",
      shownOn: "Angezeigt auf",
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
      frameLabel: "{device} · {width} × {height}",
      autoNote:
        "Automatisch aus dem Layout in {primary} angeordnet: Deine ungespeicherten Änderungen dort erscheinen hier sofort. Um diese Folie in diesem Format von Hand anzuordnen, wähl „Anpassen“.",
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
      warningItem: "{slide}: {text}",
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
      overviewHelp:
        "Jedes Format mit dieser Folie; wähl eins, um es genauer anzusehen.",
      customize: "Anpassen",
      customizeHelp: "{ratio} von Hand anordnen",
      backToAuto: "Zurück zu automatisch",
      backToAutoDone: "{ratio} wird wieder automatisch angeordnet.",
      customHead: "{ratio} für diese Folie von Hand angeordnet",
      addPage: "Seite hinzufügen",
      removePage: "Seite {page} entfernen",
      pageRemoved: "Seite {page} entfernt.",
      pagesFull: "Ein Layout hat höchstens {count} Seiten.",
      pageEmpty: "Nur eine leere Seite lässt sich entfernen.",
      looksGoodAll: "Passt so für alle",
      reviewNote:
        "{count, plural, one {# Widget wurde für dich platziert. Prüf es.} other {# Widgets wurden für dich platziert. Prüf sie.}}",
      hiddenTitle: "In {ratio} ausgeblendet",
      showIn: "In {ratio} anzeigen",
      makePrimary: "Zum primären Format machen",
      makePrimaryConfirm: "{ratio} zum primären Format machen?",
      makePrimaryConfirmText:
        "Das speichert das Dashboard. Du gestaltest dann in {ratio}, und das Layout in {primary} bleibt als angepasstes Layout erhalten.",
      makePrimaryBlocked:
        "Damit {ratio} das primäre Format werden kann, muss dort jede Folie auf eine Seite passen und jedes Widget angezeigt werden.",
      blockedOverflow: "{slide} hat Widgets, die nicht passen.",
      blockedHidden: "{slide} blendet Widgets aus.",
      blockedCount:
        "{count, plural, one {# Folie verhindert das; sie steht unter dem Bild.} other {# Folien verhindern das; sie stehen unter dem Bild.}}",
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
    },
    lists: {
      retry: "Erneut versuchen: {list}",
      retryIn: "Erneut versuchen: {list} ({place})",
      notLoaded: "Nicht geladen",
      models: {
        name: "veröffentlichte Modelle",
        failed: "Veröffentlichte Modelle konnten nicht geladen werden.",
      },
      tables: {
        name: "Tabellen",
        failed: "Die Tabellen konnten nicht geladen werden.",
      },
      sources: {
        name: "veröffentlichte Modelle und Tabellen",
        failed:
          "Veröffentlichte Modelle und Tabellen konnten nicht geladen werden.",
      },
      goals: {
        name: "Ziele",
        failed: "Die Ziele konnten nicht geladen werden.",
      },
      projects: {
        name: "Projekte",
        failed: "Die Projekte konnten nicht geladen werden.",
      },
      screens: {
        name: "Bildschirme",
        failed: "Die Bildschirme konnten nicht geladen werden.",
      },
      conversions: {
        name: "umgerechnete Währungen",
        failed:
          "Umgerechnete Währungen konnten nicht geladen werden: Es gibt nur die Anzeigewährung und genaue Währungen.",
      },
      currencies: {
        name: "Währungen",
        failed: "Die Währungen des Widgets konnten nicht geladen werden.",
      },
      resources: {
        name: "{plural}",
        failed: "Die {plural} konnten nicht geladen werden.",
      },
      values: {
        name: "Werte",
        failed: "Die Werte konnten nicht geladen werden.",
      },
      versions: {
        name: "Versionen",
        failed:
          "Veröffentlichte Versionen konnten nicht geladen werden. Ohne festgelegte Version folgt das Widget der neuesten.",
      },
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
      screensUnknown: "Bildschirme unbekannt",
      noScreensRole: "Deine Rolle kann keine Bildschirme wählen.",
      noChanges: "Keine Änderungen zum Speichern.",
      waiting: "Wartet, bis eine Prüfung fertig ist.",
      offlineReason:
        "Du bist offline. Deine Änderungen bleiben hier, bis du speicherst.",
      more: "Mehr",
      discard: "Änderungen verwerfen",
      nothingToDiscard: "Keine Änderungen zum Verwerfen.",
      nothingToUndo: "Nichts rückgängig zu machen.",
      nothingToRedo: "Nichts zu wiederholen.",
      noSlideToPlay: "Es gibt keine Folie zum Abspielen.",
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
      dismiss: "Schließen",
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
    inspector: {
      widgetHidden: "Widget in {ratio} ausgeblendet.",
      primaryOnly: "Nur im Hauptformat.",
      tabsLabel: "Widget-Einstellungen",
      data: "Daten",
      content: "Inhalt",
      style: "Stil",
      layout: "Layout",
      tabProblem: "braucht Aufmerksamkeit",
      noStyle: "Dieser Typ hat keine Stil-Einstellungen.",
      widgetMenu: "Widget-Aktionen",
      copy: "Kopieren",
      duplicate: "Duplizieren",
      hideIn: "In {ratio} ausblenden",
      deleteWidget: "Widget löschen",
      widgetDeleted: "Widget gelöscht.",
      position: "Spalte {column}, Zeile {row} · {w} × {h}",
      positionPage:
        "Spalte {column}, Zeile {row} · {w} × {h} · Seite {page} von {pages} in {ratio}",
      positionInFormat: "Spalte {column}, Zeile {row} · {w} × {h} in {ratio}",
      positionHidden: "In {ratio} ausgeblendet",
      contentEverywhere: "Inhaltliche Änderungen gelten in jedem Format.",
      typeSearch: "Typen suchen",
      typeNone: "Kein Typ passt.",
      positionTitle: "Position",
      sizeTitle: "Größe",
      column: "Spalte",
      row: "Zeile",
      width: "Breite",
      height: "Höhe",
      increase: "Erhöhen",
      decrease: "Verringern",
      overlap: "Dort ist schon ein Widget.",
      layoutTextsDropped:
        "{count, plural, one {Eine unfertige Layout-Zahl wurde verworfen} other {# unfertige Layout-Zahlen wurden verworfen}}, weil du das Format verlassen hast.",
      outside: "Das liegt außerhalb des Rasters.",
      tooSmall: "Mindestens {w} × {h} für diesen Typ.",
      page: "Seite",
      pageOption: "Seite {page} von {pages}",
      hideInFormat: "In diesem Format ausblenden",
      looksGood: "Passt so",
      slideTabsLabel: "Folien-Einstellungen",
      slide: "Folie",
      filters: "Filter",
      dashboard: "Dashboard",
      slideMenu: "Folien-Aktionen",
      slideDescription: "{number} von {count} · {seconds} s",
      moveUp: "Nach oben",
      moveDown: "Nach unten",
      firstSlide: "Das ist die erste Folie.",
      lastSlide: "Das ist die letzte Folie.",
      slideDeleted: "Folie gelöscht.",
    },
    slideTab: {
      name: "Name",
      duration: "Dauer",
      durationHelp: "Leer: die Vorgabe des Dashboards",
      seconds: "s",
      showOnScreens: "Auf Bildschirmen zeigen",
      showOnScreensHelp: "Aus: die Folie wird in der Rotation übersprungen.",
      background: "Hintergrund",
      dim: "Abdunkeln",
      dimValue: "{percent} %",
      logo: "Logo",
      dashboardLogo: "Logo des Dashboards",
      scope: "Eingrenzung",
      scopeHint:
        "Jedes Widget auf dieser Folie zeigt nur diese Werte, zum Beispiel eine App.",
      noFilters:
        "Füge im Tab Filter einen gemeinsamen Filter hinzu, um eine Folie einzugrenzen.",
      toFilters: "Tab Filter öffnen",
    },
    // The slide inspector's Filters tab.
    filtersTab: {
      hint: "Ein gemeinsamer Filter grenzt jedes Widget ein, das eines seiner Felder liest. Betrachter wählen seine Werte in der Filterleiste.",
      none: "Noch keine gemeinsamen Filter.",
      untitled: "Filter {number}",
      type: "Typ",
      label: "Bezeichnung",
      labelMissing: "Gib eine Bezeichnung ein.",
      control: "Auswahl",
      values: "Werte",
      range: "Bereich",
      rangeBoolean: "Ein Wahr-/Falsch-Filter nimmt nur Werte.",
      models: "Felder je Modell",
      tables: "Felder je Tabelle",
      notUsed: "Nicht verwendet",
      missingField: "{name} (nicht in der Quelle)",
      noSources:
        "Noch kein veröffentlichtes Modell, und kein Widget liest eine Tabelle: Füge eines mit Daten hinzu, um diesen Filter zuzuordnen.",
      orphaned: "{source}: {field}",
      orphanedHint:
        "Kein Widget liest {source} mehr, oder es wird nicht mehr angeboten.",
      orphanedRemove: "Zuordnung zu {source} entfernen",
      orphanedRemoved: "Zuordnung zu {source} entfernt.",
      unknownSource: "Eine Quelle, die es nicht mehr gibt",
      remove: "Entfernen",
      defaultValue: "Standardauswahl",
      defaultValueHint: "Was das Dashboard zeigt, bis Betrachter wählen.",
      fixedScope: "Feste Eingrenzung",
      fixedScopeHint:
        "Gilt immer zusätzlich zur Auswahl der Betrachter, auch auf Bildschirmen.",
      removeFilter: "Filter entfernen",
      removed: "Filter entfernt.",
      addFilter: "Filter hinzufügen",
      addFilterNeedsSource:
        "Veröffentliche zuerst ein Modell oder füge ein Widget hinzu, das eine Tabelle liest: Ein Filter braucht ein Feld.",
    },
    // The slide inspector's Dashboard tab.
    dashboardTab: {
      name: "Name",
      nameMissing: "Gib einen Namen ein.",
      project: "Projekt",
      noProject: "Kein Projekt",
      archived: "{name} (archiviert)",
      currentProject: "Aktuelles Projekt",
      look: "Aussehen",
      theme: "Design",
      builtIn: "Mitgeliefert",
      custom: "Eigene",
      themeUnavailable: "Gelöschtes Design (nicht verfügbar)",
      themeUnavailableHint:
        "Dieses Design wurde gelöscht. Bildschirme zeigen das Standardaussehen, bis du ein anderes wählst.",
      editThemes: "Designs bearbeiten",
      accent: "Akzentfarbe",
      accentPicker: "Akzentfarbe auswählen",
      accentTheme: "Die Akzentfarbe des Designs.",
      accentInvalid: "Gib eine Farbe als #rrggbb ein.",
      useThemeAccent: "Akzentfarbe des Designs verwenden",
      contrastFail:
        "Kontrast {ratio} zur Widget-Fläche: zu gering, um es auf einem TV zu lesen. Unter 3:1 wird das Speichern abgelehnt.",
      contrastWarn:
        "Kontrast {ratio} zur Widget-Fläche: aus der Entfernung schwer zu lesen (4,5:1 empfohlen).",
      contrastOk: "Kontrast {ratio} zur Widget-Fläche: gut lesbar.",
      logo: "Logo",
      header: "Kopfzeile zeigen",
      headerHelp: "Der Name, der Name der Folie und die Uhr über jeder Folie.",
      rotation: "Wechsel",
      advance: "Automatisch weiterschalten",
      advanceHelp: "Aus: Bildschirme zeigen nur die erste Folie.",
      duration: "Standarddauer",
      durationMissing: "Gib eine Standarddauer ein.",
      seconds: "s",
      transition: "Übergang",
      fade: "Überblenden",
      none: "Keiner",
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
    fields: {
      /**
       * The app picker of a metric and of a latest review (its noun's
       * plural: "apps", "sites").
       */
      appPicker: {
        search: "{plural} durchsuchen",
        empty: "Nichts passt.",
      },
      /** The metric family's fields: metric, line, bar and table. */
      metric: {
        source: "Quelle",
        sourceSearch: "Quellen durchsuchen",
        sourceEmpty: "Keine Quelle passt.",
        sourceRemoved: "Entfernte Verbindung",
        metric: "Metrik",
        metricSearch: "Metriken durchsuchen",
        metricEmpty: "Keine Metrik passt.",
        notAvailable: "{name} (nicht verfügbar)",
        barMetrics:
          "Balkendiagramme bieten Metriken an, die sich aufschlüsseln lassen.",
        tableMetrics:
          "Tabellen bieten Metriken an, die sich aufschlüsseln lassen.",
        aggregation: "Aggregation",
        period: "Zeitraum",
        resourceHelp:
          "Alle {count} {plural} von {connection} zusammengezählt oder eine(s) davon.",
        resourcesLoading: "{plural} werden geladen…",
        theConnection: "der Verbindung",
        currency: "Währung",
        convertedGroup: "Umgerechnet mit EZB-Referenzkursen (≈)",
        convertedTo: "Umgerechnet in {currency}",
        exactGroup: "Eine Währung, exakt",
        loadingCurrencies: "Währungen werden geladen…",
        onlyCurrency: "Nur Beträge in {currency}, exakt.",
        approximate:
          "Ungefähr: Jeder Tag wird zum EZB-Referenzkurs dieses Tages umgerechnet. Währungen ohne Kurs werden getrennt gezeigt.",
        largestCurrency:
          "Beträge in verschiedenen Währungen werden nicht addiert: Das Widget zeigt die größte.",
        filters: "Filter",
        filtersHelp:
          "Zähle nur, was diese Werte hat: je einen der größten Werte.",
        addFilter: "Filter hinzufügen",
        filtersKept:
          "Die Metrik ist nicht verfügbar: Das Widget behält diese Filter. Entferne die, die es nicht mehr braucht.",
        storedFilter: "{dimension}: {value}",
        everyDimension: "Jede Dimension dieser Metrik hat schon einen Filter.",
        filterDimension: "Filter {number}: Dimension",
        filterValue: "Filter {number}: Wert",
        valuePlaceholder: "Wert wählen",
        searchValues: "Werte durchsuchen",
        noValue: "Kein Wert passt.",
        valuesLoading: "Werte werden geladen…",
        valuesStatus:
          "{count, plural, =0 {Keine Werte in diesem Zeitraum} one {Der eine Wert in diesem Zeitraum} other {Die # größten Werte in diesem Zeitraum}}",
        removeFilter: "Filter {number} entfernen",
        filterRemoved: "Filter auf „{dimension}“ entfernt.",
        groupBy: "Gruppieren nach",
        bars: "Balken",
        barsHelp:
          "3 bis 10: die größten Gruppen, der Rest zusammengefasst als „Andere“.",
        rows: "Zeilen",
        rowsHelp:
          "3 bis 10: die größten Gruppen. Ein Bildschirm zeigt die Zeilen, die passen, und sagt, wie viele.",
        increase: "Erhöhen",
        decrease: "Verringern",
        showChange: "Veränderung zum vorherigen Zeitraum",
        sparkline: "Sparkline",
        showPrevious: "Vorheriger Zeitraum (gestrichelt)",
        axisLabels: "Achsenbeschriftungen",
        showOthers: "Zeile „Andere“ mit dem Rest zusammengefasst",
      },
      /** A compare widget's fields. */
      compare: {
        top: "Oben",
        topHelp: "Der Zähler: was gezählt wird.",
        bottom: "Unten",
        bottomHelp: "Der Nenner: wodurch geteilt wird.",
        sharedPeriod: "Beide Seiten nutzen diesen Zeitraum.",
        showAs: "Anzeigen als",
        percent: "Prozent",
        ratio: "Verhältnis",
        showAsHelp:
          "Prozent (32,7 %) braucht zwei Seiten ohne Währung; ein Verhältnis (4,62; 0,42 €) aus einem Betrag geteilt durch eine Anzahl ist ein Betrag pro Stück.",
        ratioLabel: "Bezeichnung",
        ratioLabelPlaceholder: "Verhältnis",
        ratioLabelHelp: "Neben dem Verhältnis, z. B. „Conversion“.",
        change: "Veränderung zum vorherigen Zeitraum",
        saveTitle: "Als Kennzahl speichern",
        noPublish: "Deine Rolle kann keine Kennzahlen veröffentlichen.",
        pinFirst: "Wähl zuerst eine Währung.",
        nameFirst: "Gib der Kennzahl zuerst einen Namen.",
        boundTitle: "Kennzahl",
      },
      /** A measure widget's fields. */
      measure: {
        source: "Quelle",
        sourceSearch: "Modelle und Tabellen suchen",
        sourceEmpty: "Kein Modell und keine Tabelle passt.",
        models: "Modelle",
        tables: "Tabellen",
        manual: "Manuelle Tabelle",
        prepared: "Ergebnis einer Aufbereitung",
        tooManyRows: "Zu viele Zeilen, um sie direkt zu lesen",
        measures: "Kennzahlen",
        measureSearch: "Kennzahlen suchen",
        measureEmpty: "Keine Kennzahl passt.",
        measuresChosen:
          "{count, plural, =0 {Keine Kennzahl gewählt} one {# Kennzahl} other {# Kennzahlen}}",
        selectShown: "Alle angezeigten wählen",
        clearShown: "Angezeigte abwählen",
        increase: "Erhöhen",
        decrease: "Verringern",
        filter: "Filter",
        filterHelp: "Nur passende Zeilen zählen, vor den gemeinsamen Filtern.",
        view: "Ansicht",
        views: {
          value: "Wert",
          line: "Linie",
          bar: "Balken",
          table: "Tabelle",
        },
        lineNeedsDate: "Eine Linie braucht ein Datums- oder Zeitstempelfeld.",
        fixedScope: "Ein fester Bereich gilt immer.",
        formats: "Zahlenformate",
        currencyOf: "{name}: Währungscode",
      },
      /**
       * A rows widget's fields; the rest of its words are
       * `data.dashboard.rows`'.
       */
      rows: {
        fieldSearch: "Felder suchen",
        fieldEmpty: "Kein Feld passt.",
        taken: "Schon eine Spalte",
        addColumnPlaceholder: "Feld wählen",
        maxColumns:
          "Bis zu 8 Spalten: Entferne eine, um eine andere hinzuzufügen.",
        everyField: "Jedes Feld der Quelle ist schon eine Spalte.",
        firstColumn: "Das ist die erste Spalte.",
        lastColumn: "Das ist die letzte Spalte.",
        onlyColumn: "Ein Zeilen-Widget zeigt mindestens eine Spalte.",
        columnRemoved: "Spalte „{name}“ entfernt.",
        increase: "Erhöhen",
        decrease: "Verringern",
        currencyOf: "{name}: Währungscode",
        formatOf: "{name}: Zahlenformat",
        styleHere: "Zahlenformate legst du je Spalte im Tab Daten fest.",
      },
      /** A latest-items widget's fields; see `studio.items`. */
      items: {
        modelSearch: "Modelle suchen",
        modelEmpty: "Kein Modell passt.",
        seconds: "s",
        countRange: "1 bis {max}.",
        secondsRange: "3 bis 60 Sekunden.",
        increase: "Erhöhen",
        decrease: "Verringern",
      },
      /** A state widget's fields; see `studio.state`. */
      state: {
        modelSearch: "Modelle suchen",
        modelEmpty: "Kein Modell passt.",
        itemSearch: "Eintrag suchen oder eingeben",
        itemEmpty: "Kein Eintrag der Vorschau passt.",
        useItem: "„{label}“ verwenden",
        limitRange: "1 bis {max}.",
        itemOnData: "Den Eintrag wählst du im Tab Daten.",
        changedOnData:
          "Um die Änderungszeit zu zeigen, wähle im Tab Daten ihr Feld unter „Geändert“.",
        increase: "Erhöhen",
        decrease: "Verringern",
      },
      /**
       * A gauge's, a latest review's, a status board's, a text's, a
       * clock's, a countdown's and an image's fields.
       */
      gauge: {
        goal: "Ziel",
        goalHelp:
          "Das Ziel und sein Fortschritt in diesem Zeitraum, wie auf der Seite Ziele.",
        goalSearch: "Ziele durchsuchen",
        goalEmpty: "Kein Ziel passt.",
        progress: "{percent} erreicht",
        noGoals: "Noch keine Ziele: Leg eins mit „Neues Ziel“ an.",
        deleted: "Ziel gelöscht",
        deletedHelp:
          "Dieses Ziel wurde gelöscht, deshalb zeigen Bildschirme „Ziel gelöscht“. Wähl ein anderes Ziel.",
        unavailable: "{name} (nicht verfügbar)",
        goneHelp:
          "Dieses Ziel gibt es nicht mehr: Bildschirme zeigen „Ziel gelöscht“. Wähl ein anderes Ziel.",
        newGoal: "Neues Ziel",
        editGoal: "Ziel bearbeiten",
        showTimeLeft: "Verbleibende Zeit anzeigen",
        showTimeLeftHelp:
          "„Noch 9 Tage“, solange es läuft, „2 Tage früher“, wenn erreicht.",
      },
      review: {
        connection: "Verbindung",
        removedConnection: "Entfernte Verbindung",
        app: "App",
        /** The plural the app picker names them by. */
        apps: "Apps",
        appHelp: "Die neueste Bewertung einer App oder aller Apps.",
        appsLoading: "Apps werden geladen…",
        minRating: "Mindestbewertung",
        ratingName:
          "{count, plural, one {# Stern und mehr} other {# Sterne und mehr}}",
        minRatingHelp:
          "In Sternen: Bewertungen mit weniger werden übersprungen.",
        requireText: "Nur Bewertungen mit Text",
        hide: "Diese Bewertung ausblenden",
        hideQuestion: "Diese Bewertung auf allen Bildschirmen ausblenden?",
        hideHelp:
          "Blendet die gerade gezeigte Bewertung in allen Widgets aus; die nächste rückt nach.",
        hideConfirm: "Bewertung ausblenden",
        hidden: "Bewertung ausgeblendet.",
        loadingReview: "Die gezeigte Bewertung wird geladen…",
        noneShown: "Gerade wird keine Bewertung gezeigt.",
        showAuthor: "Namen anzeigen",
        showAuthorHelp:
          "Der Spitzname der Person, die bewertet hat. Ausgeschaltet erreicht er keinen Bildschirm.",
        appIcon: "App-Icon",
      },
      status: {
        sources: "Quellen",
        sourcesHelp:
          "Eine neue Quelle kommt bei „Alle Quellen“ von selbst dazu.",
        allSources: "Alle Quellen",
        chosenSources: "Ausgewählte Quellen",
        noSources: "Noch keine Quellen verbunden.",
        chosenList: "Gezeigte Quellen",
        limit:
          "Bis zu {max}. Quellen, die Aufmerksamkeit brauchen, stehen auf dem Bildschirm oben.",
        limitReached: "Höchstens {max} Quellen: Entferne zuerst ein Häkchen.",
        showAge: "Alter anzeigen",
        showAgeHelp:
          "Wie lange die letzte Synchronisierung jeder Quelle her ist, etwa 14 Min.",
      },
      text: {
        text: "Text",
        characters: "{count}/{max} Zeichen",
        tooLong:
          "Höchstens {max} Zeichen. Kürz ihn, um ihn zu behalten; Bildschirme zeigen den letzten Text, der gepasst hat.",
        withinLimit: "Wieder innerhalb von {max} Zeichen.",
        preview: "Vorschau",
        textHelp:
          "# und ## beginnen Überschriften, **fett**, *kursiv*; eine leere Zeile beginnt einen Absatz. Links und HTML erscheinen so, wie du sie tippst.",
        size: "Größe",
        sizes: {
          body: "Text",
          heading: "Titel",
          display: "Groß",
        },
        sizeHelp: "Passt der Text nicht, werden kleinere Größen verwendet.",
        align: "Ausrichtung",
        alignments: {
          start: "Links",
          center: "Mitte",
          end: "Rechts",
        },
      },
      clock: {
        timeZone: "Zeitzone",
        timeZoneHelp:
          "Die des Bildschirms oder eine Zeitzone für alle Bildschirme.",
        zoneSearch: "Zeitzonen durchsuchen",
        zoneEmpty: "Keine Zeitzone passt.",
        viewerZone: "Ortszeit des Bildschirms",
        hours: "Stunden",
        hours24: "24 h",
        hours12: "12 h",
        hoursHelp: "24 h zeigt 14:05, 12 h zeigt 2:05 PM.",
        showDate: "Datum anzeigen",
        dateStyle: "Datumsformat",
        dateShort: "Kurz (Sa., 4. Okt.)",
        dateLong: "Lang (Samstag, 4. Oktober)",
        showZone: "Zeitzone anzeigen",
        zoneHelp: "Stadt und Abstand zu UTC, etwa Berlin · UTC+2.",
      },
      countdown: {
        target: "Zählt bis",
        targetIssue: "Gib Datum und Uhrzeit ein, bis zu denen gezählt wird.",
        targetHelp:
          "Ein Zeitpunkt in der Zeitzone darunter. Einer in der Vergangenheit wird trotzdem gespeichert: Das Widget zeigt dann seinen Text.",
        date: "Datum",
        time: "Uhrzeit",
        dateInvalid: "Gib ein Datum von 2000 bis 2100 ein.",
        timeInvalid: "Gib eine Uhrzeit ein.",
        workspaceZone: "Workspace ({zone})",
        showTarget: "Zeitpunkt anzeigen",
        showTargetHelp: "Datum und Uhrzeit unter der verbleibenden Zeit.",
        doneText: "Text, wenn erreicht",
        doneTextHelp: "Bis zu 40 Zeichen. Leer zeigt „Jetzt“.",
      },
      image: {
        image: "Bild",
        fit: "Einpassen",
        fitContain: "Ganz",
        fitCover: "Füllen",
        fitHelp:
          "Ganz zeigt das ganze Bild; Füllen deckt das Widget ab, beschnitten.",
      },
    },
    // The phone's review mode and its slide sheet.
    review: {
      note: "Um Widgets anzuordnen, öffne das Studio auf einem größeren Bildschirm. Hier kannst du die Vorschau ansehen, umbenennen und Folien einrichten.",
      format: "Format",
      preview: "Vorschau",
      slides: "Folien",
      editSlide: "Folie {number} bearbeiten",
      rowLabel: "{words}, Folie {number} von {count}",
      sheetTitle: "Folie {number}",
      sheetText: "Änderungen landen in deinem Entwurf. Speichern behält sie.",
      widgetTitles: "Widget-Titel",
      noWidgets: "Diese Folie hat keine Widgets.",
      noFilters:
        "Geteilte Filter richtest du auf einem größeren Bildschirm ein.",
      heldWidget:
        "{label} von „{widget}“ ist nicht fertig. Du kannst es auf einem größeren Bildschirm fertigstellen.",
      heldFormula:
        "Die Filterformel von „{widget}“ ist nicht angewendet. Du kannst sie auf einem größeren Bildschirm fertigstellen.",
      heldDashboard:
        "{label} in den Einstellungen des Dashboards ist nicht fertig. Du kannst es auf einem größeren Bildschirm fertigstellen.",
      heldSubjectWidget: "{label} von „{widget}“",
      heldSubjectFormula: "die Filterformel von „{widget}“",
      discardTextName: "Diesen Text verwerfen: {subject}",
      discardText: "Diesen Text verwerfen",
      textDiscarded:
        "Text verworfen. Das Feld hat wieder seinen gespeicherten Wert.",
    },
  },
  dashboard: {
    slideShow: "Diashow",
    loading: "Dashboard wird geladen…",
    pageTitle: "Dashboard · netrics",
    breadcrumb: "Dashboards",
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
