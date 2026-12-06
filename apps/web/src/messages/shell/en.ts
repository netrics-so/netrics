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
    signedInAs: "Signed in as {name}",
    projectSwitcher: "Project",
    allProjects: "All projects",
    manageProjects: "Manage projects",
    projectSwitchFailed: "Could not switch the project. Try again.",
    projectArchived: "This project has been archived and can’t be chosen.",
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
