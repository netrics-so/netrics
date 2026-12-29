/**
 * The dashboards page (ADR 0018, design 3a; #304): cards with thumbnails,
 * the templates row and the projects section; lists follow the active
 * project (#573).
 */
export const dashboardsEn = {
  storeTemplate: {
    googlePlay: "Google Play",
    appStoreConnect: "App Store Connect",
    title: "App portfolio",
    subtitle:
      "Downloads, proceeds and store ratings, with shared filters and editable measures.",
    defaultName: "App portfolio",
    cachedFallback:
      "Some app lists could not be refreshed. Known names and retained data remain available; check the affected connection if an app is missing.",
    appDashboard: "Create app dashboard",
    useIcon: "Use app icon",
    iconLoading: "Getting icon…",
    iconsMissing:
      "{count, plural, one {# app icon could not be loaded.} other {# app icons could not be loaded.}}",
    iconsRetry: "Retry",
    iconsRetrying: "Loading icons…",
    pricingAutoPaid: "Automatic: paid",
    pricingAutoFree: "Automatic: free",
    pricingPaid: "Paid",
    pricingFree: "Free",
    websiteNone: "No website",
    websiteMissing: "Project no longer available",
    websiteUseNamed: "Use {name} for {product}",
  },

  /** The Developer Portfolio template (#876). */
  developerTemplate: {
    title: "Developer portfolio",
    defaultName: "Developer portfolio",
    connectors: {
      railway: "Railway",
      vercel: "Vercel",
      "hetzner-cloud": "Hetzner Cloud",
      "http-check": "HTTP checks",
      posthog: "PostHog",
      "google-search-console": "Search Console",
      "app-store-connect": "App Store Connect",
      "google-play": "Google Play",
    },
  },
  developerInstall: {
    title: "Install Developer portfolio",
    description:
      "What is down, what shipped today, this month's spend and active users, with one slide per project. Numbers stay editable measures.",
    back: "Back to Templates",
    stepper: {
      label: "Install steps",
      compact: "Step {current} of {total}",
      completed: "completed",
      upcoming: "not started",
      steps: {
        sources: "Sources",
        review: "Review",
        done: "Done",
      },
    },
    footer: {
      back: "Back",
      continue: "Continue",
      create: "Create dashboard",
      creating: "Creating dashboard…",
    },
    sources: {
      title: "Name it and choose its sources",
      name: "Dashboard name",
      nameHelp: "Shown on the dashboard and on every screen that shows it.",
      nameMissing: "Enter a name for the dashboard.",
      label: "Sources",
      help: "Any mix works: a source you leave out just leaves its numbers out. {count, plural, =0 {None chosen} one {# chosen} other {# chosen}}, at most {max}.",
      tooMany: "Choose at most {max} sources: one dashboard reads up to {max}.",
      none: "Choose at least one source.",
      noneReady: "Finish setting up a source first.",
      row: "{connector} · {count, plural, one {# resource} other {# resources}} · {project}",
      inProject: "Project: {name}",
      noProject: "No project",
      pending: "Setup unfinished",
      pendingReason: "Finish its setup before you can choose it.",
      finishSetup: "Finish setting up {name}",
      loading: "Loading your sources…",
      loadFailed: "Your sources could not be loaded.",
      retry: "Try again",
      emptyTitle: "Connect a source first",
      emptyText:
        "The Developer portfolio reads Railway, Vercel, Hetzner Cloud, HTTP checks, PostHog, Search Console, App Store Connect or Google Play. Add one as a source, then come back here through Templates and Developer portfolio.",
      emptyNoRole:
        "The Developer portfolio reads Railway, Vercel, Hetzner Cloud, HTTP checks, PostHog, Search Console, App Store Connect or Google Play. A workspace editor, admin or owner can add one as a source.",
      addSource: "Add source",
    },
    review: {
      title: "Check and create",
      facts: {
        name: "Dashboard",
        sources: "Sources",
        slides: "Slides",
      },
      source: "{name} ({connector})",
      slidesProjects: "An overview, then one slide per project: {projects}",
      slidesOverview:
        "The overview only: none of the chosen sources is in a project.",
      slidesNoProject: "Sources without a project count in the overview only.",
      creates: "What creating it does",
      createsDashboard:
        "Creates the dashboard “{name}” and, in Data & measures, its preparations and measures, published so the numbers show at once.",
      createsReads:
        "Reads what the chosen sources already collect; nothing changes in the sources themselves.",
      createsScreens:
        "Changes no screen: the dashboard shows on a screen only once you show it there.",
      createsUndo:
        "They are yours to change: the products and their slides from Templates, a resource's project in the links table under Data, the slides and widgets in the Studio. Deleting the dashboard from its page keeps the data.",
      issues: "Before you create it",
      issueName: "Enter a name for the dashboard.",
      blocked:
        "{count, plural, one {Fill in # item first.} other {Fill in # items first.}}",
      failed: "The dashboard could not be created",
      failedText: "Your choices are kept. {reason}",
      openDashboards: "Open dashboards",
      newSetup: "Start a new setup",
    },
    done: {
      title: "{name} is ready",
      text: "The dashboard has its overview and slides. Add a product to give its app, website, services and checks a slide of their own. No screen shows it yet: show it on one whenever you like.",
      omitted:
        "A dashboard shows at most 12 slides and 48 data widgets, so these projects appear on the overview only: {projects}.",
      open: "Open dashboard",
      products: "Add products",
      another: "Install another Developer portfolio",
    },
    errors: {
      sourceUnusable:
        "{count, plural, one {{names} can no longer be used. Finish its setup, or install from the other sources.} other {{names} can no longer be used. Finish their setup, or install from the other sources.}}",
      sourceGone:
        "A source you chose was deleted meanwhile. Check the sources and continue.",
    },
  },
  /** A Developer Portfolio's products (#879; stage 3, plan Task 25). */
  developerProducts: {
    title: "Products",
    breadcrumbLabel: "Where you are",
    templates: "Templates",
    description:
      "{count, plural, one {# product, each with its own slide} other {# products, each with its own slide}}",
    add: "Add product",
    tableLabel: "Products",
    product: "Product",
    sourceColumn: "{connector} · {source}",
    noResource: "None",
    archived: "Archived: its slide stays until you unlink it",
    archivedReason:
      "This project is archived: restore it in the workspace settings to change or rename it. Unlinking still works.",
    cannotRename: "Your role can’t rename projects.",
    busyReason: "Wait until the dashboards are updated.",
    leaveRunning:
      "The dashboards are still being updated. Leave anyway? You won’t see here how it ends.",
    menuLabel: "Actions for {name}",
    change: "Change",
    rename: "Rename",
    unlink: "Unlink",
    emptyTitle: "No products yet",
    emptyDescription:
      "A product is a workspace project with what belongs to it in each source: its app, website, services and checks. Each one gets its own slide.",
    productGone:
      "That product isn’t linked to this dashboard (any more), or it is archived.",
    unlinkTitle: "Unlink “{name}”?",
    unlinkText:
      "Its slide leaves the dashboards when they are updated, and its resources are free to link again. The project itself stays.",
    unlinkStores:
      "In the App Portfolio, the product that joins its apps is dissolved too: each app is its own product again.",
    unlinkConfirm: "Unlink",
    discardTitle: "Discard your changes?",
    discardText: "What you chose here is lost.",
    flyout: {
      addTitle: "Add product",
      editTitle: "Change {name}",
      addDescription: "A project and what belongs to it in each source.",
      editDescription: "What belongs to it in each source.",
      project: "Project",
      projectNew: "A new project",
      projectExisting: "A project of this workspace",
      projectName: "Name",
      projectPick: "Project",
      projectSearch: "Search projects",
      projectNone: "No project matches.",
      projectTaken:
        "A project of that name exists: choose it under “A project of this workspace”.",
      nameMissing: "Name the product first.",
      cannotCreate:
        "Your role can’t create projects: choose a project of this workspace.",
      resources: "What belongs to it",
      resourcesHelp:
        "Pick one per source, or none. Suggestions come first from a matching website domain, then from a matching name; check each one.",
      resourceSearch: "Search",
      resourceNone: "Nothing matches.",
      currentMembers: "As it is: {names}",
      resourceIn: "Now in {project}",
      suggestedDomain: "Suggested: the same website domain.",
      suggestedName: "Suggested: named like the product.",
      alsoStores: "Link its apps as one product in the App Portfolio too",
      saveHelp:
        "Saving links them and prepares the updated dashboards when nothing in them needs a decision; you confirm once before they go on your screens.",
      save: "Add product",
      saveChanges: "Save changes",
      nothingChosen: "Pick at least one resource first.",
      nothingChanged: "Change a source first.",
    },
    renameFlyout: {
      title: "Rename {name}",
      description:
        "Renames the workspace project, its slide and, where its apps are linked, the App Portfolio product.",
      name: "Name",
      save: "Rename",
      nameMissing: "Type a name first.",
      nameSame: "Type a new name first.",
    },
    notice: {
      working: "Saving and updating the dashboards…",
      saved: "Saved.",
      unlinked: "{name} is unlinked.",
      needYou:
        "{count, plural, one {One dashboard update needs you.} other {# dashboard updates need you.}}",
      notLinked:
        "{count, plural, one {The apps of one App portfolio were not linked.} other {The apps of # App portfolios were not linked.}}",
      ready:
        "{count, plural, one {One updated dashboard is ready to publish.} other {# updated dashboards are ready to publish.}}",
      upToDate: "The dashboards were already up to date.",
      publishing: "Publishing the updated dashboards…",
      published: "The updated dashboards are published.",
      notSwitched:
        "{count, plural, one {Put it on your screens from its update.} other {Put them on your screens from their updates.}}",
      publishStopped:
        "{count, plural, one {One dashboard update stopped before the end.} other {# dashboard updates stopped before the end.}}",
      failed: "Not saved: {message}",
      stale:
        "Not saved: the products changed meanwhile (another tab, or the links table under Data).",
    },
    lastChange: {
      title: "Last change",
      description: "What the last change did in each dashboard.",
      clear: "Clear",
      state: {
        working: "Working",
        upToDate: "Up to date",
        ready: "Ready to publish",
        onScreens: "On your screens",
        published: "Published",
        needsYou: "Needs you",
        failed: "Not linked",
      },
      preparing: "Preparing the dashboard update…",
      publishing: "Publishing and switching the screens…",
      store: "Its apps are the product “{product}”.",
      storeUnlinked: "Its apps are unlinked.",
      storeFailed: "The apps were not linked ({message}).",
      upToDate: "The dashboard was already up to date.",
      onScreens: "The updated dashboard is on your screens.",
      copyReady:
        "The updated dashboard is ready; put it on your screens from its update.",
      ready: "The update is prepared as drafts; nothing is published yet.",
      drafts:
        "The update touches a draft of yours that is not published; review it there.",
      decisions: "The update needs a decision from you.",
      stopped: "The update stopped before the end.",
      conflict: "The update could not be applied; open it to try again.",
    },
    decision: {
      one: "{install}: the dashboard update needs you",
      several: "{count} dashboard updates need you",
      open: "Open the update",
      openOf: "Open the update of {install}",
    },
    publish: {
      title: "Publish and put the updated dashboards on your screens?",
      titleNoSwap: "Publish the updated dashboards?",
      description:
        "{count, plural, one {One dashboard update is ready.} other {# dashboard updates are ready.}} Each lists what publishing changes.",
      nothing: "Nothing to publish, only the dashboard changes.",
      confirm: "Publish and switch",
      confirmNoSwap: "Publish",
      later: "Not now",
    },
  },
  dashboardsPage: {
    description:
      "{count, plural, =0 {No dashboards yet} one {# dashboard} other {# dashboards}}",
    descriptionInProject:
      "{count, plural, =0 {In {project}} one {# dashboard in {project}} other {# dashboards in {project}}}",
    activeProjectMeta: "In {project}",
    newDashboard: "New dashboard",
    newGone: "That way to start a dashboard doesn’t exist.",
    list: "Dashboards",
    tilesLabel: "Show",
    tiles: {
      all: "All",
      onscreens: "On screens",
      notshown: "Not shown",
      update: "Update available",
      archived: "Archived",
    },
    tileDescriptions: {
      all: "Every dashboard here",
      onscreens: "Shown by at least one screen",
      notshown: "On no screen yet",
      update: "Their template has a newer version",
      archived: "Kept while their updated copy is on screens",
    },
    loading: "Loading dashboards…",
    toolbarLabel: "Find dashboards",
    searchLabel: "Search dashboards",
    searchPlaceholder: "Search by name",
    clearSearch: "Clear search",
    sortLabel: "Sort by",
    sort: { changed: "Last changed", name: "Name", screens: "Screens" },
    count: "{count, plural, one {# dashboard} other {# dashboards}}",
    countOf: "{shown} of {total}",
    card: {
      archivedOther: "Archived by a template update. It is read-only.",
      description:
        "{count, plural, one {# slide} other {# slides}} · Changed {time}",
      onScreens: "{count, plural, one {On # screen} other {On # screens}}",
      notShown: "Not shown",
      archived: "Archived",
    },
    moreActions: "More actions",
    browseTemplates: "Browse templates",
    installsFailed: {
      title: "Template updates could not be loaded",
      text: "Every dashboard is listed; which template has an update, and the way back for archived ones, show again once they load. Reload the page to try again.",
    },
    /** The dashboard page of an archived dashboard, the installs unread. */
    installsFailedArchived: {
      title: "Template updates could not be loaded",
      text: "This dashboard is archived; the way to its update shows again once they load. Reload the page to try again.",
    },
    menuLabel: "Actions for {name}",
    menu: {
      open: "Open",
      studio: "Open in Studio",
      screens: "Show on screens",
      tv: "TV mode",
      duplicate: "Duplicate",
      delete: "Delete",
      switchBack: "Switch back",
    },
    duplicating: "Duplicating {name}…",
    duplicated: "{name} is duplicated.",
    open: "Open",
    deleting: "Deleting {name}…",
    deleteTitle: "Delete “{name}”?",
    deleteOnScreens:
      "{count, plural, one {The screen that shows it will show nothing.} other {The # screens that show it will show nothing.}} This can’t be undone.",
    deleteNotShown: "No screen shows it. This can’t be undone.",
    deleteScreensUnknown:
      "Any screen that shows it will show nothing. This can’t be undone.",
    deleteConfirm: "Delete dashboard",
    deleted: "{name} is deleted.",
    empty: {
      title: "No dashboards yet",
      text: "A dashboard is a set of slides with your numbers that runs on your screens. Start one blank or from your sources.",
      readOnly:
        "Nobody has made a dashboard in this workspace yet. Your role can view dashboards, not make them.",
      hiddenInArchived:
        "{count, plural, one {# dashboard is in an archived project.} other {# dashboards are in archived projects.}}",
    },
    emptyProject: {
      title: "No dashboards in {project} yet",
      text: "Dashboards of other projects show under All projects in the menu.",
      readOnly:
        "Dashboards of other projects show under All projects in the menu. Your role can view dashboards, not make them.",
    },
    filteredTitle: "No dashboards match",
    filteredDescription: "Try another name or show all dashboards.",
    clearFilters: "Clear filters",
    projects: {
      summary: "Manage projects",
      overview:
        "Projects: {active, plural, =0 {none active} other {# active}}{archived, plural, =0 {} other { · # archived}}.",
      archived: "Archived",
      savedTo: "Saved to {name}",
      savedNone: "Saved: no project",
      project: "Project",
      noProject: "No project",
    },
  },
  showOnScreens: {
    title: "Show on screens",
    description: "Choose the screens that show {name}.",
    intro:
      "A screen shows one dashboard at a time: ticking one here replaces what it shows now.",
    screens: "Screens",
    loading: "Loading screens…",
    loadFailed: "The screens could not be loaded",
    empty: {
      title: "No screens yet",
      text: "A screen is a TV, kiosk or tablet that shows a dashboard. Pair one, and it can show {name}.",
      pair: "Pair a screen",
    },
    row: {
      showsOther: "Shows {name} now",
      showsAnother: "Shows another dashboard now",
      showsNone: "Shows no dashboard now",
      leaves: "Shows no dashboard once saved",
    },
    limitRemoved: "Its limit to {limit} is removed",
    save: "Save",
    saveCount:
      "{count, plural, =0 {Show on no screen} one {Show on # screen} other {Show on # screens}}",
    saving: "Changing the screens of {name}…",
    saved:
      "{count, plural, =0 {{name} is on no screen now} one {{name} is on # screen now} other {{name} is on # screens now}}",
    partial:
      "{done} of {total, plural, one {# screen} other {# screens}} changed",
    willShow: "{screen} will show {dashboard}",
    willShowNone: "{screen} will show no dashboard",
    outstanding: "Not saved yet: {list}. Save again to try.",
    nothingLeft: "Nothing is left to save: the screens are as you chose.",
    unread:
      "The screens could not be read again, so this list may be out of date. Save again reads it first.",
    repeated: "Changing {name} failed again for the same reason",
    repeatedText:
      "Saving again will not help now. Change your choice, or close and try later.",
    revoked: "Revoked meanwhile, so left out: {names}",
    gone: {
      title: "{name} was archived or deleted meanwhile",
      text: "Its screens can’t be chosen here any more. Screens changed before that stay changed.",
    },
    discardTitle: "Discard your choice of screens?",
    discardText: "The screens keep showing what they show now.",
    notFound: "That dashboard doesn’t exist any more.",
    noAccess: "Only owners and admins choose which screens show a dashboard.",
  },
  storeUpdate: {
    badge: "Update available",
    studioAvailable: "The template has an update for this dashboard.",
    studioCopy:
      "This is the updated copy. Compare it with the original, then use it on your screens.",
    studioArchivedCopy:
      "This updated copy is archived because you switched back. Swap it in again from the update page.",
    studioArchived:
      "Archived while its updated copy is on your screens. Switch back to use and edit it again.",
    review: "Review the update",
    changeApps: "Change apps",
    openUpdate: "Open the update",
    dataBanner: "Template update for {name}",
    dataProgress:
      "{count, plural, one {# draft from the template update waits to be published.} other {# drafts from the template update wait to be published.}}",
    dataMark: "Update",
    copyChip: "Updated copy",
    progressChip: "Update in progress",
    /** What an update calls for (updateAction), wherever it is offered. */
    actions: {
      review: "Review update",
      continue: "Continue update",
    },
    previousUpdate: "Previous update: switch back or use it again",
    bulk: {
      label:
        "{count, plural, one {# part proposed for removal} other {# parts proposed for removal}}",
      removeAll: "Remove all suggested",
      keepAll: "Keep all",
    },
    withWidgets:
      "{count, plural, one {Decided with its widget: {names}} other {Decided with its # widgets: {names}}}",
    title: "Update {name}",
    back: "Back to templates",
    versions: "Template version {from} → {to}",
    appsChanged:
      "Template version {version}: the app slides follow your apps and their settings.",
    unavailableTitle: "Updates aren’t available for this dashboard",
    unavailable:
      "It was set up before templates had versions, and a store connection it used was deleted since, so netrics can’t tell your changes from the template’s. The dashboard keeps working as it is.",
    upToDate: "This dashboard is up to date with its template.",
    scopeIntro:
      "Nothing changes until you say so. The parts that follow from your apps are regenerated from your apps; we only ask where you edited them. Data changes become drafts you publish in data settings; a new app filter arrives as an updated dashboard copy you compare before it goes on your screens.",
    intro:
      "Nothing changes until you say so. Data changes become drafts you publish in data settings. Dashboard changes arrive as an updated copy you compare before it goes on your screens; your original is archived, so you can switch back.",
    reviewTitle: "Review the changes",
    stepper: {
      label: "Update steps",
      compact: "Step {current} of {total}",
      finished: "Every step done",
      done: "done",
      upcoming: "not yet",
      review: "Review",
      publish: "Publish",
      copy: "Copy",
      compare: "Compare",
      switch: "Switch screens",
    },
    issues: {
      title: "Before you continue",
      decide: "Choose what happens to {item} in {record}.",
      detach: "Confirm that {record} is detached.",
    },
    steps: {
      label: "Progress",
      publish: "Publish the data drafts",
    },
    summary: {
      measures: {
        changed:
          "{count, plural, one {# measure changed} other {# measures changed}}",
        added:
          "{count, plural, one {# measure added} other {# measures added}}",
        removed:
          "{count, plural, one {# measure removed} other {# measures removed}}",
      },
      steps: {
        changed:
          "{count, plural, one {# step changed} other {# steps changed}}",
        added: "{count, plural, one {# step added} other {# steps added}}",
        removed:
          "{count, plural, one {# step removed} other {# steps removed}}",
      },
      widgets: {
        changed:
          "{count, plural, one {# widget changed} other {# widgets changed}}",
        added: "{count, plural, one {# widget added} other {# widgets added}}",
        removed:
          "{count, plural, one {# widget removed} other {# widgets removed}}",
      },
      changed: "{count} changed",
      added: "{count} added",
      removed: "{count} removed",
      conflicts:
        "{count, plural, one {# needs your choice} other {# need your choice}}",
      removals: "{count} proposed for removal",
      none: "No changes to measures, steps or widgets",
    },
    scopeNote:
      "{count, plural, one {# part follows your app selection} other {# parts follow your app selection}} (the combined app data and the app filter). They are regenerated from your apps, not reviewed.",
    groups: {
      choose: "Your choice",
      removal: "Proposed for removal",
      template: "From the template",
      customer: "Kept from you",
    },
    kinds: {
      preparation: "Preparation",
      model: "Measures",
      dashboard: "Dashboard",
    },
    newRecord: "New in this version",
    unpublishedDraft: "Includes your unpublished changes",
    useTemplate: "Use the template’s version",
    keepMine: "Keep mine",
    remove: "Remove",
    keep: "Keep",
    detach: "Detach (kept in Data & measures)",
    templateValue: "Template: {text}",
    yourValue: "Yours: {text}",
    absent: "removed",
    change: { added: "added", changed: "changed", removed: "removed" },
    why: {
      both: "You and the template both changed this.",
      templateRemoved: "The template removed this; you had changed it.",
      customerRemoved: "You removed this; the template changed it.",
      bothAdded: "You and the template both added this, differently.",
      removedDataset:
        "Taking the template’s version brings back {dataset}, which you removed from these measures.",
      removedDatasetUnknown:
        "Taking the template’s version brings back data you removed from these measures.",
      scopeRemoval:
        "This connection is no longer part of the dashboard. Its preparation is detached from the template and stays in Data & measures with your changes; it is never deleted.",
      proposeRemoval:
        "The new template no longer has this. You never changed it: remove it, or keep it as yours.",
    },
    item: {
      measure: "Measure {name} · {how}",
      dimension: "Dimension {name}",
      step: "{type} · {name}",
      stepUnnamed: "{type}",
      output: "Result {name}",
      relationship: "A relationship between datasets",
      widget: "Widget {title} · {type}",
      widgetUntitled: "{type} widget",
      filter: "Shared filter {name}",
      slide: "Slide {name}",
      slideUntitled: "A slide",
      setting: "Dashboard setting {name}",
      formula: "formula",
      rolling: "rolling window",
      period_offset: "earlier period",
      other: "calculated",
    },
    widgetTypes: {
      measure: "Measure",
      metric: "Metric",
      line: "Line chart",
      bar: "Bar chart",
      table: "Table",
      compare: "Comparison",
      gauge: "Gauge",
      image: "Image",
      text: "Text",
      clock: "Clock",
      status: "Status",
      countdown: "Countdown",
      review: "Review",
      widget: "Widget",
    },
    changes: {
      column: {
        added: "{count, plural, one {# new column} other {# new columns}}",
        changed:
          "{count, plural, one {# changed column} other {# changed columns}}",
        removed:
          "{count, plural, one {# column removed} other {# columns removed}}",
      },
      step: {
        added:
          "{count, plural, one {# new processing step} other {# new processing steps}}",
        changed:
          "{count, plural, one {# changed processing step} other {# changed processing steps}}",
        removed:
          "{count, plural, one {# processing step removed} other {# processing steps removed}}",
      },
      result: {
        added: "{count, plural, one {# new result} other {# new results}}",
        changed:
          "{count, plural, one {# changed result} other {# changed results}}",
        removed:
          "{count, plural, one {# result removed} other {# results removed}}",
      },
      measure: {
        added: "{count, plural, one {# new measure} other {# new measures}}",
        changed:
          "{count, plural, one {# changed measure} other {# changed measures}}",
        removed:
          "{count, plural, one {# measure removed} other {# measures removed}}",
      },
      dimension: {
        added:
          "{count, plural, one {# new dimension} other {# new dimensions}}",
        changed:
          "{count, plural, one {# changed dimension} other {# changed dimensions}}",
        removed:
          "{count, plural, one {# dimension removed} other {# dimensions removed}}",
      },
      widget: {
        added: "{count, plural, one {# new widget} other {# new widgets}}",
        changed:
          "{count, plural, one {# changed widget} other {# changed widgets}}",
        removed:
          "{count, plural, one {# widget removed} other {# widgets removed}}",
      },
      slide: {
        added: "{count, plural, one {# new slide} other {# new slides}}",
        changed:
          "{count, plural, one {# changed slide} other {# changed slides}}",
        removed:
          "{count, plural, one {# slide removed} other {# slides removed}}",
      },
      filter: {
        added:
          "{count, plural, one {# new shared filter} other {# new shared filters}}",
        changed:
          "{count, plural, one {# changed shared filter} other {# changed shared filters}}",
        removed:
          "{count, plural, one {# shared filter removed} other {# shared filters removed}}",
      },
      other: {
        added: "{count, plural, one {# other change} other {# other changes}}",
        changed:
          "{count, plural, one {# other change} other {# other changes}}",
        removed:
          "{count, plural, one {# other change} other {# other changes}}",
      },
      fromTemplate: "From the template: {changes}",
      kept: "{count, plural, one {Your own change stays as it is.} other {Your # own changes stay as they are.}}",
      details: "Show the changes in detail ({count})",
      times: "×{count}",
    },
    confirm: {
      cancel: "Cancel",
      swapTitle: "Use the updated dashboard?",
      swapBackTitle: "Switch back to your original?",
      closeTitle: "Stop this update?",
    },
    decided: "{done} of {total} decided",
    apply: "Apply as drafts",
    applying: "Applying…",
    applyReason:
      "{count, plural, one {Decide on # more item first.} other {Decide on # more items first.}}",
    applyReasonFailed: "The update couldn’t be loaded. Try again first.",
    nothingToDecide: "Nothing needs your choice.",
    reloaded:
      "The update changed since you opened it, so the review was reloaded. Check your choices, then apply again.",
    loading: "Loading the update…",
    retry: "Try again",
    done: {
      applied: "Applied as drafts. Publish them next.",
      published: "Every draft is published.",
      copy: "Updated copy created. Compare it in Studio next.",
      swap: "Screens moved to the updated dashboard.",
      swapBack: "Screens moved back to your original.",
      close: "Update stopped. Its drafts stay as normal drafts.",
    },
    progress: {
      confirmSwapUnknown:
        "Move every screen that shows the original to the updated dashboard? The original is archived, and you can switch back.",
      confirmSwapBackUnknown:
        "Move every screen that shows the updated copy back to your original? The updated copy is archived, and you can use it again.",
      viewArchivedCopy: "View the archived updated copy",
      confirmSwap:
        "{count, plural, =0 {Use the updated dashboard? No screen shows the original yet.} one {Move # screen ({screens}) to the updated dashboard?} other {Move # screens ({screens}) to the updated dashboard?}} The original is archived, and you can switch back.",
      confirmSwapBack:
        "{count, plural, =0 {Switch back to your original?} one {Move # screen ({screens}) back to your original?} other {Move # screens ({screens}) back to your original?}} The updated copy is archived, and you can use it again.",
      publishIntro:
        "Publish all drafts in the order listed, after one look at what depends on them; each one reads the drafts above it. Or open a draft in data settings to preview and publish it there.",
      publishAll: "Publish all in order",
      publishingAll: "Publishing…",
      publishAllName:
        "{count, plural, one {the draft of this update} other {the # drafts of this update}}",
      publishFailed: "Publishing stopped at {name}",
      publishDone:
        "{count, plural, =0 {No draft above it is published.} one {The draft above it is published.} other {The # drafts above it are published.}}",
      publishFix: "Fix it in data settings, then publish the rest.",
      publishAgain: "Publish all in order again to review what changed.",
      publishedAll:
        "Every draft is published, and your data reads them now. Nothing is left to do here.",
      noDrafts: "This update changes no data.",
      draftsLabel: "Drafts of this update, in publishing order",
      columns: { item: "Draft", kind: "Kind", state: "State" },
      published: "Published",
      draft: "Not published yet",
      stale: "Needs publishing again",
      staleDetail:
        "It was published before the drafts above it and still reads their earlier versions.",
      openDraft: "Open in data settings",
      busyReason: "Wait until the step that is running is done.",
      stepDone: "Done",
      liveOriginal: "Your screens show the original.",
      checkAgain: "Check again",
      copyWaiting:
        "Publish every draft first: the updated dashboard shows published data only.",
      createCopy: "Create the updated dashboard",
      creating: "Creating…",
      copyHint:
        "A copy of {name} with the template’s changes and your choices. It is on no screen until you use it.",
      copyCreated: "Updated copy created.",
      noDashboards: "This update doesn’t change any dashboard.",
      openCopy: "Open the updated copy in Studio",
      openOriginal: "Open the original",
      afterCopy: "Available once the updated dashboard exists.",
      compareHint:
        "Compare the copy with your original. Edits you make to the copy are kept.",
      screens:
        "{count, plural, =0 {No screen shows this dashboard yet.} one {Moves # screen: {screens}} other {Moves # screens: {screens}}}",
      swap: "Use it on my screens",
      switchScreens:
        "{count, plural, =0 {Use the updated dashboard} one {Switch # screen} other {Switch # screens}}",
      swapping: "Moving screens…",
      swapHint:
        "Every screen moves in one step. The original is archived, not deleted.",
      swapCannot: "A workspace admin or owner can move screens.",
      copyCannot:
        "A workspace editor, admin or owner can create the updated dashboard.",
      swapped:
        "The updated dashboard is on your screens. The original is archived.",
      switchBack: "Switch back",
      switchingBack: "Switching back…",
      switchBackHint:
        "Puts your original back on every screen and archives the updated copy.",
      switchedBack:
        "Your original is back on your screens. The updated copy is archived.",
      swapAgain: "Use the updated dashboard again",
      scopeProblems:
        "No screen moved: {screens} {count, plural, one {has a fixed scope} other {have a fixed scope}} the updated dashboard can’t show. Change the scope in Screens, then try again.",
      reviewChanged:
        "Your dashboard changed since you reviewed the update. Stop this update and review it again to decide on these items:",
      close: "Stop this update",
      closing: "Stopping…",
      closeConfirm:
        "Stop this update? Its data drafts stay as normal drafts, and nothing on your screens changes.",
      recreate: "Create the copy again",
      discardEdits: "Discard my edits to the copy and create it again",
      doneTitle: "Update finished",
      doneOnScreens:
        "Every step is done. Switch back below at any time to put your original on the screens again.",
      closeUpdate: "Close update",
      unmergeable:
        "The updated dashboard can’t be made with these widgets: {names}. Stop this update, then review it again and keep your version of them.",
      unmergeableData:
        "{name} can’t be updated with these choices: {names}. Choose differently for them, then apply again.",
    },
  },
  /** The Templates index (spec "Templates", plan Task 21). */
  templatesPage: {
    title: "Templates",
    description:
      "Start a dashboard from a template, and keep the ones you installed up to date.",
    start: {
      title: "Start from a template",
      label: "Templates to start from",
    },
    roleCannot:
      "A workspace editor, admin or owner can start dashboards from templates.",
    cards: {
      /** A template whose source the workspace does not have yet. */
      needsSource: "Needs a source",
      installed: "{count, plural, one {# installed} other {# installed}}",
      /** Its only sources of the kind are not set up yet. */
      setupPending: "Setup unfinished",
      finishSetup: "Finish setting up {source} first.",
      stores: {
        description:
          "Downloads, proceeds and ratings from App Store Connect or Google Play.",
        connectFirst: "Add App Store Connect or Google Play as a source first.",
      },
      developer: {
        description:
          "Uptime, deploys, spend and users from your hosting and analytics, with a slide per project.",
        connectFirst: "Add a hosting, uptime or analytics source first.",
      },
      overview: {
        title: "Overview",
        description: "One slide per connected source.",
        connectFirst: "Add a source first.",
      },
      brand: {
        title: "Brand",
        description:
          "An app or site from your sources, with its icon and colour.",
        connectFirst: "Add a source with an app or site first.",
      },
      blank: {
        title: "Blank",
        description: "One empty slide in the format you choose.",
      },
    },
    retry: "Try again",
    installed: {
      title: "Installed",
      summary:
        "{count, plural, one {# installed} other {# installed}}{updates, plural, =0 {} one { · # needs you} other { · # need you}}",
    },
    table: {
      label: "Installed templates",
      name: "Name",
      template: "Template",
      dashboards: "Dashboards",
      status: "Status",
    },
    status: {
      upToDate: "Up to date",
      update: "Update available",
      progress: "Update in progress",
      problem: "Problem",
    },
    /** A row that needs the person, above the table. */
    attention: {
      update: "{name} has an update to review",
      progress: "{name} has an update in progress",
      /** Several installs: how many, each then a link of its own. */
      several:
        "{count, plural, one {# template has an update for you} other {# templates have an update for you}}",
      /** An update action named with its install. */
      actionLabel: "{action}: {name}",
    },
    menuLabel: "Actions for {name}",
    menu: {
      changeApps: "Change apps",
      products: "Products",
      openDashboard: "Open dashboard",
    },
    empty: "Nothing installed yet.",
    /** What could not be read: one Banner (or a line under another). */
    unread: {
      title: "Part of this page could not be loaded",
      text: "{parts} could not be loaded. Every template is shown, and every install that was read is listed. Try again in a moment.",
      line: "{parts} could not be loaded.",
      sources: "your sources",
      stores: "the installed App portfolios",
      developer: "the installed Developer portfolios",
    },
  },
  /** The dashboard page's and the Studio's shared filter bar (stage 5, Task 18). */
  filterBar: {
    label: "Filters",
    summary: "{name}: {value}",
    all: "All",
    count: "{count, plural, one {# value} other {# values}}",
    range: "{from} – {to}",
    open: "…",
    reset: "Reset filters",
    done: "Done",
    filters: "Filters",
    filtersSet: "Filters ({count})",
    sheetDescription:
      "Preview values: they change what this page shows, not the dashboard.",
    close: "Close",
    fixedScope: "A fixed scope also applies.",
  },
  /** The dashboard page's slide tabs in screen view (stage 5, Task 18). */
  slideTabs: {
    label: "Slides",
    hidden: "(hidden)",
    fullScreen: "Full screen",
    exitFullScreen: "Exit full screen",
    empty: "This slide has no widgets yet.",
  },
  /**
   * A format's device, short enough for a card in two columns: New
   * dashboard's format cards and the Studio's format tabs (one source,
   * #1220).
   */
  formatNames: {
    "16x9": "TV",
    "9x16": "Portrait",
    "21x9": "Ultra-wide",
    "4x3": "Classic",
    "3x4": "Tablet",
    scroll: "Phone",
  },
  /**
   * The "New dashboard" flyout of the Dashboards list (spec "Create
   * dashboard"; the flyout's title is dashboardsPage.newDashboard).
   */
  createDashboard: {
    inProject: "Starts in {project}",
    startWith: "Start with",
    choices: {
      blank: {
        title: "Blank",
        description: "One empty slide in the format you choose.",
      },
      overview: {
        title: "Overview",
        description: "One slide per connected source.",
      },
      brand: {
        title: "Brand",
        description: "An app or site with its icon and colour.",
      },
    },
    format: "Screen format",
    formatLabel: "{name}, {ratio}",
    formatHelp:
      "The format you design in. Every other format is laid out from it automatically, and you can change it later in the Studio.",
    templateFormat:
      "Templates start in TV format (16:9) and are laid out automatically for every other format.",
    loadingSources: "Loading your sources…",
    loadFailed: "Your sources could not be loaded.",
    retry: "Try again",
    overviewFrom: "From {sources}. Only what is connected is shown.",
    overviewEmpty: {
      title: "Connect a source first",
      text: "The Overview shows the numbers of your connections.",
    },
    brandEmpty: {
      title: "No apps or sites yet",
      text: "They appear once a connection has synced.",
    },
    addSource: "Add source",
    appOrSite: "App or site",
    chooseApp: "Choose an app or site",
    searchApps: "Search apps and sites",
    noAppMatches: "No app or site matches",
    appGone: "No longer available",
    noIcon: "No icon available; you can upload a logo in the Studio.",
    iconSlow:
      "The icon took too long; the theme’s accent colour is used. You can add a logo in the Studio.",
    accent: "Accent colour",
    pickAccent: "Pick accent colour",
    accentInvalid: "Enter a colour as #rrggbb.",
    accentFromIcon: "From the icon, {ratio}:1 on the theme.",
    accentChosen: "{ratio}:1 on the theme.",
    accentBelowAa:
      "{ratio}:1 on the theme, below AA: hard to read from a distance.",
    themeAccent: "The theme’s accent colour is used.",
    tooLowContrast:
      "Too hard to read on a TV: {ratio}:1, at least 3:1 is needed.",
    name: "Name",
    placeholders: {
      blank: "e.g. Sales",
      overview: "Default: Overview",
      brand: "Default: the app’s name",
    },
    nameRequired: "Give the dashboard a name.",
    nameTooLong: "Use at most 100 characters.",
    create: "Create dashboard",
    reasons: {
      loading: "Your sources are still loading.",
      loadFailed: "Your sources could not be loaded.",
      noSource: "Connect a source first.",
      chooseApp: "Choose an app or site first.",
      fetchingIcon: "Fetching the app icon…",
      readingColour: "Reading the icon’s colour…",
      accentInvalid: "Enter the accent colour as #rrggbb.",
      tooLow: "Choose an accent colour that is easier to read.",
    },
    created: {
      title: "{name} is created",
      text: "Opening it in the Studio took longer than expected. Open it from here, or close this to start another dashboard.",
      open: "Open {name}",
    },
    failed: "The dashboard could not be created",
    discardTitle: "Discard this dashboard?",
    discardText: "What you entered is not saved.",
  },
  /**
   * The App Portfolio install wizard (stage 3, plan Task 22): Sources,
   * Scope, Products, Review, Done.
   */
  storeInstall: {
    title: "Install App portfolio",
    description:
      "Downloads, proceeds and store ratings of your apps on one dashboard, with shared filters and measures you can edit.",
    back: "Back to Templates",
    stepper: {
      label: "Install steps",
      compact: "Step {current} of {total}",
      completed: "completed",
      upcoming: "not started",
      steps: {
        sources: "Sources",
        scope: "Scope",
        products: "Products",
        review: "Review",
        done: "Done",
      },
    },
    footer: {
      back: "Back",
      continue: "Continue",
      create: "Create dashboard",
      creating: "Creating dashboard…",
    },
    sources: {
      title: "Name it and choose its sources",
      name: "Dashboard name",
      nameHelp: "Shown on the dashboard and on every screen that shows it.",
      nameMissing: "Enter a name for the dashboard.",
      label: "Store sources",
      help: "Each source can hold many apps. Data already collected stays, even for a source you leave out.",
      none: "Choose at least one source.",
      noneReady: "Finish setting up a source first.",
      appsKnown:
        "{connector} · {count, plural, =0 {no apps known yet} one {# app known} other {# apps known}}",
      pending: "Setup unfinished",
      pendingReason: "Finish its setup before you can choose it.",
      finishSetup: "Finish setting up {name}",
      refresh: "Refresh apps",
      refreshHelp: "Asks the stores for new apps and changed names.",
      refreshed: "The app names are up to date.",
      loading: "Loading your store sources…",
      loadFailed: "Your store sources could not be loaded.",
      retry: "Try again",
      emptyTitle: "Connect a store first",
      emptyText:
        "The App portfolio reads App Store Connect or Google Play. Add one as a source, then come back here through Templates and App portfolio.",
      emptyNoRole:
        "The App portfolio reads App Store Connect or Google Play. A workspace editor, admin or owner can add one as a source.",
      addSource: "Add source",
    },
    scope: {
      title: "What the dashboard shows",
      label: "Shows",
      portfolio: "Every app of these sources",
      portfolioHelp: "An overview of all apps, then one slide per app.",
      single: "One app or linked product",
      singleHelp: "The numbers of one app, on one slide.",
      app: "App",
      appPlaceholder: "Choose an app",
      appHelp:
        "Link this app with its other stores on the next step, and the dashboard shows the whole product. Ratings stay separate for each store listing.",
      appMissing: "Choose the app the dashboard shows.",
    },
    products: {
      title: "Link the same product across stores",
      help: "Apps keep separate identities unless you link them. Link listings only when they belong to the same product; matching names are suggestions, never links on their own.",
      suggestions: "Suggested links",
      suggestion: "Link “{name}” across stores",
      moreSuggestions: "More suggestions",
      label: "Product links",
      optional: "optional",
      none: "No links: every app counts as its own product, which is right for an app in one store only.",
      card: "Product link {index}",
      name: "Product name",
      nameMissing: "Enter a name for this product.",
      apps: "Apps",
      appsSummary:
        "{count, plural, =0 {Choose apps} one {# app} other {# apps}}",
      appsMissing: "Choose at least one app.",
      appsShared: "An app here is in another link too: keep it in one.",
      add: "Add a link",
      remove: "Remove link {index}",
    },
    apps: {
      search: "Search apps by name, ID or source",
      empty:
        "No app matches. If one is missing, refresh the apps on the first step.",
      status: "{shown} of {total} apps",
      more: "Show {count} more",
      loading: "Asking the stores for apps…",
      refreshFailed:
        "Some app lists could not be refreshed. Known names are shown; check the source if an app is missing.",
      retry: "Try again",
      selectShown: "Select all shown",
      clearShown: "Clear shown",
      option: "{account} · {id}",
      optionLinked: "{account} · {id} · in another link",
    },
    review: {
      title: "Check and create",
      facts: {
        name: "Dashboard",
        sources: "Sources",
        shows: "Shows",
        links: "Product links",
        noLinks: "None",
        slides: "Slides",
      },
      showsProduct: "{name} (linked product)",
      slidesPortfolio:
        "{count, plural, one {An overview and # app slide} other {An overview and # app slides}}",
      slidesApp: "One slide for {name}",
      tooManyApps:
        "{count} apps: a dashboard shows at most 12 slides, so the first apps by name get a slide of their own and the others appear on the overview only.",
      creates: "What creating it does",
      createsDashboard:
        "Creates the dashboard “{name}” and, in Data & measures, its preparations and measures, published so the numbers show at once.",
      createsScreens:
        "Changes no screen: the dashboard shows on a screen only once you show it there.",
      createsUndo:
        "They are yours to change: the apps from Templates, the slides and widgets in the Studio, the preparations and measures in Data & measures. Deleting the dashboard from its page keeps the data.",
      allHistory:
        "It uses all collected history; its date filter narrows the period.",
      definitions: "How the numbers are counted",
      issues: "Before you create it",
      issueName: "Enter a name for the dashboard.",
      issueGroupName: "Enter a name for product link {index}.",
      issueGroupApps: "Choose the apps of product link {index}.",
      issueGroupShared:
        "Product link {index} has an app of another link: keep it in one.",
      blocked:
        "{count, plural, one {Fill in # item first.} other {Fill in # items first.}}",
      failed: "The dashboard could not be created",
      failedText: "Your choices are kept. {reason}",
      openDashboards: "Open dashboards",
      newSetup: "Start a new setup",
    },
    definitions: {
      downloads:
        "Apple: units classified as first downloads. Google: daily user installs. The store stays separate because these definitions differ.",
      proceeds:
        "Apple: units × developer proceeds per unit. Google: all signed merchant amounts, including fees, refunds and adjustments. Currencies stay separate.",
      ratings:
        "Latest score for each store listing and country, never averaged across apps or stores. Apple: score and count captured from the App Store for your storefront. Google Play: the rating from Play Console rating reports (all countries), as of the latest report day; the report has no rating count. The public Play Store listing only provides app names and artwork.",
      missing:
        "Reports can arrive late. Known values remain visible as partial; pending and missing values are not zero. Unallocated account rows remain separate from apps.",
      slides:
        "An overview slide of all apps, then one slide per app with its icon: revenue for paid apps, downloads, ratings, the latest App Store review and the linked website's visitors. Screens move through the slides on their own.",
    },
    definitionTerms: {
      downloads: "Downloads",
      proceeds: "Proceeds",
      ratings: "Ratings",
      missing: "Late and missing reports",
      slides: "Slides",
    },

    done: {
      title: "{name} is ready",
      text: "The dashboard has its slides and numbers. No screen shows it yet: show it on one whenever you like.",
      omitted:
        "A dashboard shows at most 12 slides and 48 data widgets, so these apps appear on the overview only: {apps}.",
      open: "Open dashboard",
      templates: "Back to Templates",
      another: "Install another App portfolio",
    },
    errors: {
      sourceUnusable:
        "{count, plural, one {{names} can no longer be used. Finish its setup, or install from the other sources.} other {{names} can no longer be used. Finish their setup, or install from the other sources.}}",
      sourceGone:
        "A source you chose was deleted meanwhile. Check the sources and continue.",
      scopeInvalid:
        "The app is no longer in the chosen sources. Choose the app again.",
      mappingDuplicate:
        "An app is in two links, or its source is no longer chosen. Check the links.",
    },
  },
  /** An installed App Portfolio's page (plan Task 24): tabs Apps, Products, Identity. */
  installedPortfolio: {
    breadcrumbLabel: "Breadcrumb",
    templates: "Templates",
    moreActions: "More actions",
    openDashboard: "Open dashboard",
    tabsLabel: "Parts of this App portfolio",
    tabs: { apps: "Apps", products: "Products", identity: "Identity" },
    tabLoading: "Loading {tab}…",
    unsaved:
      "The changes on this tab are not saved. Leave without saving them?",
    leaveSaving:
      "Your changes are still being saved. Leave anyway? You won’t see here whether it worked.",
    banner: {
      updateFirst:
        "The template has an update for this dashboard. Review it first, then change the apps.",
      unpublished:
        "This dashboard’s update has drafts that are not published yet. Publish them in the update, or close the update to keep them as drafts, then change the apps.",
      unavailable:
        "This App portfolio can’t be changed here: it was set up before templates had versions, and a store source it used was deleted since. Its dashboard keeps working as it is.",
      appsFollow:
        "The app slides follow the apps and settings saved here once you apply the dashboard update.",
    },
    held: {
      apps: "Its apps can’t be changed",
      products: "Its product links can’t be changed",
      identity: "Its app identity can’t be changed",
      description:
        "To show other apps, link products or set their identity, install a new App portfolio from Templates.",
      install: "Install App portfolio",
    },
    loadFailed: {
      apps: "The sources of this App portfolio could not be loaded.",
      products: "The products of this App portfolio could not be loaded.",
      identity: "The app identity could not be loaded.",
    },
    tooLarge:
      "These sources have more apps or website projects than this workspace’s row limit allows. You can still change the apps on the Apps tab, for example leave out a source.",
    retry: "Try again",
    apps: {
      sourcesHelp:
        "Add or remove store sources and choose the app the dashboard shows, without connecting anything again. Your own changes to preparations, measures and widgets stay; what follows from the apps is made again: new sources arrive as drafts, removed ones are detached and kept.",
      appHelp:
        "A linked product shows every app linked to it on the Products tab. Ratings stay separate for each store listing.",
      openSources: "Open the sources in Data",
      noApps:
        "No app matches. Refresh the apps above, or finish setting up its source.",
      reloadedDropped:
        "{count, plural, one {Your decision on {records} no longer applies: decide it again.} other {Your decisions on {records} no longer apply: decide them again.}}",
      reloadedKept: "Your decisions still apply: check them and apply again.",
      review: "Review changes",
      reviewing: "Comparing…",
      unchangedReason: "Change a source or the app first.",
      reviewTitle: "What changes",
      facts: { sources: "Sources", shows: "Shows" },
      unchanged:
        "These are the apps the dashboard already uses. Change a source or the app first.",
      edit: "Change the choices",
    },
    products: {
      title: "Link the same product across stores",
      description:
        "Apps keep separate identities until you link them. Apps on the same website or with the same name in different stores are suggested and ticked; save the ones that belong together.",
      linked: "Linked products",
      linkedDescription: "Untick a product to unlink its apps when you save.",
      none: "No apps are linked yet.",
      suggestions: "Suggested links",
      suggestion: "Link “{name}” across stores",
      suggestionDomain: "Link “{name}” across stores (same website)",
      noSuggestions: "No more apps that seem to be one product.",
      storeLine: "{store} · {account}",
      tooManyApps:
        "{count} apps with this name: link at most {max} at once in the mapping table.",
      overflow:
        "{count} suggestions: the first {max} are linked with this save, the others after.",
      notEditable: "This product’s id can’t be linked here.",
      fixedApp:
        "This dashboard shows one app, so its product links stay as they are here. Edit them in the mapping table.",
      mapping: "Edit the mapping table in Data & measures",
      save: "Save links",
      saving: "Saving links…",
      unlinkedLine:
        "{apps} · Unlinked when you save: each app goes back to its own pricing and website.",
      changedMeanwhile:
        "Someone changed {names} meanwhile, so nothing was saved. Load theirs to see the links as they are now.",
      nothingReason: "Tick a suggestion or untick a linked product first.",
      summary:
        "{link, plural, =0 {} one {Links # product.} other {Links # products.}} {unlink, plural, =0 {} one {Unlinks # product.} other {Unlinks # products.}}",
      saved: "Links are saved.",
      savedDetail: "The app slides follow once you apply the dashboard update.",
      review: "Review update",
    },
    identity: {
      useWebsite: "Use {name}",
      description:
        "The icon, paid or free, and the website of each app, for the app slides; a free app’s slide leaves revenue out. Automatic counts an app as paid while it had proceeds in the last 90 days. Saved on their own, without a review.",
      table: "App identity",
      app: "App",
      pricing: "Paid or free",
      website: "Website",
      pricingOf: "Paid or free for {name}",
      websiteOf: "Website for {name}",
      websiteSearch: "Search website projects",
      websiteEmpty: "No project matches.",
      websiteConnect:
        "To show visitors per app, connect Vercel Web Analytics first.",
      connect: "Connect Vercel Web Analytics",
      suggested: "Suggested: {name}, named like this app.",
      suggestedDomain: "Suggested: {name}, on this app’s website domain.",
      save: "Save app identity",
      saving: "Saving…",
      saved: "App identity is saved.",
      nothingReason: "Change an app’s pricing or website first.",
      empty: "No apps yet. They appear once a source has synced.",
    },
  },
} as const;
