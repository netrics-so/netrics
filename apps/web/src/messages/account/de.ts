import type { Catalog } from "@netrics/domain";

import type { accountEn } from "./en";

export const accountDe: Catalog<typeof accountEn> = {
  account: {
    title: "Konto",
    pageTitle: "Konto · netrics",
    loading: "Dein Konto wird geladen…",
    loadFailedTitle: "Dein Konto konnte nicht gelesen werden",
    loadFailedText:
      "netrics hat nicht geantwortet. Lade die Seite gleich noch einmal.",
    profile: "Profil",
    name: "Name",
    email: "E-Mail",
    notConfirmed: "Nicht bestätigt",
    confirm: "Bestätigen",
    memberships: "Workspaces",
    workspace: "Workspace",
    role: "Rolle",
    noMemberships: "Noch keine Workspaces.",
    password: "Passwort",
    passwordDescription:
      "Wenn du es änderst, wirst du überall sonst abgemeldet; dieser Browser bleibt angemeldet.",
    changePassword: "Passwort ändern",
    currentPassword: "Aktuelles Passwort",
    currentPasswordMissing: "Gib dein aktuelles Passwort ein.",
    newPassword: "Neues Passwort",
    changing: "Wird geändert…",
    passwordChanged:
      "Passwort geändert. Deine anderen Sitzungen wurden abgemeldet.",
    session: "Sitzung",
    sessionDescription: "Melde dich in diesem Browser von netrics ab.",
    signOut: "Abmelden",
    signingOut: "Wird abgemeldet…",
    signOutFailed: "Abmelden hat nicht geklappt. Versuch es noch einmal.",
    language: {
      title: "Sprache",
      label: "Sprache",
      automatic: "Automatisch ({language})",
      hint: "Die Sprache, in der netrics für dich erscheint. Automatisch folgt der Vorgabe dieser Installation, sonst deinem Browser.",
      saved: "Sprache gespeichert.",
    },
  },
};
