/**
 * The Goals page (ADR 0019 section 4, #335): goals with their progress, and
 * the goal form the Studio's gauge picker reuses (#339).
 */
export const goalsEn = {
  goals: {
    metaTitle: "Goals · netrics",
    title: "Goals",
    noMetrics:
      "None of your sources has a metric a goal can follow yet. Connect a source first.",
    // The Goals page (stage 3 of the web UI redesign, spec "Goals").
    list: {
      description:
        "{count, plural, =0 {No goals yet} one {# goal} other {# goals}}",
      descriptionReached:
        "{count, plural, one {# goal} other {# goals}}, {reached} reached",
      newGoal: "New goal",
      cannotCreate: "Your role cannot create goals in this workspace.",
      cannotDelete: "Only owners and admins can delete goals.",
      tilesLabel: "Show goals",
      tiles: {
        all: "All",
        reached: "Reached",
        running: "In progress",
        nodata: "No data",
      },
      tileDescriptions: {
        all: "Goals this period",
        reached: "At or above the target",
        running: "On the way to the target",
        nodata: "No value this period yet",
      },
      toolbarLabel: "Filter goals",
      searchLabel: "Search goals",
      searchPlaceholder: "Goal name",
      clearSearch: "Clear search",
      count: "{count, plural, one {# goal} other {# goals}}",
      countOf: "{shown} of {total}",
      loading: "Loading goals",
      tableLabel: "Goals",
      columns: {
        goal: "Goal",
        period: "Period",
        progress: "Progress",
        value: "Value",
        status: "Status",
        usedOn: "Used on",
      },
      sortBy: {
        label: "Sort by",
        ascending: "ascending",
        descending: "descending",
      },
      progressLabel: "Progress of {name}",
      targetOnly: "Target {target}",
      filterInLine: "{name}: {value}",
      emptyReadOnly:
        "A goal is a target for one metric in a period, such as 15,000 downloads this month. Editors, admins and owners can add goals.",
      valueOfTarget: "{value} of {target}",
      approximate: "Approximate: converted at ECB reference rates",
      status: {
        reached: "Reached",
        reachedOn: "Reached on {date}",
        toGo: "{amount} to go",
        noData: "No data",
        unavailable: "Unavailable",
      },
      usedOn: "{count, plural, =0 {–} one {# dashboard} other {# dashboards}}",
      menuLabel: "Actions for {name}",
      edit: "Edit",
      delete: "Delete",
      emptyTitle: "No goals yet",
      emptyDescription:
        "A goal is a target for one metric in a period, such as 15,000 downloads this month. Gauges on your dashboards show how far along it is.",
      filteredTitle: "No goal matches",
      filteredDescription: "No goal matches this filter and search.",
      clearFilters: "Clear filters",
      deleteTitle: "Delete {name}?",
      deleteUsedOn:
        "Shown by gauges on {names}. They show “Goal deleted” from then on.",
      deleteNotUsed: "No dashboard uses it.",
      deleteConfirm: "Delete goal",
      deleted: "{name} deleted",
      created: "{name} created",
      saved: "{name} saved",
      goalGone: "That goal no longer exists.",
    },
    flyout: {
      sections: {
        counts: "What it counts",
        where: "Where it counts",
        target: "Target per period",
      },
      newTitle: "New goal",
      newDescription: "A target for one metric, renewed each period.",
      editDescription: "{metric} · {source}",
      name: "Name",
      namePlaceholder: "Monthly downloads",
      source: "Source",
      searchSources: "Search sources",
      noSource: "No source matches",
      metric: "Metric",
      searchMetrics: "Search metrics",
      noMetric: "No metric matches",
      unavailable: "No longer available",
      aggregation: "Aggregation",
      currency: "Currency",
      currencyPlaceholder: "Choose a currency",
      convertedTo: "Converted to {currency} (≈)",
      currencyHelp: "A target is in one currency: choose the one to count in.",
      currencyHelpOnly: "Counts amounts in {currency} only.",
      currencyHelpConverted:
        "Every amount converted into {currency} at ECB reference rates.",
      currencyLoading: "Loading the currencies of this period…",
      filtersHelp: "Count only what has these values.",
      addFilter: "Add filter",
      tooManyFilters:
        "A goal has at most 10 filters, its app or site and currency included.",
      everyDimension: "Every dimension of this metric has a filter.",
      filterDimension: "Filter {number}: dimension",
      filterValue: "Filter {number}: value",
      valuePlaceholder: "Choose a value",
      searchValues: "Search or type a value",
      noValue: "No value matches",
      valuesLoading: "Loading values…",
      valuesStatus:
        "{count, plural, =0 {No values this period} one {The one value this period} other {The # largest values this period}}",
      useValue: "Use “{value}”",
      removeFilter: "Remove filter {number}",
      period: "Period",
      target: "Target",
      targetIn: "Target in {unit}",
      targetHelp: "What the metric should reach by the end of each period.",
      targetHelpLast:
        "What the metric's latest value should reach within each period.",
      errors: {
        nameTooLong: "Use at most 60 characters.",
        nameRequired: "Give the goal a name.",
        currencyRequired:
          "Choose a currency: an amount goal's target is in one currency.",
        targetRequired: "Enter a target.",
        targetRange: "Enter a target above zero.",
        targetFormat: "Enter the target as a number, such as {example}.",
        targetAmbiguous:
          "“{text}” could be {small} or {large}: write {smallText} or {large}.",
        targetAmbiguousLarge:
          "“{text}” could be {small} or {large}, and {small} has too many decimals here: write {large}.",
        invalid:
          "This goal cannot be saved as it is: choose its source, metric and period again.",
        filtersInvalid: "Check the filters: a value is too long.",
        targetPrecision:
          "{count, plural, =0 {Enter a whole amount.} one {Enter at most # decimal place.} other {Enter at most # decimal places.}}",
        targetTooLarge: "Enter a smaller target.",
        targetRangePercent: "Enter a target above 0 and up to 100%.",
        tooManyFilters:
          "Remove filters: a goal has at most 10, its app or site and currency included.",
      },
      conflictTitle: "Someone else changed this goal",
      conflictText:
        "Reload to see their version. What you entered here is lost then.",
      reload: "Reload",
      create: "Create goal",
      save: "Save goal",
      delete: "Delete goal",
      discardTitle: "Discard your changes?",
      discardText: "What you entered is lost.",
      discard: "Discard",
      keepEditing: "Keep editing",
    },
    form: {
      createTitle: "New goal",
      editTitle: "Edit goal",
      name: "Name",
      namePlaceholder: "Monthly downloads",
      target: "Target",
      targetHelp: "What the metric should reach by the end of each period.",
      targetHelpLast:
        "What the metric's latest value should reach within each period.",
      create: "Create goal",
      save: "Save goal",
      versionConflict:
        "Someone else changed this goal in the meantime. Reload the page to see their changes.",
    },
  },
} as const;
