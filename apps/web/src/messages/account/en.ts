/**
 * The Account page (spec "Account"): profile, language, password,
 * workspaces, session.
 */
export const accountEn = {
  account: {
    title: "Account",
    pageTitle: "Account · netrics",
    loading: "Loading your account…",
    loadFailedTitle: "Your account could not be read",
    loadFailedText: "netrics did not answer. Reload the page in a moment.",
    profile: "Profile",
    name: "Name",
    email: "Email",
    notConfirmed: "Not confirmed",
    confirm: "Confirm",
    memberships: "Workspaces",
    workspace: "Workspace",
    role: "Role",
    noMemberships: "No workspaces yet.",
    password: "Password",
    passwordDescription:
      "Changing it signs you out everywhere else; this browser stays signed in.",
    changePassword: "Change password",
    currentPassword: "Current password",
    currentPasswordMissing: "Enter your current password.",
    newPassword: "New password",
    changing: "Changing…",
    passwordChanged: "Password changed. Your other sessions were signed out.",
    session: "Session",
    sessionDescription: "Sign out of netrics in this browser.",
    signOut: "Sign out",
    signingOut: "Signing out…",
    signOutFailed: "Could not sign out. Try again.",
    language: {
      title: "Language",
      label: "Language",
      automatic: "Automatic ({language})",
      hint: "The language of netrics for you. Automatic follows this installation's default, else your browser.",
      saved: "Language saved.",
    },
  },
} as const;
