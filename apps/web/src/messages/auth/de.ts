import type { Catalog } from "@netrics/domain";

import type { authEn } from "./en";

/** Auth in German; glossary in ../de.ts. */
export const authDe: Catalog<typeof authEn> = {
  home: {
    title: "Benenne deinen Workspace",
    newTitle: "Neuer Workspace",
    description:
      "Ein Workspace hat eigene Dashboards, Quellen, Bildschirme und ein eigenes Team.",
    next: "Danach: Quelle verbinden, Dashboard erstellen, Bildschirm koppeln.",
    backTo: "Zurück zu {workspace}",
    oauthFailed:
      "Die Quelle konnte nicht verbunden werden. Erstelle zuerst einen Workspace und verbinde die Quelle dann von dort.",
  },
  authFields: {
    name: "Name",
    email: "E-Mail",
    password: "Passwort",
    passwordRule: "Mindestens {count} Zeichen.",
  },
  /** The entry frame around every entry page (components/entry/). */
  entryFrame: {
    logoLabel: "netrics",
    brandSentence:
      "Deine Zahlen an der Wand, immer aktuell. Niemand muss den Bildschirm anfassen.",
    signedInAs: "Angemeldet als {email}",
    signOut: "Abmelden",
    signOutFailed: "Abmelden hat nicht geklappt. Versuch es noch einmal.",
    status: "Status",
    showPassword: "Passwort anzeigen",
  },
  login: {
    title: "Anmelden",
    heading: "Willkommen zurück",
    subtitle: "Melde dich an, um zu ändern, was deine Bildschirme zeigen.",
    submit: "Anmelden",
    pending: "Wird angemeldet…",
    forgot: "Passwort vergessen?",
    noAccount: "Noch kein Konto? {link}",
    createOne: "Konto erstellen",
  },
  signup: {
    title: "Konto erstellen",
    heading: "Erstelle dein Konto",
    subtitle:
      "Danach benennst du deinen Workspace und verbindest eine erste Quelle.",
    submit: "Konto erstellen",
    pending: "Konto wird erstellt…",
    haveAccount: "Du hast schon ein Konto? {link}",
    signIn: "Anmelden",
    closedTitle: "Registrierung geschlossen",
    closedText:
      "Konten auf dieser Installation werden per Einladung erstellt. Bitte einen Admin, dich einzuladen.",
    terms: "Ich stimme den {terms} und der {privacy} zu.",
    termsLink: "Nutzungsbedingungen",
    privacyLink: "Datenschutzerklärung",
    termsMissing: "Setze den Haken, um dein Konto zu erstellen.",
  },
  entryUnavailable: {
    title: "netrics ist nicht erreichbar",
    description:
      "Die Seite konnte nicht laden, was sie braucht. Versuch es gleich noch einmal.",
  },
  setup: {
    title: "netrics einrichten",
    subtitle:
      "Erstelle das erste Konto. Es wird Inhaber deines ersten Workspaces.",
    token: "Einrichtungs-Token",
    tokenHint:
      "Das Einrichtungs-Token steht beim Start der Installation im API-Log oder wurde von deinem Betreiber als NETRICS_SETUP_TOKEN gesetzt.",
    submit: "Inhaber-Konto erstellen",
    pending: "Wird eingerichtet…",
    invalidToken:
      "Das Einrichtungs-Token ist ungültig oder wurde schon verwendet.",
    tokenMissing: "Gib das Einrichtungs-Token ein.",
    /** The token field's show/hide toggle. */
    showToken: "Token anzeigen",
  },
  passwordReset: {
    forgotTitle: "Passwort zurücksetzen",
    forgotSubtitle: "Wir schicken dir einen Link, mit dem du ein neues wählst.",
    send: "Link senden",
    sending: "Wird gesendet…",
    sentTitle: "Schau in dein Postfach",
    sent: "Falls es ein Konto mit dieser Adresse gibt, haben wir einen Link zum Zurücksetzen des Passworts geschickt. Er ist {hours, plural, one {# Stunde} other {# Stunden}} gültig.",
    anotherAddress: "Andere Adresse verwenden",
    requestFailed:
      "Deine Anfrage konnte nicht abgeschlossen werden. Versuch es später noch einmal.",
    remembered: "Doch wieder eingefallen? {link}",
    signIn: "Anmelden",
    resetTitle: "Neues Passwort wählen",
    invalidTitle: "Dieser Link funktioniert nicht mehr",
    invalidLink: "Dieser Link zum Zurücksetzen ist ungültig oder abgelaufen.",
    missingLink: "Diese Seite braucht den Link aus der E-Mail.",
    requestNew: "Neuen Link anfordern",
    backToSignIn: "Zurück zur Anmeldung",
    newPassword: "Neues Passwort",
    submit: "Neues Passwort festlegen",
    saving: "Wird gespeichert…",
    doneTitle: "Passwort geändert",
    doneText: "Andere Sitzungen wurden abgemeldet.",
    signedInHere: "Dieser Browser ist noch als {signedIn} angemeldet.",
    switchAccount: "Abmelden und anmelden",
    stay: "Mit diesem Konto weitermachen",
  },
  invite: {
    notFoundTitle: "Einladung nicht gefunden",
    notFoundText:
      "Dieser Link ist ungültig. Prüf, ob du ihn vollständig kopiert hast.",
    title: "{workspace} beitreten",
    accepted: "Diese Einladung wurde schon verwendet.",
    revoked: "Diese Einladung wurde zurückgezogen. Bitte um eine neue.",
    expired: "Diese Einladung ist abgelaufen. Bitte um eine neue.",
    invitedAs: "Du wurdest als {role} mit {email} eingeladen.",
    emailDescription: "Die Einladung gilt für diese Adresse.",
    haveAccount: "Du hast schon ein Konto für {email}? {link}",
    signIn: "Anmelden",
    otherAccount: "Mit einem anderen Konto angemeldet",
    signedInAs: "Du bist als {signedIn} angemeldet.",
    invitationFor: "Diese Einladung gilt für {invited}.",
    signOutAndContinue: "Abmelden und fortfahren",
    signingOut: "Wird abgemeldet…",
    continue: "Weiter",
    accept: "Einladung annehmen",
    notNow: "Nicht jetzt",
    joining: "Wird beigetreten…",
    createAndJoin: "Konto erstellen und beitreten",
    creating: "Konto wird erstellt…",
  },
  authErrors: {
    invalidCredentials: "E-Mail und Passwort passen zu keinem Konto.",
    wrongPassword: "Das aktuelle Passwort ist nicht richtig.",
    invalidEmail: "Gib eine gültige E-Mail-Adresse ein.",
    emailMissing: "Gib deine E-Mail-Adresse ein.",
    passwordMissing: "Gib dein Passwort ein.",
    nameMissing: "Gib deinen Namen ein.",
    network:
      "netrics ist nicht erreichbar. Prüfe deine Verbindung und versuch es noch einmal.",
    userExists:
      "Mit dieser E-Mail gibt es schon ein Konto. Melde dich stattdessen an.",
    passwordTooShort: "Verwende mindestens {count} Zeichen.",
    passwordTooLong: "Verwende höchstens {count} Zeichen.",
    signupDisabled:
      "Die Registrierung ist auf dieser Installation deaktiviert.",
    termsNotAccepted:
      "Die Bedingungen haben sich geändert, während diese Seite offen war. Lies sie noch einmal und setze den Haken.",
    emailNotVerified: "Bestätige zuerst deine E-Mail-Adresse.",
    sessionExpired: "Deine Sitzung ist abgelaufen – melde dich erneut an.",
    invalidToken: "Dieser Link ist ungültig oder abgelaufen.",
    tooManyAttempts:
      "Zu viele Versuche. Warte ein paar Minuten und versuch es dann noch einmal.",
    signInFailed: "Die Anmeldung ist fehlgeschlagen. Versuch es noch einmal.",
    signUpFailed:
      "Die Registrierung ist fehlgeschlagen. Versuch es noch einmal.",
    setupFailed: "Die Einrichtung ist fehlgeschlagen. Versuch es noch einmal.",
    changePasswordFailed:
      "Das Passwort konnte nicht geändert werden. Versuch es noch einmal.",
    generic: "Etwas ist schiefgelaufen. Versuch es noch einmal.",
  },
  confirmAddress: {
    title: "Bestätige deine Adresse",
    description:
      "Wir haben einen Link an {email} geschickt. Öffne ihn, um weiterzumachen. Er gilt 24 Stunden.",
    check: "Ich habe bestätigt",
    notYet: "Noch nicht bestätigt. Öffne zuerst den Link in der Mail.",
    resend: "Link noch einmal senden",
    resent: "Noch einmal an {email} gesendet.",
    cooldown: "Du kannst ihn in {seconds} s noch einmal senden.",
    tooMany:
      "Im Moment zu viele Mails. Versuch es in ein paar Minuten noch einmal.",
    sendFailed: "Die Mail konnte nicht gesendet werden.",
    wrongAddress: "Falsche Adresse?",
    change: "Adresse ändern und senden",
    changing: "Link wird gesendet…",
    unusable: "Diese Adresse kann nicht verwendet werden. Versuch eine andere.",
    changeLimit:
      "Du hast die Adresse heute dreimal geändert. Versuch es morgen noch einmal oder registriere dich neu.",
    help: "Nichts angekommen? Sieh im Spam-Ordner nach oder sende den Link noch einmal.",
    landingText: "Noch ein Klick und deine Adresse ist bestätigt.",
    confirm: "Adresse bestätigen",
    confirming: "Wird bestätigt…",
    doneTitle: "Adresse bestätigt",
    doneSignedOut:
      "{confirmed} ist bestätigt. Melde dich an, um weiterzumachen.",
    doneOther: "{confirmed} ist jetzt bestätigt.",
    signedInHere: "Dieser Browser ist als {signedIn} angemeldet.",
    stay: "Mit diesem Konto weitermachen",
    switchAccount: "Konto wechseln",
    signIn: "Anmelden",
    invalidTitle: "Dieser Link funktioniert nicht mehr",
    invalidText: "Melde dich an und sende einen neuen.",
    sendNew: "Neuen Link senden",
  },
};
