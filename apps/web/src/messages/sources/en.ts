/**
 * The Sources page and the connector catalogue (ADR 0018, design 3c, #306):
 * the connected strip, catalogue cards, category filter and the custom
 * API placeholder.
 */
export const sourcesEn = {
  sources: {
    subtitle:
      "Connect the tools you report on. netrics syncs them on a schedule; you choose what each connection reads.",
    connected: "Connected",
    catalogue: "Catalogue",
    catalogueHint: "Pick a connector to add a source.",
    allConnections: "All connections",
    strip: {
      synced: "Synced {time}",
      firstSync: "Waiting for the first sync",
      setupPending: "Setup unfinished",
      needsReconnect: "Access expired",
      authFailed: "Sign-in rejected",
      keyRejected: "Key rejected",
      tokenRejected: "Token rejected",
      outage: "Provider outage",
      action: "{problem} · {action}",
    },
    actions: {
      finishSetup: "Finish setup",
      reconnect: "Reconnect",
      fixKey: "Fix key",
      fixToken: "Fix token",
      view: "View",
    },
    categories: {
      all: "All",
      seo: "SEO",
      web: "Web",
      apps: "Apps",
      ads: "Ads",
      revenue: "Revenue",
      other: "Other",
    },
    filter: "Filter connectors by category",
    auth: {
      oauth2: "{provider} sign-in",
      "signed-key": "API key",
      token: "Access token",
      none: "No sign-in",
    },
    refresh: {
      minutes: "{count, plural, one {every minute} other {every # min}}",
      hours: "{count, plural, one {hourly} other {every # hours}}",
      days: "{count, plural, one {daily} other {every # days}}",
    },
    dataTables: "{count, plural, one {# data table} other {# data tables}}",
    moreMetrics: "+{count}",
    cta: {
      connect: "Connect",
      addAnother: "Add another",
      fix: "Fix",
      details: "Details",
      selected: "Selected",
      build: "Build",
      connectExisting: "Connect existing",
    },
    connectName: "Connect {name}",
    addAnotherName: "Add another {name} connection",
    fixName: "Fix {name}",
    detailsName: "Why {name} is not available",
    preview: "Preview",
    previewHint: "Not final yet: this connector may still change.",
    customApi: {
      name: "Custom API",
      tag: "Build your own",
      description:
        "Turn your own JSON API into a source, without writing code.",
      buildName: "Build a custom API",
      connectExistingName: "Connect an existing custom API",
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
        error: "Error",
      },
      results: {
        succeeded: "Succeeded",
        failed: "Failed",
        running: "Running",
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
