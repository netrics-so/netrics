/**
 * Workspace settings, themes, the status page, the deploy notice and error
 * pages (#254). Top-level groups here must not collide with other areas'
 * (the aggregate catalog test checks).
 */
export const settingsEn = {
  workspaceSettings: {
    title: "{workspace} — settings",
    metaTitle: "Settings · netrics",
    yourRole: "Your role: {role}",
    readOnly: "Only owners and admins can change this workspace’s settings.",
    team: {
      title: "Team",
      hint: "Members, their roles and invitations now have their own page.",
      manage: "Open team",
    },
    workspace: {
      title: "Workspace",
      nameLabel: "Workspace name",
      rename: "Rename",
      timeZone: "Time zone",
      timeZoneHint:
        "Dashboards count “today”, daily numbers and goals in this time zone. Clocks on screens show the local time of the device or browser.",
    },
    currency: {
      title: "Currency",
      label: "Amounts",
      perCurrency: "Per currency (exact)",
      convertedTo: "Converted to {currency} (≈)",
      off: "Amounts in several currencies are shown per currency. This instance does not fetch exchange rates, so they cannot be converted.",
      hint: "Converted amounts are approximate: each day at the {source} of that day (the last published rate on weekends and holidays). Apple’s own reports use different rates. Currencies the ECB does not publish stay unconverted and are shown apart. A tile can override this.",
    },
    projects: {
      title: "Projects",
      hint: "Projects group connections, data and dashboards, for example per app or client. Pick one in the sidebar to see only its items.",
      manage: "Manage projects",
    },
    themes: {
      title: "Themes",
      hint: "Colours and text size of dashboards on TVs: five built-in themes and your own.",
      manage: "Manage themes",
    },
    deletion: {
      title: "Delete workspace",
      hint: "Deletes this workspace for every member, with its connections and their data, datasets, dashboards, images, screens and invitations. Access granted to connected accounts is withdrawn where no other workspace uses it. This cannot be undone.",
      button: "Delete workspace…",
      deleting: "Deleting…",
      confirmTitle: "Delete “{workspace}”?",
      confirmText:
        "The workspace and everything in it is deleted for all members, and its screens stop showing dashboards. This cannot be undone.",
      typeLabel: "Type the workspace name “{workspace}” to confirm",
      confirm: "Delete workspace",
      onlyWorkspace:
        "This is your only workspace, so you cannot delete it. Create another workspace first; then you can delete this one.",
      createAnother: "Create another workspace",
    },
    screenLanguage: {
      label: "Screen language",
      automatic: "Installation default ({language})",
      hint: "Kiosks and Apple TVs of this workspace show labels in this language. Each member picks their own language under Account.",
    },
  },
  members: {
    pendingInvitations: "Pending invitations",
    invitedAs: "invited as {role}, expires {date}",
    invitedAsBy: "invited as {role} by {inviter}, expires {date}",
    revoke: "Revoke",
    revoking: "Revoking…",
    inviteEmail: "Invite by email",
    role: "Role",
    invite: "Invite",
    inviting: "Inviting…",
    noEmail:
      "Email is not configured on this installation. Send this link to {email} yourself. It works once, only for that address, and expires in 7 days.",
    inviteLink: "Invitation link",
    sent: "Invitation sent to {email}.",
  },
  /** The Projects page (spec "Projects"): table, tiles, flyout, archive. */
  projectsPage: {
    title: "Projects",
    metaTitle: "Projects · netrics",
    /** The header's line: "3 active, 1 archived". */
    description:
      "{active, plural, =0 {No active projects} other {# active}}{archived, plural, =0 {} other {, # archived}}",
    newProject: "New project",
    createReason: "Your role cannot create projects.",
    tilesLabel: "Projects by state",
    tiles: { active: "Active", archived: "Archived" },
    tileDescriptions: {
      active: "In lists and pickers",
      archived: "Hidden from lists and pickers",
    },
    tableLabel: "Projects",
    columns: {
      project: "Project",
      contents: "Contents",
      created: "Created",
      action: "Action",
    },
    contents:
      "{dashboards, plural, one {# dashboard} other {# dashboards}}, {sources, plural, one {# source} other {# sources}}",
    /** Contents while a list could not be read, and its spoken form. */
    contentsUnknown: "–",
    contentsUnknownLabel: "Not available",
    shownNow: "Shown now",
    menuLabel: "Actions for {name}",
    rename: "Rename",
    showOnly: "Show only this project",
    archive: "Archive",
    unarchive: "Unarchive",
    hint: "A project groups dashboards and sources, for a product or a client. Archiving one hides its things from lists and pickers; screens keep showing its dashboards.",
    emptyTitle: "No projects yet",
    emptyDescription:
      "Projects group dashboards and sources, for a product or a client.",
    noneActiveTitle: "No active projects",
    noneActiveDescription:
      "Every project is archived. Unarchive one under Archived, or make a new one.",
    loading: "Loading projects",
    questions: {
      archiveTitle: "Archive {name}?",
      archiveText:
        "Its {dashboards, plural, one {# dashboard} other {# dashboards}} and {sources, plural, one {# source} other {# sources}} leave the lists and pickers. Screens keep showing its dashboards. You can unarchive it at any time.",
      archiveTextEmpty:
        "It leaves the project switcher and the pickers. You can unarchive it at any time.",
      archiveTextUnknown:
        "Its dashboards and sources leave the lists and pickers. Screens keep showing its dashboards. You can unarchive it at any time.",
      /** After the text, when the member shows only this project. */
      archiveShownNow:
        "You show only this project now: you go back to All projects, and unarchiving it does not switch back.",
      archiveConfirm: "Archive project",
    },
    done: {
      created: "Created {name}.",
      renamed: "Renamed to {name}.",
      archived: "Archived {name}.",
      unarchived: "Unarchived {name}.",
      shown: "Showing only {name}.",
    },
    undo: "Undo",
    failed: {
      gone: "{name} is no longer in this workspace.",
      forbidden: "Your role can no longer change projects here.",
      switchArchived: "{name} is archived. Unarchive it first.",
      switch: "{name} could not be shown. Try again.",
    },
    /** `?project=` of an id that is no project here, or not allowed. */
    projectGone: "This project is no longer in this workspace.",
    cannotRename: "Your role cannot rename projects.",
    flyout: {
      newTitle: "New project",
      newDescription: "A name for a product, a client or a team.",
      renameTitle: "Rename {name}",
      renameDescription: "Its dashboards and sources stay in it.",
      name: "Name",
      create: "Create project",
      rename: "Rename project",
      nameEmpty: "Enter a name for the project.",
      nameTooLong: "Use at most 100 characters.",
      discardTitle: "Discard this name?",
      discardText: "What you typed is not saved.",
    },
  },
  themes: {
    title: "Themes",
    metaTitle: "Themes · netrics",
    copyName: "Copy of {name}",
    copyNameNumbered: "Copy of {name} {n}",
    builtinNames: {
      netrics_dark: "netrics Dark",
      light: "Light",
      high_contrast: "High contrast",
      midnight: "Midnight",
      paper: "Paper",
    },
    allThemes: "All themes",
    list: {
      description:
        "Colours and text size of your dashboards, on screens and in the browser.",
      custom: "Your themes",
      builtin: "Built-in",
      newTheme: "New theme",
      customize: "Customize",
      customizeNamed: "Customize {name}",
      basedOn: "Based on {name}",
      contrastAa: "AA",
      contrastBelowAa:
        "{count, plural, one {# pair below AA} other {# pairs below AA}}",
      menuLabel: "Actions for {name}",
      edit: "Edit",
      view: "View",
      duplicate: "Duplicate",
      delete: "Delete",
      emptyTitle: "No themes of your own yet",
      emptyDescription: "Customize a built-in theme to match your brand.",
      duplicated: "{name} is created.",
      deleteTitle: "Delete “{name}”?",
      deleteText:
        "The theme is deleted for everyone in this workspace. This cannot be undone.",
      deleteConfirm: "Delete theme",
      deleted: "{name} is deleted.",
      flyoutDescription:
        "Start from a built-in theme, then change its colours and text size.",
      name: "Name",
      nameRequired: "Enter a name for the theme.",
      startFrom: "Start from",
      create: "Create theme",
      discardTitle: "Discard the new theme?",
      discardText: "What you entered is lost.",
    },
    editor: {
      name: "Theme name",
      basedOn: "Based on {name}",
      colourPicker: "{label} colour picker",
      enterColour: "Enter a colour like #7aa2f7.",
      pairTooLow: "{pair} is {ratio}:1, below 3:1.",
      pairBelowAa: "{pair} is {ratio}:1, below AA (4.5:1).",
      chipTooLow:
        "{count, plural, one {# pair too low} other {# pairs too low}}",
      saveWarning:
        "{count, plural, one {# pair is below AA: hard to read from a distance.} other {# pairs are below AA: hard to read from a distance.}}",
      pair: "{foreground} on {background}",
      textSize: "Text size",
      textSizeHint:
        "Scales every text up; it never goes below the TV minimums.",
      scales: {
        normal: "Normal ({factor}×)",
        large: "Large ({factor}×)",
        larger: "Larger ({factor}×)",
      },
      contrast: "Contrast",
      contrastHint:
        "TVs are read from a distance. Below 4.5:1 is a warning; below 3:1 the theme cannot be saved.",
      levels: {
        pass: "AA",
        warn: "Below AA",
        fail: "Too low",
      },
      save: "Save theme",
      resetTo: "Reset to {name}",
      saved: "{name} is saved.",
      readOnly: "Your role can view themes but not change them.",
      raiseContrast:
        "Raise the contrast of the pairs marked “Too low” to save.",
      invalidColours: "Finish the colours marked invalid to save.",
      nothingToSave: "No changes to save.",
      metaTitle: "{name} · Themes · netrics",
      more: "More actions",
      divider: "Resize the form and the preview",
      panes: "Form and preview",
      edit: "Edit",
      preview: "Preview",
      groups: {
        canvas: "Canvas and widgets",
        text: "Text colours",
        signals: "Accent and states",
        charts: "Charts",
      },
      columns: {
        pair: "Pair",
        ratio: "Ratio",
        result: "Result",
      },
      ratio: "{ratio}:1",
      inUseTitle: "“{name}” is still in use",
      inUseText:
        "{count, plural, one {{names} uses it.} other {{names} use it.}} Change their theme in the Studio first.",
    },
    tokens: {
      background: {
        label: "Background",
        help: "The canvas behind the widgets",
      },
      surface: { label: "Surface", help: "Widget background" },
      border: { label: "Border", help: "Widget border" },
      text: { label: "Text", help: "Values and headings" },
      label: { label: "Label", help: "Widget titles" },
      muted: { label: "Muted", help: "Secondary lines and axes" },
      accent: {
        label: "Accent",
        help: "Highlights, the last point, the clock",
      },
      up: { label: "Up", help: "Change in the good direction" },
      down: { label: "Down", help: "Change in the bad direction" },
      warning: { label: "Warning", help: "Stale data and failures" },
      chartLine: { label: "Chart line", help: "Sparklines and line charts" },
      chartFill: {
        label: "Chart fill",
        help: "Bars and the area under lines",
      },
    },
  },
  statusPage: {
    title: "Status",
    subtitle: "Health of this installation's web app, API and database",
    webVersion: "Web version",
    apiVersion: "API version",
    apiLive: "API process (live)",
    apiReady: "API readiness",
    database: "PostgreSQL",
    unknown: "unknown",
    live: "live",
    unreachable: "unreachable",
    ready: "ready",
    notReady: "not ready",
    up: "up",
    down: "down",
    apiUnreachable: "API unreachable: {error}",
    renderedAt: "Checked at {time} — refresh to check again.",
  },
  appMeta: {
    description: "netrics — metrics on every screen",
  },
} as const;
