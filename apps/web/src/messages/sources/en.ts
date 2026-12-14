/**
 * The Data area's source pages: the connector categories, Add source (its
 * connector grid and custom API cards, plan Task 19), the Connected list
 * and Sync health.
 */
export const sourcesEn = {
  sources: {
    categories: {
      all: "All",
      seo: "SEO",
      web: "Web",
      apps: "Apps",
      ads: "Ads",
      revenue: "Revenue",
      other: "Other",
    },
    customApi: {
      name: "Your own API",
      description:
        "Turn your own JSON API into a source, without writing code.",
      buildName: "Build a custom API",
      connectExistingName: "Connect an existing custom API",
      connectExistingDescription:
        "{count, plural, one {The workspace has # custom API.} other {The workspace has # custom APIs.}}",
    },
    /**
     * Add source (plan Task 19): a wizard of four steps in the URL
     * (choose, connect, pick, done), at connections/new.
     */
    addSource: {
      pageTitle: "Add source · netrics",
      title: "Add source",
      description:
        "Connect a service, and netrics syncs its data on a schedule.",
      cancel: "Cancel",
      backToSources: "Back to sources",
      back: "Back",
      stepsLabel: "Steps",
      stepOf: "Step {current} of {total}",
      stateDone: "completed",
      stateUpcoming: "not yet available",
      steps: {
        choose: "Choose source",
        connect: "Connect",
        pick: "Choose data",
        done: "Done",
      },
      projectUnassigned:
        "The project was archived while you were at the provider, so this source is not in a project. You can choose a project on its page once setup is finished.",
      // Choose
      toolbarLabel: "Filter connectors",
      searchLabel: "Search connectors",
      searchPlaceholder: "Name or what it reads",
      clearSearch: "Clear search",
      categoryLabel: "Category",
      count: "{count, plural, one {# connector} other {# connectors}}",
      countOf: "{shown} of {total}",
      gridLabel: "Connectors",
      filteredTitle: "No source matches",
      filteredDescription: "No connector matches this search and category.",
      clearFilters: "Clear filters",
      chooseHint: "Choose a source to continue.",
      continueWith: "Continue with {name}",
      standing: "{count} connected",
      standingAttention: "{count} connected, needs attention",
      preview: "Preview",
      previewDescription: "Not final yet: this connector may still change.",
      unavailable: "Not available on this instance",
      // Connect
      connectTitle: "Connect {name}",
      connectNeedsToken:
        "Paste an access token from {name}. netrics checks it with {name} before anything is saved.",
      connectNeedsTokenAndSettings:
        "Paste an access token from {name} and fill in the settings below. netrics checks them with {name} before anything is saved.",
      connectNeedsKey:
        "Add your {name} key. netrics checks it with {name} before anything is saved.",
      connectNeedsKeyAndSettings:
        "Add your {name} key and fill in the settings below. netrics checks them with {name} before anything is saved.",
      connectNeedsSettings:
        "Fill in the settings below. netrics checks them before anything is saved.",
      connectNeedsNothing:
        "Name the source. netrics checks the connection before anything is saved.",
      oauthDescription:
        "You sign in at {provider} and allow netrics read-only access to your {connector} data. netrics never sees your {provider} password. Afterwards you choose what this source reads.",
      nameLabel: "Name",
      nameDescription: "What the source is called in netrics.",
      checkAndContinue: "Check and continue",
      checkAndCreate: "Check and create",
      checkFailed: "{connector} refused the check",
      checkFailedDescription:
        "Change the sign-in or the settings it names, then check again. Nothing was saved.",
      checkError: "The check did not finish",
      checkErrorDescription:
        "netrics could not get an answer from {connector}. Try again in a moment. Nothing was saved.",
      // Pick
      pickTitle: "Choose what to sync",
      checkPassed: "{connector} accepted the sign-in.",
      resourcesLabel: "What to sync",
      resourcesDescription: "Uncheck what you do not want to sync.",
      configResources:
        "{count, plural, one {# entry from the settings, synced.} other {# entries from the settings, each synced.}}",
      noResources:
        "{connector} listed nothing to choose. Everything it has is synced.",
      selectResource: "Select at least one to sync.",
      create: "Create source",
      createFailed: "The source was not created",
      createFailedDescription:
        "Your choices are kept. Try again; if it fails again, check the sign-in on the previous step.",
      finishLater: "Finish later",
      // Done
      doneTitle: "{name} is connected",
      doneTitleMany:
        "{count, plural, one {# source is connected} other {# sources are connected}}",
      doneDescription: "netrics created the source {name} from {connector}.",
      doneDescriptionMany:
        "netrics created {count, plural, one {# source} other {# sources}} from {connector}, one for each account you chose.",
      factsLabel: "What was created",
      factSource: "Source",
      factConnector: "Connector",
      factProject: "Project",
      factProjectNone: "No project",
      doneDescriptionExisting:
        "The source {name} reads its data from {connector}.",
      factLastSync: "Last sync",
      syncDone: "Synced. Its data is on the source's page.",
      syncWaiting:
        "Waiting for its first sync. Its data shows on the source's page as it arrives.",
      factFirstSync: "First sync",
      syncStarted:
        "Started. Its data shows on the source's page as it arrives.",
      syncNotStarted:
        "Not started: {state}. The source's page says what to do.",
      openSource: "Open source",
      openSources: "Open sources",
      addAnother: "Add another source",
      buildDashboard: "Build a dashboard",
    },
    /**
     * The Connected list (spec "List page", plan Task 12): every source of
     * the workspace (or its active project), filtered by state and search.
     */
    connectedList: {
      description: "Every source this workspace syncs, and how it is doing.",
      tilesLabel: "Filter by state",
      tiles: {
        all: "All",
        healthy: "Healthy",
        attention: "Needs attention",
        setup: "Setting up",
      },
      tileDescriptions: {
        all: "Connected sources",
        healthy: "Syncing on schedule",
        attention: "Someone needs to act",
        setup: "Not synced yet",
      },
      toolbarLabel: "Filter sources",
      searchLabel: "Search sources",
      searchPlaceholder: "Name or connector",
      clearSearch: "Clear search",
      count: "{count, plural, one {# source} other {# sources}}",
      countOf: "{shown} of {total}",
      loading: "Loading sources",
      tableLabel: "Connected sources",
      columns: {
        name: "Name",
        connector: "Connector",
        status: "Status",
        lastSuccess: "Last success",
        nextSync: "Next sync",
      },
      menuLabel: "Actions for {name}",
      sortBy: {
        label: "Sort by",
        ascending: "ascending",
        descending: "descending",
      },
      menu: {
        open: "Open",
        sync: "Sync settings",
        settings: "Settings",
      },
      addSource: "Add source",
      emptyTitle: "No sources yet",
      emptyDescription:
        "Add a source, and netrics syncs its data on a schedule.",
      filteredTitle: "No sources match",
      filteredDescription: "No source matches this filter and search.",
      clearFilters: "Clear filters",
      pagesLabel: "Pages of sources",
      range: "{from}–{to} of {total}",
      previous: "Previous",
      next: "Next",
      page: "Page {page}",
      nextSyncPaused: "Paused",
      /** Results told once (QueryNotice). */
      notices: {
        deleted: "Connection deleted",
        deletedDetail:
          "The source’s data and sync history are removed. Dashboards that showed it say that the connection is gone.",
        reauthorized: "{name} reconnected",
        reauthorizedDetail:
          "Syncing resumes right away; the data collected so far is kept.",
        disconnected: "Disconnected from {name}",
        disconnectedRevoked:
          "netrics no longer has access to your {name} account.",
        disconnectedKept:
          "Access stays listed in your {name} account while other netrics connections use it.",
        keyRemoved: "Connection deleted",
        keyRemovedShared:
          "Other connections still use its key: keep it in {name} until the last of them is deleted.",
        keyRemovedSharedUnnamed:
          "Other connections still use its key: keep it at the provider until the last of them is deleted.",
      },
      /** Results that ask for something at the provider (QueryBanner). */
      banners: {
        dismiss: "Dismiss",
        oauthFailed: "Not connected to {name}",
        disconnectUnconfirmed: "Disconnected, not confirmed by {name}",
        disconnectUnconfirmedDetail:
          "To be sure netrics has no access left, remove it from the apps with access to your {name} account.",
        openPermissions: "Open {name} account permissions",
        keyRemoved: "Connection deleted",
        keyRemovedNamed:
          "netrics’ copy of its {name} key is gone, but the key stays valid until you revoke it.",
        keyRemovedUnnamed:
          "netrics’ copy of its provider key is gone, but the key stays valid until you revoke it.",
        keyRemovedAppleAds:
          "netrics’ copy of its private key is gone. Now remove the public key under Account Settings → API in Apple Ads, unless another connection uses the same key.",
        revokeAtProvider: "Revoke it at the provider",
        revokeIn: "Revoke it in {name}",
        openAppleAds: "Open Apple Ads",
      },
    },
    /**
     * The Sync health page (spec "Sync health"): every sync run of the
     * workspace, newest first, with the last 24 hours as tiles.
     */
    syncHealth: {
      description: "Every sync of this workspace's sources, newest first.",
      tilesLabel: "Filter by result",
      tiles: {
        runs: "Runs",
        sourcesFailing: "Sources failing",
        sourcesFailingDescription: "With a failed run in this period",
      },
      toolbarLabel: "Filter runs",
      rangeFilter: "Period",
      ranges: {
        "24h": "Last 24 hours",
        "7d": "Last 7 days",
        "30d": "Last 30 days",
      },
      sourceFilter: "Source",
      allSources: "All sources",
      loading: "Loading runs",
      count: "{count, plural, one {# run} other {# runs}}",
      tableLabel: "Sync runs",
      columns: {
        source: "Source",
        result: "Result",
        mode: "Mode",
        started: "Started",
        duration: "Duration",
        rows: "Rows written",
      },
      results: {
        succeeded: "Succeeded",
        failed: "Failed",
        running: "Running",
        rateLimited: "Limit reached",
      },
      modes: {
        incremental: "Incremental",
        backfill: "Backfill",
      },
      duration: {
        seconds: "{s} s",
        minutes: "{m} min {s} s",
        hours: "{h} h {m} min",
      },
      pagesLabel: "Pages of runs",
      range: "{from}–{to} of {total}",
      previous: "Previous",
      next: "Next",
      page: "Page {page}",
      noSourcesTitle: "No sources yet",
      noSourcesDescription:
        "Connect a source, and each of its syncs shows here.",
      addSource: "Add source",
      noRunsTitle: "No runs in this period",
      noRunsDescription:
        "Choose a longer period, or wait for the sources' next scheduled sync.",
      noRunsLongestDescription:
        "No source has synced in the last 30 days. Each run shows here as soon as one does.",
      filteredTitle: "No runs match",
      filteredDescription: "No run matches these filters.",
      clearFilters: "Clear filters",
    },
    /**
     * A source's page (spec "Detail page", plan Task 13): the header, the
     * one problem banner, the tabs and the Overview tab. The other tabs
     * keep the strings of `connections.*` until they are rebuilt.
     */
    connectionPage: {
      breadcrumbLabel: "Breadcrumb",
      moreActions: "More actions",
      tabsLabel: "Source sections",
      tabs: {
        overview: "Overview",
        datasets: "Datasets",
        sync: "Sync",
        settings: "Settings",
      },
      tabLoading: "Loading {tab}",
      loading: "Loading the source",
      menu: {
        reloadHistory: "Reload history",
        disconnect: "Disconnect…",
        delete: "Delete connection…",
      },
      reasons: {
        cannotUpdate:
          "Your role cannot change sources. Ask a workspace owner, admin or editor.",
        cannotDelete:
          "Your role cannot remove sources. Ask a workspace owner or admin.",
        finishSetupFirst: "Finish the setup first: nothing syncs until then.",
        signInFirst: "Sign in again first: syncing waits for it.",
        repairSignInFirst: "Repair the sign-in first: syncing waits for it.",
        reconnectFirst: "Reconnect {name} first: syncing waits for it.",
      },
      problems: {
        setupTitle: "Finish setup",
        setupDetail:
          "This source is signed in but syncs nothing until its settings are saved.",
        setupDetailCustomApi:
          "Sign in to finish the setup: nothing syncs until then.",
        setupDetailReconnect:
          "Reconnect it and save its settings to finish the setup: nothing syncs until then.",
        setupAction: "Finish setup",
        fixKey: "Upload a new {name} key",
        fixToken: "Enter a new token",
        fixLogin: "Enter the login again",
        signInAgain: "Sign in again",
        reloadHistory: "Reload history",
        outageTitle:
          "{count, plural, one {The last sync failed} other {The last # syncs failed}}",
        outageSince: "Failing since {time}.",
        outageLastError: "Last error",
        outageRetry: "netrics keeps trying. Next try: {time}.",
        outageRetryDue: "netrics keeps trying. The next try is due now.",
        outageNever: "No sync has succeeded since it was connected {time}.",
        outageAdvice:
          "If the provider has a disruption, there is nothing to do. Otherwise try again now, and look at the runs for their errors.",
        seeRuns: "See the runs",
      },
      notices: {
        setupFinished: "Setup finished",
        updated: "Update done",
      },
      tilesLabel: "At a glance",
      tiles: {
        lastSuccess: "Last successful sync",
        rows: "Rows",
        rowsInDatasets:
          "In {count, plural, one {# dataset} other {# datasets}}",
        rowsLastRun: "Written by the last successful sync",
        interval: "Interval",
        nextSync: "Next sync",
        intervalDefault: "Default",
        intervalChosen: "Set for this connection",
        intervalRaised: "The connector’s minimum, longer than the one set",
        paused: "Paused",
      },
      account: {
        title: "Account",
      },
      about: {
        title: "About this source",
      },
      runs: {
        title: "Recent runs",
        description: "The five newest syncs of this source.",
        allRuns: "All runs",
        tableLabel: "Recent sync runs",
        columns: {
          result: "Result",
          started: "Started",
          mode: "Mode",
          rows: "Rows written",
        },
      },
      /** The Datasets tab (plan Task 14). */
      datasets: {
        title: "Datasets",
        titleStreams: "Streams",
        tableLabel: "Datasets of this source",
        tableLabelStreams: "Streams of this source",
        columns: {
          dataset: "Dataset",
          stream: "Stream",
          synced: "Synced",
          rows: "Rows",
        },
        switchLabel: "Sync",
        switchName: "Sync {name}",
        notCollected: "Not collected yet",
        historyIncomplete: "history incomplete",
        keptFor: "Kept {days, plural, one {# day} other {# days}}",
        keptForever: "Kept until deleted",
        rowsFailed:
          "Row counts could not be loaded. Reload the page to try again.",
        emptyDescriptionNoMetrics:
          "This source keeps no data tables of its own.",
        menuLabel: "Actions for {name}",
        changeRetention: "Change retention…",
        removeData: "Remove stored data…",
        emptyTitle: "No data tables",
        emptyDescription:
          "This source's values are metrics. The newest show under Latest observations.",
        retentionTitle: "Retention of {name}",
        retentionDescription: "How long netrics keeps this table's data.",
        retentionSaveFailed: "Retention not saved",
        close: "Close",
        observationsTableLabel: "Latest observations of this source",
      },
      /** The Settings tab (plan Task 16). */
      settings: {
        generalTitle: "General",
        generalDescription:
          "The name of this source, the project it belongs to and what it reads.",
        name: "Name",
        projectsFailed: "Projects could not be loaded",
        projectsFailedDetail:
          "The project is not shown and cannot be changed until they load. The other settings work.",
        environment: "Environment",
        signInTitle: "Sign-in",
        signInDescription:
          "How netrics signs in to {connector} for this source. Saved secrets are never shown.",
        replaceToken: "Replace token",
        saveToken: "Save token",
        enterToken: "Enter the new token first.",
        tokenSaved: "New token saved. Syncing goes on with it.",
        providerTitle: "{connector} settings",
        dangerTitle: "Danger zone",
        disconnect: "Disconnect…",
        delete: "Delete connection…",
        typeName: "Type the source’s name “{name}” to confirm",
        impactPreparations:
          "{count, plural, one {The preparation {names} reads} other {The preparations {names} read}} its data.",
        impactModels:
          "{count, plural, one {The model {names} reads} other {The models {names} read}} its data.",
        impactDashboards:
          "{count, plural, one {The dashboard {names} shows} other {The dashboards {names} show}} its data.",
        impactScreens:
          "{count, plural, one {The screen {names} shows} other {The screens {names} show}} it.",
        impactHidden:
          "{count, plural, one {# more item you cannot see uses} other {# more items you cannot see use}} it.",
        impactHiddenUpTo:
          "Up to {count, plural, one {# more item you cannot see uses} other {# more items you cannot see use}} it.",
        openKeys: "Open the {name} keys",
        removeFailed: "Not removed",
        generalDescriptionBasic:
          "The name of this source and the project it belongs to.",
        providerEmpty: "No settings saved yet.",
      },
      /** The Sync tab (plan Task 14). */
      sync: {
        scheduleTitle: "Schedule",
        every: "Syncs",
        historyTitle: "History",
        historyDescription:
          "Reload history reads the last {days, plural, one {# day} other {# days}} from the provider again.",
        historyBusy: "The history is loading now.",
        runsTitle: "Sync runs",
        runsDescription: "Every sync of this source, newest first.",
        runsTableLabel: "Sync runs of this source",
      },
    },
    /** A custom API connection's item images per stream (#809). */
    recordSkips: {
      title: "Skipped records",
      summary:
        "{stream}: {count, plural, one {# record} other {# records}} skipped in the last sync · {time}",
      none: "{stream}: no records skipped in the last sync · {time}",
      field:
        "{path} was empty or unreadable in {count, plural, one {# record} other {# records}}",
      help: "A field that may not be empty skips the whole record. To keep these records, let the field be empty in a new version of the custom API.",
    },
    itemImages: {
      title: "Images",
      summary:
        "{stored, plural, one {# image} other {# images}} stored for {stream} · checked {time}",
      skipped:
        "{skipped, plural, one {# image skipped} other {# images skipped}}",
      reasons: {
        invalid_url: "Not a valid https link",
        host_not_allowed: "Host not in the definition's image hosts",
        fetch_failed: "Could not be downloaded",
        too_large: "Larger than 2 MB",
        unsupported_type: "Not a PNG, JPEG or WebP image",
        invalid_image: "Damaged, animated or too large in pixels",
        quota_exceeded: "The workspace's image storage for custom APIs is full",
      },
    },
  },
} as const;
