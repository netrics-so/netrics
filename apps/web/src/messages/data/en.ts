export const dataEn = {
  data: {
    /** A shared filter's values in the Build area (useFilterValues). */
    filterValues: {
      forbidden: "Your role can’t load these values.",
    },
    /**
     * A save someone else's save got ahead of (#1207): the draft stays,
     * the reader chooses (useSaveConflict).
     */
    saveConflict: {
      title: "Someone else saved this meanwhile",
      description:
        "Your changes are still here, not saved. Load theirs to discard yours, or save yours over theirs.",
      loadTheirs: "Load theirs",
      saveMine: "Save mine anyway",
      loadTitle: "Discard your changes and load theirs?",
      loadText: "What you changed here is discarded. This can’t be undone.",
      loadConfirm: "Discard and load",
      loadCancel: "Keep my changes",
      loaded: "Their version is loaded",
      publishedTitle: "Saved, but not published",
      publishedDescription:
        "Someone else saved this before it was published. Load theirs to discard yours, or save yours over theirs and publish again.",
      goneTitle: "Someone else deleted this meanwhile",
      goneDescription:
        "It can’t be saved any more. Your changes stay on screen so you can copy them; leave when you are done.",
      loadSavedTitle: "Load their version?",
      loadSavedText:
        "Their save replaced your saved draft. Loading shows their version here, and yours is gone. This can’t be undone.",
      fixFirst: "Not saved: fix what is marked first.",
    },
    impact: {
      title: "Publish {name}?",
      loading: "Checking what uses this…",
      failed: "Could not check what uses this. You can still publish.",
      none: "Nothing uses this yet.",
      scope: "Includes every project, not only the one you’re viewing.",
      preparations:
        "{count, plural, one {# preparation} other {# preparations}}",
      models: "{count, plural, one {# model} other {# models}}",
      measures: "{count, plural, one {# measure} other {# measures}}",
      dashboards: "{count, plural, one {# dashboard} other {# dashboards}}",
      screens:
        "{count, plural, one {# paired screen} other {# paired screens}}",
      hidden:
        "{count, plural, one {# more you can't open} other {# more you can't open}}",
      pinned: "Uses version {version} until the model is published again.",
      pinnedSection:
        "What reads it through a pinned model changes only after that model is published again, and widgets pinned to a version keep it; only widgets that follow the latest published version change at once.",
      viaFilter: "Through a shared filter",
      untitledWidget: "Untitled widget",
      changed: "Changed",
      failedRequired:
        "Could not check what uses this, so it can’t be published from here yet. Try again.",
      retry: "Try again",
      confirm: "Publish",
      cancel: "Cancel",
    },
    delete: {
      action: "Delete",
      actionNamed: "Delete {name}",
      preparationTitle: "Delete the preparation “{name}”?",
      modelTitle: "Delete the model “{name}”?",
      text: "This deletes every published version and the draft. It can’t be undone.",
      confirm: "Delete",
      cancel: "Cancel",
      deleting: "Deleting…",
      deleted: "“{name}” was deleted.",
      alreadyDeleted: "“{name}” had already been deleted.",
      busy: "Data is being saved right now. Try deleting again in a moment.",
      forbidden:
        "Only workspace owners and admins can delete preparations and models.",
      inUse:
        "“{name}” is still used, so it can’t be deleted. Remove it from these first:",
      preparation: "Preparation “{name}”",
      model: "Model “{name}”",
      dashboard: "Dashboard “{name}”",
      storeTemplate: "Template “{name}”",
      storeTemplateUnnamed: "A template",
      hidden:
        "{count, plural, one {# more you can't open} other {# more you can't open}}",
    },
    dashboard: {
      sourceReconnect: "Reconnect {name} to resume imports.",
      sourceAccess: "Update access for {name} to resume imports.",
      sourcePaused:
        "App collection is paused for {name}. Retained history remains available.",
      sourcePending: "Waiting for the first complete import from {name}.",
      sourceOutage:
        "Imports from {name} are interrupted. Check the connection.",

      perDateMeasure:
        "{name} has one value per date. Show it as a table or chart grouped by {dimensions}.",
      requiresScope: "Keep separate, or filter to one value: {dimensions}.",
      pendingResult:
        "Some source reports have not arrived yet. Known values are shown as partial; missing values are not zero.",
      partialResult:
        "Some source data is missing. Check the model before using this result.",
      done: "Done",
      applyBeforeSave:
        "Apply or discard the pending widget filter before saving the dashboard.",
      discardFilter: "Discard filter changes",
      filterTableProblem:
        "{name}: map the {filter} filter to a field of this table, or explain why it does not apply.",
      /** A measure widget bound directly to a table (#947, ADR 0032). */
      table: {
        legend: "Table values",
        source: "Data source",
        models: "Published models",
        datasets: "Connector data",
        manual: "Manual tables",
        prepared: "Preparations",
        missing: "Table unavailable",
        tablesFailed:
          "Tables could not be loaded. Published models are still offered.",
        tooManyRows: "{name} (too many rows)",
        tooManyRowsHelp:
          "Tables with more rows than a query may read cannot be shown directly. Prepare a smaller table first.",
        connection: "Connection: {name}.",
        kindManual: "Manual table.",
        kindPrepared: "Preparation output.",
        readsDirectly:
          "Reads the table directly: connector data as last imported, manual tables as last saved, preparations as published.",
        editData: "Edit tables and preparations",
        version: "Version",
        followLatest: "Follow latest published (now version {version})",
        pinned: "Version {version}",
        pinnedAt: "Version {version}, published {date}",
        versionHelp:
          "A pinned version keeps showing the same rows when the preparation is published again.",
        versionsFailed:
          "Published versions could not be loaded. The widget follows the latest unless a version is pinned.",
        values: "Values",
        valueNumber: "Value {number}",
        field: "Field",
        rows: "Rows",
        numberFields: "Numbers",
        otherFields: "Other fields",
        fieldWithFormat: "{name} ({format})",
        aggregation: "Aggregation",
        ops: {
          sum: "Sum",
          avg: "Average",
          min: "Minimum",
          max: "Maximum",
          count: "Count",
          distinct_count: "Distinct count",
        },
        addValue: "Add value",
        removeValue: "Remove value {number}",
        valuesHelp:
          "Each value is named after its field, a row count after its table. A table shows up to 10 values; a single value or chart shows the first.",
        period: "Own period",
        periodFilters: "As the dashboard's filters say",
        dateField: "Date for the period",
        dateFieldDefault: "Reporting date: {name}",
        dateFieldNone: "No date field",
        periodHelp:
          "A period reads one date field of the table. Only date fields are offered.",
        periodNeedsDate:
          "Choose a date field: this table declares no reporting date for the period to read.",
        mappings: "Shared filters on this table",
        mappingsHelp:
          "Choose the field each filter narrows. A filter without a field must be turned off for this widget, with a reason.",
        missingField: "{name} (not in the table)",
        olderVersions: "Load older versions",
        followLatestUnavailable:
          "Follow latest published (the latest version no longer has this table)",
        pinnedInvalid: "Version {version} (does not have this table)",
        pinLoading: "Loading the fields of version {version}…",
        pinFailed:
          "The fields of version {version} could not be loaded. Try again, or choose another version.",
        mapTables: "Fields in each table",
      },
      /** The rows widget (#948, ADR 0032 §7). */
      rows: {
        legend: "Rows",
        defaultTitle: "Rows",
        sourceHelpTable:
          "Shows the table's rows. Where the table declares no keys, or too many to group by, equal rows show once.",
        sourceHelpPrepared:
          "Shows distinct combinations of the chosen columns: a preparation's output declares no keys.",
        sourceHelpModel:
          "Shows distinct combinations of the chosen columns, not individual rows.",
        columns: "Columns",
        columnsHelp:
          "Up to 8 columns, in this order. A screen cuts long text with “…”.",
        columnNumber: "Column {number}",
        field: "Field",
        personalOption: "{name} (personal)",
        missingField: "{name} (not in the source)",
        label: "Heading",
        labelPlaceholder: "As the field: {name}",
        moveUp: "Move column {number} up",
        moveDown: "Move column {number} down",
        remove: "Remove column {number}",
        add: "Add column",
        sort: "Sort by",
        direction: "Order",
        ascending: "Ascending",
        descending: "Descending",
        sortHelp: "Rows without a value come last.",
        limit: "Rows",
        limitHelp:
          "At most {max}. A screen shows the rows that fit and says how many.",
        filter: "Row filter",
        addFilter: "Add row filter",
        removeFilter: "Remove row filter",
        applyFilter: "Apply filter",
        discardFilter: "Discard filter changes",
        personal: "Personal fields",
        personalShown:
          "Shown on TVs and kiosks after your confirmation: {names}.",
        personalPending:
          "Shown on TVs and kiosks only after your confirmation: {names}.",
        noColumnsOption: "{name} (no columns to show)",
        noColumnsHelp:
          "Sources without a field a column can show (only JSON fields, or a model without dimensions) cannot be chosen.",
        personalUnknown:
          "Columns of a model may read fields classified personal. Confirm to show them on screens.",
        personalAllow: "Allow personal fields…",
        personalTitle: "Show personal fields on screens?",
        personalText:
          "{list} {count, plural, one {is classified personal} other {are classified personal}}. Every TV and kiosk that shows this dashboard will show {count, plural, one {it} other {them}} to anyone in the room. Only confirm when that is fine for the people concerned.",
        personalTextUnknown:
          "This model's columns may read fields classified personal. Every TV and kiosk that shows this dashboard will show them to anyone in the room. Only confirm when that is fine for the people concerned.",
        personalSaveAgain: "Confirmed. Save again to show them on screens.",
        personalConfirm: "Show on screens",
        personalCancel: "Cancel",
        distinct: "Distinct combinations",
        empty: "No rows match.",
        shownRows: "{shown} of {total} rows",
        shownCombinations: "{shown} of {total} combinations",
      },
      filterProblem:
        "{name}: map the {filter} filter to this model, or explain why it does not apply.",
      slideScopeConflict:
        "{name}: it shows another app than the one this slide is about. Show all apps in the widget, or turn the filter off for it.",
      receivedAt: "Oldest source refresh: {at}",
      browseValues: "Browse values",
      searchValues: "Search available values",
      loadingValues: "Loading values…",
      choicesFailed: "Available values could not be loaded.",
      noValues: "No matching values.",
      previousValues: "Previous values",
      nextValues: "More values",

      shownRows: "Showing {shown} of {total} groups.",
      binding: "Published measure",
      numberFormats: "Number format",
      numberFormatsHelp:
        "How this widget shows its values. Without its own, a value is shown as its measure or column is formatted.",
      inheritedFormat: "As its measure or column ({format})",
      defaultFormat: "As its measure or column",
      model: "Model",
      missingModel: "Model unavailable",
      publishedOnly:
        "Uses the published definition. Draft changes stay private until publication.",
      editModels: "Edit models",
      view: "Show as",
      measures: "Measures",
      groupBy: "Group by",
      splitBy: "Split by",
      splitByHelp:
        "Shows a line for each group, under their total where the measure adds up. Choose none for a single value.",
      grain: {
        label: "{name}: one group per",
        none: "Each time",
        day: "Day",
        week: "Week",
        month: "Month",
        fixed:
          "The chosen measures are calculated for each value of {name}, so it cannot be grouped into larger periods.",
      },
      limit: "Maximum rows",
      widgetFilter: "Additional widget filter",
      formulaPlaceholder: '[Country] = "DE"',
      applyFilter: "Apply filter",
      applicability: "Shared filter applicability",
      applicabilityHint:
        "Turn a filter off only for an independent result and explain why. Fixed scopes always apply.",
      independentTotal: "Independent total; this filter does not apply.",
      exclusionReason: "Why {name} does not apply",
      sharedFilters: "Shared filters",
      sharedFiltersHint:
        "Map each filter to a compatible dimension in every model. Widgets share these choices.",
      filterNumber: "Filter {number}",
      name: "Name",
      type: "Value type",
      control: "Control",
      values: "Choose values",
      range: "Range",
      mapModels: "Dimensions in each model",
      notMapped: "Not mapped",
      defaultValue: "Default selection",
      fixedScope: "Fixed scope",
      fixedScopeHint:
        "Always applied alongside viewer choices, including on paired screens.",
      removeFilter: "Remove filter",
      addFilter: "Add shared filter",
      from: "From",
      to: "To (inclusive)",
      invalidValue: "Enter a valid value for this filter.",
      removeValue: "Remove {value}",
      unmatched: "Unmatched / missing",
      yes: "True",
      no: "False",
      chooseValue: "Choose a value",
      enterValue: "Enter a value",
      addValue: "Add",
      allValues: "All values",
      fixedScopeActive: "A fixed scope also applies.",
      resetFilters: "Reset filters",
      interaction: "Clicking a value sets",
      interactionNone: "Nothing (not interactive)",
      interactionHelp:
        "Viewers in the browser can click a bar, point or row value to set this shared filter. Only filters this widget follows on one of its groupings are listed. Paired screens stay non-interactive.",
      interactionUnavailable:
        "No shared filter maps to a grouping of this widget. Group by a filtered dimension or add a shared filter first.",
      interactionProblem:
        "{name}: clicking cannot set the {filter} filter. Group the chart or table by the dimension the filter maps to, stop excluding the filter, or turn the interaction off.",
      interactionHint: "Select a value to filter by {filter}.",
      interactionChoice: "Filter by {filter}: {value}",
      catalogFailed: "Published models could not be loaded.",
      retry: "Try again",
      staleModel:
        "Showing the last valid data. Check the model and its sources.",
      resultWarnings:
        "{count, plural, one {# data warning. Check the model preview.} other {# data warnings. Check the model preview.}}",
      /** A source's history is still loading or incomplete (#635). */
      historyIncomplete:
        "History incomplete: a source is still loading earlier days, so they may be missing.",
      /** A source turned off on its connection (#964). */
      notSynced:
        "Not synced: a data table this widget reads is turned off on its connection. It shows the data stored before.",
      /**
       * The same states on a paired screen (kiosk), where nobody can act on
       * editor instructions; worded as tvOS words them (#649).
       */
      viewer: {
        noData: "No data yet",
        stale: "Last valid data",
        partial: "Some source data is missing.",
        historyIncomplete: "History incomplete. Earlier days may be missing.",
        notSynced: "Not synced. Showing earlier data.",
        warnings:
          "{count, plural, one {# data warning} other {# data warnings}}",
        sourceOutage: "Imports from {name} are interrupted.",
        /** Access expired or was rejected: the state, not the remedy. */
        sourcePaused: "Imports from {name} are paused.",
        /** The data request failed: not yet imported, or not available. */
        pending: "Data not available yet",
        unavailable: "Data not available",
      },
      views: {
        value: "Value",
        table: "Table",
        bar: "Bar chart",
        line: "Line chart",
      },
      types: {
        string: "Text",
        boolean: "True / false",
        date: "Reporting date",
        timestamp: "UTC timestamp",
        integer: "Whole number",
        decimal: "Exact decimal",
        number: "Number",
      },
    },
    loadingInputVersions: "Loading the draft’s input versions…",
    versionHistory: "Published version history",
    historyHint:
      "Restore published steps or model definitions as a new saved draft, replacing the saved draft. The current name, source data and live dashboards stay as they are. Preview the restored draft, then publish when ready.",
    historyUnsaved:
      "Save your changes before restoring a version or changing input versions.",
    historyLoading: "Loading published versions…",
    historyEmpty: "Publish this draft to begin its version history.",
    historyVersion: "Version {version}",
    historyActive: "Currently published",
    historyNewest: "Newest versions",
    historyOlder: "Older versions",
    restoreDraft: "Restore as draft",
    restoredNotice:
      "Published definition restored as a draft. Preview it before publishing. Live dashboards still use the current publication.",
    restoredInputs:
      "Based on published version {version}. Its preparation input versions stay pinned; source-data corrections still apply.",
    adoptLatestInputs: "Use latest published inputs",
    latestInputsNotice:
      "The draft now uses the latest published inputs. Preview it before publishing.",
    title: "Data & measures",
    subtitle: "Prepare your data and define measures you can reuse.",
    /** The workspace page's lists (stage 2, Task 24). */
    list: {
      new: "New",
      newItems: {
        model: "Model",
        preparation: "Preparation",
        reference: "Reference table",
      },
      tabsLabel: "Data & measures lists",
      tabs: {
        datasets: "Tables",
        preparations: "Preparations",
        models: "Models",
      },
      toolbarLabels: {
        datasets: "Find a table",
        preparations: "Find a preparation",
        models: "Find a model",
      },
      searchPlaceholder: "Name",
      clearSearch: "Clear search",
      counts: {
        datasets: "{count, plural, one {# table} other {# tables}}",
        preparations:
          "{count, plural, one {# preparation} other {# preparations}}",
        models: "{count, plural, one {# model} other {# models}}",
      },
      countOf: "{shown} of {total}",
      columns: {
        name: "Name",
        source: "Source",
        rows: "Rows",
        updated: "Updated",
        status: "Status",
        tables: "Tables",
        measures: "Measures",
      },
      inputs: "{count, plural, one {# input} other {# inputs}}",
      phoneRows: "{count, plural, one {# row} other {# rows}}",
      phoneMeasures: "{count, plural, one {# measure} other {# measures}}",
      menuLabel: "Actions for {name}",
      sortBy: {
        label: "Sort by",
        ascending: "ascending",
        descending: "descending",
      },
      menu: {
        preview: "Preview",
        prepare: "Prepare",
        editReference: "Edit reference table",
        open: "Open",
        history: "History",
        delete: "Delete",
        update: "Template update",
      },
      deleting: "Deleting {name}…",
      empty: {
        datasetsAction: "Connect a source",
        referenceAction: "Enter reference data",
        preparationsAction: "New preparation",
        modelsAction: "New model",
      },
      filteredTitle: "Nothing matches",
      filteredDescription: "No name holds your search.",
      clearSearchAction: "Clear search",
      pagesLabel: "Pages",
      range: "{from}–{to} of {total}",
      previous: "Previous",
      next: "Next",
      page: "Page {page}",
      loading: "Loading the lists",
      referenceLoading: "Loading the reference table",
      referenceFailed: "The reference table could not load.",
      preview: {
        prepare: "New preparation from this table",
        editReference: "Edit reference table",
        back: "Back to tables",
        failed: "The preview could not load.",
        size: "{count, plural, one {# row} other {# rows}} · {fields, plural, one {# column} other {# columns}}",
      },
      dismiss: "Dismiss",
      recordFailed: "This item could not load.",
      backToList: "Back to the list",
    },
    referenceEditHint:
      "Saving replaces this table after every page is accepted. Measures and dashboards using it then read the new data.",
    referenceCellHint:
      'An empty nullable cell means missing. Enter "" for empty text. Text beginning with a quote can use JSON string notation to preserve its quotes.',
    referenceLoadProgress: "Loading table: {loaded} of {total} rows.",
    referenceSaved: "Reference table saved",
    referenceSaveProgress: "Saving table: {saved} of {total} rows.",
    back: "Back to data",
    source: "Source",
    name: "Name",
    field: "Column",
    type: "Type",
    rows: "Rows",
    columns: "Columns",
    noColumn: "None",
    choose: "Choose…",
    chooseSource: "Choose a dataset",
    sourceName: "Dataset",
    raw: "Source records",
    resources: "Connection resource names",
    observations: "Already aggregated",
    prepared: "Prepared",
    manual: "Reference table",
    allProjects: "in all projects",
    aggregatedHint:
      "This dataset includes already aggregated values. Review its grain before grouping or calculating totals.",
    sample: "Data preview",
    sampleHint:
      "Shows 100 rows at a time. Preparation steps use all available rows.",
    emptyDatasets: "Start with your data",
    emptyDatasetsHint:
      "Connect a service, or enter a reference table to map apps, campaigns or other shared entities.",
    emptyPreparations: "Prepare data once",
    emptyPreparationsHint:
      "Choose a dataset, then clean, calculate or combine its columns. Preview each step before publishing.",
    emptyModels: "Bring your data together",
    emptyModelsHint:
      "A model connects datasets through shared dimensions and defines the measures your dashboards use.",
    previewRows: "Preview rows",
    noRows: "No rows in this preview.",
    loading: "Loading preview…",
    retry: "Try again",
    refresh: "Refresh data",
    samplePages: "Sample pages",
    previous: "Previous",
    next: "Next",
    rowRange: "Rows {from}–{to} of {count}",
    draft: "Draft",
    published: "Published v{version}",
    unpublished: "Not published",
    changed: "Unpublished changes",
    save: "Save draft",
    saving: "Saving…",
    saved: "Draft saved",
    publish: "Publish",
    publishing: "Publishing…",
    publishedNotice:
      "Published. The validated version is now available for use.",
    preview: "Preview",
    previewing: "Preparing preview…",
    undo: "Undo",
    redo: "Redo",
    close: "Close",
    cancel: "Cancel",
    remove: "Remove",
    unsaved: "You have unsaved changes. Save your draft before leaving.",
    preparationName: "Preparation name",
    modelName: "Model name",
    defaultPreparation: "Untitled preparation",
    defaultModel: "Untitled model",
    /** Why Save, Publish or the latest inputs wait: the name is empty. */
    nameFirst: "Enter a name first.",
    steps: "Applied steps",
    stepStatus: {
      failed: "Failed",
      affected: "Affected",
    },
    stepFailed: "This step failed. {message}",
    stepFailedColumn: "Column: {column}",
    sampleOutdated:
      "Out of date: this is the last sample that worked. It updates once the failed step works.",
    autoPreview: "Update preview automatically",
    stepIncomplete:
      "The step is not complete yet. The preview shows the last version that was.",
    sampleRows: "{count, plural, one {# row} other {# rows}}",
    sampleRowsAtLeast: "More than {count} rows",
    stepAffected:
      "Not checked: this step uses the result of a failed step. Earlier steps still preview.",
    editStep: "Edit step",
    applyStepChanges: "Preview and apply changes",
    moveStepUp: "Move step earlier",
    moveStepDown: "Move step later",
    removeStep: "Remove step",
    finishStep:
      "Apply or cancel this step before selecting another step or saving.",
    outputRemovalHint:
      "The output keeps its published identity. Removing this final operation promotes the preceding step and checks all dependent outputs.",
    removeStepHint:
      "Remove this operation and keep the other steps. Their previews are checked before the change is applied. Undo restores this operation.",
    continueInput: "Continue with data from",
    stepInput: "Step {number}: {name}",
    appendInput: "Input {number}",
    matchAppendColumns: "Match columns before appending",
    appendMatchHint:
      "Review suggested matches by name. Only matched columns are kept. Columns missing from an input appear as null when another input supplies them. Match currency columns alongside monetary amounts. Each input needs at least one match.",
    noMatchingColumn: "No matching column",
    addInput: "Add input",
    addJoinKey: "Add matching columns",
    addRename: "Rename another column",
    mergedNamePrefix: "Prefix for merged column names (optional)",
    aggregateFilter: "Filter before aggregation (optional)",
    preparationAdoptionHint:
      "Published models keep their chosen preparation version. After publishing these changes, preview and publish updated inputs in each model that should adopt them.",
    republish: "Publish updated inputs",
    previewBeforePublish:
      "Publish uses a checked preview: preview the current draft first.",
    inputsWaiting: "Available once the input versions are loaded.",
    unit: "Unit",
    unitHint:
      "Optional unit, such as visits or currency. Use a currency column for monetary amounts.",
    currencyColumn: "Currency column",
    noCurrencyColumn: "Not a monetary amount",
    decimalScale: "Decimal places (optional)",
    typeMetadataHint:
      "Clear currency or decimal precision in Column options before choosing another type.",
    currencyTypeHint:
      "This column identifies currencies. Unlink it from amounts before changing its type.",
    removeColumn: "Remove column",
    allowMissing: "Allow missing values",
    editErrors: {
      missingStep:
        "This step or one of its inputs is missing. Reload the preparation.",
      outputIdentity:
        "Published output identities stay fixed. Edit this output’s options; removing or moving an output could break models that use it.",
      sourceInUse:
        "Other steps use this source. Edit its dataset or remove the dependent operations first.",
      chooseInput:
        "Choose which input should continue after removing this merge or append.",
      branchMove:
        "This move crosses a source, merge or shared branch. Move only adjacent steps in a single pipeline.",
      noNeighbour: "There is no adjacent step in this direction.",
      cycle:
        "This input would create a loop. Choose an earlier or independent step.",
      identityChanged:
        "Keep existing step, calculated-column and merged-column identities when editing.",
      appendDuplicate:
        "This would append the same step twice and duplicate its rows. Change or remove the append first.",
    },
    addStep: "Add a step",
    stepForm: {
      searchDatasets: "Search datasets",
      searchColumns: "Search columns",
      searchInputs: "Search steps and datasets",
      noDataset: "No dataset matches the search.",
      noColumn: "No column matches the search.",
      noInput: "No step or dataset matches the search.",
      columnsChosen:
        "{count, plural, =0 {None} other {#}} of {total} columns chosen",
      selectShown: "Select all shown",
      clearShown: "Clear shown",
      earlierStep: "Earlier step of this preparation",
      datasetFrom: "Dataset · {source}",
      required: "Enter a value.",
      chooseColumn: "Choose a column.",
      chooseColumns: "Choose at least one column.",
      chooseInput: "Choose a step or a dataset.",
      chooseDataset: "Choose a dataset.",
      numberInvalid: "Enter a number, such as 12 or 3.5.",
      booleanInvalid: "Enter true or false.",
      jsonInvalid: "Enter JSON, such as [1, 2] or true.",
      renameRow: "Rename {number}",
      joinKeyRow: "Matching columns {number}",
      aggregateRow: "Aggregation {number}",
      removeItem: "Remove {name}",
      columnMapping: "Columns of input {number}",
      allRenamed: "Every column is in the list already.",
      joinKeysMax: "A merge matches up to 10 pairs of columns.",
      inputsMax: "An append reads up to 20 inputs.",
      columnGone: "Not in this data any more",
      datasetGone: "Not available any more",
      datasetGoneError:
        "This dataset is not available any more. Choose another one.",
      inputGoneError:
        "This step or dataset is not available any more. Choose another one.",
      integerInvalid: "Enter a whole number, such as 12.",
      preparedFrom: "Prepared · {name}",
      columnGoneError:
        "This column is not in this data any more. Choose another one.",
      columnsGone:
        "{count, plural, one {# chosen column is} other {# chosen columns are}} not in this data any more.",
      columnsGoneError:
        "{count, plural, one {# chosen column is} other {# chosen columns are}} not in this data any more. Remove them, or choose again.",
      dropGoneColumns:
        "{count, plural, one {Remove the missing column} other {Remove the # missing columns}}",
      datasetColumnNames: "{kind} · {names}",
      moreColumns: "+{count}",
      sameAsAnother: "same name and columns as another dataset",
      nameColumn: "Name the new column.",
      dateInvalid: "Enter a complete date.",
      timestampInvalid: "Enter a complete date and time.",
      loadingColumns: "Available once the columns are read.",
    },
    preparationEditor: {
      panes: "Steps and preview",
      divider: "Resize the steps and the preview",
      edit: "Steps",
      editShort: "Edit",
      preview: "Preview",
      more: "More actions",
      history: "Version history",
      historyNeedsSave: "Save the draft first: versions start with it.",
      stepActions: "Actions for {name}",
      waitForCheck: "Available once the preview is ready.",
      previewNeedsSource: "The preview appears once a dataset is chosen.",
      changeDataset: "Change dataset",
      duplicateStep: "Duplicate step",
      duplicateUnavailable:
        "Only a step with one input can be duplicated here.",
      copyName: "{name} (copy)",
      addStepOutputOnly: "Select the last step first: new steps go after it.",
      nothingToSave: "No unsaved changes.",
      publishFixStep: "Fix the failed step first.",
      chooseSourceFirst: "Choose a dataset first.",
    },
    modelEditor: {
      panes: "Model and preview",
      divider: "Resize the model and the preview",
      edit: "Model",
      preview: "Preview",
      more: "More actions",
      history: "Version history",
      historyNeedsSave: "Save the draft first: versions start with it.",
      parts: "Parts of the model",
      tabs: {
        tables: "Tables",
        relationships: "Relationships",
        measures: "Measures",
        dimensions: "Dimensions",
      },
      problem: "needs attention",
      nothingToSave: "No unsaved changes.",
      measureFirst: "Add a measure first.",
      nothingToPublish: "This draft is the live release.",
      publishFixTab: "Fix what is marked on the {tab} tab first.",
      addTable: "Add table",
      noTableMatch: "No table matches.",
      noTables: "No tables yet",
      noTablesHint:
        "Add the tables this model reads: measures count their rows.",
      tableActions: "Actions for {name}",
      removeTable: "Remove table",
      tableInUse:
        "In use by its relationships, dimensions or measures: remove those first.",
      tableGone:
        "This table is not available any more. Remove it from the model.",
      relationshipActions: "Actions for {name}",
      editRelationship: "Edit",
      doneRelationshipNamed: "Done editing {name}",
      keyRequired: "Choose a column.",
      keyTypeMismatch: "Choose a column of the same type as {column}.",
      chooseTable: "Choose a table",
      allTablesAdded: "Every table is in the model.",
      nothingToUndo: "Nothing to undo.",
      nothingToRedo: "Nothing to redo.",
      editRelationshipNamed: "Edit {name}",
      doneRelationship: "Done",
      removeRelationship: "Remove relationship",
      incomplete: "Incomplete",
      relationshipNeedsTables:
        "Add a second table first: a relationship joins two.",
      noRelationships: "No relationships yet",
      noRelationshipsHint:
        "Relate two tables by a shared key when a measure reads one and groups by the other.",
      keyMissing: "…",
      previewNeedsTable: "The preview appears once a table is chosen.",
      previewNeedsMeasure: "The preview appears once the model has a measure.",
      previewNotRun: "Choose what to preview, then Preview.",
      measuresTable: "Measures of the model",
      dimensionsTable: "Dimensions of the model",
      newMeasure: "New measure",
      table: "Table",
      newDimension: "New dimension",
      noMeasures: "No measures yet",
      noMeasuresHint:
        "A measure is a number your dashboards show: a sum, a count or a calculation from other measures.",
      noDimensionsTitle: "No dimensions yet",
      needsTableMeasure: "Add a table first: a measure reads one.",
      needsTableDimension:
        "Add a table first: a dimension reads one of its columns.",
      columnName: "Name",
      columnFormat: "Format",
      columnStatus: "Status",
      columnType: "Type",
      formatAuto: "Automatic",
      error: "Error",
      itemActions: "Actions for {name}",
      editItem: "Edit",
      duplicate: "Duplicate",
      copyName: "{name} (copy)",
      inUseBy: "In use by {names}: remove or change those first.",
      sharedFilterUse: "the shared filter",
      changeMeasuresExist: "Both change measures exist already.",
      computesCount: "Count of rows in {table}",
      computesAggregate: "{aggregate} of {column} in {table}",
      computesNoColumn: "{aggregate} in {table}: choose a column",
      computesRolling: "{base} over {window}",
      computesOffset: "{output} of {base}, {comparison}",
      dimensionReads: "{column} in {table}",
      timeGrain: "Date interpretation: {grain}",
      measureOf: "Measure in {model}",
      dimensionOf: "Dimension in {model}",
      applyChanges: "Apply changes",
      removeTitle: "Remove {name}?",
      removeText:
        "These read the measure. After the next publish their widgets show an error until they use another measure.",
      removeFailed:
        "Could not check which dashboards read this measure. They may show an error after the next publish.",
      removeMeasure: "Remove measure",
      removeChecking: "Checking which dashboards read this measure…",
      removeWaits: "Wait until the check for {name} is done.",
      problems: {
        name: "Enter a name.",
        tableNotInModel:
          "This table is not one of the model's tables. Choose another.",
        tableUnavailable:
          "This table is not available any more. Choose another.",
        columnRequired: "Choose a column.",
        columnGone: "This column is not in the data any more. Choose another.",
        columnUnfit:
          "{name} does not fit {aggregate}. Choose another column or aggregation.",
        snapshotRequired: "Choose a snapshot date.",
        baseRequired: "Choose a base measure.",
        timeRequired: "Choose a date dimension.",
        lengthInvalid: "The window is longer than allowed. Make it shorter.",
        labelGone:
          "This display name column is not in the data any more. Choose another or none.",
      },
    },
    // The flyout of one item (a measure, a dimension, a field): its
    // question when unapplied input would be lost.
    itemFlyout: {
      discardTitle: "Discard your changes?",
      discardText: "What you changed here is not kept.",
      discard: "Discard",
      keepEditing: "Keep editing",
    },
    referenceEditor: {
      untitled: "Untitled table",
      panes: "Fields and rows",
      divider: "Resize the fields and the rows",
      edit: "Fields",
      preview: "Rows",
      more: "More actions",
      nameRequired: "Enter a name.",
      nothingToSave: "No unsaved changes.",
      fieldsLabel: "Fields of the table",
      addField: "Add field",
      fieldColumn: "Field",
      typeColumn: "Type",
      typeOf: "Type of {name}",
      key: "Key",
      fieldActions: "Actions for {name}",
      editField: "Edit field",
      makeKey: "Make key",
      addToKey: "Add to key",
      removeFromKey: "Remove from key",
      removeField: "Remove field",
      lastField: "A table needs at least one field.",
      onlyKey: "Make another field the key first.",
      jsonKey: "Structured data cannot be a key.",
      keyLimit: "A key has at most 10 fields.",
      currencyInUse: "{name} uses it as its currency: change that first.",
      newField: "New field",
      fieldName: "Name",
      fieldOf: "Field of {table}",
      apply: "Apply changes",
      changeTypeTitle: "Change {name} to {type}?",
      changeTypeText:
        "{count, plural, one {# value does not} other {# values do not}} read as {type}. They stay as they are, marked, and saving waits until they are fixed.",
      changeType: "Change type",
      keepType: "Keep {type}",
      removeFieldTitle: "Remove {name}?",
      removeFieldText:
        "{count, plural, one {# row holds a value} other {# rows hold a value}} in this field. The values go with it.",
      pasteTitle: "Paste a table",
      pasteDescription:
        "The first line holds the column names. The pasted table replaces the fields and rows; each column gets the type its values read as.",
      rowsLabel: "Rows of the table",
      rowCount: "{count, plural, one {# row} other {# rows}}",
      noRows: "No rows yet",
      noRowsDescription:
        "Add a row, or paste cells from a spreadsheet into the grid.",
      gridKeys:
        "Arrow keys move between cells. Enter or F2 edits a cell, Escape cancels, Delete clears it.",
      gridMore: "More about pasting and special values",
      gridPaste:
        "Paste cells from a spreadsheet into a cell: they fill the cells from there on, and rows are added as needed.",
      cell: "{column}, row {row}",
      selectRow: "Select row {row}",
      rowActions: "Actions for row {row}",
      removeRow: "Remove row",
      removeRows: "Remove {count, plural, one {# row} other {# rows}}",
      clearSelection: "Clear selection",
      selected: "{count, plural, one {# row selected} other {# rows selected}}",
      pastedPastEnd:
        "{count, plural, one {# pasted column did not fit} other {# pasted columns did not fit}}: add fields first.",
      cellProblem: "Row {row}, {field}: {problem}",
      problems: {
        precision: "Use at most 38 digits.",
        tooLarge:
          "This whole number is too large to store exactly. Change the field to {exact}.",
        twoReadings:
          "This value reads in two ways. Answer the question under its field, or enter it again.",
        inexact:
          "A {type} field keeps about 15 digits: shorten the number, or change the field to {exact}.",
        numberExample: "Enter a number, such as {example}.",
        scale:
          "{scale, plural, =0 {Use a whole number: this field has no decimal places.} one {Use at most # decimal place.} other {Use at most # decimal places.}}",
        currency: "Enter a currency code of three capitals, such as EUR.",
        keyLong: "This key is too long to save (at most 1 KB).",
        rowLong: "This row is too long to save (at most 64 KB).",
        integerNotation: "Enter a whole number, without thousands separators.",
        numberNotation:
          "Enter a number such as {example}, without thousands separators.",
        keyMissing: "Enter a key.",
        keyTaken: "“{value}” is also in row {row}.",
        missing: "Enter a value: this field allows no missing values.",
        integer: "Enter a whole number.",
        number: "Enter a number.",
        date: "Enter a date as 2026-02-01.",
        timestamp: "Enter a date and time as 2026-02-01T09:30:00Z.",
        boolean: "Enter true or false.",
        json: "Enter valid structured data (JSON).",
      },
      jsonKeyOption: "Structured data (not for a key)",
      jsonKeyProblem: "{field}: Structured data cannot be a key.",
      sharedFieldId:
        "{field} and {other} share one internal id, so their values cannot be told apart. Nothing was saved: remove one of them, or reload the table.",
      cellsDisagree:
        "Row {row} does not have one value for each field at {field}. Nothing was saved: reload the table to start again.",
      pastedUnread:
        "{count, plural, one {# pasted value does} other {# pasted values do}} not read as {count, plural, one {its field's type} other {their fields' types}}: marked in the grid.",
      blankRowsSkipped:
        "{count, plural, one {# empty row was} other {# empty rows were}} not saved.",
      readingQuestion:
        "{count, plural, one {# value reads} other {# values read}} in two ways and {count, plural, one {stays} other {stay}} marked until you say which is meant. What is “{value}”?",
      readingAnswer: "{field}: “{value}” is {meaning}",
      readingInUse:
        "{count, plural, one {# value is} other {# values are}} read as you said: “{value}” is {meaning}.",
      readingByValues:
        "{count, plural, one {# value is} other {# values are}} read the way the field's other values are written: “{value}” is {meaning}.",
      readingSwitch: "Read it as {meaning} instead",
      readingSwitchLabel: "{field}: read “{value}” as {meaning} instead",
      readingAnnounce: "{field}: {question}",
      scaleMarked:
        "{count, plural, one {# value has} other {# values have}} more decimal places than {field} allows now: marked in the grid.",
      retentionLocked: "Chosen when the table was created.",
      scaleInvalid: "Enter a whole number from 0 to 18.",
      daysInvalid: "Enter a whole number of days, 1 or more.",
    },
    moveToProject: {
      action: "Move to project",
      title: "Move {name} to a project",
      move: "Move",
      cancel: "Cancel",
    },
    applyStep: "Apply step",
    operation: "What should this step do?",
    select: "Choose columns",
    rename: "Rename a column",
    cast: "Change column type",
    replace: "Replace values",
    filter: "Filter rows",
    calculate: "Calculate a column",
    deduplicate: "Remove duplicates",
    append: "Append rows",
    join: "Merge columns",
    group: "Group and aggregate",
    format: "Set a column's format",
    fieldFormat: {
      label: "Format",
      none: "As its type shows it",
      fromField: "As its column shows it",
      kinds: {
        number: "Number",
        count: "Count",
        percentRatio: "Percent of a ratio (0.25 shows 25%)",
        percentPoints: "Percent in points (25 shows 25%)",
        currency: "Amount of money",
        duration: "Duration",
      },
      decimals: "Decimal places",
      decimalsAuto: "Automatic",
      currency: "Currency",
      currencyFromField: "From its currency column",
      currencyInvalid:
        "Enter a three-letter currency code such as EUR, or leave it empty to use the currency column.",
      durationUnit: "Values are in",
      units: {
        ms: "Milliseconds",
        s: "Seconds",
        min: "Minutes",
        h: "Hours",
        d: "Days",
      },
      formatHint:
        "Only changes how numbers are shown, never their values. Widgets can still choose their own.",
    },
    newName: "New name",
    formula: "Formula",
    formulaHelp:
      "Use column names in brackets, for example [Revenue] / [Downloads]. IF, AND, OR and COALESCE are supported.",
    insertColumn: "Insert a column",
    formulaPlaceholder: "Enter a formula…",
    keep: "Keep",
    first: "First row",
    last: "Last row",
    keys: "Key columns",
    groupKeys: "Group by",
    aggregate: "Aggregation",
    aggregateName: "Result name",
    addAggregate: "Add aggregation",
    from: "Find value",
    to: "Replace with",
    nullValue: "Empty (null)",
    onError: "If conversion fails",
    reject: "Stop and show an error",
    useNull: "Use an empty value",
    otherDataset: "Other dataset",
    leftKey: "Column in this data",
    rightKey: "Matching column",
    joinMode: "Rows to keep",
    leftJoin: "All rows in this data",
    innerJoin: "Only matching rows",
    cardinality: "Expected matches",
    manyToOne: "One match per source row",
    oneToOne: "Unique keys on both sides",
    output: "Output",
    prefix: "Prefix for merged columns",
    joinHint:
      "Duplicate matching keys stop the merge so totals cannot be multiplied accidentally.",
    outputHint:
      "Publishing makes this output available to models and other preparations.",
    warnings: "Preview notes",
    warningLabels: {
      data_source_pending:
        "Schema checked. This source’s first complete import is still pending, so this preview contains no calculated values.",
      data_source_not_synced:
        "Not synced: a source is turned off on its connection. Its stored data reads as it is, and nothing new arrives until it is turned on again.",
      aggregate_missing_inputs:
        "An aggregate contains missing input values. The result uses the reported values and may be incomplete.",
      decimal_rounded:
        "Some decimal results were rounded to 18 decimal places.",
      division_by_zero: "Division by zero produces an empty value.",
      retained_source_history_incomplete:
        "Some older source records are no longer retained.",
      source_history_incomplete:
        "History incomplete: a source is still loading earlier days, so they may be missing. Its connection page shows the progress.",
      model_window_history_incomplete:
        "Some windows or earlier periods start before the oldest retained data, so their values are partial.",
      prepared_cache_capacity_reached:
        "The preparation was evaluated without caching because its storage policy was reached.",
      using_last_valid_source_snapshot:
        "The latest refresh could not be processed. This is the last valid retained data.",
      model_filter_value_unknown:
        "A filter names a value that is neither a value nor a display name of its dimension, so it matches nothing.",
      generic: "Review this preview before publishing.",
    },
    filterValueUnknown:
      "“{value}” is neither a {dimension} value nor a display name, so the filter matches nothing.",
    filterValueSuggestion: "Did you mean “{suggestion}”?",
    sourcePending: "No completed data refresh yet",
    sum: "Sum",
    count: "Count",
    distinct_count: "Distinct count",
    avg: "Average",
    min: "Minimum",
    max: "Maximum",
    lastAggregate: "Latest value",
    any: "Any true",
    all: "All true",
    orderBy: "Snapshot date",
    measures: "Measures",
    addRelationship: "Add relationship",
    addDimension: "Add dimension",
    addMeasure: "Add measure",
    factDataset: "Data with repeated keys",
    dimensionDataset: "Data with unique keys",
    dimensionLabel: "Display name column (optional)",
    dimensionLabelNone: "Use the value itself",
    dimensionName: "Dimension name",
    dimensionNamePlaceholder: "e.g. Country",
    unnamedDimension: "Unnamed dimension {number}",
    requiredScope: "Keep these dimensions separate",
    requiredScopeHelp:
      "This measure requires grouping by each chosen dimension, or filtering it to one value. Useful for ratings, snapshots and other values that cannot be combined.",
    measureName: "Measure name",
    measureNamePlaceholder: "e.g. Revenue",
    unnamedMeasure: "Unnamed measure {number}",
    unfitColumn: "{name} (does not fit)",
    unfitColumnHint:
      "{name} does not fit {aggregate}. Choose another column or aggregation; until then, previewing this measure fails.",
    measureKind: "Measure type",
    aggregateMeasure: "Aggregate a column",
    formulaMeasure: "Calculate from measures",
    measureFormulaHelp:
      "Reference measures by name, for example [Income] - [Spend]. All operands use the same filters.",
    measureFilter: "Only include rows where",
    addMeasureFilter: "Add a filter",
    removeMeasureFilter: "Remove filter",
    rollingMeasure: "Rolling",
    offsetMeasure: "Compared with earlier period",
    baseMeasure: "Based on measure",
    rollingHelp:
      "Each window is recalculated from the underlying rows, so averages and distinct counts stay exact. Only measures that aggregate a column can roll.",
    offsetHelp:
      "Month and year comparisons keep the day of the month. When the earlier month is shorter, its last day is used, so 31 March compares with 28 or 29 February.",
    timeDimension: "Date dimension",
    timeDimensionHelp:
      "Results are grouped by this date. Only date dimensions using the provider reporting date are listed.",
    noTimeDimension:
      "Add a dimension on a date column first. Timestamps cannot anchor a window.",
    windowLength: "Window length",
    windowLengthLimit: "Up to {max} {unit}.",
    windowLengthInvalid: "Enter 1 to {max} {unit}.",
    windowUnit: "Unit",
    windowUnits: {
      day: "{count, plural, one {day} other {days}}",
      week: "{count, plural, one {week} other {weeks}}",
      month: "{count, plural, one {month} other {months}}",
    },
    compareWith: "Compare with",
    offsetPresets: {
      previousDay: "Previous day",
      previousWeek: "Previous week",
      previousMonth: "Previous month",
      lastYear: "Same period last year",
      previousPeriod: "Previous period of equal length",
      custom: "Custom shift",
    },
    offsetLength: "Shift back by",
    offsetOutput: "Show",
    offsetOutputs: {
      value: "Earlier value",
      change: "Change",
      percent_change: "Change in %",
    },
    addChangeMeasures: "Add change measures",
    changeMeasureName: "{name} (change)",
    percentChangeMeasureName: "{name} (change in %)",
    measureInUse:
      "Used as the base of {names}. Remove or change those measures first.",
    dimensionInUse:
      "Used as the date of {names}. Remove or change those measures first.",
    sharedFilter: "Shared filter",
    sharedFilterHelp:
      "Reference dimension names in brackets. This filter applies to every requested measure.",
    groupBy: "Show results by",
    queryMeasures: "Measures to preview",
    noDimensions: "Add dimensions to filter and group your measures.",
    reportingDate: "Provider reporting date",
    instant: "Exact timestamp",
    stale:
      "Showing the last valid data because the latest refresh could not be processed.",
    missing: "Missing",
    partial: "Partial",
    true: "True",
    false: "False",
    referenceName: "Reference table name",
    referenceHint:
      "Map shared entities such as apps or campaigns. Paste a table with column headers, or enter rows in the grid.",
    pasteTable: "Paste CSV or a tab-separated table",
    importTable: "Use pasted table",
    addRow: "Add row",
    retention: "Keep data",
    forever: "Until deleted",
    days: "For a number of days",
    retentionDays: "Days",
    retentionHint:
      "Your workspace’s retention policy also applies. Shortening retention cannot be undone to restore expired data.",
    saveReference: "Save reference table",
    tableRequired: "Enter a table with headers and at least one row.",
    value: "Value",
    previewCurrent: "Preview the saved draft",
    freshPreview: "Preview reflects your current draft.",
    previewInitial: "Choose measures and preview this draft before publishing.",
    previewOutdated: "The draft changed. Preview it again before publishing.",
    previewScope:
      "Your measures keep {dimensions} separate. Show results by {dimensions}, or filter to one value, to preview and publish this draft.",
    previewScopeFix: "Group by {dimensions} to preview",
    previewScopeDate:
      "Rolling values and day or week comparisons have one value per date. Show results by {dimensions} to preview and publish this draft.",
    builder: {
      keepWhen: "Keep rows when",
      newValue: "Value of the new column",
      view: "Edit as",
      visual: "Visual",
      all: "All of these are true",
      any: "Any of these is true",
      join: "Combine conditions",
      condition: "Condition {number}",
      group: "Group {number}",
      addCondition: "Add condition",
      addGroup: "Add group",
      groupDepth: "A group holds conditions only, one level deep.",
      remove: "Remove",
      column: "Column",
      measure: "Measure",
      operator: "Comparison",
      value: "Value",
      otherColumn: "Another column",
      compareWith: "Compare with",
      addValue: "Add value",
      removeValue: "Remove value {number}",
      literal: "Value to compare",
      source: "Source",
      fixedValue: "Fixed value",
      secondValue: "Second value",
      negated: "Does not match",
      operators: {
        eq: "is",
        ne: "is not",
        lt: "is less than",
        lte: "is at most",
        gt: "is greater than",
        gte: "is at least",
        in: "is one of",
        contains: "contains",
        starts_with: "starts with",
        is_null: "is empty",
      },
      kind: "Calculation",
      kinds: {
        value: "Value",
        if: "If … then … otherwise",
        boolean: "True when",
      },
      operation: "Operation",
      arithmetic: {
        none: "No operation",
        add: "plus",
        subtract: "minus",
        multiply: "times",
        divide: "divided by",
      },
      result: "Result",
      wrap: {
        none: "As is",
        round: "Round",
        abs: "Absolute value",
        coalesce: "If empty, use",
      },
      digits: "Decimal places",
      then: "Then",
      else: "Otherwise",
      true: "True",
      false: "False",
      currency: "Currency",
      utc: "UTC",
      missing: "Missing column {id}",
      invalidValue: "Enter a valid value ({type}).",
      notVisual: {
        function:
          "This formula uses a function the visual builder cannot show. Edit it as a formula.",
        nesting:
          "This formula nests calculations deeper than the visual builder can show. Edit it as a formula.",
        operand:
          "This formula compares something other than a column on the left. Edit it as a formula.",
        literal:
          "This formula uses a value the visual builder cannot show, such as an empty value or structured data. Edit it as a formula.",
        negation:
          "This formula negates more than a single condition. Edit it as a formula.",
        arity:
          "This formula calls a function with an unusual number of arguments. Edit it as a formula.",
      },
    },
    errors: {
      formatType:
        "A format can only be set on a number column. Choose a column of numbers.",
      grainUnsupported:
        "A measure of this widget is calculated for each value of a date or time the widget groups by week, month or day. Group by that dimension itself, or choose another measure.",
      grainInvalid:
        "A day, week or month can only be chosen for a date or time dimension the widget is grouped by.",
      interactionGrain:
        "Clicking cannot set a filter from a group of several days. Group by the dimension itself, or turn the interaction off.",
      window:
        "Check the rolling and comparison measures. Each needs a base measure, a date dimension on the provider reporting date and a length within the allowed range.",
      windowGrouping:
        "Rolling and comparison measures have one value per date. Show them by their date dimension, for example as a line chart or table. Only comparisons with the previous month, year or period of equal length can show a single value, and only for one closed date range.",
      windowRange:
        "This comparison needs a complete date range. Choose both a start and an end date.",
      windowRangeDefault:
        "This comparison needs a date range. Add a shared date filter set to Range on its date, with a default start and end date, or show the measure grouped by that date.",
      periodUnsupported:
        "This widget reads its own period, but its model has no reporting date dimension. Choose a model with a reporting date, or remove the period.",
      windowFilterMode:
        "Rolling and comparison measures can only follow a date filter that selects a range. Set its control to Range, or exclude this widget from it.",
      windowFilter:
        "Filter the date of rolling and comparison measures only with from and to conditions joined by AND, and use the same date dimension for all of them.",
      history:
        "This published version is unavailable. Reload its history and choose another version.",
      unavailable:
        "A required source or input version is unavailable. Check its connection and published preparations before restoring or publishing.",
      pinConflict:
        "These inputs depend on different published versions of the same preparation. Use latest published inputs, or remove the input that needs a newer version.",
      scope:
        "Group by the required dimensions, or select one value for each, before using this measure.",
      labelSeveral:
        "The name in this filter belongs to several values of a dimension this measure keeps separate. Group by that dimension, or filter by one of its values.",
      labelSeveralCount:
        "The name in this filter belongs to {count} different {dimension} values, and this measure keeps each {dimension} separate. Group by {dimension} to see each one, or filter by one of its values.",
      label:
        "Choose a text column for display names. Each identity needs one consistent name.",
      pending:
        "Waiting for this source’s first complete import. Check the connection’s sync status; data will appear when the provider report arrives.",
      notSynced:
        "This source is turned off on its connection and has no stored data. Turn it on in the connection’s settings to sync it.",
      generic: "This operation could not finish. Try again.",
      conflict:
        "Someone changed this data. Reload the page before saving again.",
      formula:
        "Check the formula’s names, functions and brackets, then try again.",
      builderIncomplete: "Complete every condition, or remove the empty ones.",
      field:
        "A referenced column is unavailable. Review the selected dataset and columns.",
      cardinality:
        "The matching side contains duplicate keys. Choose a unique key or remove duplicates before merging.",
      units:
        "These values have incompatible types, units or currencies. Align them explicitly before calculating.",
      currencyUnit:
        "An amount with a currency column needs a unit (currency, or currency_minor for amounts in cents). Set its unit and try again.",
      limit:
        "This operation exceeds your workspace’s processing or storage policy. Narrow the data or ask your administrator to adjust it.",
      expired:
        "This source’s retained data has expired. Refresh the source or choose another dataset.",
      unpublished: "Publish the referenced preparation before using it here.",
      invalid: "Check the entered values and required fields.",
      conversion:
        "Some values in this column cannot be changed to the chosen type. Choose “Use an empty value” for them, or pick another type.",
      numeric:
        "This needs a number. Use a number column or value here, or change the column’s type first.",
      cycle:
        "These dependencies form a loop. Remove the relationship or step that points back to itself.",
      interaction:
        "Clicking this widget cannot set the chosen filter. Use a table or chart grouped by the dimension that filter maps to, or turn the interaction off.",
      filter:
        "This measure cannot use the selected dimension or filter. Add a compatible relationship or choose another dimension.",
    },
    completion: {
      label: "Suggestions",
      kinds: {
        function: "Function",
        field: "Column",
        measure: "Measure",
        operator: "Operator",
        keyword: "Value",
      },
      params: {
        value: "value",
        number: "number",
        digits: "decimal places",
        text: "text",
        search: "search text",
        condition: "condition",
        then: "if true",
        else: "if false",
        fallback: "fallback",
        list: "list",
        date: "date",
        json: "structured data",
        key: "key",
        left: "left",
        right: "right",
      },
    },
    /** Type inference on paste and the "Detect types" step (#958). */
    inference: {
      detected:
        "Detected from {count, plural, one {# value} other {# values}}.",
      assumed:
        "Assumed from {count, plural, one {# value} other {# values}}; check it.",
      empty: "No values to detect a type from; kept as text.",
      detectedType: "Detected type: {type}.",
      decimalComma: "Read with a decimal comma: 1.234,5 is 1234.5.",
      decimalPoint: "Read with a decimal point: 1,234.5 is 1234.5.",
      dayFirst: "Read day before month: 01.02.2026 is 1 February 2026.",
      monthFirst: "Read month before day: 01/02/2026 is January 2, 2026.",
      booleanDigits: "1 and 0 are read as true and false.",
      timeZone: "Times without a time zone are read as UTC.",
      nearMiss: "Kept as text: row {row} “{value}” does not read as {type}.",
      ambiguousDates:
        "Kept as text: dates like 01/02/2026 could be day or month first. Choose Date to read them month first.",
      ambiguousDatesAsk:
        "Kept as text: dates like 01/02/2026 could be day or month first. Choose Date, then say which is meant.",
      failure: "Row {row}: “{value}” does not read as {type}.",
    },
    detect: "Detect column types",
    detectHint:
      "Text columns whose values all read as another type in the first 100 rows. Change a type or set it to Text to leave a column as it is. Each column becomes a type change step.",
    detectLoading: "Reading the sample …",
    detectNone: "No text columns to detect.",
    detectNothing:
      "No text column reads as another type. Choose a type to change one.",
    readValues: "Read values as people write them",
    readValuesHint:
      "Thousands separators, yes/no words, dates like 31.12.2026 and times without a zone (read as UTC). Empty text becomes an empty value.",
    decimalSeparator: "Decimal separator",
    decimalPointOption: "Point (1,234.5)",
    decimalCommaOption: "Comma (1.234,5)",
    dateOrder: "Dates with . or /",
    dayFirstOption: "Day first (31.12.2026)",
    monthFirstOption: "Month first (12/31/2026)",
    types: {
      string: "Text",
      boolean: "True / false",
      integer: "Whole number",
      number: "Floating-point number",
      decimal: "Exact decimal",
      date: "Date",
      timestamp: "Timestamp",
      json: "Structured data",
    },
  },
} as const;
