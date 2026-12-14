/**
 * The custom API builder (milestone 13, #807): the six steps, the response
 * tree and field mapping, the test panel and request log, the list of
 * custom APIs and "connect an existing one".
 */
export const customApiEn = {
  customApi: {
    title: {
      new: "Build a custom API",
      edit: "Edit {name}",
      view: "{name}",
    },
    steps: {
      basics: "Basics",
      login: "Login",
      request: "Request",
      response: "Response",
      paging: "Paging and time window",
      review: "Schedule and review",
    },
    stepper: {
      label: "Steps",
      done: "complete",
      upcoming: "not yet available",
      stepOf: "Step {current} of {total}",
    },
    nav: {
      back: "Back",
      continue: "Continue",
      discard: "Discard",
      discarding: "Discarding…",
      before: "Before you continue",
      backToList: "Custom APIs",
      openCount:
        "{count, plural, one {# thing is still open} other {# things are still open}}: see “Before you continue” under the step.",
      restoring: "Loading the draft…",
      saveDraft: "Save draft",
      draftUnreadable: "This draft could not be read",
      draftUnreadableHelp:
        "It was saved by another version of netrics or is damaged. It stays as it is in Custom APIs; Save draft here saves a new draft.",
      saveDraftNeedsName: "Give it a name under Basics first.",
      draftSaved: "Draft saved",
    },
    discard: {
      title: "Discard this new custom API?",
      text: "It is not saved yet: everything you entered is dropped.",
      textLogin:
        "It is not saved yet: everything you entered is dropped, and the test login is deleted.",
      confirm: "Discard",
      titleSaved: "Discard your changes?",
      textSaved:
        "Your unsaved changes are lost. The saved custom API stays as it is.",
      textSavedLogin:
        "Your unsaved changes are lost and the test login is deleted. The saved custom API stays as it is.",
      textDraft:
        "Your changes since the draft was saved are lost. The saved draft stays in Custom APIs.",
      textDraftLogin:
        "Your changes since the draft was saved are lost and the test login is deleted. The saved draft stays in Custom APIs.",
      confirmSaved: "Discard changes",
      cancel: "Keep editing",
    },
    failures: {
      draft: "This step could not be saved",
      draftHelp: "Check what the step says, then continue again.",
      secrets: "The login was not saved",
      secretsHelp: "Check the login and save it again.",
      signIn: "The sign-in did not start",
      signInHelp:
        "Check the OAuth settings and the saved client, then sign in again.",
      saveDraft: "The draft was not saved",
      saveDraftHelp: "Nothing is lost: save the draft again.",
    },
    fieldErrors: {
      required: "Enter a value.",
      httpsUrl: "Enter an address that starts with https:// and names a host.",
      urlCredentials:
        "Remove the user name and password from the address: the login goes in the login fields.",
      secretMissing: "Enter it here; Continue saves it.",
      environmentDuplicate: "Another environment has this name.",
      wholeNumber: "Enter a whole number.",
      atLeast: "Enter {min} or more.",
      atMost: "Enter {max} or less.",
      tooLong: "Use at most {max} characters.",
      controlCharacters:
        "Use only visible characters (no tabs or line breaks).",
      pickValue: "Pick the value again in the response.",
    },
    basics: {
      name: "Name",
      baseUrl: "Base URL",
      baseUrlHelp:
        "Starts with https://. netrics only sends requests to the addresses you enter here.",
      environments: "Environments",
      addEnvironment: "Add environment",
      stagingName: "Staging",
      default: "default",
      unnamed: "Environment {n}",
      environmentName: "Environment name",
      removeEnvironment: "Remove",
      removeEnvironmentNamed: "Remove environment {name}",
      testEnvironment: "Test with",
      testEnvironmentHelp:
        "Test requests go to this environment. Connections choose their own.",
      environmentWarning:
        "Testing with another environment, or removing this one, deletes the saved login.",
      hostWarning:
        "Changing this address deletes the saved login. You enter it again in the Login step.",
    },
    login: {
      method: "How does the API sign in?",
      methods: {
        none: "No login",
        api_key: "API key",
        bearer: "Bearer token",
        basic: "Username and password",
        oauth_client_credentials: "OAuth (client credentials)",
        oauth_authorization_code: "OAuth (sign in with your account)",
      },
      methodWarning:
        "Changing the method deletes the saved login. You enter it again.",
      noLogin: "This API needs no login.",
      placement: "Send the key as",
      header: "Header",
      query: "Query parameter",
      paramName: "Name",
      apiKey: "API key",
      headerName: "Header name",
      prefix: "Prefix",
      token: "Token",
      username: "Username",
      password: "Password",
      tokenUrl: "Token URL",
      authorizeUrl: "Authorize URL",
      revokeUrl: "Revoke URL (optional)",
      scopes: "Scopes",
      scopesHelp: "Separated by spaces.",
      clientAuth: "Send the client credentials",
      clientAuths: {
        body: "In the request body",
        basic: "As HTTP basic auth",
      },
      pkce: "Use PKCE (recommended)",
      authorizeParams: "Extra authorize parameters",
      clientId: "Client ID",
      clientSecret: "Client secret",
      save: "Save login",
      saveNothing: "Enter the login first.",
      secretSaved:
        "Saved. netrics keeps it encrypted and never shows it again.",
      replace: "Replace",
      hostChanged:
        "You changed where netrics sends your login. Enter it again.",
      oauthOwnApp:
        "netrics can't register an app for an API it doesn't know. Register one at your provider and enter this redirect URL there:",
      oauthUnavailable: "The redirect URL is not available yet.",
      copy: "Copy",
      copied: "Copied",
      copyFailed: "Could not copy. Select the URL and copy it yourself.",
      signIn: "Sign in",
      signInTitle: "Sign in with your account",
      redirectUrl: "Redirect URL",
      signInFirst: "Save the client ID and secret, then sign in.",
      oauthChangeWarning:
        "Changing the URLs, the client ID or the client secret ends the sign-in. You then sign in again.",
    },
    request: {
      method: "Method",
      getHelp: "GET reads the address; it sends no body.",
      postHelp:
        "POST sends a body and stays on this address for every page. Use it only for requests that read data, such as GraphQL queries or search APIs.",
      bodyKind: "Body",
      bodyKinds: { json: "JSON body", graphql: "GraphQL query" },
      bodyJson: "Body (JSON)",
      bodyHelp:
        "Put a value in braces inside a text value, such as \"'{{'account_id'}}'\": connection values and the window start and end.",
      bodyNoPage:
        "Paging values can't go into the body as values in braces: choose the body value they replace in the Paging step.",
      jsonReadOnly:
        "netrics can't check what a JSON body does at the API. You confirm that it only reads data before a test sends it and when you save.",
      bodyErrors: {
        syntax: "This isn't valid JSON yet.",
        limits: "The body is too large or nested too deeply.",
        empty: "Enter the GraphQL query.",
        variables: {
          syntax: "The variables aren't valid JSON yet.",
          object:
            "The variables are a JSON object, such as '{' \"first\": 10 '}'.",
          limits: "The variables are too large or nested too deeply.",
        },
      },
      graphqlQuery: "GraphQL query",
      graphqlQueryHelp:
        "Sent exactly as written. Put values in braces into the variables, not into the query.",
      graphqlCheck: {
        ok: "One query operation: it only reads data.",
        syntax: "The query isn't valid GraphQL yet.",
        not_query: "Only a query can be sent: no mutation and no subscription.",
        several_definitions:
          "Send exactly one query: no second operation and no fragment definitions.",
        placeholder:
          "The query is sent as written: move values in braces into the variables.",
      },
      graphqlVariables: "Variables (JSON object)",
      graphqlVariablesHelp:
        "Text values may hold values in braces: connection values and the window start and end.",
      path: "Path",
      query: "Query parameters",
      headers: "Headers",
      variables: "Connection values",
      variablesHelp:
        "Values each connection fills in, such as an account ID. Secret ones may only be used in the login.",
      addRow: "Add",
      name: "Name",
      value: "Value",
      label: "Label",
      secret: "Secret",
      secretHelp: "Masked, saved once, never shown again.",
      addVariable: "Add connection value",
      testValue: "Value for the test",
      remove: "Remove",
      placeholderHelp:
        "Insert a value with '{'braces'}': connection values, window start and end, or the paging value.",
      placeholderBodyHelp:
        "Insert a value with '{'braces'}' into a text value of the body: connection values, window start and end. Paging values go into the body through the Paging step.",
      placeholderPostPathHelp:
        "Insert a value with '{'braces'}' into the path: connection values, window start and end. A POST request stays on its endpoint: page values go into the URL parameters or, through the Paging step, the body.",
      insert: "Insert value",
      send: "Send test request",
    },
    response: {
      pickRecords: "Click the list that holds your records.",
      pickFields: "Tick the fields to keep. Everything else is not stored.",
      noRecords:
        "The request returned no records. Change the request or the time window and send it again.",
      noTest: "Send a test request to see the response and tick fields.",
      useAsRecords: "Use as records",
      wholeResponse: "The whole response",
      recordsAt:
        "Records: {path} ({count, plural, one {# record} other {# records}})",
      changeRecords: "Pick another list",
      recordsTitle: "Where the records are",
      keepRecords: "Keep this list",
      fieldsTitle: "Fields",
      fieldsTreeLabel: "First record",
      suggested: "Suggested: {type}",
      types: {
        string: "Text",
        boolean: "Yes/no",
        integer: "Whole number",
        number: "Number",
        decimal: "Decimal (money)",
        date: "Date",
        timestamp: "Date and time",
        json: "JSON",
        image: "Image URL",
      },
      columns: {
        field: "Field",
        name: "Name",
        type: "Type",
        unit: "Unit",
        currency: "Currency field",
        nullable: "May be empty",
        classification: "Classification",
        retention: "Keep (days)",
        path: "Source path",
        marks: "Marks",
      },
      mapping: {
        tableLabel: "Fields to keep",
        toolbarLabel: "Fields",
        searchLabel: "Search fields",
        searchClear: "Clear search",
        count: "{shown} of {total}",
        noMatch: "No field matches “{query}”.",
        rowMenu: "Actions for {name}",
        edit: "Edit details",
        makeKey: "Make key",
        useAsTime: "Use as time",
        stopTime: "Stop using as time",
        remove: "Remove",
        done: "Done",
        limit: "at most {max}",
        lostTime:
          "No longer the time field: a {type} field can't be one. Use a date field as time.",
        nowTime:
          "No longer the time field: a {type} field can't be one. {name} is the time field now.",
        nowKey:
          "No longer the key: a {type} field can't be one. {name} is the key now.",
        lostKey:
          "No longer the key: a {type} field can't be one. Make another field the key.",
      },
      classifications: {
        public: "Public",
        internal: "Internal",
        personal: "Personal",
      },
      key: "Key",
      timeField: "Time field",
      timeMark: "Time",
      noCurrency: "No currency field",
      keyNotNullable: "The key is never empty.",
      keyWarning:
        "The key is {key}. Records with the same {key} merge into one, so most of them may be lost. Pick a field that identifies each record.",
      useTimeKey: "Use {time} as key",
      preview: "Preview ({count, plural, one {# row} other {# rows}})",
      updatePreview: "Update preview",
      previewStale: "The fields changed. Update the preview to see them.",
      truncated:
        "Shortened for the preview. Everything is read when the connection syncs.",
      skipped:
        "{count, plural, one {# record was} other {# records were}} skipped because the key could not be read.",
      nulled:
        "{field}: {count, plural, one {# value} other {# values}} could not be read and became empty.",
      cut: "{count, plural, one {# more} other {# more}}",
      images: {
        label: "Image hosts",
        help: "netrics copies images only from these hosts. Separate them with commas; *.example.com allows every subdomain.",
        apiOnly:
          "Without image hosts, images are copied only from the API host {host}.",
        seen: "Images in the test response are on {hosts}, which images aren't copied from yet.",
        allow: "Allow {hosts}",
        limit:
          "A custom API copies images from at most {max} image hosts: remove one before adding more.",
      },
    },
    tree: {
      label: "Response",
      items: "{count, plural, one {# item} other {# items}}",
      keys: "{count, plural, one {# key} other {# keys}}",
      expand: "Expand",
      collapse: "Collapse",
    },
    paging: {
      style: "Paging",
      method: "Paging method",
      styles: {
        none: "No paging",
        page_number: "Page number",
        offset: "Offset and limit",
        cursor: "Cursor",
        next_url: "Next link",
      },
      styleHelp: {
        none: "The API returns all records in one answer.",
        page_number: "The API takes a page number, such as ?page=2.",
        offset:
          "The API takes how many records to skip and how many to return.",
        cursor: "Each answer holds a value that asks for the next page.",
        next_url: "Each answer holds the address of the next page.",
      },
      param: "Parameter",
      start: "First page",
      sizeParam: "Page size parameter (optional)",
      size: "Page size",
      offsetParam: "Offset parameter",
      limitParam: "Limit parameter",
      limit: "Limit",
      cursorPath: "Cursor in the response",
      cursorParam: "Send the cursor as",
      postNoNextUrl:
        "A POST request stays on its address, so it can't follow a next link from the response.",
      placement: {
        url: "URL parameter",
        body: "Value in the body",
        param: "Parameter name",
        bodyPath: "Body value",
        choose: "Choose a value",
        bodyHelp:
          "The value at this place in the body is replaced on every page; it keeps the type the page value has.",
        bodyHelpGraphql:
          "A value under variables is replaced on every page; the query itself never changes.",
      },
      firstPage: {
        title: "On the first page",
        null: "Send null",
        omit: "Leave the value out",
        help: "There is no cursor before the first page. Leaving it out works only for an object property, not for a list element.",
      },
      nextSource: "Where is the next link?",
      nextBody: "In the response",
      nextHeader: "Link header",
      nextPath: "Next link in the response",
      nextBodyHelp: "The address is a value in the answer's body.",
      nextHeaderHelp: "The address is in the answer's Link header.",
      picked: "Picked: {path}",
      noResponse:
        "Send a test request first: the value is picked in its response.",
      pickInTree: "Click the value in the response below.",
      useValue: "Use",
      notPicked: "Not picked yet",
      test: "Test paging",
      fetched:
        "Fetched {pages, plural, one {# page} other {# pages}} and {records, plural, one {# record} other {# records}}.",
      window: {
        title: "Time window",
        kind: "Window values",
        help: {
          none: "The request asks for no time range.",
          date: "The request asks for whole days, such as from=2026-11-21.",
          timestamp: "The request asks for a range of dates and times.",
        },
        none: "None",
        date: "Dates",
        timestamp: "Date and time",
        stepDays: "Step (days)",
        lookbackDays: "Look back (days)",
        format: "Format of the window values",
        formats: {
          date: "ISO date (2026-11-21)",
          timestamp: "ISO timestamp (2026-11-21T00:00:00Z)",
          unix_seconds: "Unix seconds",
          unix_millis: "Unix milliseconds",
        },
      },
    },
    review: {
      schedule: "Schedule",
      refresh: "Refresh every (minutes)",
      refreshLimits: "From {min} to {max} minutes. {help}",
      backfillLimits: "Up to {max} days.",
      edit: "Edit",
      editStep: "Edit {step}",
      facts: {
        none: "–",
        name: "Name",
        request: "Request",
        records: "Records",
        fields: "Fields",
        fieldCount: "{count, plural, one {# field} other {# fields}}",
      },
      refreshHelp:
        "The server may raise this to the shortest interval it allows.",
      backfill: "Load history (days)",
      mode: "How new data is stored",
      modes: {
        upsert: "Update by key",
        append: "Add as new rows",
        replace_window: "Replace the time window",
        snapshot: "Replace everything",
      },
      modeHelp: {
        upsert: "A record with a known key replaces the stored one.",
        append: "Every record is stored once; the key drops repeats.",
        replace_window:
          "The records of a time window replace what was stored for it.",
        snapshot: "Each sync replaces all records with the current list.",
      },
      summary: "Summary",
      streamSummary:
        "{name}: {count, plural, one {# field} other {# fields}}, key {key}",
      hosts: "netrics will send requests to {hosts}.",
      imageHosts: "netrics will copy images from {hosts}.",
      save: "Save and connect",
      saveVersion: "Save new version",
      retry: "Retry",
      promoteFailed:
        "The custom API was saved, but the connection could not be created:",
      stale:
        "Someone saved a newer version. Reload the page to edit it; your changes here are not saved.",
      fixFirst: "Fix these first:",
      readOnly: {
        title: "Does this request only read data?",
        help: "These requests send a JSON body with POST. netrics can't check what they do at the API. The version you save records that you confirmed each request as shown here; any change to a request asks again.",
        confirm: "{name}: this request only reads data.",
      },
    },
    test: {
      readOnly: {
        title: "Does this request only read data?",
        help: "This test sends a JSON body with POST. netrics can't check what such a request does at the API: confirm that it only reads data before it is sent. Any change to the request asks again.",
        confirm: "This request only reads data.",
        send: "Send the test",
        cancel: "Cancel",
        request: "Request",
        body: "Body",
        query: "Query parameters",
        headers: "Headers",
        firstRequest: "The first request sends:",
        laterRequests: "Later requests change only these values:",
        cursorNull:
          "The first request sends null at {path}: there is no cursor yet.",
        cursorOmitted:
          "The first request leaves out {path}: there is no cursor yet.",
        laterOffset:
          "{path}: the next offset, counting up by the number of records the previous page returned",
        laterLimit: "{path}: {limit} on every request",
        laterCursor: "Cursor at {path}: from the previous response",
        firstUrl: "Page values in the URL of the first request:",
        urlOmitted: "{param}: left out, there is no cursor yet",
        laterUrlNumber:
          "URL parameter {param}: the next page number, counting up by 1",
        laterUrlFixed: "URL parameter {param}: {value} on every request",
        laterUrlOffset:
          "URL parameter {param}: the next offset, counting up by the number of records the previous page returned",
        laterUrlCursor:
          "URL parameter {param}: the cursor from the previous response",
      },
      title: "Test",
      none: "No test yet. Send the step's test request to see the answer here.",
      refused: "The test request was not sent",
      refusedHelp: "Check what it says, then send the test again.",
      failed: "The test failed",
      failedHelp: "Check the login and the request, then send the test again.",
      passed: "Passed",
      requestCount: "{count, plural, one {# request} other {# requests}}",
      response: "Response",
      responseSummary: "HTTP {status} · {kb} KB",
      responseLabel: "Response of the test",
      copy: "Copy",
      copied: "Copied",
      copyFailed: "Copy failed: the response is selected.",
      ok: "The request worked.",
      running: "Sending…",
      wait: "Too many test requests. Try again in {seconds, plural, one {# second} other {# seconds}}.",
      window: "Time window of the test: {start} to {end}",
      status: "HTTP {status}",
      missing: "Enter and save first: {names}.",
    },
    log: {
      title: "Requests",
      columns: {
        page: "Page",
        method: "Method",
        url: "URL",
        status: "Status",
        time: "Time",
        size: "Size",
      },
      tableLabel: "Requests of the test",
      failed: "Failed",
      noStatus: "No answer",
      ms: "{ms} ms",
      kb: "{kb} KB",
    },
    list: {
      title: "Custom APIs",
      description:
        "Your own JSON APIs as sources. Build one once, then connect it as often as you need.",
      build: "Build a custom API",
      import: "Import",
      emptyTitle: "No custom APIs yet",
      emptyDescription:
        "Build one from your API's address and login, or import a definition file someone exported.",
      filteredTitle: "No custom APIs match",
      filteredDescription:
        "Nothing matches the search, or every match is archived. Clear the filters to see all.",
      clearFilters: "Clear filters",
      toolbarLabel: "Find custom APIs",
      searchLabel: "Search custom APIs",
      searchPlaceholder: "Search by name",
      clearSearch: "Clear search",
      showArchived: "Show archived",
      count: "{count, plural, one {# custom API} other {# custom APIs}}",
      countOf: "{shown} of {total}",
      tableLabel: "Custom APIs",
      loading: "Loading custom APIs…",
      menuLabel: "Actions for {name}",
      sortBy: {
        label: "Sort by",
        ascending: "ascending",
        descending: "descending",
      },
      columns: {
        name: "Name",
        version: "Version",
        connections: "Connections",
        updated: "Updated",
        status: "Status",
      },
      status: {
        archived: "Archived",
        inUse: "In use",
        draft: "Draft",
      },
      phoneConnections:
        "{count, plural, =0 {No connections} one {# connection} other {# connections}}",
      version: "v{version}",
      noVersion: "–",
    },
    menu: {
      more: "More actions",
      open: "Open",
      connect: "Connect",
      export: "Export",
      restoreVersion: "Restore a version",
      archive: "Archive",
      archiveTitle: "Archive {name}?",
      archiveText:
        "It leaves the list (Show archived brings it back into view) and takes no new versions or connections. Its connections keep syncing. Restore brings it back as it was.",
      archived: "{name} is archived.",
      restore: "Restore from archive",
      restored: "{name} is restored.",
      exportFailed: "The export did not work: {reason}",
      continueDraft: "Continue",
      deleteDraft: "Delete draft",
      deleteDraftTitle: "Delete the draft {name}?",
      deleteDraftText:
        "Everything entered in it is lost. Deleting cannot be undone.",
      draftDeleted: "The draft {name} is deleted.",
    },
    reasons: {
      cannotCreate: "Your role cannot connect or build custom APIs.",
      cannotUpdate: "Your role cannot change custom APIs.",
      cannotRestore: "Your role cannot restore custom APIs from the archive.",
      archivedConnect: "An archived custom API takes no new connections.",
      archivedVersion: "An archived custom API takes no new versions.",
      oneVersion: "This custom API has one version only.",
    },
    detail: {
      breadcrumbLabel: "Where you are",
      description:
        "{count, plural, =0 {No connections} one {Used by # connection} other {Used by # connections}}",
      archivedDescription: "Archived · {connections}",
      tabsLabel: "Custom API sections",
      tabLoading: "Loading {tab}…",
      tabs: {
        builder: "Builder",
        summary: "Definition",
        connections: "Connections",
        history: "History",
      },
      loading: "Loading the custom API…",
    },
    oauth: {
      connected: "Signed in. You can send a test request now.",
      reauthorized: "Signed in again. You can send a test request now.",
      denied: "The sign-in was cancelled at the provider. Sign in again.",
      invalid_state:
        "The sign-in took too long or was started elsewhere. Sign in again.",
      forbidden: "Your role can't sign in this custom API.",
      scope_missing:
        "The provider didn't grant every scope the API needs. Sign in again and allow all of them.",
      account_mismatch:
        "You signed in with another account than before. Sign in with the same account.",
      failed:
        "The sign-in didn't work. Check the token URL, the client ID and the client secret, then sign in again.",
    },
    connect: {
      title: "Connect {name}",
      description:
        "A new source from this custom API: its environment, the values and login of this connection, and how often it syncs.",
      formLabel: "Connection",
      environment: "Environment",
      environmentOption: "{name} ({url})",
      environmentLocked:
        "The sign-in of this connection is bound to its environment.",
      name: "Connection name",
      values: "Connection values",
      login: "Login",
      loginDescription:
        "Stored encrypted with this connection. netrics never shows it again.",
      project: "Project",
      noProject: "No project",
      archivedProject: "{name} (archived)",
      submit: "Connect",
      signInNext: "After connecting you sign in at the provider.",
      refresh: "Sync every",
      refreshDefault: "Definition default ({interval})",
      refreshCustom: "Custom",
      refreshMinutes: "Minutes",
      refreshHelp:
        "Between {min} and {max}. You can change it later on the connection’s page.",
      failedTitle: "The connection was not created",
      failedDescription:
        "Check the values and the login, then connect again. Nothing you typed is lost.",
    },
    viewer: {
      readOnly:
        "You can view this custom API. Changing it needs the editor role.",
      title: "Definition",
      factsLabel: "About this custom API",
      auth: "Login",
      environments: "Environments",
      streamFields: "Fields of {name}",
      field: "{name} · {type}",
    },
    hints: {
      secretMissing:
        "To send a test request, enter and save the login. Saving changes doesn't need it.",
      secretValueMissing:
        "To send a test request, enter and save the secret connection values. Saving changes doesn't need them.",
      variableValue:
        "To send a test request, enter a value for every connection value. Saving changes doesn't need them.",
    },
    errors: {
      leave: "Leave the builder? Your test login is deleted after 24 hours.",
    },
    history: {
      title: "Versions",
      tableLabel: "Versions",
      columns: {
        version: "Version",
        when: "Saved",
        author: "By",
        changes: "What it holds",
        status: "Status",
      },
      versionName: "Version {version}",
      unknownAuthor: "Someone who left",
      current: "Current",
      sameAs: "Same as version {version}",
      summary:
        "{streams, plural, one {# data set} other {# data sets}}, {fields, plural, one {# field} other {# fields}}",
      menuLabel: "Actions for version {version}",
      view: "View",
      viewTitle: "Version {version}",
      viewDescription: "Read only. Saved {time}.",
      restore: "Restore this version",
      restoreTitle: "Restore version {version}?",
      restoreConfirm:
        "Restore version {version}? This adds a new version. Connections keep their version until you update them.",
      restoreAction: "Restore version {version}",
      restored: "Version {version} is restored as version {current}.",
      currentReason: "This is the current version.",
      newer: "Newer versions",
      older: "Older versions",
      pagesLabel: "Pages of versions",
      loadFailed: "The versions did not load",
      loadFailedDescription: "Try again in a moment.",
      retry: "Try again",
      empty: "No versions",
    },
    import: {
      title: "Import a custom API",
      description:
        "A definition file someone exported (no logins, no connection values). It becomes a new custom API here.",
      button: "Import",
      file: "Definition",
      fileDescription:
        "Paste the file's JSON, or choose the file. At most 512 KB.",
      chooseFile: "Choose a file…",
      chosen: "From {name}",
      name: "Name",
      nameDescription: "Leave it empty to keep the name in the file.",
      optional: "optional",
      project: "Project",
      noProject: "No project",
      jsonBodiesTitle: "This definition sends JSON bodies with POST",
      jsonBodies:
        "netrics can't check that such a request only reads data, and it doesn't take over the confirmation of whoever exported the file.",
      readOnlyConfirm: "I confirm that these requests only read data.",
      readOnlyMissing: "Confirm that these requests only read data.",
      missing: "Paste a definition or choose a file.",
      tooLarge: "The file is larger than 512 KB.",
      notJson: "This is not JSON.",
      notExport:
        "This is not an exported custom API definition (netrics.custom-api-definition).",
      invalid: "This is not a valid custom API definition: {issues}",
      discardTitle: "Discard the import?",
      discardText: "The definition you pasted or chose is dropped.",
      discard: "Discard",
      keepEditing: "Keep editing",
      failedTitle: "The custom API was not imported",
      failedDescription:
        "Nothing you entered is lost. Check the definition, then import again.",
    },
    connections: {
      tableLabel: "Connections of this custom API",
      empty: "No connections yet",
      emptyDescription:
        "Each connection is a source that reads this custom API with its own login and values.",
      columns: {
        name: "Name",
        status: "Status",
        lastSync: "Last sync",
        version: "Version",
      },
      version: "v{version}",
      updateAvailable: "Update available",
      review: "Review update",
      open: "Open",
      menuLabel: "Actions for {name}",
    },
    update: {
      title: "Update {name}",
      banner: "A newer version of {name} is available (version {version}).",
      review: "Review update",
      fromTo: "From version {from} to version {to}",
      changesTitle: "What changes",
      noChanges: "Nothing changes for this connection's data.",
      general: "Login and settings",
      changes: {
        stream_added: "{stream} is new. Its history is read at the next sync.",
        stream_removed: "{stream} will stop updating. Its data stays.",
        field_added: "Field {field} in {stream} is new.",
        field_removed:
          "Field {field} in {stream} will no longer be read. Its past values stay.",
        field_changed: "Field {field} in {stream} changes: {aspects}.",
        request_changed: "{stream} is read from a changed request.",
        pagination_changed: "{stream} pages differently.",
        window_changed: "{stream} reads a changed time window.",
        mode_changed: "{stream} keeps its rows differently.",
        environment_added: "Environment {environment} is new.",
        environment_removed: "Environment {environment} is removed.",
        environment_url_changed: "Environment {environment} has a new address.",
        auth_changed: "The login settings change.",
        variable_added: "Connection value {variable} is new.",
        variable_removed: "Connection value {variable} is no longer used.",
        schedule_changed: "The refresh interval changes.",
        images_changed:
          "The image settings change: which hosts images are copied from, or how many.",
      },
      aspects: {
        type: "type",
        path: "path",
        role: "role",
        format: "format",
        unit: "unit",
        classification: "classification",
        nullable: "may be empty",
        name: "name",
      },
      needs: {
        title: "Before you update",
        environment_removed:
          "The environment {environment} is gone. Choose another one.",
        variable_required: "Enter a value for {variable}.",
      },
      login: {
        kept: "The saved login stays.",
        hosts_changed:
          "This version sends the login to other addresses. Your saved login isn't sent there: you'll need to enter the login again.",
        auth_changed:
          "This version uses another login method. You'll need to enter the login again.",
        oauthHosts:
          "This version uses other addresses. The sign-in isn't carried over: enter the client again and sign in again after the update.",
        oauthMethod:
          "This version uses another login method. Enter the login again and sign in after the update.",
        enterNow: "You can enter the new login now (optional):",
      },
      environment: "Environment",
      apply: "Update connection",
      stale: "The connection changed meanwhile. Review the update again.",
      done: "The connection uses version {version} now.",
      back: "Back to the connection",
      loginTitle: "Login",
      failed: "Not updated",
      fillNeeds: "Answer what the update needs first.",
      noneTitle: "No update to review",
      noneDescription:
        "This connection already uses the newest version of its API, or the update is no longer offered.",
    },
    connectionRequests: {
      title: "Requests",
      help: "What this connection sends to the API, as its definition version says. Values in braces are filled in for each request.",
      graphql:
        "A GraphQL query, sent with POST. netrics checked that it is a single query that only reads data.",
      jsonReadOnly:
        "A JSON body, sent with POST. The definition's author confirmed that this request only reads data; netrics can't verify it.",
      request: "Request",
      query: "GraphQL query of {name}",
      variablesOf: "Variables of {name}",
      body: "JSON body of {name}",
      copy: "Copy",
      copied: "Copied",
      copyFailed: "Copy failed: the code is selected",
    },
    connectionLogin: {
      method: "Method",
      replaceClient: "Replace the client",
      fillAll: "Fill in every field first.",
      saveFailed: "Login not saved",
      signInFailed: "Sign-in could not start",
      enterAgain: "Enter the login again in the Login panel.",
      title: "Login",
      missing:
        "This connection has no login for its current version. Enter it again to continue syncing.",
      replace: "Replace the login",
      save: "Save login",
      saved: "The login is saved.",
      client: "OAuth client",
      clientHelp:
        "Enter the client ID and secret of your OAuth app. A new client ID needs a new sign-in.",
      saveClient: "Save client",
      signInNeeded: "Sign in with your account so netrics can read the data.",
      signIn: "Sign in",
    },
    issues: {
      nameRequired: "Enter a name.",
      baseUrlHttps: "The base URL starts with https:// and names a host.",
      baseUrlInvalid:
        "Remove the trailing slash, query or fragment from the base URL.",
      baseUrlCredentials:
        "Remove the user name and password from the base URL: the login goes in the Login step.",
      environmentName: "Name every environment.",
      environmentDuplicate: "Two environments have the same name.",
      loginSettings: "Complete the login settings.",
      secretMissing: "Enter and save the login.",
      pathSlash: "The path starts with /.",
      pathInvalid:
        "The path can't contain a query, a fragment, empty or dot segments.",
      placeholderSyntax: "A value in braces is not written correctly.",
      unknownPlaceholder:
        "A value in braces is not a connection value, the window or the paging value.",
      pagePlaceholder:
        "The request uses a paging value the chosen paging style doesn't provide.",
      secretOutsideAuth:
        "Secret connection values can only be used in the login, not in the request.",
      rowName: "Every query parameter and header needs a name.",
      authHeader:
        "Don't add an Authorization header. Set the login in the Login step.",
      headerInvalid: "A header name is not allowed.",
      variableLabel: "Every connection value needs a label.",
      variableDuplicate: "Two connection values have the same name.",
      reservedVariable:
        "A secret connection value uses a name reserved for the login. Rename it.",
      secretValueMissing: "Enter and save every secret connection value.",
      variableValue: "Enter a value for the test for every connection value.",
      recordsMissing: "Pick the list that holds your records.",
      fieldsMissing: "Tick at least one field.",
      keyMissing: "Pick a key field.",
      timeFieldNotDate:
        "{timeField} is the time field but no date: make it a date, or stop using it as time.",
      keyFieldJson:
        "{keyField} is the key but a JSON field can't be one: change its type, or make another field the key.",
      tooManyFields: "A data set keeps at most {max} fields: remove {remove}.",
      pagingSettings: "Complete the paging settings.",
      windowSettings: "Complete the time window.",
      windowNeeded:
        "The request uses the window start or end, so it needs a time window.",
      refreshRange: "Refresh between 1 minute and 7 days (10,080 minutes).",
      definitionInvalid: "The definition has errors (see below).",
      bodyJson: "The body isn't valid JSON.",
      bodyLimits: "The body is too large or nested too deeply.",
      graphqlQuery: "Enter the GraphQL query.",
      graphqlVariables: "The GraphQL variables must be a JSON object.",
      readOnlyUnconfirmed:
        "Confirm below that each JSON-body request only reads data.",
      codes: {
        placeholder_syntax: "A value in braces is not written correctly.",
        placeholder_unknown: "A value in braces is unknown.",
        placeholder_secret_outside_auth:
          "A secret connection value is used outside the login.",
        placeholder_page_without_pagination:
          "A paging value needs a matching paging style.",
        placeholder_window_without_window:
          "The window start or end needs a time window.",
        path_syntax: "A path is not written correctly.",
        environment_url: "A base URL is not a valid https address.",
        duplicate_id: "Two entries have the same name.",
        header_forbidden: "This header can't be set.",
        draft_credential: "A draft never keeps a login.",
        header_name: "A header name is not valid.",
        oauth_param_reserved: "netrics sets this authorize parameter itself.",
        oauth_secret_variable: "OAuth logins can't add their own headers.",
        field_unknown: "A field refers to a field that doesn't exist.",
        field_role_type: "Image URLs need the type Text.",
        field_format_type: "The date format doesn't fit the field's type.",
        key_field_invalid:
          "The key field can't be empty or JSON and must be ticked.",
        reporting_field_invalid:
          "The time field must be a date or date and time that is never empty.",
        mode_window:
          "This storage mode doesn't fit the time window (replace the window needs one, replace everything needs none).",
        money_field:
          "Money needs a whole number or decimal and a currency field that is never empty.",
        money_unit:
          "A field with a currency field needs a unit: currency, or currency_minor for amounts in cents.",
        scale_type: "Decimal places need a whole number or decimal.",
        personal_retention: "Personal fields need a number of days to keep.",
        pagination_param_clash:
          "A paging parameter is already used by the request or the login.",
        document_too_large: "The definition is too large.",
        image_stream_needs_reporting_field:
          "Data with images needs a time field to find the newest items.",
        variable_reserved:
          "A secret connection value can't use the name of a login credential.",
        method_body:
          "A POST request needs a body, and only a POST request sends one.",
        post_next_url:
          "A POST request stays on its endpoint: it can't take the next page's address from a response.",
        placeholder_page_in_post_path:
          "A POST request stays on its endpoint: paging values can't change its path.",
        placeholder_page_in_body:
          "Paging values reach a body only through the paging's body paths.",
        graphql_operation:
          "The GraphQL query must be exactly one query: no mutation, subscription, second operation or fragment definition.",
        graphql_query_placeholder:
          "The GraphQL query is sent as written: put values in braces into the variables.",
        graphql_param_reserved:
          "A GraphQL request can't use the URL parameters query, operationName, variables or extensions.",
        body_path_invalid: "A body path doesn't point to a value of the body.",
        pagination_placement: "Choose either a URL parameter or a body path.",
        read_only_unconfirmed: "Confirm that this request only reads data.",
        invalid: "A value is missing or not valid.",
      },
    },
  },
} as const;
