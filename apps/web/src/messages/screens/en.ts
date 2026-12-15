/**
 * The Screens page (stage 3 of milestone 18, spec "Screens"): the list of
 * the workspace's screens with its filter tiles, search and table, a
 * screen's status words, and Revoke from a row's menu.
 */
export const screensEn = {
  screens: {
    title: "Screens",
    description: "{online} of {total} online",
    descriptionNone: "No screens paired yet",
    pairScreen: "Pair screen",
    cannotManage: "Only owners and admins pair, change and revoke screens.",
    tilesLabel: "Filter by state",
    tiles: {
      all: "All",
      online: "Online",
      offline: "Offline",
      revoked: "Revoked",
    },
    tileDescriptions: {
      all: "Paired screens",
      online: "Seen in the last 15 minutes",
      offline: "Not seen, or not open now",
      revoked: "No longer paired",
    },
    toolbarLabel: "Filter screens",
    searchLabel: "Search screens",
    searchPlaceholder: "Name or dashboard",
    clearSearch: "Clear search",
    count: "{count, plural, one {# screen} other {# screens}}",
    countOf: "{shown} of {total}",
    loading: "Loading screens",
    tableLabel: "Screens",
    columns: {
      screen: "Screen",
      status: "Status",
      dashboard: "Dashboard",
      lastSeen: "Last seen",
      app: "App",
      display: "Display",
    },
    sortBy: {
      label: "Sort by",
      ascending: "ascending",
      descending: "descending",
    },
    /** A screen's state, the same words everywhere (spec "Copy principles"). */
    status: {
      online: "Online",
      offline: "Offline",
      revoked: "Revoked",
      lastOpened: "Last opened {time}",
      neverOpened: "Never opened",
    },
    noDashboard: "No dashboard",
    screenSize: "{width} × {height}",
    menuLabel: "Actions for {name}",
    menu: {
      edit: "Edit",
      view: "View",
      openDashboard: "Open dashboard",
      revoke: "Revoke",
    },
    revokeTitle: "Revoke “{name}”?",
    revokeText: "It stops showing dashboards and must be paired again.",
    revokeConfirm: "Revoke screen",
    revoked: "{name} is revoked.",
    notFound: "This screen no longer exists.",
    emptyTitle: "No screens yet",
    emptyDescription:
      "A screen is a TV, tablet or browser that shows a dashboard. Open netrics on it, then pair the code it shows.",
    emptyViewer:
      "A screen is a TV, tablet or browser that shows a dashboard. Owners and admins pair them; once one is paired, it appears here.",
    filteredTitle: "No screens match",
    filteredDescription: "No screen matches this filter and search.",
    clearFilters: "Clear filters",
    /** The screen's flyout until its rebuild (plan Task 11). */
    flyout: {
      revokedNote: "Revoked {time}. This screen no longer shows data.",
      readOnly: "Only owners and admins change a screen’s settings.",
    },
  },
} as const;
