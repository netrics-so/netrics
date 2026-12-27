/**
 * The workspace app shell (ADR 0018 section 4, ADR 0033): top bar with the
 * logo and the area switcher, the left menu of each area, the phone
 * drawer, and the project switcher in the menu.
 */
export const shellEn = {
  shell: {
    /** The wordmark beside the logo mark; not translated. */
    brand: "netrics",
    /** The area switcher's navigation landmark. */
    areasNav: "Areas",
    /** The left menu's navigation landmark, named after its area. */
    menuNav: "{area} menu",
    skipToContent: "Skip to content",
    /** The logo button: the name it shows, then what it does (WCAG 2.5.3). */
    logoToggle: "{brand}, {action}",
    minimizeMenu: "Minimize menu",
    expandMenu: "Expand menu",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    /** Under the workspace name at the bottom of the menu. */
    workspaceKind: "Workspace",
    /** The workspace switcher at the bottom of the menu, and its popover. */
    switcher: {
      /** The trigger: what it shows (workspace, then project), then what it does. */
      label: "{workspace}, {context}: switch workspace or project",
      popover: "Workspaces and projects",
      workspaces: "Workspaces",
      newWorkspace: "New workspace",
      projects: "Projects",
      /** In place of the projects when they could not be read; "Try again" below. */
      projectsFailed: "Projects could not be loaded.",
    },
    /** The shell's New workspace flyout (new-workspace-flyout.tsx). */
    newWorkspace: {
      title: "New workspace",
      description:
        "A workspace has its own dashboards, sources, screens and team.",
      discardTitle: "Discard the new workspace?",
      discardText: "What you entered is not kept.",
    },
    allProjects: "All projects",
    manageProjects: "Manage projects",
    projectSwitchFailed: "Could not switch the project. Try again.",
    projectArchived: "This project has been archived and can’t be chosen.",
    /**
     * A refused switch whose answer came after the switcher closed: the
     * search pill announces it (the reason shows in the switcher).
     */
    projectNotSwitched: "Could not switch to {project}",
    /** The search pill in the top bar, at rest. */
    search: {
      /** Its name and placeholder: what it does. */
      label: "Search or jump to…",
      /** The magnifier while a notification shows. */
      open: "Search",
    },
    /** A notification in the search pill (or the bar at the bottom on small screens). */
    notice: {
      /** The press on the notification outside its action. */
      dismiss: "Dismiss: {title}",
      /** The spinner of a notification in progress, for screen readers. */
      progress: "In progress",
    },
    /**
     * A new version of netrics was deployed (components/deploy-watcher):
     * said as a notice, in the shell and outside it.
     */
    deployNotice: {
      /** Progress, for the 2.5 s before the page reloads by itself. */
      reloading: "A new version of netrics is ready. Reloading …",
      /** Info, until replaced or dismissed: someone is typing, so no reload yet. */
      waiting: "A new version is ready. It loads with your next page.",
      /** The waiting notice's action; asks first when work is unsaved. */
      reloadNow: "Reload now",
    },
    /** The command palette (Cmd/Ctrl+K, the search pill). */
    palette: {
      /** The dialog's name, for screen readers. */
      title: "Search",
      /** The search field's name. */
      label: "Search or jump to",
      placeholder: "Search dashboards, sources, screens, actions…",
      close: "Close",
      groups: {
        recent: "Recent",
        pages: "Go to",
        actions: "Actions",
        dashboards: "Dashboards",
        sources: "Sources",
        screens: "Screens",
        goals: "Goals",
        people: "People",
        projects: "Projects",
        workspaces: "Workspaces",
      },
      actions: {
        addSource: "Add a source",
        createDashboard: "Create dashboard",
        pairScreen: "Pair a screen",
        invite: "Invite a teammate",
        createWorkspace: "Create workspace",
        themeSystem: "Use the system theme",
        themeLight: "Switch to the light theme",
        themeDark: "Switch to the dark theme",
        languageAuto: "Choose the language automatically",
        minimizeMenu: "Minimize menu",
        expandMenu: "Expand menu",
        signOut: "Sign out",
      },
      /** Switching to a language, named in itself ("Deutsch"). */
      language: "Switch language to {language}",
      /** A group shows its first rows only. */
      more: "{count, plural, one {# more} other {# more}}: keep typing to narrow it down",
      empty: "Nothing found. Try a dashboard, source or action.",
      /** The named things are still loading while something is typed. */
      loading: "Searching your workspace…",
      /** Some named things could not be loaded; pages and actions still show. */
      failed:
        "Some of your workspace could not be loaded. Pages and actions still work.",
      /** The hint of the active project. */
      activeProject: "Active",
      online: "Online",
      offline: "Offline",
      /** Outcomes, in the search pill. */
      languageFailed: "Could not switch the language",
      projectSwitched: "Switched to {project}",
      signOutFailed: "Could not sign out",
      /** A command that failed without saying why (a page's own, say). */
      runFailed: "Could not do “{label}”",
      tryAgain: "Try again.",
      /** The footer's key hints: the key, then what it does. */
      keys: {
        escape: "esc",
        moveKey: "↑↓",
        move: "move",
        openKey: "↵",
        open: "open",
        actionsOnlyKey: ">",
        actionsOnly: "actions only",
      },
    },
    /** The account menu behind the avatar in the top bar. */
    account: {
      label: "Account menu for {name}",
      popover: "Account",
      settings: "Account settings",
      status: "Status page",
      /** Light, dark or as the system, for this browser. */
      appearance: "Appearance",
      themes: {
        system: "System",
        light: "Light",
        dark: "Dark",
      },
      language: "Language",
      /** The user's language follows the installation and the browser. */
      languageAuto: "Auto",
      signOut: "Sign out",
      signingOut: "Signing out…",
      signOutFailed: "Could not sign out. Try again.",
    },
    /**
     * The bell: until the activity feed exists (spec "Bell") it lists only
     * the sources that need attention, by the Sync health badge's rule.
     */
    bell: {
      label: "Source health",
      /** The bell's name while its dot shows. */
      labelAttention: "Source health: {attention}",
      title: "Sources needing attention",
      none: "No source needs attention.",
      /** A source whose setup was never finished. */
      setup: "Setup unfinished",
      syncHealth: "Open sync health",
    },
    areas: {
      build: "Build",
      data: "Data",
      admin: "Admin",
    },
    groups: {
      display: "Display",
      sources: "Sources",
      processing: "Processing",
      workspace: "Workspace",
    },
    items: {
      overview: "Overview",
      dashboards: "Dashboards",
      templates: "Templates",
      goals: "Goals",
      themes: "Themes",
      screens: "Screens",
      sources: "Connected",
      addSource: "Add source",
      customApis: "Custom APIs",
      data: "Data & measures",
      syncHealth: "Sync health",
      team: "Team",
      projects: "Projects",
      settings: "Settings",
    },
    /** The badge on Sync health, for screen readers. */
    attention:
      "{count, plural, one {# source needs attention} other {# sources need attention}}",
    /**
     * The public status page (`/status`, stage 4 Task 19): is the
     * service up, and which version runs.
     */
    status: {
      title: "Status",
      /** The header's line: when the server checked, in the viewer's zone. */
      checkedAt: "Checked at {time}",
      checkAgain: "Check again",
      /** The Banner when the API cannot be reached; the reason as today. */
      unreachableTitle: "The API cannot be reached",
      unreachableReason: "Reason: {error}",
      service: "Service",
      api: "API",
      ready: "Ready",
      database: "Database",
      versions: "Versions",
      web: "Web",
      chips: {
        live: "Live",
        unreachable: "Unreachable",
        ready: "Ready",
        notReady: "Not ready",
        up: "Up",
        down: "Down",
        unknown: "Unknown",
      },
    },
    /**
     * The app's not-found page (app/not-found.tsx): one page for an
     * unknown URL and for a workspace the person is not a member of. Its
     * action is the site frame's "Back to the app" or "Sign in".
     */
    notFound: {
      title: "This page does not exist",
      description:
        "The link may be old, or it leads to a workspace you are not a member of.",
    },
    /**
     * Not found on a screen surface's address (TV mode, the Studio, a
     * kiosk address): what Next's own 404 said, no frame and no action.
     */
    surfaceNotFound: {
      code: "404",
      text: "This page could not be found.",
    },
    /**
     * A render error in TV mode (a wall screen): one line, no action
     * (`[dashboardId]/tv/error.tsx`, lib/screen-surface).
     */
    surfaceError: {
      title: "This screen could not load.",
    },
    /**
     * The global error page (app/global-error.tsx): it replaces the root
     * layout, so it has no catalog provider and imports these from both
     * catalogs.
     */
    globalError: {
      title: "netrics could not load this page",
      description:
        "Something went wrong on our side. Reload the page; if it keeps failing, the reference helps us find out why.",
      reload: "Reload",
      reference: "Reference",
    },
  },
} as const;
