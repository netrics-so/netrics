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
    /** The command palette (until it exists: a placeholder). */
    palette: {
      title: "Search",
      placeholder: "Search dashboards, sources, screens, actions…",
      coming:
        "Search across pages, actions and everything in your workspace is coming soon. Until then, the menu on the left has it all.",
      close: "Close",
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
  },
} as const;
