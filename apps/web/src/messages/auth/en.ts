/**
 * Auth (#251): home page, create workspace, login, sign-up,
 * setup, password reset, invitations, and better-auth's errors. Top-level
 * groups here must not collide with other areas' (the aggregate catalog
 * test checks).
 */
export const authEn = {
  /** `/`: name the first workspace, or one more with `?new` (spec "Name your workspace"). */
  home: {
    title: "Name your workspace",
    newTitle: "New workspace",
    description:
      "A workspace has its own dashboards, sources, screens and team.",
    next: "Next: connect a source, create a dashboard, pair a screen.",
    backTo: "Back to {workspace}",
    /** An OAuth flow that came back here without a workspace (`?oauth=`). */
    oauthFailed:
      "The source could not be connected. Create a workspace first, then connect the source from it.",
  },
  authFields: {
    name: "Name",
    email: "Email",
    password: "Password",
    passwordRule: "At least {count} characters.",
  },
  /** The entry frame around every entry page (components/entry/). */
  entryFrame: {
    logoLabel: "netrics",
    brandSentence:
      "Your numbers on the wall, up to date. Nobody has to touch the screen.",
    signedInAs: "Signed in as {email}",
    signOut: "Sign out",
    signOutFailed: "Could not sign out. Try again.",
    status: "Status",
    showPassword: "Show password",
  },
  login: {
    title: "Sign in",
    heading: "Welcome back",
    subtitle: "Sign in to change what your screens show.",
    submit: "Sign in",
    pending: "Signing in…",
    forgot: "Forgot password?",
    noAccount: "No account yet? {link}",
    createOne: "Create one",
  },
  signup: {
    title: "Create account",
    heading: "Create your account",
    subtitle: "Then name your workspace and connect a first source.",
    submit: "Create account",
    pending: "Creating account…",
    haveAccount: "Already have an account? {link}",
    signIn: "Sign in",
    closedTitle: "Sign-up is closed",
    closedText:
      "Accounts on this installation are created by invitation. Ask an administrator to invite you.",
    /** The box on an installation with terms; {terms} and {privacy} are links. */
    terms: "I agree to the {terms} and the {privacy}.",
    termsLink: "Terms",
    privacyLink: "Privacy Policy",
    termsMissing: "Tick the box to create your account.",
  },
  /** What an entry page says when it cannot reach the API while it renders. */
  entryUnavailable: {
    title: "netrics cannot be reached",
    description:
      "The page could not load what it needs. Try again in a moment.",
  },
  setup: {
    title: "Set up netrics",
    subtitle:
      "Create the first account. It becomes the owner of your first workspace.",
    token: "Setup token",
    tokenHint:
      "The setup token is printed in the API log when the installation starts, or set by your operator as NETRICS_SETUP_TOKEN.",
    submit: "Create owner account",
    pending: "Setting up…",
    invalidToken: "The setup token is invalid or was already used.",
    tokenMissing: "Enter the setup token.",
    /** The token field's show/hide toggle. */
    showToken: "Show token",
  },
  passwordReset: {
    forgotTitle: "Reset your password",
    forgotSubtitle: "We email you a link to choose a new one.",
    send: "Send reset link",
    sending: "Sending…",
    sentTitle: "Check your inbox",
    sent: "If an account exists for that address, we sent a link to reset the password. It is valid for {hours, plural, one {# hour} other {# hours}}.",
    anotherAddress: "Use another address",
    /** The request itself failed (a server error); never a failed mail: the mail is sent after the answer. */
    requestFailed: "Your request could not be completed. Try again later.",
    remembered: "Remembered it? {link}",
    signIn: "Sign in",
    resetTitle: "Choose a new password",
    invalidTitle: "This link no longer works",
    invalidLink: "This reset link is invalid or has expired.",
    missingLink: "This page needs the link from the reset email.",
    requestNew: "Request a new link",
    backToSignIn: "Back to sign in",
    newPassword: "New password",
    submit: "Set new password",
    saving: "Saving…",
    doneTitle: "Password changed",
    doneText: "Other sessions were signed out.",
    /**
     * The reset finished while this browser stays signed in as another
     * account: what it is signed in as, and the two ways on.
     */
    signedInHere: "This browser is still signed in as {signedIn}.",
    /** Signs this browser out, then opens sign-in. */
    switchAccount: "Sign out and sign in",
    /** Goes on with the account signed in here. */
    stay: "Continue with this account",
  },
  invite: {
    notFoundTitle: "Invitation not found",
    notFoundText:
      "This link is not valid. Check that you copied it completely.",
    title: "Join {workspace}",
    accepted: "This invitation has already been used.",
    revoked: "This invitation was withdrawn. Ask for a new one.",
    expired: "This invitation has expired. Ask for a new one.",
    invitedAs: "You were invited as {role} with {email}.",
    emailDescription: "The invitation is for this address.",
    haveAccount: "Already have an account for {email}? {link}",
    signIn: "Sign in",
    otherAccount: "Signed in with another account",
    signedInAs: "You are signed in as {signedIn}.",
    invitationFor: "This invitation is for {invited}.",
    signOutAndContinue: "Sign out and continue",
    /** Said while signing out (the button keeps its words). */
    signingOut: "Signing out…",
    /** A closed invitation seen signed in: on to this account's start. */
    continue: "Continue",
    accept: "Accept invitation",
    notNow: "Not now",
    joining: "Joining…",
    createAndJoin: "Create account and join",
    creating: "Creating account…",
  },
  /** better-auth's error codes, worded for people. */
  authErrors: {
    invalidCredentials: "That email and password do not match an account.",
    wrongPassword: "The current password is not correct.",
    invalidEmail: "Enter a valid email address.",
    emailMissing: "Enter your email address.",
    passwordMissing: "Enter your password.",
    nameMissing: "Enter your name.",
    network: "netrics cannot be reached. Check your connection and try again.",
    userExists: "An account with this email already exists. Sign in instead.",
    passwordTooShort: "Use at least {count} characters.",
    passwordTooLong: "Use at most {count} characters.",
    signupDisabled: "Sign-up is disabled on this installation.",
    termsNotAccepted:
      "The terms changed while this page was open. Read them again and tick the box.",
    emailNotVerified: "Confirm your email address first.",
    sessionExpired: "Your session has expired — sign in again.",
    invalidToken: "This link is invalid or has expired.",
    tooManyAttempts: "Too many attempts. Wait a few minutes and try again.",
    signInFailed: "Sign-in failed. Try again.",
    signUpFailed: "Sign-up failed. Try again.",
    setupFailed: "Setup failed. Try again.",
    changePasswordFailed: "Could not change the password. Try again.",
    generic: "Something went wrong. Try again.",
  },
  /**
   * Confirm your address (spec "Confirm your address"): the step on `/`
   * while the address is not confirmed, and the mailed link's page
   * (`/confirm-email`).
   */
  confirmAddress: {
    title: "Confirm your address",
    description:
      "We sent a link to {email}. Open it to go on. It works for 24 hours.",
    check: "I have confirmed",
    notYet: "Not confirmed yet. Open the link in the mail first.",
    resend: "Send the link again",
    resent: "Sent again to {email}.",
    cooldown: "You can send it again in {seconds} s.",
    tooMany: "Too many mails for now. Try again in a few minutes.",
    sendFailed: "The email could not be sent.",
    wrongAddress: "Wrong address?",
    change: "Change address and send",
    /** Said while the change is sent (the button keeps its words). */
    changing: "Sending the link…",
    unusable: "This address cannot be used. Try another one.",
    changeLimit:
      "You changed the address three times today. Try again tomorrow, or sign up again.",
    help: "Nothing arrived? Check the spam folder, or send the link again.",
    landingText: "One more press and your address is confirmed.",
    confirm: "Confirm address",
    /** Said while the press is sent (the button keeps its words). */
    confirming: "Confirming…",
    doneTitle: "Address confirmed",
    doneSignedOut: "{confirmed} is confirmed. Sign in to go on.",
    doneOther: "{confirmed} is now confirmed.",
    signedInHere: "This browser is signed in as {signedIn}.",
    /** "Signed in as someone else": go on with the account signed in here. */
    stay: "Continue with this account",
    /** Signs this browser out and opens sign-in, for the confirmed address. */
    switchAccount: "Switch account",
    signIn: "Sign in",
    invalidTitle: "This link no longer works",
    invalidText: "Sign in and send a new one.",
    sendNew: "Send a new link",
  },
} as const;
