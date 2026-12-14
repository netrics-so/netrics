import type { Catalog } from "@netrics/domain";

import type { customApiEn } from "./en";

/** Der Baukasten für eigene APIs (Meilenstein 13, #807). */
export const customApiDe: Catalog<typeof customApiEn> = {
  customApi: {
    title: {
      new: "Eigene API bauen",
      edit: "{name} bearbeiten",
      view: "{name}",
    },
    steps: {
      basics: "Grundlagen",
      login: "Anmeldung",
      request: "Anfrage",
      response: "Antwort",
      paging: "Seiten und Zeitraum",
      review: "Zeitplan und Prüfung",
    },
    stepper: {
      label: "Schritte",
      done: "fertig",
      upcoming: "noch nicht verfügbar",
      stepOf: "Schritt {current} von {total}",
    },
    nav: {
      back: "Zurück",
      continue: "Weiter",
      discard: "Verwerfen",
      discarding: "Wird verworfen …",
      before: "Bevor du weitermachst",
      backToList: "Eigene APIs",
      openCount:
        "{count, plural, one {Noch # Punkt offen} other {Noch # Punkte offen}}: siehe „Bevor du weitermachst“ unter dem Schritt.",
      restoring: "Der Entwurf wird geladen …",
      saveDraft: "Entwurf speichern",
      draftUnreadable: "Dieser Entwurf konnte nicht gelesen werden",
      draftUnreadableHelp:
        "Er wurde von einer anderen Version von netrics gespeichert oder ist beschädigt. Er bleibt unverändert unter Eigene APIs; „Entwurf speichern“ legt hier einen neuen Entwurf an.",
      saveDraftNeedsName: "Gib ihr zuerst unter Grundlagen einen Namen.",
      draftSaved: "Entwurf gespeichert",
    },
    discard: {
      title: "Diese neue eigene API verwerfen?",
      text: "Sie ist noch nicht gespeichert: Alles, was du eingegeben hast, wird verworfen.",
      textLogin:
        "Sie ist noch nicht gespeichert: Alles, was du eingegeben hast, wird verworfen, und die Test-Anmeldung wird gelöscht.",
      confirm: "Verwerfen",
      titleSaved: "Deine Änderungen verwerfen?",
      textSaved:
        "Deine nicht gespeicherten Änderungen gehen verloren. Die gespeicherte eigene API bleibt, wie sie ist.",
      textSavedLogin:
        "Deine nicht gespeicherten Änderungen gehen verloren, und die Test-Anmeldung wird gelöscht. Die gespeicherte eigene API bleibt, wie sie ist.",
      textDraft:
        "Deine Änderungen seit dem Speichern des Entwurfs gehen verloren. Der gespeicherte Entwurf bleibt unter Eigene APIs.",
      textDraftLogin:
        "Deine Änderungen seit dem Speichern des Entwurfs gehen verloren, und die Test-Anmeldung wird gelöscht. Der gespeicherte Entwurf bleibt unter Eigene APIs.",
      confirmSaved: "Änderungen verwerfen",
      cancel: "Weiter bearbeiten",
    },
    failures: {
      draft: "Dieser Schritt konnte nicht gespeichert werden",
      draftHelp: "Prüfe, was der Schritt sagt, und mach dann erneut weiter.",
      secrets: "Die Anmeldung wurde nicht gespeichert",
      secretsHelp: "Prüfe die Anmeldung und speichere sie erneut.",
      signIn: "Die Anmeldung wurde nicht gestartet",
      signInHelp:
        "Prüfe die OAuth-Einstellungen und den gespeicherten Client und melde dich dann erneut an.",
      saveDraft: "Der Entwurf wurde nicht gespeichert",
      saveDraftHelp: "Es ist nichts verloren: Speichere den Entwurf erneut.",
    },
    fieldErrors: {
      required: "Gib einen Wert ein.",
      httpsUrl:
        "Gib eine Adresse ein, die mit https:// beginnt und einen Host nennt.",
      urlCredentials:
        "Entferne Benutzername und Passwort aus der Adresse: Die Anmeldung gehört in die Anmeldefelder.",
      secretMissing: "Gib es hier ein; Weiter speichert es.",
      environmentDuplicate: "Eine andere Umgebung hat diesen Namen.",
      wholeNumber: "Gib eine ganze Zahl ein.",
      atLeast: "Gib {min} oder mehr ein.",
      atMost: "Gib {max} oder weniger ein.",
      tooLong: "Verwende höchstens {max} Zeichen.",
      controlCharacters:
        "Verwende nur sichtbare Zeichen (keine Tabulatoren oder Zeilenumbrüche).",
      pickValue: "Wähle den Wert in der Antwort erneut.",
    },
    basics: {
      name: "Name",
      baseUrl: "Basis-URL",
      baseUrlHelp:
        "Beginnt mit https://. netrics sendet Anfragen nur an die Adressen, die du hier einträgst.",
      environments: "Umgebungen",
      addEnvironment: "Umgebung hinzufügen",
      stagingName: "Staging",
      default: "Standard",
      unnamed: "Umgebung {n}",
      environmentName: "Name der Umgebung",
      removeEnvironment: "Entfernen",
      removeEnvironmentNamed: "Umgebung {name} entfernen",
      testEnvironment: "Testen mit",
      testEnvironmentHelp:
        "Testanfragen gehen an diese Umgebung. Verbindungen wählen ihre eigene.",
      environmentWarning:
        "Wenn du mit einer anderen Umgebung testest oder diese entfernst, wird die gespeicherte Anmeldung gelöscht.",
      hostWarning:
        "Wenn du diese Adresse änderst, wird die gespeicherte Anmeldung gelöscht. Du gibst sie im Schritt Anmeldung erneut ein.",
    },
    login: {
      method: "Wie meldet sich die API an?",
      methods: {
        none: "Keine Anmeldung",
        api_key: "API-Schlüssel",
        bearer: "Bearer-Token",
        basic: "Benutzername und Passwort",
        oauth_client_credentials: "OAuth (Client Credentials)",
        oauth_authorization_code: "OAuth (mit deinem Konto anmelden)",
      },
      methodWarning:
        "Wenn du die Methode änderst, wird die gespeicherte Anmeldung gelöscht. Du gibst sie erneut ein.",
      noLogin: "Diese API braucht keine Anmeldung.",
      placement: "Schlüssel senden als",
      header: "Header",
      query: "Query-Parameter",
      paramName: "Name",
      apiKey: "API-Schlüssel",
      headerName: "Name des Headers",
      prefix: "Präfix",
      token: "Token",
      username: "Benutzername",
      password: "Passwort",
      tokenUrl: "Token-URL",
      authorizeUrl: "Autorisierungs-URL",
      revokeUrl: "Widerrufs-URL (optional)",
      scopes: "Scopes",
      scopesHelp: "Durch Leerzeichen getrennt.",
      clientAuth: "Client-Zugangsdaten senden",
      clientAuths: {
        body: "Im Anfragetext",
        basic: "Als HTTP-Basic-Anmeldung",
      },
      pkce: "PKCE verwenden (empfohlen)",
      authorizeParams: "Zusätzliche Autorisierungsparameter",
      clientId: "Client-ID",
      clientSecret: "Client-Secret",
      save: "Anmeldung speichern",
      saveNothing: "Gib zuerst die Anmeldung ein.",
      secretSaved:
        "Gespeichert. netrics bewahrt es verschlüsselt auf und zeigt es nie wieder an.",
      replace: "Ersetzen",
      hostChanged:
        "Du hast geändert, wohin netrics deine Anmeldung sendet. Gib sie erneut ein.",
      oauthOwnApp:
        "netrics kann keine App für eine API registrieren, die es nicht kennt. Registriere eine bei deinem Anbieter und trage dort diese Weiterleitungs-URL ein:",
      oauthUnavailable: "Die Weiterleitungs-URL ist noch nicht verfügbar.",
      copy: "Kopieren",
      copied: "Kopiert",
      copyFailed:
        "Kopieren hat nicht geklappt. Markier die URL und kopier sie selbst.",
      signIn: "Anmelden",
      signInTitle: "Mit deinem Konto anmelden",
      redirectUrl: "Weiterleitungs-URL",
      signInFirst:
        "Speichere Client-ID und Client-Secret und melde dich dann an.",
      oauthChangeWarning:
        "Wenn du die URLs, die Client-ID oder das Client-Secret änderst, endet die Anmeldung. Du meldest dich dann erneut an.",
    },
    request: {
      method: "Methode",
      getHelp: "GET liest die Adresse; es sendet keinen Body.",
      postHelp:
        "POST sendet einen Body und bleibt für jede Seite bei dieser Adresse. Verwende es nur für Anfragen, die Daten lesen, etwa GraphQL-Abfragen oder Such-APIs.",
      bodyKind: "Body",
      bodyKinds: { json: "JSON-Body", graphql: "GraphQL-Abfrage" },
      bodyJson: "Body (JSON)",
      bodyHelp:
        "Setze einen Wert in Klammern in einen Textwert, etwa \"'{{'account_id'}}'\": Verbindungswerte sowie Start und Ende des Zeitraums.",
      bodyNoPage:
        "Seitenwerte können nicht als Werte in Klammern in den Body: Wähle im Schritt Seiten den Wert im Body, den sie ersetzen.",
      jsonReadOnly:
        "netrics kann nicht prüfen, was ein JSON-Body bei der API bewirkt. Du bestätigst, dass er nur Daten liest, bevor ein Test ihn sendet und beim Speichern.",
      bodyErrors: {
        syntax: "Das ist noch kein gültiges JSON.",
        limits: "Der Body ist zu groß oder zu tief verschachtelt.",
        empty: "Gib die GraphQL-Abfrage ein.",
        variables: {
          syntax: "Die Variablen sind noch kein gültiges JSON.",
          object:
            "Die Variablen sind ein JSON-Objekt, etwa '{' \"first\": 10 '}'.",
          limits: "Die Variablen sind zu groß oder zu tief verschachtelt.",
        },
      },
      graphqlQuery: "GraphQL-Abfrage",
      graphqlQueryHelp:
        "Wird genau so gesendet. Setze Werte in Klammern in die Variablen, nicht in die Abfrage.",
      graphqlCheck: {
        ok: "Eine Query-Operation: Sie liest nur Daten.",
        syntax: "Die Abfrage ist noch kein gültiges GraphQL.",
        not_query:
          "Nur eine Query kann gesendet werden: keine Mutation und keine Subscription.",
        several_definitions:
          "Sende genau eine Query: keine zweite Operation und keine Fragment-Definitionen.",
        placeholder:
          "Die Abfrage wird so gesendet, wie sie ist: Verschiebe Werte in Klammern in die Variablen.",
      },
      graphqlVariables: "Variablen (JSON-Objekt)",
      graphqlVariablesHelp:
        "Textwerte dürfen Werte in Klammern enthalten: Verbindungswerte sowie Start und Ende des Zeitraums.",
      path: "Pfad",
      query: "Query-Parameter",
      headers: "Header",
      variables: "Verbindungswerte",
      variablesHelp:
        "Werte, die jede Verbindung ausfüllt, zum Beispiel eine Konto-ID. Geheime darfst du nur in der Anmeldung verwenden.",
      addRow: "Hinzufügen",
      name: "Name",
      value: "Wert",
      label: "Bezeichnung",
      secret: "Geheim",
      secretHelp: "Verdeckt, einmal gespeichert, nie wieder angezeigt.",
      addVariable: "Verbindungswert hinzufügen",
      testValue: "Wert für den Test",
      remove: "Entfernen",
      placeholderHelp:
        "Füge einen Wert mit '{'Klammern'}' ein: Verbindungswerte, Start und Ende des Zeitraums oder den Seitenwert.",
      placeholderBodyHelp:
        "Füge einen Wert mit '{'Klammern'}' in einen Textwert des Bodys ein: Verbindungswerte, Start und Ende des Zeitraums. Seitenwerte kommen über den Schritt Seiten in den Body.",
      placeholderPostPathHelp:
        "Füge einen Wert mit '{'Klammern'}' in den Pfad ein: Verbindungswerte, Start und Ende des Zeitraums. Eine POST-Anfrage bleibt auf ihrem Endpunkt: Seitenwerte kommen in die URL-Parameter oder über den Schritt Seiten in den Body.",
      insert: "Wert einfügen",
      send: "Sende eine Testanfrage",
    },
    response: {
      pickRecords: "Klicke auf die Liste mit deinen Einträgen.",
      pickFields:
        "Hake die Felder an, die du behalten willst. Alles andere wird nicht gespeichert.",
      noRecords:
        "Die Anfrage hat keine Einträge geliefert. Ändere die Anfrage oder den Zeitraum und sende sie erneut.",
      noTest:
        "Sende eine Testanfrage, um die Antwort zu sehen und Felder anzuhaken.",
      useAsRecords: "Als Einträge verwenden",
      wholeResponse: "Die ganze Antwort",
      recordsAt:
        "Einträge: {path} ({count, plural, one {# Eintrag} other {# Einträge}})",
      changeRecords: "Andere Liste wählen",
      recordsTitle: "Wo die Einträge stehen",
      keepRecords: "Diese Liste behalten",
      fieldsTitle: "Felder",
      fieldsTreeLabel: "Erster Eintrag",
      suggested: "Vorschlag: {type}",
      types: {
        string: "Text",
        boolean: "Ja/Nein",
        integer: "Ganze Zahl",
        number: "Zahl",
        decimal: "Dezimalzahl (Geld)",
        date: "Datum",
        timestamp: "Datum und Uhrzeit",
        json: "JSON",
        image: "Bild-URL",
      },
      columns: {
        field: "Feld",
        name: "Name",
        type: "Typ",
        unit: "Einheit",
        currency: "Währungsfeld",
        nullable: "Darf leer sein",
        classification: "Einstufung",
        retention: "Aufbewahren (Tage)",
        path: "Pfad in der Antwort",
        marks: "Markierungen",
      },
      mapping: {
        tableLabel: "Felder, die gespeichert werden",
        toolbarLabel: "Felder",
        searchLabel: "Felder durchsuchen",
        searchClear: "Suche leeren",
        count: "{shown} von {total}",
        noMatch: "Kein Feld passt zu „{query}“.",
        rowMenu: "Aktionen für {name}",
        edit: "Details bearbeiten",
        makeKey: "Als Schlüssel nehmen",
        useAsTime: "Als Zeitfeld nehmen",
        stopTime: "Nicht mehr als Zeitfeld nehmen",
        remove: "Entfernen",
        done: "Fertig",
        limit: "höchstens {max}",
        lostTime:
          "Nicht mehr das Zeitfeld: Ein Feld vom Typ {type} kann es nicht sein. Nimm ein Datumsfeld als Zeitfeld.",
        nowTime:
          "Nicht mehr das Zeitfeld: Ein Feld vom Typ {type} kann es nicht sein. Jetzt ist {name} das Zeitfeld.",
        nowKey:
          "Nicht mehr der Schlüssel: Ein Feld vom Typ {type} kann es nicht sein. Jetzt ist {name} der Schlüssel.",
        lostKey:
          "Nicht mehr der Schlüssel: Ein Feld vom Typ {type} kann es nicht sein. Nimm ein anderes Feld als Schlüssel.",
      },
      classifications: {
        public: "Öffentlich",
        internal: "Intern",
        personal: "Personenbezogen",
      },
      key: "Schlüssel",
      timeField: "Zeitfeld",
      timeMark: "Zeit",
      noCurrency: "Kein Währungsfeld",
      keyNotNullable: "Der Schlüssel ist nie leer.",
      keyWarning:
        "Der Schlüssel ist {key}. Einträge mit demselben Wert in {key} werden zu einem zusammengeführt, viele könnten also verloren gehen. Wähle ein Feld, das jeden Eintrag eindeutig kennzeichnet.",
      useTimeKey: "{time} als Schlüssel nehmen",
      preview: "Vorschau ({count, plural, one {# Zeile} other {# Zeilen}})",
      updatePreview: "Vorschau aktualisieren",
      previewStale:
        "Die Felder haben sich geändert. Aktualisiere die Vorschau, um sie zu sehen.",
      truncated:
        "Für die Vorschau gekürzt. Beim Synchronisieren wird alles gelesen.",
      skipped:
        "{count, plural, one {# Eintrag wurde} other {# Einträge wurden}} übersprungen, weil der Schlüssel nicht lesbar war.",
      nulled:
        "{field}: {count, plural, one {# Wert war} other {# Werte waren}} nicht lesbar und {count, plural, one {wurde} other {wurden}} leer.",
      cut: "{count, plural, one {# weiterer} other {# weitere}}",
      images: {
        label: "Bild-Hosts",
        help: "netrics kopiert Bilder nur von diesen Hosts. Trenne sie mit Kommas; *.example.com erlaubt jede Subdomain.",
        apiOnly:
          "Ohne Bild-Hosts werden Bilder nur vom API-Host {host} kopiert.",
        seen: "Bilder in der Testantwort liegen auf {hosts}. Von dort werden noch keine Bilder kopiert.",
        allow: "{hosts} erlauben",
        limit:
          "Eine eigene API kopiert Bilder von höchstens {max} Bild-Hosts: Entferne einen, bevor du weitere hinzufügst.",
      },
    },
    tree: {
      label: "Antwort",
      items: "{count, plural, one {# Element} other {# Elemente}}",
      keys: "{count, plural, one {# Schlüssel} other {# Schlüssel}}",
      expand: "Aufklappen",
      collapse: "Zuklappen",
    },
    paging: {
      style: "Seiten",
      method: "Art der Seiten",
      styleHelp: {
        none: "Die API liefert alle Einträge in einer Antwort.",
        page_number: "Die API nimmt eine Seitennummer, etwa ?page=2.",
        offset:
          "Die API nimmt, wie viele Einträge sie überspringen und wie viele sie liefern soll.",
        cursor:
          "Jede Antwort enthält einen Wert, mit dem man die nächste Seite anfragt.",
        next_url: "Jede Antwort enthält die Adresse der nächsten Seite.",
      },
      styles: {
        none: "Keine Seiten",
        page_number: "Seitennummer",
        offset: "Offset und Limit",
        cursor: "Cursor",
        next_url: "Link zur nächsten Seite",
      },
      param: "Parameter",
      start: "Erste Seite",
      sizeParam: "Parameter für die Seitengröße (optional)",
      size: "Seitengröße",
      offsetParam: "Offset-Parameter",
      limitParam: "Limit-Parameter",
      limit: "Limit",
      cursorPath: "Cursor in der Antwort",
      cursorParam: "Cursor senden als",
      postNoNextUrl:
        "Eine POST-Anfrage bleibt bei ihrer Adresse, sie kann also keinem Link zur nächsten Seite aus der Antwort folgen.",
      placement: {
        url: "URL-Parameter",
        body: "Wert im Body",
        param: "Name des Parameters",
        bodyPath: "Wert im Body",
        choose: "Wähle einen Wert",
        bodyHelp:
          "Der Wert an dieser Stelle im Body wird auf jeder Seite ersetzt; er behält den Typ des Seitenwerts.",
        bodyHelpGraphql:
          "Ein Wert unter variables wird auf jeder Seite ersetzt; die Abfrage selbst ändert sich nie.",
      },
      firstPage: {
        title: "Auf der ersten Seite",
        null: "null senden",
        omit: "Wert weglassen",
        help: "Vor der ersten Seite gibt es keinen Cursor. Weglassen geht nur bei einer Objekt-Eigenschaft, nicht bei einem Listenelement.",
      },
      nextSource: "Wo steht der Link zur nächsten Seite?",
      nextBody: "In der Antwort",
      nextHeader: "Link-Header",
      nextPath: "Link zur nächsten Seite in der Antwort",
      nextBodyHelp: "Die Adresse ist ein Wert im Body der Antwort.",
      nextHeaderHelp: "Die Adresse steht im Link-Header der Antwort.",
      picked: "Gewählt: {path}",
      noResponse:
        "Sende zuerst eine Testanfrage: Der Wert wird in ihrer Antwort gewählt.",
      pickInTree: "Klicke unten in der Antwort auf den Wert.",
      useValue: "Verwenden",
      notPicked: "Noch nicht gewählt",
      test: "Seiten testen",
      fetched:
        "{pages, plural, one {# Seite} other {# Seiten}} und {records, plural, one {# Eintrag} other {# Einträge}} abgerufen.",
      window: {
        title: "Zeitraum",
        kind: "Werte des Zeitraums",
        help: {
          none: "Die Anfrage fragt keinen Zeitraum an.",
          date: "Die Anfrage fragt ganze Tage an, etwa from=2026-11-21.",
          timestamp:
            "Die Anfrage fragt einen Zeitraum mit Datum und Uhrzeit an.",
        },
        none: "Keiner",
        date: "Tage",
        timestamp: "Datum und Uhrzeit",
        stepDays: "Schritt (Tage)",
        lookbackDays: "Zurückschauen (Tage)",
        format: "Format der Zeitraumwerte",
        formats: {
          date: "ISO-Datum (2026-11-21)",
          timestamp: "ISO-Zeitstempel (2026-11-21T00:00:00Z)",
          unix_seconds: "Unix-Sekunden",
          unix_millis: "Unix-Millisekunden",
        },
      },
    },
    review: {
      schedule: "Zeitplan",
      refresh: "Aktualisieren alle (Minuten)",
      refreshLimits: "Von {min} bis {max} Minuten. {help}",
      backfillLimits: "Bis zu {max} Tage.",
      edit: "Bearbeiten",
      editStep: "{step} bearbeiten",
      facts: {
        none: "–",
        name: "Name",
        request: "Anfrage",
        records: "Einträge",
        fields: "Felder",
        fieldCount: "{count, plural, one {# Feld} other {# Felder}}",
      },
      refreshHelp:
        "Der Server kann das auf das kürzeste Intervall anheben, das er erlaubt.",
      backfill: "Verlauf laden (Tage)",
      mode: "Wie neue Daten gespeichert werden",
      modes: {
        upsert: "Per Schlüssel aktualisieren",
        append: "Als neue Zeilen hinzufügen",
        replace_window: "Zeitraum ersetzen",
        snapshot: "Alles ersetzen",
      },
      modeHelp: {
        upsert:
          "Ein Eintrag mit bekanntem Schlüssel ersetzt den gespeicherten.",
        append:
          "Jeder Eintrag wird einmal gespeichert; der Schlüssel verwirft Wiederholungen.",
        replace_window:
          "Die Einträge eines Zeitraums ersetzen, was für ihn gespeichert war.",
        snapshot:
          "Jede Synchronisierung ersetzt alle Einträge durch die aktuelle Liste.",
      },
      summary: "Zusammenfassung",
      streamSummary:
        "{name}: {count, plural, one {# Feld} other {# Felder}}, Schlüssel {key}",
      hosts: "netrics sendet Anfragen an {hosts}.",
      imageHosts: "netrics kopiert Bilder von {hosts}.",
      save: "Speichern und verbinden",
      saveVersion: "Neue Version speichern",
      retry: "Erneut versuchen",
      promoteFailed:
        "Die eigene API ist gespeichert, aber die Verbindung konnte nicht angelegt werden:",
      stale:
        "Jemand hat eine neuere Version gespeichert. Lade die Seite neu, um sie zu bearbeiten; deine Änderungen hier sind nicht gespeichert.",
      fixFirst: "Behebe zuerst:",
      readOnly: {
        title: "Lesen diese Anfragen nur Daten?",
        help: "Diese Anfragen senden einen JSON-Body per POST. netrics kann nicht prüfen, was sie bei der API bewirken. Die Version, die du speicherst, hält fest, dass du jede Anfrage so bestätigt hast, wie sie hier steht; jede Änderung an einer Anfrage fragt erneut.",
        confirm: "{name}: Diese Anfrage liest nur Daten.",
      },
    },
    test: {
      readOnly: {
        title: "Liest diese Anfrage nur Daten?",
        help: "Dieser Test sendet einen JSON-Body per POST. netrics kann nicht prüfen, was eine solche Anfrage bei der API bewirkt: Bestätige, dass sie nur Daten liest, bevor sie gesendet wird. Jede Änderung an der Anfrage fragt erneut.",
        confirm: "Diese Anfrage liest nur Daten.",
        send: "Test senden",
        cancel: "Abbrechen",
        request: "Anfrage",
        body: "Body",
        query: "Query-Parameter",
        headers: "Header",
        firstRequest: "Die erste Anfrage sendet:",
        laterRequests: "Spätere Anfragen ändern nur diese Werte:",
        cursorNull:
          "Die erste Anfrage sendet null bei {path}: Es gibt noch keinen Cursor.",
        cursorOmitted:
          "Die erste Anfrage lässt {path} weg: Es gibt noch keinen Cursor.",
        laterOffset:
          "{path}: der nächste Offset, jeweils um die Zahl der Einträge höher, die die vorige Seite geliefert hat",
        laterLimit: "{path}: {limit} bei jeder Anfrage",
        laterCursor: "Cursor bei {path}: aus der vorigen Antwort",
        firstUrl: "Seitenwerte in der URL der ersten Anfrage:",
        urlOmitted: "{param}: weggelassen, es gibt noch keinen Cursor",
        laterUrlNumber:
          "URL-Parameter {param}: die nächste Seitennummer, jeweils um 1 höher",
        laterUrlFixed: "URL-Parameter {param}: {value} bei jeder Anfrage",
        laterUrlOffset:
          "URL-Parameter {param}: der nächste Offset, jeweils um die Zahl der Einträge höher, die die vorige Seite geliefert hat",
        laterUrlCursor:
          "URL-Parameter {param}: der Cursor aus der vorigen Antwort",
      },
      title: "Test",
      none: "Noch kein Test. Sende die Testanfrage des Schritts, um die Antwort hier zu sehen.",
      refused: "Die Testanfrage wurde nicht gesendet",
      refusedHelp: "Prüfe, was dort steht, und sende den Test erneut.",
      failed: "Der Test ist fehlgeschlagen",
      failedHelp:
        "Prüfe die Anmeldung und die Anfrage und sende den Test erneut.",
      passed: "Bestanden",
      requestCount: "{count, plural, one {# Anfrage} other {# Anfragen}}",
      response: "Antwort",
      responseSummary: "HTTP {status} · {kb} KB",
      responseLabel: "Antwort des Tests",
      copy: "Kopieren",
      copied: "Kopiert",
      copyFailed: "Kopieren fehlgeschlagen: Die Antwort ist markiert.",
      ok: "Die Anfrage hat funktioniert.",
      running: "Wird gesendet …",
      wait: "Zu viele Testanfragen. Versuch es in {seconds, plural, one {# Sekunde} other {# Sekunden}} erneut.",
      window: "Zeitraum des Tests: {start} bis {end}",
      status: "HTTP {status}",
      missing: "Gib zuerst ein und speichere: {names}.",
    },
    log: {
      title: "Anfragen",
      columns: {
        page: "Seite",
        method: "Methode",
        url: "URL",
        status: "Status",
        time: "Dauer",
        size: "Größe",
      },
      tableLabel: "Anfragen des Tests",
      failed: "Fehlgeschlagen",
      noStatus: "Keine Antwort",
      ms: "{ms} ms",
      kb: "{kb} KB",
    },
    list: {
      title: "Eigene APIs",
      description:
        "Deine eigenen JSON-APIs als Quellen. Baue eine einmal und verbinde sie so oft, wie du willst.",
      build: "Eigene API bauen",
      import: "Importieren",
      emptyTitle: "Noch keine eigenen APIs",
      emptyDescription:
        "Baue eine aus der Adresse und der Anmeldung deiner API, oder importiere eine Definitionsdatei, die jemand exportiert hat.",
      filteredTitle: "Keine eigene API passt",
      filteredDescription:
        "Nichts passt zur Suche, oder alle Treffer sind archiviert. Setze die Filter zurück, um alle zu sehen.",
      clearFilters: "Filter zurücksetzen",
      toolbarLabel: "Eigene APIs finden",
      searchLabel: "Eigene APIs durchsuchen",
      searchPlaceholder: "Nach Namen suchen",
      clearSearch: "Suche leeren",
      showArchived: "Archivierte zeigen",
      count: "{count, plural, one {# eigene API} other {# eigene APIs}}",
      countOf: "{shown} von {total}",
      tableLabel: "Eigene APIs",
      loading: "Eigene APIs werden geladen …",
      menuLabel: "Aktionen für {name}",
      sortBy: {
        label: "Sortieren nach",
        ascending: "aufsteigend",
        descending: "absteigend",
      },
      columns: {
        name: "Name",
        version: "Version",
        connections: "Verbindungen",
        updated: "Geändert",
        status: "Status",
      },
      status: {
        archived: "Archiviert",
        inUse: "In Gebrauch",
        draft: "Entwurf",
      },
      phoneConnections:
        "{count, plural, =0 {Keine Verbindungen} one {# Verbindung} other {# Verbindungen}}",
      version: "v{version}",
      noVersion: "–",
    },
    menu: {
      more: "Weitere Aktionen",
      open: "Öffnen",
      connect: "Verbinden",
      export: "Exportieren",
      restoreVersion: "Version wiederherstellen",
      archive: "Archivieren",
      archiveTitle: "{name} archivieren?",
      archiveText:
        "Sie verschwindet aus der Liste („Archivierte zeigen“ blendet sie wieder ein) und nimmt keine neuen Versionen oder Verbindungen mehr an. Ihre Verbindungen synchronisieren weiter. „Wiederherstellen“ holt sie so zurück, wie sie war.",
      archived: "{name} ist archiviert.",
      restore: "Aus dem Archiv wiederherstellen",
      restored: "{name} ist wiederhergestellt.",
      exportFailed: "Der Export hat nicht geklappt: {reason}",
      continueDraft: "Fortsetzen",
      deleteDraft: "Entwurf löschen",
      deleteDraftTitle: "Den Entwurf {name} löschen?",
      deleteDraftText:
        "Alles, was darin eingegeben wurde, geht verloren. Das Löschen lässt sich nicht rückgängig machen.",
      draftDeleted: "Der Entwurf {name} ist gelöscht.",
    },
    reasons: {
      cannotCreate: "Deine Rolle kann keine eigenen APIs verbinden oder bauen.",
      cannotUpdate: "Deine Rolle kann eigene APIs nicht ändern.",
      cannotRestore:
        "Deine Rolle kann eigene APIs nicht aus dem Archiv wiederherstellen.",
      archivedConnect:
        "Eine archivierte eigene API nimmt keine neuen Verbindungen an.",
      archivedVersion:
        "Eine archivierte eigene API nimmt keine neuen Versionen an.",
      oneVersion: "Diese eigene API hat nur eine Version.",
    },
    detail: {
      breadcrumbLabel: "Wo du bist",
      description:
        "{count, plural, =0 {Keine Verbindungen} one {Von # Verbindung genutzt} other {Von # Verbindungen genutzt}}",
      archivedDescription: "Archiviert · {connections}",
      tabsLabel: "Bereiche der eigenen API",
      tabLoading: "{tab} wird geladen …",
      tabs: {
        builder: "Editor",
        summary: "Definition",
        connections: "Verbindungen",
        history: "Verlauf",
      },
      loading: "Die eigene API wird geladen …",
    },
    oauth: {
      connected: "Angemeldet. Du kannst jetzt eine Testanfrage senden.",
      reauthorized:
        "Erneut angemeldet. Du kannst jetzt eine Testanfrage senden.",
      denied:
        "Die Anmeldung wurde beim Anbieter abgebrochen. Melde dich erneut an.",
      invalid_state:
        "Die Anmeldung hat zu lange gedauert oder wurde woanders gestartet. Melde dich erneut an.",
      forbidden: "Mit deiner Rolle kannst du diese eigene API nicht anmelden.",
      scope_missing:
        "Der Anbieter hat nicht alle Scopes gewährt, die die API braucht. Melde dich erneut an und erlaube alle.",
      account_mismatch:
        "Du hast dich mit einem anderen Konto angemeldet als zuvor. Melde dich mit demselben Konto an.",
      failed:
        "Die Anmeldung hat nicht funktioniert. Prüfe Token-URL, Client-ID und Client-Secret und melde dich erneut an.",
    },
    connect: {
      title: "{name} verbinden",
      description:
        "Eine neue Quelle aus dieser eigenen API: ihre Umgebung, die Werte und die Anmeldung dieser Verbindung und wie oft sie synchronisiert.",
      formLabel: "Verbindung",
      environment: "Umgebung",
      environmentOption: "{name} ({url})",
      environmentLocked:
        "Die Anmeldung dieser Verbindung ist an ihre Umgebung gebunden.",
      name: "Name der Verbindung",
      values: "Verbindungswerte",
      login: "Anmeldung",
      loginDescription:
        "Verschlüsselt mit dieser Verbindung gespeichert. netrics zeigt sie nie wieder an.",
      project: "Projekt",
      noProject: "Kein Projekt",
      archivedProject: "{name} (archiviert)",
      submit: "Verbinden",
      signInNext: "Nach dem Verbinden meldest du dich beim Anbieter an.",
      refresh: "Synchronisieren alle",
      refreshDefault: "Standard der Definition ({interval})",
      refreshCustom: "Eigener Wert",
      refreshMinutes: "Minuten",
      refreshHelp:
        "Zwischen {min} und {max}. Du kannst es später auf der Seite der Verbindung ändern.",
      failedTitle: "Die Verbindung wurde nicht angelegt",
      failedDescription:
        "Prüfe die Werte und die Anmeldung und verbinde dann erneut. Nichts, was du eingegeben hast, geht verloren.",
    },
    viewer: {
      readOnly:
        "Du kannst diese eigene API ansehen. Um sie zu ändern, brauchst du die Rolle Bearbeiter.",
      title: "Definition",
      factsLabel: "Über diese eigene API",
      auth: "Anmeldung",
      environments: "Umgebungen",
      streamFields: "Felder von {name}",
      field: "{name} · {type}",
    },
    hints: {
      secretMissing:
        "Für eine Testanfrage gibst du die Anmeldung ein und speicherst sie. Zum Speichern von Änderungen brauchst du sie nicht.",
      secretValueMissing:
        "Für eine Testanfrage gibst du die geheimen Verbindungswerte ein und speicherst sie. Zum Speichern von Änderungen brauchst du sie nicht.",
      variableValue:
        "Für eine Testanfrage gibst du für jeden Verbindungswert einen Wert ein. Zum Speichern von Änderungen brauchst du sie nicht.",
    },
    errors: {
      leave:
        "Baukasten verlassen? Deine Testanmeldung wird nach 24 Stunden gelöscht.",
    },
    history: {
      title: "Versionen",
      tableLabel: "Versionen",
      columns: {
        version: "Version",
        when: "Gespeichert",
        author: "Von",
        changes: "Inhalt",
        status: "Status",
      },
      versionName: "Version {version}",
      unknownAuthor: "Jemand, der nicht mehr da ist",
      current: "Aktuell",
      sameAs: "Gleich wie Version {version}",
      summary:
        "{streams, plural, one {# Datensatz} other {# Datensätze}}, {fields, plural, one {# Feld} other {# Felder}}",
      menuLabel: "Aktionen für Version {version}",
      view: "Ansehen",
      viewTitle: "Version {version}",
      viewDescription: "Nur zum Lesen. Gespeichert {time}.",
      restore: "Diese Version wiederherstellen",
      restoreTitle: "Version {version} wiederherstellen?",
      restoreConfirm:
        "Version {version} wiederherstellen? Dabei entsteht eine neue Version. Verbindungen behalten ihre Version, bis du sie aktualisierst.",
      restoreAction: "Version {version} wiederherstellen",
      restored:
        "Version {version} ist als Version {current} wiederhergestellt.",
      currentReason: "Das ist die aktuelle Version.",
      newer: "Neuere Versionen",
      older: "Ältere Versionen",
      pagesLabel: "Seiten der Versionen",
      loadFailed: "Die Versionen wurden nicht geladen",
      loadFailedDescription: "Versuche es gleich noch einmal.",
      retry: "Erneut versuchen",
      empty: "Keine Versionen",
    },
    import: {
      title: "Eigene API importieren",
      description:
        "Eine Definitionsdatei, die jemand exportiert hat (ohne Anmeldungen und Verbindungswerte). Sie wird hier zu einer neuen eigenen API.",
      button: "Importieren",
      file: "Definition",
      fileDescription:
        "Füge das JSON der Datei ein oder wähle die Datei aus. Höchstens 512 KB.",
      chooseFile: "Datei auswählen …",
      chosen: "Aus {name}",
      name: "Name",
      nameDescription: "Leer lassen, um den Namen aus der Datei zu behalten.",
      optional: "optional",
      project: "Projekt",
      noProject: "Kein Projekt",
      jsonBodiesTitle: "Diese Definition sendet JSON-Bodys per POST",
      jsonBodies:
        "netrics kann nicht prüfen, ob eine solche Anfrage nur Daten liest, und übernimmt die Bestätigung der Person, die die Datei exportiert hat, nicht.",
      readOnlyConfirm: "Ich bestätige, dass diese Anfragen nur Daten lesen.",
      readOnlyMissing: "Bestätige, dass diese Anfragen nur Daten lesen.",
      missing: "Füge eine Definition ein oder wähle eine Datei aus.",
      tooLarge: "Die Datei ist größer als 512 KB.",
      notJson: "Das ist kein JSON.",
      notExport:
        "Das ist keine exportierte Definition einer eigenen API (netrics.custom-api-definition).",
      invalid: "Das ist keine gültige Definition einer eigenen API: {issues}",
      discardTitle: "Import verwerfen?",
      discardText: "Die eingefügte oder ausgewählte Definition wird verworfen.",
      discard: "Verwerfen",
      keepEditing: "Weiter bearbeiten",
      failedTitle: "Die eigene API wurde nicht importiert",
      failedDescription:
        "Nichts, was du eingegeben hast, geht verloren. Prüfe die Definition und importiere erneut.",
    },
    connections: {
      tableLabel: "Verbindungen dieser eigenen API",
      empty: "Noch keine Verbindungen",
      emptyDescription:
        "Jede Verbindung ist eine Quelle, die diese eigene API mit eigener Anmeldung und eigenen Werten liest.",
      columns: {
        name: "Name",
        status: "Status",
        lastSync: "Letzte Synchronisierung",
        version: "Version",
      },
      version: "v{version}",
      updateAvailable: "Aktualisierung verfügbar",
      review: "Aktualisierung ansehen",
      open: "Öffnen",
      menuLabel: "Aktionen für {name}",
    },
    update: {
      title: "{name} aktualisieren",
      banner:
        "Eine neuere Version von {name} ist verfügbar (Version {version}).",
      review: "Aktualisierung ansehen",
      fromTo: "Von Version {from} auf Version {to}",
      changesTitle: "Was sich ändert",
      noChanges: "Für die Daten dieser Verbindung ändert sich nichts.",
      general: "Anmeldung und Einstellungen",
      changes: {
        stream_added:
          "{stream} ist neu. Der Verlauf wird bei der nächsten Synchronisierung gelesen.",
        stream_removed:
          "{stream} wird nicht mehr aktualisiert. Die Daten bleiben.",
        field_added: "Das Feld {field} in {stream} ist neu.",
        field_removed:
          "Das Feld {field} in {stream} wird nicht mehr gelesen. Frühere Werte bleiben.",
        field_changed: "Das Feld {field} in {stream} ändert sich: {aspects}.",
        request_changed: "{stream} wird mit einer geänderten Anfrage gelesen.",
        pagination_changed: "{stream} blättert anders.",
        window_changed: "{stream} liest einen geänderten Zeitraum.",
        mode_changed: "{stream} speichert seine Zeilen anders.",
        environment_added: "Die Umgebung {environment} ist neu.",
        environment_removed: "Die Umgebung {environment} fällt weg.",
        environment_url_changed:
          "Die Umgebung {environment} hat eine neue Adresse.",
        auth_changed: "Die Anmeldeeinstellungen ändern sich.",
        variable_added: "Der Verbindungswert {variable} ist neu.",
        variable_removed:
          "Der Verbindungswert {variable} wird nicht mehr genutzt.",
        schedule_changed: "Das Aktualisierungsintervall ändert sich.",
        images_changed:
          "Die Bildeinstellungen ändern sich: von welchen Hosts Bilder kopiert werden oder wie viele.",
      },
      aspects: {
        type: "Typ",
        path: "Pfad",
        role: "Rolle",
        format: "Format",
        unit: "Einheit",
        classification: "Einstufung",
        nullable: "darf leer sein",
        name: "Name",
      },
      needs: {
        title: "Vor der Aktualisierung",
        environment_removed:
          "Die Umgebung {environment} gibt es nicht mehr. Wähle eine andere.",
        variable_required: "Gib einen Wert für {variable} ein.",
      },
      login: {
        kept: "Die gespeicherte Anmeldung bleibt.",
        hosts_changed:
          "Diese Version sendet die Anmeldung an andere Adressen. Deine gespeicherte Anmeldung wird dort nicht gesendet: Du musst die Anmeldung neu eingeben.",
        auth_changed:
          "Diese Version nutzt eine andere Anmeldemethode. Du musst die Anmeldung neu eingeben.",
        oauthHosts:
          "Diese Version nutzt andere Adressen. Die Anmeldung wird nicht übernommen: Gib den Client nach der Aktualisierung neu ein und melde dich neu an.",
        oauthMethod:
          "Diese Version nutzt eine andere Anmeldemethode. Gib die Anmeldung neu ein und melde dich nach der Aktualisierung an.",
        enterNow: "Du kannst die neue Anmeldung gleich eingeben (optional):",
      },
      environment: "Umgebung",
      apply: "Verbindung aktualisieren",
      stale:
        "Die Verbindung wurde inzwischen geändert. Sieh dir die Aktualisierung noch einmal an.",
      done: "Die Verbindung nutzt jetzt Version {version}.",
      back: "Zurück zur Verbindung",
      loginTitle: "Anmeldung",
      failed: "Nicht aktualisiert",
      fillNeeds: "Beantworte zuerst, was die Aktualisierung braucht.",
      noneTitle: "Keine Aktualisierung zum Ansehen",
      noneDescription:
        "Diese Verbindung nutzt schon die neueste Version ihrer API, oder die Aktualisierung wird nicht mehr angeboten.",
    },
    connectionRequests: {
      title: "Anfragen",
      help: "Was diese Verbindung an die API sendet, so wie es ihre Definitionsversion vorgibt. Werte in geschweiften Klammern werden für jede Anfrage eingesetzt.",
      graphql:
        "Eine GraphQL-Abfrage, per POST gesendet. netrics hat geprüft, dass sie eine einzelne Abfrage ist, die nur Daten liest.",
      jsonReadOnly:
        "Ein JSON-Body, per POST gesendet. Die Person, die die Definition erstellt hat, hat bestätigt, dass diese Anfrage nur Daten liest; netrics kann das nicht prüfen.",
      request: "Anfrage",
      query: "GraphQL-Abfrage von {name}",
      variablesOf: "Variablen von {name}",
      body: "JSON-Body von {name}",
      copy: "Kopieren",
      copied: "Kopiert",
      copyFailed: "Kopieren fehlgeschlagen: Der Code ist markiert",
    },
    connectionLogin: {
      method: "Methode",
      replaceClient: "Client ersetzen",
      fillAll: "Fülle zuerst jedes Feld aus.",
      saveFailed: "Anmeldung nicht gespeichert",
      signInFailed: "Die Anmeldung konnte nicht starten",
      enterAgain: "Gib die Anmeldung im Bereich „Anmeldung“ neu ein.",
      title: "Anmeldung",
      missing:
        "Diese Verbindung hat keine Anmeldung für ihre aktuelle Version. Gib sie neu ein, damit die Synchronisierung weiterläuft.",
      replace: "Anmeldung ersetzen",
      save: "Anmeldung speichern",
      saved: "Die Anmeldung ist gespeichert.",
      client: "OAuth-Client",
      clientHelp:
        "Gib die Client-ID und das Client-Secret deiner OAuth-App ein. Eine neue Client-ID braucht eine neue Anmeldung.",
      saveClient: "Client speichern",
      signInNeeded:
        "Melde dich mit deinem Konto an, damit netrics die Daten lesen kann.",
      signIn: "Anmelden",
    },
    issues: {
      nameRequired: "Gib einen Namen ein.",
      baseUrlHttps: "Die Basis-URL beginnt mit https:// und nennt einen Host.",
      baseUrlInvalid:
        "Entferne den Schrägstrich am Ende, die Query oder das Fragment aus der Basis-URL.",
      baseUrlCredentials:
        "Entferne Benutzername und Passwort aus der Basis-URL: Die Anmeldung gehört in den Schritt Anmeldung.",
      environmentName: "Gib jeder Umgebung einen Namen.",
      environmentDuplicate: "Zwei Umgebungen haben denselben Namen.",
      loginSettings: "Vervollständige die Anmeldeeinstellungen.",
      secretMissing: "Gib die Anmeldung ein und speichere sie.",
      pathSlash: "Der Pfad beginnt mit /.",
      pathInvalid:
        "Der Pfad darf keine Query, kein Fragment und keine leeren oder Punkt-Segmente enthalten.",
      placeholderSyntax: "Ein Wert in Klammern ist nicht richtig geschrieben.",
      unknownPlaceholder:
        "Ein Wert in Klammern ist weder ein Verbindungswert noch der Zeitraum oder der Seitenwert.",
      pagePlaceholder:
        "Die Anfrage verwendet einen Seitenwert, den die gewählte Seitenart nicht liefert.",
      secretOutsideAuth:
        "Geheime Verbindungswerte darfst du nur in der Anmeldung verwenden, nicht in der Anfrage.",
      rowName: "Jeder Query-Parameter und jeder Header braucht einen Namen.",
      authHeader:
        "Füge keinen Authorization-Header hinzu. Lege die Anmeldung im Schritt Anmeldung fest.",
      headerInvalid: "Ein Header-Name ist nicht erlaubt.",
      variableLabel: "Jeder Verbindungswert braucht eine Bezeichnung.",
      variableDuplicate: "Zwei Verbindungswerte haben denselben Namen.",
      reservedVariable:
        "Ein geheimer Verbindungswert verwendet einen Namen, der für die Anmeldung reserviert ist. Benenne ihn um.",
      secretValueMissing:
        "Gib jeden geheimen Verbindungswert ein und speichere ihn.",
      variableValue:
        "Gib für jeden Verbindungswert einen Wert für den Test ein.",
      recordsMissing: "Wähle die Liste mit deinen Einträgen.",
      fieldsMissing: "Hake mindestens ein Feld an.",
      keyMissing: "Wähle ein Schlüsselfeld.",
      timeFieldNotDate:
        "{timeField} ist das Zeitfeld, aber kein Datum: Mach es zu einem Datum oder nimm es nicht mehr als Zeitfeld.",
      keyFieldJson:
        "{keyField} ist der Schlüssel, aber ein JSON-Feld kann keiner sein: Ändere seinen Typ oder nimm ein anderes Feld als Schlüssel.",
      tooManyFields:
        "Ein Datensatz speichert höchstens {max} Felder: Entferne {remove}.",
      pagingSettings: "Vervollständige die Einstellungen für die Seiten.",
      windowSettings: "Vervollständige den Zeitraum.",
      windowNeeded:
        "Die Anfrage verwendet Start oder Ende des Zeitraums, also braucht sie einen Zeitraum.",
      refreshRange:
        "Aktualisiere zwischen 1 Minute und 7 Tagen (10.080 Minuten).",
      definitionInvalid: "Die Definition hat Fehler (siehe unten).",
      bodyJson: "Der Body ist kein gültiges JSON.",
      bodyLimits: "Der Body ist zu groß oder zu tief verschachtelt.",
      graphqlQuery: "Gib die GraphQL-Abfrage ein.",
      graphqlVariables: "Die GraphQL-Variablen müssen ein JSON-Objekt sein.",
      readOnlyUnconfirmed:
        "Bestätige unten, dass jede Anfrage mit JSON-Body nur Daten liest.",
      codes: {
        placeholder_syntax:
          "Ein Wert in Klammern ist nicht richtig geschrieben.",
        placeholder_unknown: "Ein Wert in Klammern ist unbekannt.",
        placeholder_secret_outside_auth:
          "Ein geheimer Verbindungswert wird außerhalb der Anmeldung verwendet.",
        placeholder_page_without_pagination:
          "Ein Seitenwert braucht eine passende Seitenart.",
        placeholder_window_without_window:
          "Start oder Ende des Zeitraums brauchen einen Zeitraum.",
        path_syntax: "Ein Pfad ist nicht richtig geschrieben.",
        environment_url: "Eine Basis-URL ist keine gültige https-Adresse.",
        duplicate_id: "Zwei Einträge haben denselben Namen.",
        header_forbidden: "Dieser Header kann nicht gesetzt werden.",
        draft_credential: "Ein Entwurf speichert nie eine Anmeldung.",
        header_name: "Ein Header-Name ist ungültig.",
        oauth_param_reserved:
          "Diesen Autorisierungsparameter setzt netrics selbst.",
        oauth_secret_variable:
          "OAuth-Anmeldungen können keine eigenen Header hinzufügen.",
        field_unknown: "Ein Feld verweist auf ein Feld, das es nicht gibt.",
        field_role_type: "Bild-URLs brauchen den Typ Text.",
        field_format_type: "Das Datumsformat passt nicht zum Typ des Felds.",
        key_field_invalid:
          "Das Schlüsselfeld darf nicht leer oder JSON sein und muss angehakt sein.",
        reporting_field_invalid:
          "Das Zeitfeld muss ein Datum oder Datum und Uhrzeit sein, das nie leer ist.",
        mode_window:
          "Diese Speicherart passt nicht zum Zeitraum (Zeitraum ersetzen braucht einen, Alles ersetzen keinen).",
        money_field:
          "Geld braucht eine ganze Zahl oder Dezimalzahl und ein Währungsfeld, das nie leer ist.",
        money_unit:
          "Ein Feld mit Währungsfeld braucht eine Einheit: currency, oder currency_minor für Beträge in Cent.",
        scale_type:
          "Nachkommastellen brauchen eine ganze Zahl oder Dezimalzahl.",
        personal_retention:
          "Personenbezogene Felder brauchen eine Aufbewahrungsdauer in Tagen.",
        pagination_param_clash:
          "Ein Seitenparameter wird schon von der Anfrage oder der Anmeldung verwendet.",
        document_too_large: "Die Definition ist zu groß.",
        image_stream_needs_reporting_field:
          "Daten mit Bildern brauchen ein Zeitfeld, um die neuesten Einträge zu finden.",
        variable_reserved:
          "Ein geheimer Verbindungswert darf nicht wie eine Anmeldeangabe heißen.",
        method_body:
          "Eine POST-Anfrage braucht einen Body, und nur eine POST-Anfrage sendet einen.",
        post_next_url:
          "Eine POST-Anfrage bleibt bei ihrem Endpunkt: Sie kann die Adresse der nächsten Seite nicht aus einer Antwort übernehmen.",
        placeholder_page_in_post_path:
          "Eine POST-Anfrage bleibt bei ihrem Endpunkt: Seitenwerte können ihren Pfad nicht ändern.",
        placeholder_page_in_body:
          "Seitenwerte kommen nur über die Body-Pfade der Seitenart in einen Body.",
        graphql_operation:
          "Die GraphQL-Abfrage muss genau eine Query sein: keine Mutation, keine Subscription, keine zweite Operation und keine Fragment-Definition.",
        graphql_query_placeholder:
          "Die GraphQL-Abfrage wird so gesendet, wie sie ist: Werte in geschweiften Klammern gehören in die Variablen.",
        graphql_param_reserved:
          "Eine GraphQL-Anfrage kann die URL-Parameter query, operationName, variables und extensions nicht verwenden.",
        body_path_invalid: "Ein Body-Pfad zeigt auf keinen Wert des Bodys.",
        pagination_placement:
          "Wähle entweder einen URL-Parameter oder einen Body-Pfad.",
        read_only_unconfirmed: "Bestätige, dass diese Anfrage nur Daten liest.",
        invalid: "Ein Wert fehlt oder ist ungültig.",
      },
    },
  },
};
