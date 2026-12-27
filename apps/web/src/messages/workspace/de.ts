import type { Catalog } from "@netrics/domain";

import type { workspaceEn } from "./en";

/**
 * Workspace overview, projects, connections and devices in German; glossary
 * in ../de.ts. Area terms: connection → Verbindung, sync → Synchronisierung
 * (synchronisieren), key → Schlüssel, credentials → Zugangsdaten, property
 * (Search Console) → Property, breakdown → Aufschlüsselung, reporting day →
 * Berichtstag, TV → TV, pairing code → Code. Apple's role and menu names
 * stay in English as in the connector texts (Customer Support, Sales,
 * Finance, Account Holder, Users and Access).
 */
export const workspaceDe: Catalog<typeof workspaceEn> = {
  health: {
    states: {
      ok: "In Ordnung",
      auth_failed: "Anmeldung fehlgeschlagen",
      needs_reauthorization: "Neu verbinden",
      outage: "Ausfall",
      sync_failed: "Sync fehlgeschlagen",
      pending: "Ausstehend",
    },
    rateLimited: "{connector}-Limit erreicht, weiter um {time}",
    rateLimitedDay: "{connector}-Limit erreicht, weiter am {date} um {time}",
  },
  workspace: {
    workspaces: "Workspaces",
    current: "{name} (aktuell, {role})",
    settings: "Workspace-Einstellungen",
    dashboards: "Dashboards",
    openInStudio: "{name} im Studio öffnen",
    studio: "Studio",
    tvs: "TVs",
    noTvs: "Noch keine TVs.",
    revoked: "Widerrufen",
    noDashboard: "Kein Dashboard",
    lastSeen: "zuletzt gesehen {time}",
    heartbeat: "{version}, Lebenszeichen {time}",
    lastError: "Letzter Fehler: {error}",
    screenSize: "{width} × {height}",
    connections: "Verbindungen",
    finishSetup: "Einrichtung abschließen",
    routeStates: {
      errorTitle: "Diese Seite konnte nicht geladen werden",
      errorDescription:
        "Bei uns ist etwas schiefgegangen. Versuch es noch einmal; wenn es weiter fehlschlägt, hilft uns die Referenz, die Ursache zu finden.",
      errorDetailLabel: "Referenz",
      retry: "Erneut versuchen",
      notFoundTitle: "Nicht gefunden",
      notFoundDescription:
        "Diese Seite gibt es nicht, oder was sie zeigte, wurde gelöscht.",
      noAccessTitle: "Kein Zugriff",
      noAccessDescription:
        "Deine Rolle ({role}) kann diese Seite nicht öffnen. Ein Inhaber oder Admin des Workspace kann deine Rolle ändern.",
      back: "Zurück",
    },
    addConnection: "Verbindung hinzufügen",
    cannotCreateConnections:
      "Deine Rolle kann in diesem Workspace keine Verbindungen anlegen.",
    projects: "Projekte",
    viewerHint: {
      text: "Du kannst diesen Workspace ansehen. Um Quellen hinzuzufügen, Daten zu bearbeiten oder Dashboards zu ändern, bitte einen Inhaber oder Admin um Bearbeiter-Zugang.",
      team: "Du findest sie auf der Team-Seite.",
    },
    pages: {
      dashboards: "Dashboards",
      screens: "Bildschirme",
    },
    home: {
      metaTitle: "Übersicht · netrics",
      /** The loading state's heading, before the workspace's name is known. */
      title: "Übersicht",
      /** The header's line: the active project and the role, as text. */
      description: "{project} · Deine Rolle: {role}",
      descriptionAll: "Alle Projekte · Deine Rolle: {role}",
      newDashboard: "Neues Dashboard",
      pairScreen: "Bildschirm koppeln",
      addSource: "Quelle hinzufügen",
      moreActions: "Weitere Aktionen",
      loading: "Übersicht wird geladen",
      /** The row of three link cards. */
      summaryLabel: "Auf einen Blick",
      dashboards: {
        label: "Dashboards",
        title:
          "{count, plural, =0 {Noch keine Dashboards} one {# Dashboard} other {# Dashboards}}",
        onScreens:
          "{count, plural, =0 {Noch auf keinem Bildschirm} other {# auf Bildschirmen}}",
        updates:
          "{count, plural, one {# Update verfügbar} other {# Updates verfügbar}}",
      },
      screens: {
        label: "Bildschirme",
        title: "{online} von {total} online",
        none: "Noch keine Bildschirme",
        /** A project whose dashboards no screen shows (the workspace may have screens). */
        noneInProject: "Noch zeigt kein Bildschirm {project}",
        noneInProjectText:
          "Unter Bildschirme stehen alle Bildschirme des Workspace",
        /** Whose screens the card counts. */
        inProject: "Mit Dashboards aus {project}",
        inWorkspace: "Alle Bildschirme des Workspace",
        offline: "{count} offline",
        allOnline: "Alle online",
      },
      sources: {
        label: "Quellen",
        title:
          "{count, plural, =0 {Noch keine Quellen} one {# Quelle} other {# Quellen}}",
        inProject: "In {project}",
        inWorkspace: "Alle Projekte",
        allFresh: "Alle aktuell",
        /** Short, for the card's chip (the banner says it in full). */
        attention: "{count} zu prüfen",
      },
      /** The one banner when no sign-in result is shown. */
      attention: {
        titleInProject:
          "{count, plural, one {# Quelle in {project} braucht Aufmerksamkeit} other {# Quellen in {project} brauchen Aufmerksamkeit}}",
        title:
          "{count, plural, one {# Quelle braucht Aufmerksamkeit} other {# Quellen brauchen Aufmerksamkeit}}",
        text: "Bis das behoben ist, zeigen Dashboards die letzten Daten, die sie bekommen haben.",
        action: "Verbunden öffnen",
      },
      recent: {
        title: "Zuletzt geändert",
        all: "Alle Dashboards",
      },
      screenList: {
        title: "Bildschirme",
        all: "Alle Bildschirme",
        tableLabel: "Bildschirme und was sie zeigen",
        emptyInProject:
          "Noch zeigt kein Bildschirm ein Dashboard aus {project}.",
        empty: "Noch keine Bildschirme.",
      },
      getStarted: {
        title: "Erste Schritte",
        description:
          "Drei Schritte bis zu deiner ersten Zahl auf einem Bildschirm.",
        descriptionInProject:
          "{project} hat noch kein Dashboard. Drei Schritte bis zu deiner ersten Zahl auf einem Bildschirm.",
        done: "Erledigt",
        next: "Nächster Schritt",
        demo: "Demodaten hinzugefügt",
        explore: "Mit Demodaten ausprobieren",
        exploring: "Demodaten werden hinzugefügt…",
        demoFailed: {
          temporary:
            "Die Demodaten konnten nicht hinzugefügt werden. Versuch es gleich noch einmal oder verbinde stattdessen eine Quelle.",
          unreachable:
            "netrics ist nicht erreichbar, deshalb wurden die Demodaten nicht hinzugefügt. Prüfe deine Verbindung und versuch es noch einmal.",
          forbidden:
            "Deine Rolle kann keine Demodaten hinzufügen. Bitte jemanden mit der Rolle Bearbeiter, Admin oder Inhaber, sie hinzuzufügen.",
          gone: "Dieser Workspace ist für dich nicht mehr verfügbar. Wechsle in einen anderen Workspace.",
          signedOut:
            "Deine Sitzung ist abgelaufen. Melde dich erneut an und füge dann die Demodaten hinzu.",
          refused:
            "Die Demodaten können diesem Workspace nicht hinzugefügt werden. Verbinde stattdessen eine Quelle.",
        },
        menuLabel: "Mehr zu „Erste Schritte“",
        hide: "Ausblenden",
        hidden: "„Erste Schritte“ ist in diesem Browser ausgeblendet.",
        steps: {
          source: {
            title: "Quelle verbinden",
            description: "Verbinde den Dienst, aus dem deine Zahlen kommen.",
          },
          dashboard: {
            title: "Dashboard erstellen",
            description:
              "Fang leer oder mit einer Vorlage an und richte dann die Folien ein.",
          },
          screen: {
            title: "Bildschirm koppeln",
            description:
              "Gib den Code ein, den ein Fernseher, iPad oder Browser zeigt.",
          },
        },
      },
      /** A part of the page whose data could not be read. */
      failed: {
        title: "Ein Teil der Seite konnte nicht geladen werden",
        /** Where a part would be: a card's chip, a section's line. */
        card: "Nicht geladen",
        /** The sources' quiet line under the cards (they have no section). */
        sources: "Quellen konnten nicht geladen werden",
        text: "Der Rest der Seite ist aktuell.",
        retry: "Erneut versuchen",
      },
      /** The result of an OAuth sign-in that ended here (`?oauth=`). */
      oauth: {
        failed: "Anmeldung nicht abgeschlossen",
        reconnected: "Wieder angemeldet",
        dismiss: "Schließen",
        /**
         * Was passiert ist, ohne den Anbieter: ein Ergebnis, das hier
         * ankommt, sagt nicht, wohin die Anmeldung ging (gewollt).
         */
        outcome: {
          reauthorized:
            "Die Verbindung funktioniert wieder. Die Synchronisierung läuft sofort weiter; die bisher gesammelten Daten bleiben erhalten.",
          denied:
            "Die Anmeldung wurde beim Anbieter abgebrochen, daher wurde nichts geändert. Starte neu, wann immer du so weit bist.",
          invalid_state:
            "Diese Anmeldung ist abgelaufen oder wurde schon verwendet. Anmeldungen gelten 10 Minuten; starte dort neu, wo du begonnen hast.",
          forbidden:
            "Diese Anmeldung hat ein anderer netrics-Nutzer gestartet, oder deine Rolle erlaubt sie nicht mehr. Es wurde nichts verbunden.",
          scope_missing:
            "netrics braucht jede Berechtigung, um die es gebeten hat. Starte neu und erlaube beim Anbieter alle.",
          account_mismatch:
            "Du hast dich mit einem anderen Konto angemeldet als dem, das diese Verbindung nutzt, daher wurde nichts geändert. Starte neu mit demselben Konto.",
          failed:
            "Die Anmeldung konnte nicht abgeschlossen werden, und es wurde nichts gespeichert. Versuch es gleich noch einmal.",
        },
      },
    },
    /** The Team page (spec "Team"): members, their roles, leaving. */
    team: {
      title: "Team",
      metaTitle: "Team · netrics",
      description:
        "{members, plural, one {# Mitglied} other {# Mitglieder}}, {invitations, plural, =0 {keine offene Einladung} one {# offene Einladung} other {# offene Einladungen}}. Deine Rolle: {role}.",
      descriptionNoInvitations:
        "{members, plural, one {# Mitglied} other {# Mitglieder}}. Deine Rolle: {role}.",
      roleNames: {
        owner: "Inhaber",
        admin: "Admin",
        editor: "Bearbeiter",
        viewer: "Betrachter",
      },
      invite: "Mitglied einladen",
      inviteReason: "Nur Inhaber und Admins laden Mitglieder ein.",
      membersTitle: "Mitglieder",
      tableLabel: "Mitglieder",
      columns: { member: "Mitglied", role: "Rolle", joined: "Dabei seit" },
      sortBy: {
        label: "Sortieren nach",
        ascending: "aufsteigend",
        descending: "absteigend",
      },
      you: "Du",
      toolbarLabel: "Mitglieder suchen",
      searchLabel: "Nach Name oder E-Mail suchen",
      searchPlaceholder: "Name oder E-Mail",
      clearSearch: "Suche leeren",
      count: "{count, plural, one {# Mitglied} other {# Mitglieder}}",
      countOf: "{shown} von {total} Mitgliedern",
      filteredTitle: "Kein Mitglied passt",
      filteredDescription:
        "Such nach einem anderen Namen oder einer anderen E-Mail.",
      clearFilters: "Suche leeren",
      loading: "Team wird geladen",
      menuLabel: "Aktionen für {name}",
      changeRole: "Rolle ändern",
      remove: "Aus dem Workspace entfernen",
      leave: "Workspace verlassen",
      onlyOwner:
        "Du bist der einzige Inhaber. Mach zuerst jemand anderen zum Inhaber.",
      memberGone: "Diese Person ist kein Mitglied des Workspace mehr.",
      flyout: {
        roleLabel: "Rolle",
        joined: "Dabei seit",
        role: "Rolle",
        readOnly: "Inhaber und Admins ändern Rollen.",
        readOnlyOwner:
          "Nur ein Inhaber ändert die Rolle eines anderen Inhabers.",
        readOnlySelf: "Ein anderer Inhaber oder Admin ändert deine Rolle.",
        readOnlySelfOwner: "Ein anderer Inhaber ändert deine Rolle.",
        save: "Rolle ändern",
        discardTitle: "Rollenänderung verwerfen?",
        discardText: "Das Mitglied behält seine Rolle.",
      },
      questions: {
        raiseTitle:
          "{name} {role, select, admin {zum Admin} other {zum Bearbeiter}} machen?",
        raiseConfirm:
          "{role, select, admin {Zum Admin machen} other {Zum Bearbeiter machen}}",
        lowerTitle: "{name} auf {role} ändern?",
        lowerConfirm: "Auf {role} ändern",
        lowerLoses: "Was die Rolle nicht umfasst, geht sofort verloren.",
        now: "Jetzt: {role}.",
        ownerTitle: "{name} zum Inhaber machen?",
        ownerUndo: "Nur ein Inhaber kann das rückgängig machen.",
        ownerConfirm: "Zum Inhaber machen",
        removeTitle: "{name} aus {workspace} entfernen?",
        removeText:
          "{email} verliert sofort den Zugriff. Was die Person gebaut hat, bleibt im Workspace.",
        removeConfirm: "Mitglied entfernen",
        leaveTitle: "{workspace} verlassen?",
        leaveText:
          "Du verlierst sofort den Zugriff. Ein Inhaber oder Admin muss dich erneut einladen.",
        leaveConfirm: "Workspace verlassen",
      },
      done: {
        roleChanged:
          "{name} ist jetzt {role, select, owner {Inhaber} admin {Admin} editor {Bearbeiter} other {Betrachter}}.",
        removed: "{name} entfernt.",
      },
      failed: {
        lastOwner:
          "Ein Workspace braucht einen Inhaber. Mach zuerst jemand anderen zum Inhaber.",
        gone: "{name} ist kein Mitglied mehr. Die Liste ist wieder aktuell.",
        forbidden:
          "Deine Rolle oder die der anderen Person hat sich inzwischen geändert und erlaubt das nicht mehr. Die Liste ist wieder aktuell.",
      },
      invitations: {
        title: "Einladungen",
        tableLabel: "Offene Einladungen",
        columns: {
          email: "E-Mail",
          role: "Rolle",
          invitedBy: "Eingeladen von",
          expires: "Läuft ab",
          action: "Aktion",
        },
        manual: "Link, nur einmal angezeigt",
        unknownInviter: "–",
        revoke: "Zurückziehen",
        revokeLabel: "Einladung für {email} zurückziehen",
        none: "Keine offenen Einladungen.",
        emptyTitle: "Bisher nur du",
        emptyDescription:
          "Lade die Leute ein, die deine Dashboards sehen oder bauen sollen.",
        loading: "Einladungen werden geladen",
        questions: {
          revokeTitle: "Einladung für {email} zurückziehen?",
          revokeText: "Der Link funktioniert sofort nicht mehr.",
          revokeConfirm: "Einladung zurückziehen",
        },
        done: { revoked: "Einladung zurückgezogen." },
        failed: {
          gone: "Die Einladung für {email} ist nicht mehr offen. Die Liste ist wieder aktuell.",
        },
      },
      inviteFlyout: {
        email: "E-Mail",
        role: "Rolle",
        emailEmpty: "Gib die Adresse der Person ein, die du einlädst.",
        emailInvalid:
          "Gib eine gültige E-Mail-Adresse ein, etwa dana@example.org.",
        memberExists: "{email} ist schon Mitglied.",
        notReplaceable:
          "Für {email} gibt es schon eine offene Einladung als Inhaber. Nur ein Inhaber kann sie ersetzen.",
        replaceTitle: "Einladung für {email} ersetzen?",
        replaceText:
          "Für {email} gibt es schon eine offene Einladung als {role}. Der frühere Link funktioniert sofort nicht mehr.",
        replaceConfirm: "Einladung ersetzen",
        deliveryFailed:
          "Die Einladung wurde angelegt, aber die E-Mail konnte nicht gesendet werden. Lade noch einmal ein, um einen neuen Link zu senden.",
        forbidden:
          "Deine Rolle erlaubt diese Einladung nicht. Die Seite wird aktualisiert, sobald du das hier schließt.",
        sent: "Einladung an {email} gesendet.",
        linkSentence:
          "Schick diesen Link an {email}. Er wird nur einmal angezeigt und gilt 7 Tage.",
        linkLabel: "Einladungslink",
        copy: "Link kopieren",
        copied: "Kopiert",
        copyFailed:
          "Kopieren ging nicht. Der Link ist markiert: Kopier ihn mit der Tastatur.",
        done: "Fertig",
        discardTitle: "Einladung verwerfen?",
        discardText: "Niemand wird eingeladen.",
        uncopiedTitle: "Schließen, ohne den Link zu kopieren?",
        uncopiedText:
          "Er kann nicht noch einmal angezeigt werden. Zieh die Einladung zurück und lade noch einmal ein, um einen neuen zu bekommen.",
        uncopiedConfirm: "Ohne Kopieren schließen",
        uncopiedCancel: "Zurück zum Link",
      },
    },
    newWorkspace: {
      name: "Name des Workspaces",
      namePlaceholder: "z. B. Acme",
      demo: "Demodaten und ein Beispiel-Dashboard hinzufügen",
      demoDescription:
        "Erzeugte Zahlen zum Ausprobieren. Du kannst sie jederzeit unter Quellen löschen.",
      create: "Workspace erstellen",
      creating: "Workspace wird erstellt…",
      nameRequired: "Gib einen Namen für den Workspace ein.",
      nameTooLong: "Höchstens {count} Zeichen.",
      tooMany:
        "Zu viele Versuche. Warte ein paar Minuten und versuch es dann noch einmal.",
      unreachable:
        "netrics ist nicht erreichbar. Prüfe deine Verbindung und versuch es noch einmal.",
      failed:
        "Der Workspace konnte nicht erstellt werden. Versuch es noch einmal.",
      adopted:
        "„{name}“ war schon erstellt, als die Verbindung abbrach. Er wurde geöffnet, statt einen zweiten Workspace zu erstellen.",
    },
  },
  devices: {
    rotations: {
      r0: "Querformat",
      r90: "Hochformat 90°",
      r180: "Auf dem Kopf",
      r270: "Hochformat 270°",
    },
    modes: {
      screen: "Bildschirm-Ansicht",
      scroll: "Scroll-Ansicht",
    },
    yes: "Ja",
    no: "Nein",
    platforms: {
      tvos: "Apple TV",
      ipados: "iPad",
      ios: "iPhone",
      web: "Browser",
    },
    /**
     * Pairing a screen (spec "Pair a screen"): the form in the Screens
     * flyout (`?pair=1`) and on /devices/approve, where a TV's QR code
     * lands. The code may be shown in its field; it is never put in a
     * message.
     */
    pairing: {
      code: "Code",
      codeRequired: "Gib den Code ein, den der Bildschirm zeigt.",
      codeIncomplete:
        "Ein Code hat acht Zeichen, so wie der Bildschirm sie zeigt: XXXX-XXXX.",
      codeInvalid:
        "Dieser Code ist falsch, abgelaufen oder schon benutzt. Prüf den Code, den der Bildschirm jetzt zeigt: Er zeigt alle 10 Minuten einen neuen.",
      show: "Anzeigen",
      noDashboard: "Kein Dashboard",
      searchDashboards: "Dashboards durchsuchen",
      noDashboardMatches: "Kein Dashboard passt.",
      dashboardGone: "Dieses Dashboard gibt es nicht mehr.",
      name: "Name",
      nameDescription: "Zum Beispiel „Empfang links“.",
      nameRequired: "Gib dem Bildschirm einen Namen.",
      workspace: "Workspace",
      pair: "Bildschirm koppeln",
      /** Above Pair screen, always: where the screen goes (device-code phishing, I1). */
      target: "Koppelt diesen Bildschirm in den Workspace {workspace}.",
      caution:
        "Kopple nur einen Bildschirm, den du vor dir siehst und der diesen Code zeigt.",
      flyoutTitle: "Bildschirm koppeln",
      flyoutDescription:
        "Gib den Code ein, den dein TV oder Browser-Bildschirm zeigt, und wähl aus, was er anzeigt.",
      paired:
        "{name} ist gekoppelt. Er zeigt {dashboard} innerhalb einer Minute.",
      pairedNoDashboard:
        "{name} ist gekoppelt. Wähl in seinen Einstellungen aus, was er zeigt.",
      discardTitle: "Kopplung verwerfen?",
      discardText: "Der Code und deine Auswahl werden nicht behalten.",
      noCode: "Noch kein Code?",
      noCodeText:
        "Öffne auf dem TV die netrics-App (Apple TV) oder einen Browser unter {host}/kiosk. Der Bildschirm zeigt einen Kopplungscode.",
      approve: {
        pageTitle: "Bildschirm koppeln · netrics",
        title: "Bildschirm koppeln",
        description:
          "Gib den Code ein, den dein TV oder Browser-Bildschirm zeigt, und wähl dann aus, was er anzeigt.",
        noAccessTitle: "Du kannst keine Bildschirme koppeln",
        noAccessDescription:
          "Nur Inhaber und Admins eines Workspaces koppeln Bildschirme. Bitte eine dieser Personen, den Code einzugeben oder dich zum Admin zu machen.",
        back: "Zurück zu netrics",
        doneTitle: "{name} ist gekoppelt",
        doneText:
          "Er gehört jetzt zu {workspace} und zeigt {dashboard} innerhalb einer Minute. Was er zeigt, änderst du unter Bildschirme.",
        doneTextNoDashboard:
          "Er gehört jetzt zu {workspace} und zeigt noch nichts: Wähl unter Bildschirme in seinen Einstellungen ein Dashboard aus.",
        openScreens: "Bildschirme öffnen",
        pairAnother: "Weiteren koppeln",
      },
    },
  },
  connections: {
    apps: {
      title: "Apps für den Import",
      all: "Alle aktuellen und zukünftigen Apps",
      allHelp:
        "Neue Apps, auf die dieses Konto zugreifen kann, werden automatisch einbezogen.",
      choose: "Apps auswählen",
      search: "Apps nach Name oder ID suchen",
      clearSearch: "Suche leeren",
      listLabel: "Gefundene Apps",
      selectResults: "Suchergebnisse auswählen ({count})",
      clear: "Auswahl leeren",
      selected:
        "{count, plural, one {# App ausgewählt} other {# Apps ausgewählt}}",
      unlisted: "Derzeit nicht aufgelistet",
      unlistedHelp:
        "Bisher ausgewählte Apps bleiben ausgewählt, wenn der Anbieter sie vorübergehend nicht auflistet. Bereits importierte Daten bleiben erhalten.",
      empty:
        "Keine Apps gefunden. Prüfe die Kontoberechtigungen oder ergänze Paketnamen unter „Erweiterte Einstellungen“.",
      noResults: "Keine passenden Apps.",
      noneHelp:
        "Keine Apps ausgewählt: Neue App-Daten werden nicht importiert. Bereits importierte Daten bleiben verfügbar.",
      pages: "Seiten der App-Liste",
      previous: "Zurück",
      next: "Weiter",
      page: "Seite {page} von {pages}",
      intro:
        "Prüfe den Zugriff, wähle deine Apps und speichere dann. Alle ausgewählten Apps verwenden die Zugangsdaten dieser Verbindung.",
      name: "Name der Verbindung",
      reportGuide: "Berichts-URI und Berechtigungen finden",
      advanced: "Erweiterte Einstellungen",
      scopeHelp:
        "Bewertungen gelten für das ausgewählte Store-Land. Erlöse behalten ihre ursprüngliche Währung; verschiedene Währungen werden nicht zu einer irreführenden Summe addiert.",
      check: "Zugriff prüfen und Apps finden",
      accessOk: "Zugriff geprüft. Wähle die Apps für den Import.",
      accessFailed: "Der Zugriff konnte nicht bestätigt werden.",
      save: "Einstellungen und Apps speichern",
      start: "Speichern und Import starten",
      saved:
        "Gespeichert. Der Import der ausgewählten Daten ist eingeplant; bisherige Daten bleiben erhalten.",
      formLabel: "Store-Einstellungen und Apps",
      found: "{count, plural, one {# App gefunden.} other {# Apps gefunden.}}",
      checkFirst:
        "Prüfe zuerst den Zugriff: Die Apps zur Auswahl kommen aus dieser Prüfung.",
      accessFailedDescription:
        "Prüfe die Einstellungen oben und die Berechtigungen des Schlüssels im Store, dann prüfe den Zugriff erneut.",
      checkFailedTitle: "Der Zugriff konnte nicht geprüft werden",
      checkFailedDescription:
        "Versuch es noch einmal. Klappt es weiter nicht, gib den Schlüssel oder die Zugangsdaten dieser Verbindung auf diesem Tab neu ein.",
      saveFailed: "Nicht gespeichert",
      fieldRequired: "{field} wird zum Prüfen des Zugriffs gebraucht.",
      readOnlyDescription:
        "Die Einstellungen und Apps, die diese Quelle erfasst.",
    },
    projects: {
      /** Where the token's access is restored: at a named provider, or not named. */
      providerAt: "bei {name}",
      theProvider: "beim Anbieter",
      heading: "Synchronisierte Projekte",
      intro:
        "Wähle, welche Projekte diese Verbindung synchronisiert. Ein entferntes Projekt wird nicht mehr synchronisiert und in Auswahllisten nicht mehr angeboten; bereits importierte Daten bleiben erhalten. Ein neu ausgewähltes Projekt erhält seinen Verlauf mit dem nächsten Import.",
      unsaved: "Deine Projektauswahl ist nicht gespeichert. Seite verlassen?",
      title: "Projekte für die Synchronisierung",
      all: "Alle aktuellen und zukünftigen Projekte",
      allHelp:
        "Neue Projekte, die das Token auflistet, werden automatisch einbezogen.",
      allHelpVercel:
        "Neue Projekte, die das Token auflistet (für die Team-ID in den Einstellungen, falls gesetzt), werden automatisch einbezogen. Von Projekten ohne Web Analytics werden nur die Deployments synchronisiert.",
      choose: "Projekte auswählen",
      search: "Projekte nach Name oder ID suchen",
      clearSearch: "Suche leeren",
      listLabel: "Gefundene Projekte",
      selectResults: "Suchergebnisse auswählen ({count})",
      clear: "Auswahl leeren",
      selected:
        "{count, plural, one {# Projekt ausgewählt} other {# Projekte ausgewählt}}",
      unlisted: "Derzeit nicht aufgelistet",
      unlistedHelp:
        "Das Token listet diese ausgewählten Projekte nicht auf. Entferne sie aus der Auswahl oder stelle den Zugriff des Tokens darauf {where} wieder her. Bereits importierte Daten bleiben erhalten.",
      empty: "Keine Projekte gefunden. Prüfe den Scope des Tokens.",
      noResults: "Keine passenden Projekte.",
      noneHelp:
        "Wähle mindestens ein Projekt aus oder alle Projekte: Eine leere Auswahl kann nicht gespeichert werden.",
      syncedAll:
        "Auswahl: alle aktuellen und zukünftigen Projekte. Synchronisiert werden die Projekte, die das Token auflistet.",
      syncedAllVercel:
        "Auswahl: alle aktuellen und zukünftigen Projekte. Synchronisiert werden die Projekte, die das Token auflistet (für die Team-ID in den Einstellungen, falls gesetzt); von Projekten ohne Web Analytics nur die Deployments.",
      syncedList:
        "{count, plural, one {Ausgewähltes Projekt (#):} other {Ausgewählte Projekte (#):}}",
      syncedHelp:
        "Ein ausgewähltes Projekt wird nur synchronisiert, solange das Token es sehen kann. „{action}“ lädt die aktuelle Liste und kennzeichnet ausgewählte Projekte, die nicht aufgelistet sind.",
      syncedHelpVercel:
        "Ein ausgewähltes Projekt wird nur synchronisiert, solange das Token es sehen kann; seine Web Analytics nur, solange sie aktiviert sind. „{action}“ lädt die aktuelle Liste und kennzeichnet ausgewählte Projekte, die nicht aufgelistet sind.",
      syncedHelpViewer:
        "Ein ausgewähltes Projekt wird nur synchronisiert, solange das Token es sehen kann.",
      syncedHelpViewerVercel:
        "Ein ausgewähltes Projekt wird nur synchronisiert, solange das Token es sehen kann; seine Web Analytics nur, solange sie aktiviert sind.",
      syncedMore: "und {count} weitere",
      syncedShowAll: "Alle {count} anzeigen",
      syncedShowMore: "{count} weitere anzeigen",
      syncedShowFewer: "Weniger anzeigen",
      syncedNoneNoDelete:
        "Kein Projekt ist ausgewählt, deshalb importiert diese Verbindung nichts Neues. Wähle über „{action}“ mindestens ein Projekt (oder alle Projekte) aus; bereits importierte Daten bleiben erhalten. Soll die Verbindung stattdessen gelöscht werden, bitte einen Inhaber oder Admin darum: Dabei werden auch ihre importierten Daten gelöscht.",
      syncedNoneViewer:
        "Kein Projekt ist ausgewählt, deshalb importiert diese Verbindung nichts Neues. Bereits importierte Daten bleiben erhalten. Bitte einen Inhaber, Admin oder Bearbeiter dieses Workspace, mindestens ein Projekt (oder alle Projekte) auszuwählen.",
      syncedNone:
        "Kein Projekt ist ausgewählt, deshalb importiert diese Verbindung nichts Neues. Wähle über „{action}“ mindestens ein Projekt (oder alle Projekte) aus; bereits importierte Daten bleiben erhalten. Wenn du stattdessen die Verbindung löschst, werden auch ihre importierten Daten gelöscht.",
      pages: "Seiten der Projektliste",
      previous: "Zurück",
      next: "Weiter",
      page: "Seite {page} von {pages}",
      withoutAnalytics: "Nur Deployments: Web Analytics ist nicht aktiviert",
      check: "Projektauswahl ändern",
      checking: "Projekte werden geladen…",
      accessFailed: "Die Projektliste konnte nicht geladen werden.",
      refusedHelp:
        "Wenn sich ein ausgewähltes Projekt nicht mehr synchronisieren lässt: Stelle den Zugriff des Tokens darauf {where} wieder her und lade die Liste neu, oder wähle ein anderes Projekt; bereits importierte Daten bleiben in beiden Fällen erhalten. Wenn du stattdessen diese Verbindung löschst, werden auch ihre importierten Daten gelöscht. Du kannst unten weiterhin Projekte aus der Auswahl entfernen; mindestens eines muss ausgewählt bleiben.",
      refusedHelpNoDelete:
        "Wenn sich ein ausgewähltes Projekt nicht mehr synchronisieren lässt: Stelle den Zugriff des Tokens darauf {where} wieder her und lade die Liste neu, oder wähle ein anderes Projekt; bereits importierte Daten bleiben in beiden Fällen erhalten. Soll die Verbindung stattdessen gelöscht werden, bitte einen Inhaber oder Admin darum: Dabei werden auch ihre importierten Daten gelöscht. Du kannst unten weiterhin Projekte aus der Auswahl entfernen; mindestens eines muss ausgewählt bleiben.",
      save: "Projektauswahl speichern",
      cancel: "Abbrechen",
      saved:
        "Gespeichert. Der Import der ausgewählten Projekte ist eingeplant; bereits importierte Daten bleiben erhalten.",
    },
    detail: {
      version: "Version",
      openData: "Daten & Kennzahlen öffnen",
      setupFinished:
        "Einrichtung abgeschlossen. Der erste Import für den eingestellten Zeitraum ist eingeplant; neue Daten werden danach nach dem Zeitplan dieser Verbindung abgerufen.",
      pausedCredentials:
        "Die Synchronisierung ist pausiert: Diese Verbindung braucht neue Zugangsdaten.",
      uploadNewKeyDetail:
        "netrics prüft ihn zuerst; das Speichern startet die Synchronisierung sofort neu, und die bisher gesammelten Daten bleiben erhalten.",
      askUploadKey:
        "Bitte einen Inhaber, Admin oder Bearbeiter des Workspaces, einen neuen Schlüssel für {name} hochzuladen.",
      restoreSearchConsole:
        "Stell die Berechtigung des Kontos für die Property in der Search Console wieder her oder wähl unten eine andere Property.",
      checkProviderPermissions:
        "Prüf die Berechtigungen des Kontos beim Anbieter oder ändere unten die Einstellungen.",
      enterTokenDetail:
        "Das Speichern startet die Synchronisierung sofort neu; die bisher gesammelten Daten bleiben erhalten.",
      askUpdateCredentials:
        "Bitte einen Inhaber oder Admin des Workspaces, die Zugangsdaten zu aktualisieren.",
      status: "Status",
      signIn: "Anmeldung",
      signInStates: {
        ok: "Angenommen",
        auth_failed: "Abgelehnt",
        needs_reauthorization: "Muss neu verbunden werden",
      },
      consecutiveFailures: "Fehler in Folge",
      providerAccount: "{provider}-Konto",
      connectedAs: "Verbunden als {email}",
      connected: "Verbunden",
      credentials: "Zugangsdaten",
      credentialsStored: "gespeichert",
      credentialsNone: "keine",
      latestReportingDay: "Neuester Berichtstag",
      freshnessTitle: "Datenstand",
      freshnessHelp:
        "Wie weit jede Art von Daten reicht und wann die nächsten fällig sind. Zeiten in deiner Zeitzone.",
      noneYet: "Noch keiner",
      appStoreTiming:
        "Verkäufe kommen am nächsten Morgen pazifischer Zeit (Apple veröffentlicht den Bericht eines Tages bis etwa 8 Uhr PT); App-Store-Analysen folgen etwa zwei Tage später. Berichtstage sind Tage in pazifischer Zeit, nicht in der Zeitzone deines Workspaces. Erlöse werden in jeder Währung aufbewahrt, die Apple meldet.",
      moreAboutConnector: "Mehr über den Connector",
      hetznerCloudReadOnly:
        "netrics liest nur aus Hetzner Cloud: Server, Volumes, IPs, Load Balancer, Snapshots, Preise und Metriken. Es startet, stoppt oder ändert nie etwas, daher reicht ein Token mit Leserechten (Read). Hetzner verrät nicht, ob ein Token auch schreiben kann: Hat dieses Read & Write, ersetz es durch ein Token mit Read.",
      searchConsoleTiming:
        "Daten der Search Console erscheinen mit 2–3 Tagen Verzögerung; die neuesten Tage werden ergänzt, sobald Google sie abschließt, daher sind heute und gestern meist leer. Klickrate und durchschnittliche Position sind Tageswerte: Über mehrere Tage werden sie nicht addiert.",
      searchConsolePrivacy:
        "Die Search Console lässt seltene Suchanfragen weg, um die Privatsphäre der Suchenden zu schützen (anonymisierte Suchanfragen), und eine Aufschlüsselung behält nur ihre obersten Zeilen pro Tag; daher ergeben Aufschlüsselungen in Summe weniger als die Gesamtwerte.",
      nothingSyncs:
        "Es wird nichts synchronisiert, bis die Einrichtung abgeschlossen ist.",
      noRuns:
        "Noch keine Synchronisierungen – der erste Abruf der Vergangenheit ist eingeplant.",
      errorClass: {
        auth: "Anmeldung abgelehnt",
        transient: "Vorübergehender Fehler",
        contract: "Fehler im Connector",
        budget: "Speicherlimit erreicht",
        rate_limited:
          "Limit des Anbieters erreicht, weiter nach dem Zurücksetzen",
      },
      rateLimit: "Anfragelimit",
      latestObservations: "Neueste Messwerte",
      noObservations: "Noch keine Messwerte eingelesen.",
      zeroObservationsHidden: "Werte von 0 werden nicht aufgeführt.",
      onlyZeroObservations: "Alle bisherigen Messwerte sind 0.",
      observations: {
        metric: "Metrik",
        resource: "Ressource",
        day: "Tag",
        value: "Wert",
      },
    },
    oauth: {
      unavailable: {
        summary: "Auf dieser Instanz nicht verfügbar",
        signedKeyUnsupported:
          "Dieser netrics-Server kann Schlüssel für {name} noch nicht verwenden. Ein Administrator muss netrics aktualisieren.",
        oauthUnsupported:
          "Dieser netrics-Server kann sich nicht bei {name} anmelden. Ein Administrator muss netrics aktualisieren.",
        notConfiguredSummary:
          "Die Anmeldung mit {name} muss erst ein Administrator einrichten",
        notConfiguredDetail:
          "Die Verbindung mit {name} ist auf dieser Instanz noch nicht eingerichtet. Ein Administrator registriert dafür eine {name}-OAuth-App und setzt {env}_CLIENT_ID und {env}_CLIENT_SECRET; danach ist dieser Connector verfügbar.",
      },
      outcome: {
        reauthorized:
          "{name} ist wieder verbunden. Die Synchronisierung läuft sofort weiter; die bisher gesammelten Daten bleiben erhalten.",
        denied:
          "Du hast bei {name} abgebrochen, daher wurde nichts geändert. Starte neu, wann immer du so weit bist.",
        invalid_state:
          "Diese Anmeldung bei {name} ist abgelaufen oder wurde schon verwendet. Anmeldungen gelten 10 Minuten; starte neu.",
        forbidden:
          "Diese Anmeldung bei {name} hat ein anderer netrics-Benutzer gestartet, oder deine Rolle erlaubt sie nicht mehr. Es wurde nichts verbunden.",
        scope_missing:
          "netrics braucht jede Berechtigung, um die es gebeten hat. Starte neu und lass auf der Zustimmungsseite von {name} alle Häkchen gesetzt.",
        account_mismatch:
          "Du hast dich mit einem anderen {name}-Konto angemeldet als dem, das diese Verbindung verwendet, daher wurde nichts geändert. Verbinde dich mit demselben Konto neu oder wähl „Anderes {name}-Konto verwenden“.",
        failed:
          "{name} konnte die Verbindung nicht abschließen, und es wurde nichts gespeichert. Versuch es gleich noch einmal.",
      },
      reauthorize: {
        scopeTitle:
          "Die Synchronisierung ist pausiert: netrics braucht eine weitere Berechtigung bei {name}.",
        scopeDetail:
          "Dieser Connector liest jetzt Daten, die die frühere Autorisierung nicht abgedeckt hat. Verbinde {name} neu und erlaube den angefragten Zugriff.",
        title:
          "Die Synchronisierung ist pausiert: Die Autorisierung bei {name} funktioniert nicht mehr.",
        detail:
          "Der Zugriff wurde im {name}-Konto entfernt, das Passwort wurde geändert, oder die Autorisierung ist abgelaufen (solange die {name}-App einer Instanz im Testmodus ist, beendet {name} Autorisierungen nach 7 Tagen). Verbinde {name} neu, um weiterzumachen; die bisher gesammelten Daten bleiben erhalten.",
      },
      askToReconnect:
        "Bitte einen Inhaber, Admin oder Bearbeiter des Workspaces, sie neu zu verbinden.",
    },
    searchConsole: {
      chooseProperty: "Wähl eine Property der Search Console.",
      rowLimitInvalid:
        "Zeilen pro Tag müssen eine ganze Zahl von 1 bis {max} sein.",
      savedRefetch:
        "Einstellungen gespeichert. Die letzten 16 Monate werden mit den neuen Einstellungen noch einmal gelesen.",
      saved: "Einstellungen gespeichert.",
      property: "Property",
      loading: "Properties dieses Kontos werden geladen…",
      reconnect:
        "Google akzeptiert die Autorisierung dieser Verbindung nicht mehr. Verbinde Google oben neu und wähl dann die Property.",
      noProperties:
        "Dieses Google-Konto hat keine bestätigte Property in der Search Console. Bitte einen Inhaber der Property, das Konto in der Search Console hinzuzufügen (Einstellungen → Nutzer und Berechtigungen), oder verbinde dich mit einem anderen Google-Konto neu.",
      noLongerListed: "Für dieses Google-Konto nicht mehr aufgeführt",
      propertyHelp:
        "Domain-Properties umfassen alle Protokolle und Subdomains; URL-Präfix-Properties nur die Adressen unter diesem Präfix.",
      breakdown: "Aufschlüsselung (optional)",
      breakdownHelp:
        "Tagessummen werden immer erfasst. Bis zu {max} davon ergänzen Klicks und Impressionen pro Seite, Suchanfrage, Land oder Gerät.",
      rowsPerDay: "Zeilen pro Tag",
      rowsHelp:
        "Die obersten Zeilen nach Klicks, höchstens {max}. Die Search Console lässt seltene Suchanfragen zum Schutz der Privatsphäre weg, daher ergibt eine Aufschlüsselung in Summe weniger als die Gesamtwerte.",
      finishNote:
        "Daten der Search Console erscheinen mit 2–3 Tagen Verzögerung; die neuesten Tage werden ergänzt, sobald Google sie abschließt. Die erste Synchronisierung liest die letzten 16 Monate, so weit die Search Console Daten aufbewahrt.",
      editNote:
        "Wenn du Property, Aufschlüsselung oder Zeilen pro Tag änderst, werden die letzten 16 Monate mit den neuen Einstellungen noch einmal gelesen. Mit den früheren Einstellungen gesammelte Daten bleiben: Eine entfernte Aufschlüsselung behält ihre bisherigen Werte, wird aber nicht mehr aktualisiert.",
      saveAndSync: "Speichern und Synchronisierung starten",
      saveChanges: "Änderungen speichern",
      dimensions: {
        page: "Seite",
        query: "Suchanfrage",
        country: "Land",
        device: "Gerät",
      },
      domainProperty: "Domain-Property",
      urlPrefixProperty: "URL-Präfix-Property",
      permissions: {
        siteOwner: "Inhaber",
        siteFullUser: "Uneingeschränkter Nutzer",
        siteRestrictedUser: "Eingeschränkter Nutzer",
      },
      description:
        "Welche Property netrics liest und wie genau es die Daten erfasst.",
      formLabel: "Einstellungen der Search Console",
      loadFailed: "Die Properties konnten nicht geladen werden",
      loadFailedDescription:
        "Versuch es noch einmal. Klappt es weiter nicht, verbinde Google unter Anmeldung neu.",
      reconnectTitle: "Verbinde Google zuerst neu",
      noPropertiesTitle: "Keine bestätigte Property",
      searchProperties: "Properties suchen",
      clearSearch: "Suche leeren",
      propertyCount: "{shown} von {count}",
      noMatch: "Keine Property passt.",
      moreProperties:
        "Die ersten {shown} von {count} werden gezeigt. Such nach den anderen.",
      saveFailed: "Nicht gespeichert",
      loadFirst:
        "Die Properties müssen geladen sein, bevor die Einstellungen gespeichert werden können.",
    },
    finishSetup: {
      title: "Wähl aus, was gelesen wird",
      connectedAs:
        "Verbunden als {email}. Es wird nichts synchronisiert, bis du speicherst.",
      nothingSynced: "Es wird nichts synchronisiert, bis du speicherst.",
      roleCannot:
        "Deine Rolle kann Verbindungen nicht ändern. Bitte einen Inhaber, Admin oder Bearbeiter des Workspaces, die Einrichtung abzuschließen.",
    },
    token: {
      accessToken: "Zugriffstoken",
      howTo: "So erstellst du den Token",
      openPage: "Token-Seite öffnen",
      newLabel: "Neuer {label}",
      keepCurrent: "Leer lassen, um den aktuellen Token zu behalten.",
    },
    wizard: {
      chooseFile: "Wähl die .p8-Datei aus oder füge den Schlüssel ein.",
      generateOrPaste:
        "Erzeug ein Schlüsselpaar oder füg deinen privaten Schlüssel ein.",
      fieldRequired: "{field} ist erforderlich.",
      appStoreIntro:
        "App Store Connect hat für seine Daten kein „Mit Apple anmelden“, daher liest netrics sie mit einem Team-API-Schlüssel, den du einmal erstellst. Das dauert etwa zwei Minuten; netrics speichert den Schlüssel verschlüsselt und prüft ihn vor dem Speichern bei Apple.",
      moreAboutConnector: "Mehr über den Connector",
    },
    config: {
      none: "Dieser Connector hat keine Einstellungen.",
      optional: "optional",
      yes: "Ja",
      no: "Nein",
      listItem: "Eintrag {number}",
      addItem: "Eintrag hinzufügen",
      removeItem: "Eintrag {number} entfernen",
      listLimit: "Höchstens {max} Einträge.",
    },
    configOptions: {
      limit: "Wähle höchstens {max}.",
      noneChosen: "Nichts ist ausgewählt.",
      keepsCurrent:
        "Die bisherige Auswahl bleibt, bis du sie in einer Liste unten änderst.",
      chosen: "{count} von {max} ausgewählt.",
      full: "{max} sind ausgewählt, mehr geht nicht: Entferne eine Auswahl, um eine andere zu treffen.",
      loadResources: "Listen anzeigen",
      noResources:
        "Nichts zur Auswahl: Es ist nichts ausgewählt, worin du wählen kannst.",
      show: "In {resource} auswählen",
      hide: "Liste von {resource} ausblenden",
      loading: "Wird geladen…",
      retry: "Erneut versuchen",
      empty: "In {resource} gibt es nichts zur Auswahl.",
      unlisted: "(ausgewählt, nicht mehr aufgelistet)",
      truncated:
        "Nur die ersten {count} sind aufgelistet. Früher ausgewählte bleiben ausgewählt.",
      showMore: "{count} weitere anzeigen",
      chosenList: "Ausgewählt",
      remove: "{choice} entfernen",
      removeShort: "Entfernen",
      clearAll: "Alle entfernen",
      otherResource: "(nicht in den Listen unten)",
      keepsOne: "Mindestens eine Auswahl muss bleiben.",
    },
    oauthButton: {
      otherAccount: "Anderes {name}-Konto verwenden",
      otherAccountHint:
        "Die Verbindung liest dann mit diesem Konto; du wählst es bei {name} aus.",
      opening: "{name} wird geöffnet…",
      reconnect: "{name} neu verbinden",
      connect: "Mit {name} verbinden",
    },
    actions: {
      syncQueued:
        "Synchronisierung eingeplant – sie läuft beim nächsten Durchgang des Workers.",
      syncNow: "Jetzt synchronisieren",
      tryAgain: "Erneut versuchen",
      paletteSyncNow: "{name} jetzt synchronisieren",
      disconnect: "Trennen",
      confirmDisconnect: "„{name}“ trennen?",
      confirmDelete: "„{name}“ löschen?",
      removesData:
        "Das Löschen dieser Verbindung entfernt ihren Zustand, ihre Messwerte und ihren Synchronisierungsverlauf. Dashboard-Kacheln, die sie verwenden, zeigen dann an, dass die Verbindung weg ist.",
      removesDataDisconnect:
        "Das Trennen dieser Verbindung entfernt ihren Zustand, ihre Messwerte und ihren Synchronisierungsverlauf. Dashboard-Kacheln, die sie verwenden, zeigen dann an, dass die Verbindung weg ist.",
      removesAccess:
        "netrics entfernt außerdem seinen Zugriff auf dein {name}-Konto, außer andere netrics-Verbindungen verwenden dieses Konto noch; dann bleibt der Zugriff, bis die letzte getrennt wird.",
      deletesKeyCopy:
        "netrics löscht seine Kopie des Schlüssels für {name}. Der Schlüssel selbst bleibt bei {name} gültig, bis du ihn dort widerrufst.",
      deletesKeyCopyId:
        "netrics löscht seine Kopie des Schlüssels {keyId} für {name}. Der Schlüssel selbst bleibt bei {name} gültig, bis du ihn dort widerrufst.",
    },
    history: {
      reload: "Verlauf neu laden",
      confirmTitle: "Verlauf von „{name}“ neu laden?",
      confirmBody:
        "netrics liest den ganzen Verlaufszeitraum des Connectors noch einmal ({days, plural, one {# Tag} other {# Tage}}) und überschreibt die gespeicherten Tage mit dem, was der Anbieter jetzt liefert. Nichts wird gelöscht. Das kann eine Weile dauern; bis es fertig ist, können Summen über längere Zeiträume unvollständig sein.",
      confirm: "Verlauf neu laden",
      queued:
        "Neuladen des Verlaufs eingeplant. Es läuft nach der aktuellen Synchronisierung.",
      loading:
        "Der Verlauf wird noch geladen. Bis er fertig ist, können Summen über längere Zeiträume unvollständig sein.",
      incomplete:
        "Der Verlauf von {datasets} ist unvollständig: Die Daten kamen mit einem Connector-Update dazu und werden erst seitdem gesammelt. Lade den Verlauf neu, um ihn zu füllen.",
      incompleteReadOnly:
        "Der Verlauf von {datasets} ist unvollständig: Die Daten kamen mit einem Connector-Update dazu und werden erst seitdem gesammelt.",
      failed:
        "Der Verlauf ist unvollständig: Das letzte Laden wurde nicht abgeschlossen, frühere Tage können fehlen. Lade den Verlauf neu, um ihn noch einmal zu lesen.",
      failedReadOnly:
        "Der Verlauf ist unvollständig: Das letzte Laden wurde nicht abgeschlossen, frühere Tage können fehlen.",
      availableAgainOn:
        "Der Verlauf kann am {date} um {time} wieder neu geladen werden.",
      availableAgain: "Der Verlauf kann {when} wieder neu geladen werden.",
    },
    syncInterval: {
      title: "Synchronisationsintervall",
      intro:
        "Wie oft netrics diese Verbindung auf neue Daten prüft. Ein kürzeres Intervall bringt neue Zahlen früher und verbraucht mehr vom Anfragelimit des Anbieters.",
      label: "Synchronisieren alle",
      defaultOption: "Standard ({interval})",
      customOption: "Eigenes",
      minutes: "Minuten",
      bounds: "Zwischen {min} und {max}.",
      save: "Synchronisationsintervall speichern",
      saved: "Gespeichert. Nächste Synchronisation: {next}.",
      tooShort: "Diese Verbindung synchronisiert höchstens alle {min}.",
      tooLong: "Das längste Intervall ist {max}.",
      wholeMinutes: "Gib ganze Minuten ein.",
      belowMinimum:
        "Das für diese Verbindung gewählte Intervall ({chosen}) ist kürzer, als ihr Connector jetzt erlaubt. Sie synchronisiert stattdessen alle {min}.",
    },
    datasets: {
      intro:
        "Wähle, welche Datentabellen dieser Verbindung netrics abruft. Eine ausgeschaltete Tabelle wird nicht mehr abgerufen; bereits gespeicherte Daten bleiben lesbar, und Widgets darauf zeigen, dass sie nicht synchronisiert wird. Wieder eingeschaltet, wird der fehlende Verlauf nach der nächsten Synchronisierung nachgeladen.",
      introStreams:
        "Wähle, welche Streams der eigenen API diese Verbindung abruft. Ein ausgeschalteter Stream wird nicht mehr abgefragt; bereits gespeicherte Daten bleiben lesbar, und Widgets darauf zeigen, dass er nicht synchronisiert wird. Ein Stream bleibt immer eingeschaltet.",
      required: "Wird immer synchronisiert",
      synced: "Wird synchronisiert",
      lastStream: "Wird synchronisiert (ein Stream bleibt eingeschaltet)",
      off: "Nicht synchronisiert (ausgeschaltet)",
      offWithData:
        "Nicht synchronisiert (ausgeschaltet). Gespeicherte Daten bleiben lesbar.",
      readOnly:
        "Nur Mitglieder, die Verbindungen bearbeiten dürfen, können das ändern.",
      turnedOff: "{name} wird nicht mehr synchronisiert.",
      turnedOn:
        "{name} wird wieder synchronisiert. Der fehlende Verlauf wird nach der nächsten Synchronisierung nachgeladen.",
      confirmTitle: "{name} ausschalten?",
      confirmText:
        "netrics ruft sie nicht mehr ab. Bereits gespeicherte Daten bleiben lesbar, und die Aufbereitungen, Modelle und Widgets unten, die sie lesen, zeigen, dass sie nicht synchronisiert wird.",
      impactLoading: "Prüfe, was sie liest …",
      impactFailed:
        "Konnte nicht prüfen, was sie liest. Du kannst sie trotzdem ausschalten.",
      /** Gespeicherte Daten einer ausgeschalteten Tabelle entfernen (#1023). */
      removeTitle: "Gespeicherte Daten von {name} entfernen?",
      removeText:
        "netrics löscht die Daten, die diese Tabelle für diese Verbindung gespeichert hat, jetzt statt erst mit der Aufbewahrungsfrist. Das lässt sich nicht rückgängig machen. Die Aufbereitungen, Modelle und Widgets unten lesen die Tabelle weiter, zeigen aber keine Daten mehr daraus. Wieder eingeschaltet, lädt sie ihren Verlauf wie eine neue Tabelle.",
      removeImpactFailed:
        "Konnte nicht prüfen, was sie liest. Du kannst ihre Daten trotzdem entfernen.",
      removeConfirm: "Daten entfernen",
      removed: "Die gespeicherten Daten von {name} wurden entfernt.",
      confirm: "Ausschalten",
      cancel: "Abbrechen",
    },
    retention: {
      title: "Datenaufbewahrung",
      setupTitle: "Datenaufbewahrung",
      intro:
        "Wie lange netrics die Daten dieser Verbindung aufbewahrt, je Datentabelle. Gezählt wird ab dem Abruf der Daten.",
      setupIntro:
        "Wähle, wie lange netrics die Daten dieser Verbindung aufbewahrt. Du kannst das später in den Einstellungen der Verbindung ändern.",
      keepData: "Daten behalten",
      forever: "Bis zur Löschung",
      days: "Für eine Anzahl von Tagen",
      daysLabel: "Tage",
      personal: "Enthält personenbezogene Daten",
      personalPreset:
        "Voreingestellt auf {days, plural, one {# Tag} other {# Tage}}, weil die Tabelle personenbezogene Daten enthält. Du kannst einen längeren Zeitraum wählen oder bis zur Löschung behalten.",
      connectorDefault:
        "Vorgabe des Connectors: {days, plural, one {# Tag} other {# Tage}}.",
      connectorDefaultForever: "Vorgabe des Connectors: bis zur Löschung.",
      cappedByWorkspace:
        "Dein Workspace bewahrt Daten höchstens {days, plural, one {# Tag} other {# Tage}} auf; diese Grenze gilt.",
      workspaceMax:
        "Die Aufbewahrungsrichtlinie deines Workspaces gilt ebenfalls: höchstens {days, plural, one {# Tag} other {# Tage}}.",
      shortenWarning:
        "Kürzere Zeiträume gelten sofort: Daten, die älter sind, werden entfernt und lassen sich nicht wiederherstellen. Längere Zeiträume behalten nur Daten, die noch nicht abgelaufen sind.",
      chosenBy: "Gewählt von {name} am {date}.",
      chosenOn: "Gewählt am {date}.",
      migrated:
        "Am {date} aus der bisherigen Aufbewahrung dieser Verbindung übernommen. Nichts wurde verkürzt.",
      preset:
        "Voreinstellung: personenbezogene Daten 90 Tage, andere Daten nach Vorgabe des Connectors. Noch nicht geprüft.",
      save: "Aufbewahrung speichern",
      saved: "Aufbewahrung gespeichert.",
      readOnly:
        "Nur Mitglieder, die Verbindungen bearbeiten dürfen, können die Aufbewahrung ändern.",
    },
    edit: {
      updated: "Verbindung aktualisiert.",
      name: "Name",
      connectorMissing:
        "Der Connector {connector} ist nicht im installierten Paket enthalten; die Einstellungen können nicht bearbeitet werden.",
      saveChanges: "Änderungen speichern",
      checkFailed: "Die Prüfung der Verbindung ist fehlgeschlagen.",
      formLabel: "Allgemeine Einstellungen",
      saveFailed: "Nicht gespeichert",
      nothingChanged: "Ändere zuerst etwas: Es gibt noch nichts zu speichern.",
    },
    appleAds: {
      title: "2. Apple Ads verbinden",
      intro:
        "netrics liest Apple Ads als API-Benutzer deines eigenen Apple-Ads-Kontos, mit einem Schlüsselpaar, das netrics für dich erzeugt. Das dauert ein paar Minuten, und gespeichert wird erst, wenn Apple den Schlüssel angenommen hat.",
      step1Title: "Einen API-Benutzer verwenden",
      step1Body:
        "Ein Account Admin lädt unter Account Settings → User Management einen Benutzer mit der Rolle API Account Read Only ein, oder mit der eingeschränkten Rolle API Read Only, um nur einige Kampagnengruppen freizugeben. Dieser Benutzer nimmt die Einladung an und meldet sich bei Apple Ads an. Ein vorhandener API-Benutzer geht auch, ein Admin-Login nicht: Apple Ads bietet den öffentlichen Schlüssel nur Benutzern mit einer API-Rolle an.",
      openUserManagement:
        "Apple Ads öffnen (Account Settings → User Management)",
      inviteHelp: "So lädst du Benutzer ein",
      step2Title: "Öffentlichen Schlüssel in Apple Ads einfügen",
      step2Body:
        "Öffne als API-Benutzer Account Settings → API und wähl API-Client generieren. Füg diesen öffentlichen Schlüssel ein und speichere.",
      openApi: "Apple Ads öffnen (Account Settings → API)",
      oneKeyNote:
        "Hat dieser API-Benutzer schon einen öffentlichen Schlüssel, den eine andere netrics-Verbindung nutzt, stoppt ein Ersetzen in Apple Ads diese Verbindung. Wähl unten alle Werbekonten, die du brauchst, in einem Durchgang.",
      step3Title: "Die IDs aus Apple Ads eingeben",
      step3Body:
        "Sobald der öffentliche Schlüssel eingefügt ist, zeigt Apple Ads clientId, teamId und keyId; die teamId kann gleich der clientId sein. Kopier sie hierher; fügst du den ganzen Block ein, werden alle drei ausgefüllt.",
      blockFilled:
        "Client-ID, Team-ID und Schlüssel-ID aus dem eingefügten Text übernommen.",
      step4Title: "Werbekonten wählen",
      checkKey: "Schlüssel prüfen und Werbekonten finden",
      generateFirst:
        "Erzeug zuerst das Schlüsselpaar oder füg deinen privaten Schlüssel ein.",
      fieldRequired: "{field} ist erforderlich.",
      checkFailed: "Apple Ads hat den Schlüssel nicht angenommen.",
      found:
        "{count, plural, one {Der Schlüssel liest # Werbekonto.} other {Der Schlüssel liest # Werbekonten.}} Jedes, das du wählst, wird eine eigene Verbindung mit eigener Währung und Zeitzone.",
      addAnother:
        "Um ein weiteres Werbekonto mit demselben Schlüssel hinzuzufügen, hak es auch an.",
      accountId: "ID {id}",
      notSelectableMaps: "Apple-Maps-Anzeigen werden noch nicht unterstützt.",
      notSelectableRole:
        "Der API-Benutzer hat in diesem Werbekonto keine API-Rolle.",
      notSelectableOther: "Dieses Werbekonto hat keine App-Store-Kampagnen.",
      noneSelectable:
        "Keines dieser Werbekonten lässt sich verbinden. Bitte einen Account Admin, dem API-Benutzer die Rolle API Account Read Only in einem App-Store-Werbekonto zu geben.",
      selectAccount: "Wähl mindestens ein Werbekonto.",
      create:
        "{count, plural, one {Verbindung erstellen} other {# Verbindungen erstellen}}",
      connectionName: "Apple Ads · {account}",
      moreAboutConnector: "Mehr zum Connector",
      accountTitle: "Apple-Ads-Werbekonto",
      adAccount: "Werbekonto",
      currency: "Währung",
      timeZone: "Zeitzone",
      unknown: "Noch nicht bekannt",
      daysLabel: "Tage in {timeZone}, wie in Apple Ads.",
      compareHint:
        "Zum Vergleich mit Apple Ads nimm Insights: Dort steht unten die Zeitzone des Berichts. Die Kampagnenliste (Manage campaigns) kann Tage anders abgrenzen.",
      currencyNote:
        "Ausgaben bleiben in {currency}; beim Speichern wird nichts umgerechnet.",
      timing:
        "Apple Ads meldet Tage in der Zeitzone des Werbekontos. netrics liest zuerst die letzten 12 Monate, dann alle 6 Stunden, und liest dabei die letzten 3 Tage erneut, weil Installationen spät zugeordnet werden.",
      sharedWith:
        "Derselbe Schlüssel liest auch {names}. Ersetzt du ihn hier, wird er dort ebenfalls ersetzt, nachdem der neue Schlüssel für jede davon geprüft wurde.",
      setUpNewKey: "Neuen Schlüssel einrichten",
      setUpNewKeyDetail:
        "Erzeug ein neues Schlüsselpaar, füg den öffentlichen Schlüssel in Apple Ads ein und gib die IDs ein, die Apple Ads zeigt; sie bleiben meist gleich. Die bisher gesammelten Daten bleiben erhalten.",
      replacedShared:
        "Der neue Schlüssel hat den alten auch in {names} ersetzt.",
      removeOldKey:
        "Speicherst du den neuen öffentlichen Schlüssel in Apple Ads, ersetzt er dort den alten, meist unter derselben Schlüssel-ID; entfernen musst du dann nichts. Steht der alte öffentliche Schlüssel noch als eigener Schlüssel unter Account Settings → API, entfern ihn dort: Das kann netrics nicht für dich tun.",
      deleteHint:
        "netrics löscht seine Kopie des privaten Schlüssels. Entfern danach den öffentlichen Schlüssel unter Account Settings → API in Apple Ads.",
      deleteHintShared:
        "netrics löscht die Kopie des privaten Schlüssels dieser Verbindung. Derselbe Schlüssel dient noch {names}: Lass den öffentlichen Schlüssel in Apple Ads, bis du die letzte Verbindung löschst, die ihn nutzt.",
      addAccountTitle: "Weitere Werbekonten mit diesem Schlüssel",
      addAccountIntro:
        "Der API-Benutzer dieser Verbindung darf vielleicht weitere Werbekonten lesen. Jedes, das du hinzufügst, wird eine eigene Verbindung mit diesem Schlüssel, der auf dem Server bleibt. In Apple Ads ändert sich nichts.",
      addAccountButton: "Weiteres Werbekonto hinzufügen",
      addAccountFound:
        "{count, plural, one {Dieser Schlüssel liest # Werbekonto.} other {Dieser Schlüssel liest # Werbekonten.}}",
      addAccountConnected: "Schon verbunden als {name}",
      addAccountNone:
        "Jedes Werbekonto, das dieser Schlüssel verbinden kann, ist schon verbunden. Für ein weiteres gibt ein Account Admin diesem API-Benutzer dort eine Rolle.",
      addAccountCreate:
        "{count, plural, one {# Verbindung hinzufügen} other {# Verbindungen hinzufügen}}",
      addAccountAdded:
        "{count, plural, one {# Verbindung mit diesem Schlüssel hinzugefügt:} other {# Verbindungen mit diesem Schlüssel hinzugefügt:}}",
      accountsLabel: "Werbekonten",
      stateHeader: "Stand",
      stateOpen: "Verbindbar",
      stateConnected: "Verbunden",
      stateUnsupported: "Nicht unterstützt",
      searchAccounts: "Werbekonten suchen",
      clearSearch: "Suche leeren",
      accountCount: "{shown} von {count}",
      moreAccounts:
        "Die ersten {shown} von {count} werden gezeigt. Such nach den anderen.",
      noMatch: "Kein Werbekonto passt.",
      noAccounts: "Keine Werbekonten",
      noAccountsDescription:
        "Dieser Schlüssel liest kein Werbekonto. Ein Account Admin gibt dem API-Benutzer eine Rolle in einem; dann schau noch einmal nach.",
      openConnection: "{name} öffnen",
      listFailed: "Die Werbekonten konnten nicht aufgelistet werden",
      listFailedDescription:
        "Versuch es noch einmal. Klappt es weiter nicht, richte in der Schlüsselkarte oben einen neuen Schlüssel ein.",
      addFailed: "Nicht hinzugefügt",
      createFailed: "Nicht erstellt",
      checkFailedDescription:
        "Vergleich Client-ID, Team-ID und Schlüssel-ID mit Apple Ads (Account Settings → API) und prüf, ob der öffentliche Schlüssel dort gespeichert ist; dann prüf erneut.",
      checkErrorTitle: "Der Schlüssel konnte nicht geprüft werden",
      checkErrorDescription:
        "Versuch es gleich noch einmal. Gespeichert wurde nichts; das Schlüsselpaar bleibt in diesem Formular.",
    },
    keyPanel: {
      provider: "Anbieter",
      title: "Schlüssel für {name}",
      privateKey: "Privater Schlüssel",
      stored: "Verschlüsselt gespeichert (wird nie angezeigt)",
      chooseFile: "Wähl die .p8-Datei aus oder füge den Schlüssel ein.",
      generateOrPaste:
        "Erzeug ein Schlüsselpaar oder füg deinen privaten Schlüssel ein.",
      fieldRequired: "{field} ist erforderlich.",
      replaced:
        "Schlüssel ersetzt. Die Synchronisierung läuft mit dem neuen Schlüssel weiter; die bisher gesammelten Daten bleiben erhalten.",
      replacedKey:
        "Schlüssel ersetzt – netrics verwendet jetzt den Schlüssel {keyId}. Die Synchronisierung läuft mit dem neuen Schlüssel weiter; die bisher gesammelten Daten bleiben erhalten.",
      revokeOld:
        "Widerruf jetzt den alten Schlüssel in {name}: Das kann netrics nicht für dich tun.",
      revokeOldKey:
        "Widerruf jetzt den alten Schlüssel {keyId} in {name}: Das kann netrics nicht für dich tun.",
      openKeys: "API-Schlüssel in {name} öffnen",
      askToReplace:
        "Bitte einen Inhaber, Admin oder Bearbeiter des Workspaces, den Schlüssel zu ersetzen.",
      uploadNew: "Neuen Schlüssel für {name} hochladen",
      replace: "Schlüssel ersetzen",
      checksFirst:
        "netrics prüft den neuen Schlüssel zuerst bei {name}. Schlägt die Prüfung fehl, bleibt der gespeicherte Schlüssel, wie er ist.",
      checkAndReplace: "Schlüssel prüfen und ersetzen",
      notChanged: "Der gespeicherte Schlüssel wurde nicht geändert.",
      description:
        "Der Schlüssel, mit dem netrics seine Anfragen an {name} signiert. Angezeigt werden nur die Felder unten, der private Schlüssel nie.",
      noKey: "Noch kein Schlüssel",
      discardTitle: "Diesen Schlüssel verwerfen?",
      discardText:
        "Was du hier eingegeben hast, wird nicht gespeichert, und netrics behält keine Kopie davon.",
      discard: "Verwerfen",
      keepEditing: "Weiter bearbeiten",
    },
    signedKey: {
      openKeys: "API-Schlüssel in App Store Connect öffnen",
      theProvider: "des Anbieters",
      howToCreate: "So erstellst du den Schlüssel für {name}",
      fileTooLarge:
        "{file} ist größer als {kib} KiB und daher kein API-Schlüssel. Wähl die Datei AuthKey_<Key ID>.p8.",
      fileUnreadable:
        "{file} konnte nicht gelesen werden. Wähl die Datei noch einmal.",
      chooseFile: ".p8-Datei auswählen…",
      chooseAnotherFile: "Andere Datei auswählen…",
      fileRead: "{file} gelesen ({bytes} Bytes, nicht angezeigt)",
      pasteInstead: "Schlüssel stattdessen einfügen",
      pasteHelp:
        "Füge den gesamten Inhalt der .p8-Datei ein, einschließlich der Zeilen BEGIN und END.",
      fileInstead: "Stattdessen die Datei auswählen",
      keyPair: {
        publicKey: "Öffentlicher Schlüssel",
        intro:
          "netrics erzeugt das Schlüsselpaar für dich. Du fügst den öffentlichen Schlüssel bei {name} ein; der private Schlüssel bleibt verschlüsselt in netrics und wird nie angezeigt.",
        generate: "Schlüsselpaar erzeugen",
        generating: "Wird erzeugt…",
        copy: "Öffentlichen Schlüssel kopieren",
        copied: "Kopiert.",
        copyFailed:
          "Kopieren hat nicht geklappt. Markier den Schlüssel und kopier ihn selbst.",
        pasteAt:
          "Füg diesen öffentlichen Schlüssel bei {name} ein und gib dann die IDs ein, die dort angezeigt werden.",
        privateKeyStays:
          "netrics behält den privaten Schlüssel. Schließ die Einrichtung vor {expires} ab; danach erzeugst du ein neues Paar.",
        haveKey: "Ich habe schon einen privaten Schlüssel",
        generateInstead:
          "Stattdessen das Schlüsselpaar von netrics erzeugen lassen",
      },
      appStoreConnect: {
        labels: {
          issuerId: "Issuer ID",
          keyId: "Key ID",
          privateKey: "Privater Schlüssel",
        },
        descriptions: {
          issuerId:
            "Steht über der Liste der Team Keys unter Users and Access → Integrations → App Store Connect API.",
          keyId: "Die 10-stellige Key ID in der Zeile deines Teamschlüssels.",
          privateKey:
            "Die Datei AuthKey_<Key ID>.p8, die du beim Erstellen des Schlüssels heruntergeladen hast. Apple lässt sie dich nur einmal herunterladen.",
        },
        steps: {
          "1": "Melde dich als Account Holder oder Admin bei App Store Connect an und öffne Users and Access → Integrations → App Store Connect API. Beim ersten Mal muss der Account Holder dort den API-Zugriff anfordern.",
          "2": "Erstelle unter „Team Keys“ einen Schlüssel namens „netrics“ mit der Rolle Sales. Finance funktioniert auch; Admin ebenfalls, gewährt aber weit mehr, als netrics braucht. Individuelle Schlüssel können keine Verkaufsberichte lesen.",
          "3": "Lade die .p8-Datei sofort herunter (Apple bietet sie nur einmal an). Kopiere die Key ID aus der Zeile des Schlüssels und die Issuer ID über der Liste.",
          "4": "Deine Vendor Number findest du unter „Payments and Financial Reports“, unter dem Namen deiner juristischen Person.",
          "5": "Gib die Werte unten ein. netrics prüft den Schlüssel bei Apple, bevor etwas gespeichert wird.",
        },
        links: {
          keys: "API-Schlüssel in App Store Connect öffnen",
          payments: "Payments and Financial Reports öffnen",
        },
      },
      appleAds: {
        labels: {
          clientId: "Client-ID",
          teamId: "Team-ID",
          keyId: "Schlüssel-ID",
          privateKey: "Privater Schlüssel",
        },
        descriptions: {
          clientId:
            "Die clientId, die Apple Ads unter Account Settings → API zeigt, nachdem du den öffentlichen Schlüssel gespeichert hast.",
          teamId:
            "Die teamId, die Apple Ads unter Account Settings → API zeigt, nachdem du den öffentlichen Schlüssel gespeichert hast.",
          keyId:
            "Die keyId, die Apple Ads unter Account Settings → API zeigt, nachdem du den öffentlichen Schlüssel gespeichert hast.",
          privateKey:
            "Der private EC-P-256-Schlüssel, dessen öffentlichen Schlüssel du unter Account Settings → API gespeichert hast (PEM).",
        },
        steps: {
          "1": "Ein Account Admin lädt unter Account Settings → User Management in Apple Ads einen API-Benutzer mit der Rolle API Account Read Only ein (oder mit der eingeschränkten Rolle API Read Only für einige Kampagnengruppen). Ein Admin-Login kann nicht der API-Benutzer sein: Apple Ads bietet den öffentlichen Schlüssel nur Benutzern mit einer API-Rolle an. Der API-Benutzer nimmt die Einladung an und meldet sich bei Apple Ads an.",
          "2": "Öffne als API-Benutzer Account Settings → API, wähl API-Client generieren, füg den öffentlichen Schlüssel ein und speichere.",
          "3": "Kopier clientId, teamId und keyId, die Apple Ads für den Schlüssel zeigt. Die teamId kann gleich der clientId sein.",
          "4": "Gib die Werte unten ein. netrics prüft den Schlüssel bei Apple, bevor etwas gespeichert wird.",
        },
        links: {
          invite: "So lädst du einen API-Benutzer ein",
          open: "Apple Ads öffnen",
        },
      },
      hints: {
        issuerId:
          "Die Issuer ID ist eine UUID mit Bindestrichen, etwa 57246542-96fe-1a63-e053-0824d011072a. Sie steht über der Liste der Team Keys.",
        keyId:
          "Die Key ID hat 10 Buchstaben und Ziffern, etwa 2X9R4HXF34. Sie steht in der Zeile des Schlüssels und im Dateinamen AuthKey_<Key ID>.p8.",
        tooLarge:
          "Das ist größer als {kib} KiB und daher kein API-Schlüssel. Wähl die Datei AuthKey_<Key ID>.p8.",
        certificate:
          "Das ist ein Zertifikat, kein privater Schlüssel. Wähl die Datei AuthKey_<Key ID>.p8, die du mit dem API-Schlüssel heruntergeladen hast.",
        rsaKey:
          "Das ist ein privater RSA-Schlüssel. Der API-Schlüssel ist ein EC-Schlüssel in der Datei AuthKey_<Key ID>.p8.",
        publicKey:
          "Das ist ein öffentlicher Schlüssel. Wähl die Datei AuthKey_<Key ID>.p8, die den privaten Schlüssel enthält.",
        notPem:
          "Das sieht nicht nach einem privaten .p8-Schlüssel aus: Er sollte mit -----BEGIN PRIVATE KEY----- beginnen.",
        appleAdsClientId:
          "Die Client-ID beginnt mit SEARCHADS. und einer ID, etwa SEARCHADS.27478e71-3bb0-4588-998c-182e2b405577. Apple Ads zeigt sie als clientId, sobald der öffentliche Schlüssel eingefügt ist.",
        appleAdsTeamId:
          "Die Team-ID beginnt mit SEARCHADS. und einer ID, etwa SEARCHADS.27478e71-3bb0-4588-998c-182e2b405577. Apple Ads zeigt sie als teamId, sobald der öffentliche Schlüssel eingefügt ist.",
        appleAdsKeyId:
          "Die Schlüssel-ID ist eine ID mit Bindestrichen, etwa a273d0d3-4d9e-458c-a173-0db8619ca7d7. Apple Ads zeigt sie als keyId, sobald der öffentliche Schlüssel eingefügt ist.",
        appleAdsKeyIdSearchAds:
          "Das sieht nach einer Client-ID oder Team-ID aus. Die Schlüssel-ID hat kein SEARCHADS. davor, etwa a273d0d3-4d9e-458c-a173-0db8619ca7d7.",
      },
    },
    appStoreAnalytics: {
      title: "App-Store-Analysen",
      lead: {
        default:
          "Analysen kommen aus Apples Berichten, einmal pro App mit einem temporären Admin-Schlüssel angefordert.",
        keyRefused:
          "Analysen werden mit dem Sales-Schlüssel gelesen: Lade zuerst einen neuen App-Store-Connect-Schlüssel hoch.",
        noApps:
          "Analysen: noch nichts anzufordern, diese Verbindung liest noch keine Apps.",
        enable:
          "Analysen: einmal mit einem temporären Admin-Schlüssel anfordern.",
        paused:
          "Analysen pausiert: erneut mit einem temporären Admin-Schlüssel anfordern.",
        requested:
          "Analysen angefordert: Die ersten Berichte kommen in 1–2 Tagen.",
        unknown: "Analysen: Der Status ist gerade unbekannt.",
        available:
          "Analysen: werden mit dem gespeicherten Sales-Schlüssel gelesen.",
      },
      adminOnly:
        "Dieses Formular ist nur für einen temporären Admin-Schlüssel. Der Customer-Support-Schlüssel für Bewertungen und Rezensionen gehört zu „Bewertungen und Rezensionen im App Store“.",
      offer: {
        title:
          "Dieser Schlüssel kann Bewertungen und Rezensionen lesen — als Rezensionsschlüssel verwenden?",
        detail:
          "Mit dem Schlüssel {keyId} lassen sich keine Analysen anfordern, aber er kann Bewertungen und Rezensionen lesen. netrics prüft ihn noch einmal und behält ihn als Rezensionsschlüssel dieser Verbindung. Für die Analysen brauchst du weiterhin einen temporären Admin-Schlüssel.",
        replaces:
          "Diese Verbindung hat schon einen Rezensionsschlüssel ({keyId}). Durch diesen ersetzen?",
        use: "Für Bewertungen und Rezensionen verwenden",
        replace: "Ersetzen",
        dismiss: "Nein, Schlüssel verwerfen",
        stored:
          "Schlüssel {keyId} als Rezensionsschlüssel gespeichert. Die Rezensionen des letzten Jahres werden bei der nächsten Synchronisierung gelesen. Behalte diesen Schlüssel: netrics verwendet ihn ab jetzt.",
      },
      intro:
        "Impressionen, Aufrufe der Produktseite und Downloads nach Quelle stammen aus den Analyseberichten von Apple. Apple erstellt sie erst, nachdem ein Admin sie einmal pro App angefordert hat. Die ersten Berichte kommen 1–2 Tage danach, und jeder Tag ist etwa zwei Tage später vollständig. netrics liest sie dann mit dem gespeicherten Sales-Schlüssel; Verkäufe werden in jedem Fall weiter synchronisiert.",
      askToEnable:
        "Bitte einen Inhaber, Admin oder Bearbeiter des Workspaces, die App-Store-Analysen zu aktivieren.",
      uploadKeyFirst:
        "Lade zuerst einen neuen Schlüssel für App Store Connect hoch: Der Status wird damit gelesen.",
      pausedDetail:
        "Apple hat die Berichtsanforderung für {apps} gestoppt, weil die Berichte lange nicht gelesen wurden. Eine erneute Aktivierung legt eine neue Anforderung an; Verkäufe sind nicht betroffen.",
      requested:
        "App-Store-Analysen angefordert. Die ersten Berichte kommen in 1–2 Tagen.",
      nothingNew: "Nichts Neues anzufordern.",
      outcomes: {
        created: "Jetzt angefordert",
        existing: "Bereits angefordert",
        failed: "Nicht angefordert",
      },
      revokeNow:
        "Widerruf jetzt den temporären Admin-Schlüssel in App Store Connect.",
      revokeNowKey:
        "Widerruf jetzt den temporären Admin-Schlüssel {keyId} in App Store Connect.",
      notStored:
        "netrics hat ihn nicht gespeichert, und nichts braucht ihn mehr.",
      openKeys: "API-Schlüssel in App Store Connect öffnen",
      asking: "App Store Connect wird abgefragt…",
      noApps: "Diese Verbindung liest noch keine Apps.",
      enable: "App-Store-Analysen aktivieren",
      enableIntro:
        "Analyseberichte anzufordern braucht einmalig einen Teamschlüssel mit der Rolle Admin. Verwende einen temporären: netrics nutzt ihn nur für diese Anforderung im Arbeitsspeicher und speichert ihn nie. Widerruf ihn gleich danach.",
      chooseAdminFile:
        "Wähl die .p8-Datei des Admin-Schlüssels aus oder füge sie ein.",
      fieldRequired: "{field} ist erforderlich.",
      request: "Analyseberichte anfordern",
      nothingStored: "Es wurde nichts gespeichert.",
      checkAgain: "Erneut prüfen",
      chip: {
        keyRefused: "Pausiert",
        noApps: "Keine Apps",
        stopped: "Pausiert",
        not_enabled: "Nicht aktiviert",
        requested: "Angefordert",
        unknown: "Unbekannt",
        available: "Verfügbar",
      },
      salesKey: "Sales-Schlüssel",
      goToKey: "Zum Schlüssel",
      appId: "App-ID {id}",
      loadFailed: "Der Status konnte nicht gelesen werden",
      status: {
        not_enabled: "Nicht aktiviert",
        stopped: "App-Store-Analysen pausiert – erneut aktivieren",
        requested:
          "Angefordert – Daten ausstehend (die ersten Berichte dauern 1–2 Tage)",
        available: "Verfügbar",
        availableThrough: "Verfügbar bis {day}",
        unknown: "Status gerade unbekannt",
      },
      guide: {
        summary: "So erstellst du den temporären Admin-Schlüssel",
        step1:
          "Melde dich als Account Holder oder Admin bei App Store Connect an und öffne Users and Access → Integrations → App Store Connect API.",
        step2:
          "Erstelle unter „Team Keys“ einen Schlüssel namens „netrics analytics (temporär)“ mit der Rolle Admin. Lade die .p8-Datei herunter und kopiere die Key ID.",
        step3:
          "Lade ihn unten hoch. netrics verwendet ihn einmal im Arbeitsspeicher, um die Analyseberichte der Apps dieser Verbindung anzufordern. Er wird weder gespeichert noch eingereiht noch protokolliert.",
        step4:
          "Widerruf den Schlüssel gleich danach. Der Sales-Schlüssel, den netrics speichert, liest die Berichte weiter.",
      },
      loadFailedDescription:
        "Versuch es mit „Erneut prüfen“ noch einmal. Klappt es weiter nicht, lade den App-Store-Connect-Schlüssel in der Schlüsselkarte oben neu hoch.",
    },
    appStoreReviews: {
      title: "Bewertungen und Rezensionen im App Store",
      lead: {
        default:
          "Rezensionen: Ein optionaler Customer-Support-Schlüssel liest sie.",
        not_configured:
          "Rezensionen: Füg einen Customer-Support-Schlüssel hinzu.",
        active:
          "Rezensionen: werden mit dem gespeicherten Customer-Support-Schlüssel gelesen.",
        paused:
          "Rezensionen pausiert: Lade einen neuen Customer-Support-Schlüssel hoch.",
        unknown: "Rezensionen: Der Status des Schlüssels ist gerade unbekannt.",
      },
      intro:
        "Optional. Rezensionen pro Tag, ihre Sternebewertungen und ihre Herkunft brauchen einen zweiten Teamschlüssel mit der Rolle Customer Support, weil der Sales-Schlüssel keine Rezensionen lesen kann. Für das Widget „Neueste Bewertung“ behält netrics außerdem Titel, Text und Spitznamen der neuesten 50 Rezensionen jeder App, höchstens 90 Tage lang; wird der Schlüssel entfernt, werden sie gelöscht. Die API liefert die Rezensionen, die Kunden geschrieben haben, so wie Apple sie auflistet; sie hat keine Gesamtbewertung, daher entsprechen diese Zahlen nicht der Bewertung im App Store. Verkäufe hängen nie von diesem Schlüssel ab.",
      askToAdd:
        "Bitte einen Inhaber, Admin oder Bearbeiter des Workspaces, einen Customer-Support-Schlüssel hinzuzufügen.",
      pausedFallback:
        "Rezensionen aus dem App Store pausiert – lade einen neuen Rezensionsschlüssel hoch.",
      salesKeepSyncing: "Verkäufe und Analysen werden weiter synchronisiert.",
      stored:
        "Customer-Support-Schlüssel gespeichert. Die Rezensionen des letzten Jahres werden bei der nächsten Synchronisierung gelesen.",
      storedKey:
        "Customer-Support-Schlüssel {keyId} gespeichert. Die Rezensionen des letzten Jahres werden bei der nächsten Synchronisierung gelesen.",
      revokePrevious:
        "Widerruf jetzt den vorherigen Schlüssel {keyId} in App Store Connect.",
      removed:
        "Rezensionsschlüssel entfernt. Die Rezensionsmetriken werden nicht mehr aktualisiert; die bereits gelesenen Daten bleiben.",
      revokeRemoved:
        "Widerruf den Schlüssel in App Store Connect, wenn nichts anderes ihn verwendet.",
      revokeRemovedKey:
        "Widerruf den Schlüssel {keyId} in App Store Connect, wenn nichts anderes ihn verwendet.",
      reviewsKey: "Rezensionsschlüssel",
      replaceTitle: "Customer-Support-Schlüssel ersetzen",
      addOptional: "Customer-Support-Schlüssel hinzufügen (optional)",
      formIntro:
        "Verwende einen Teamschlüssel desselben App-Store-Connect-Teams mit der Rolle Customer Support. Er kann auch App-Store-Angaben bearbeiten und Rezensionen beantworten, was netrics nie tut; netrics liest damit nur Rezensionen. Admin-Schlüssel werden abgelehnt.",
      chooseFile:
        "Wähl die .p8-Datei des Customer-Support-Schlüssels aus oder füge sie ein.",
      checkAndStore: "Schlüssel prüfen und speichern",
      removeText:
        "netrics löscht seine Kopie des Customer-Support-Schlüssels. Die Rezensionsmetriken werden nicht mehr aktualisiert; Verkäufe sind nicht betroffen.",
      removeTextKey:
        "netrics löscht seine Kopie des Customer-Support-Schlüssels {keyId}. Die Rezensionsmetriken werden nicht mehr aktualisiert; Verkäufe sind nicht betroffen.",
      remove: "Rezensionsschlüssel entfernen",
      uploadNew: "Neuen Rezensionsschlüssel hochladen",
      replace: "Rezensionsschlüssel ersetzen",
      chip: {
        not_configured: "Nicht eingerichtet",
        active: "Aktiv",
        paused: "Pausiert",
        unknown: "Unbekannt",
      },
      removeTitle: "Rezensionsschlüssel entfernen?",
      removeFailed: "Nicht entfernt",
      status: {
        not_configured:
          "Nicht eingerichtet. Bewertungen und Rezensionen sind optional.",
        active: "Bewertungen und Rezensionen werden gelesen{key}.",
        paused:
          "Rezensionen aus dem App Store pausiert – lade einen neuen Rezensionsschlüssel hoch{key}.",
        unknown: "Status gerade unbekannt{key}.",
        keySuffix: " (Schlüssel {keyId})",
      },
      guide: {
        summary: "So erstellst du den Customer-Support-Schlüssel",
        step1:
          "Melde dich als Account Holder oder Admin bei App Store Connect an und öffne Users and Access → Integrations → App Store Connect API.",
        step2:
          "Erstelle unter „Team Keys“ einen Schlüssel namens „netrics reviews“ mit der Rolle Customer Support. Developer oder Marketing funktionieren auch, gewähren aber mehr; Sales und Finance können keine Rezensionen lesen, und Admin-Schlüssel lehnt netrics ab.",
        step3:
          "Lade die .p8-Datei sofort herunter (Apple bietet sie nur einmal an) und kopiere die Key ID aus der Zeile des Schlüssels.",
        step4:
          "Lade ihn unten hoch. netrics prüft bei Apple, dass er Rezensionen lesen und keine Verkaufsberichte lesen kann, bevor etwas gespeichert wird.",
      },
      fields: {
        providerName: "Customer Support",
        keyId:
          "Die 10-stellige Key ID in der Zeile des Customer-Support-Schlüssels.",
        privateKey:
          "Die Datei AuthKey_<Key ID>.p8 des Customer-Support-Schlüssels. Apple lässt sie dich nur einmal herunterladen.",
      },
    },
  },
  site: {
    backToApp: "Zurück zur App",
    signIn: "Anmelden",
  },
};
