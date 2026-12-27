/**
 * Workspace overview, projects, connections and devices (#252). Top-level
 * groups here must not collide with other areas' (the aggregate catalog
 * test checks).
 */
export const workspaceEn = {
  health: {
    states: {
      ok: "Healthy",
      auth_failed: "Auth failed",
      needs_reauthorization: "Needs reconnect",
      outage: "Outage",
      /** One failed sync; two and more in a row are an outage (#1193). */
      sync_failed: "Sync failed",
      pending: "Pending",
    },
    /** The provider's request limit is used up until a reset (#781). */
    rateLimited: "{connector} limit reached, continuing at {time}",
    rateLimitedDay: "{connector} limit reached, continuing on {date} at {time}",
  },
  workspace: {
    workspaces: "Workspaces",
    current: "{name} (current, {role})",
    settings: "Workspace settings",
    dashboards: "Dashboards",
    openInStudio: "Open {name} in Studio",
    studio: "Studio",
    tvs: "TVs",
    noTvs: "No TVs yet.",
    revoked: "Revoked",
    noDashboard: "No dashboard",
    lastSeen: "last seen {time}",
    heartbeat: "{version}, heartbeat {time}",
    lastError: "Last error: {error}",
    screenSize: "{width} × {height}",
    connections: "Connections",
    finishSetup: "Finish setup",
    addConnection: "Add connection",
    /**
     * Whole-page states of the Data routes (spec "Whole-page states"):
     * error.tsx, not-found.tsx and a page's no-access branch.
     */
    routeStates: {
      errorTitle: "This page could not load",
      errorDescription:
        "Something went wrong on our side. Try again; if it keeps failing, the reference helps us find out why.",
      errorDetailLabel: "Reference",
      retry: "Try again",
      notFoundTitle: "Not found",
      notFoundDescription:
        "This page does not exist, or what it showed was deleted.",
      noAccessTitle: "No access",
      noAccessDescription:
        "Your role ({role}) cannot open this page. An owner or admin of the workspace can change your role.",
      back: "Back",
    },
    cannotCreateConnections:
      "Your role cannot create connections in this workspace.",
    projects: "Projects",
    viewerHint: {
      text: "You can view this workspace. To add sources, edit data or change dashboards, ask an owner or admin for editor access.",
      team: "Find them on the Team page.",
    },
    pages: {
      dashboards: "Dashboards",
      screens: "Screens",
    },
    home: {
      metaTitle: "Overview · netrics",
      /** The loading state's heading, before the workspace's name is known. */
      title: "Overview",
      /** The header's line: the active project and the role, as text. */
      description: "{project} · Your role: {role}",
      descriptionAll: "All projects · Your role: {role}",
      newDashboard: "New dashboard",
      pairScreen: "Pair a screen",
      addSource: "Add source",
      moreActions: "More actions",
      loading: "Loading the overview",
      /** The row of three link cards. */
      summaryLabel: "At a glance",
      dashboards: {
        label: "Dashboards",
        title:
          "{count, plural, =0 {No dashboards yet} one {# dashboard} other {# dashboards}}",
        onScreens:
          "{count, plural, =0 {None on a screen yet} other {# on screens}}",
        updates:
          "{count, plural, one {# update available} other {# updates available}}",
      },
      screens: {
        label: "Screens",
        title: "{online} of {total} online",
        none: "No screens yet",
        /** A project whose dashboards no screen shows (the workspace may have screens). */
        noneInProject: "No screen shows {project} yet",
        noneInProjectText: "Screens lists every screen of the workspace",
        /** Whose screens the card counts. */
        inProject: "Showing dashboards of {project}",
        inWorkspace: "Every screen of the workspace",
        offline: "{count} offline",
        allOnline: "All online",
      },
      sources: {
        label: "Sources",
        title:
          "{count, plural, =0 {No sources yet} one {# source} other {# sources}}",
        inProject: "In {project}",
        inWorkspace: "Every project",
        allFresh: "All fresh",
        /** Short, for the card's chip (the banner says it in full). */
        attention: "{count} to check",
      },
      /** The one banner when no sign-in result is shown. */
      attention: {
        titleInProject:
          "{count, plural, one {# source in {project} needs attention} other {# sources in {project} need attention}}",
        title:
          "{count, plural, one {# source needs attention} other {# sources need attention}}",
        text: "Dashboards show the last data they got until it is fixed.",
        action: "Open Connected",
      },
      recent: {
        title: "Recently changed",
        all: "All dashboards",
      },
      screenList: {
        title: "Screens",
        all: "All screens",
        tableLabel: "Screens and what they show",
        emptyInProject: "No screen shows a dashboard of {project} yet.",
        empty: "No screens yet.",
      },
      getStarted: {
        title: "Get started",
        description: "Three steps to your first number on a screen.",
        descriptionInProject:
          "{project} has no dashboard yet. Three steps to your first number on a screen.",
        done: "Done",
        next: "Next step",
        /** Step 1's chip while the workspace has demo data only. */
        demo: "Demo data added",
        /** The card's quiet action (`POST …/demo`), then the sample dashboard. */
        explore: "Explore with demo data",
        exploring: "Adding demo data…",
        /**
         * The demo could not be added, by the server's answer: whether
         * trying again can help, or what to do instead.
         */
        demoFailed: {
          /** A server error, too many requests, or nothing added this time. */
          temporary:
            "The demo data could not be added. Try again in a moment, or connect a source instead.",
          /** No answer at all. */
          unreachable:
            "netrics cannot be reached, so the demo data was not added. Check your connection and try again.",
          /** 403: the role may not add sources or dashboards (any more). */
          forbidden:
            "Your role cannot add demo data. Ask an editor, admin or owner to add it.",
          /** 404: the workspace was deleted, or the person is no longer a member. */
          gone: "This workspace is no longer available to you. Switch to another workspace.",
          /** 401: the session ended. */
          signedOut:
            "Your session has ended. Sign in again, then add the demo data.",
          /** Any other refusal. */
          refused:
            "The demo data cannot be added to this workspace. Connect a source instead.",
        },
        /** The card's menu, once the project has a dashboard. */
        menuLabel: "More for Get started",
        hide: "Hide",
        /** The polite notice after Hide (the focus moves to the first card). */
        hidden: "Get started is hidden in this browser.",
        steps: {
          source: {
            title: "Connect a source",
            description: "Connect the service your numbers come from.",
          },
          dashboard: {
            title: "Create a dashboard",
            description: "Start blank or from a template, then lay out slides.",
          },
          screen: {
            title: "Pair a screen",
            description: "Type the code a TV, iPad or browser shows.",
          },
        },
      },
      /** A part of the page whose data could not be read. */
      failed: {
        title: "Part of this page could not load",
        /** Where a part would be: a card's chip, a section's line. */
        card: "Could not load",
        /** The sources' quiet line under the cards (they have no section). */
        sources: "Sources could not load",
        text: "The rest of the page is current.",
        retry: "Try again",
      },
      /** The result of an OAuth sign-in that ended here (`?oauth=`). */
      oauth: {
        failed: "Sign-in not finished",
        reconnected: "Signed in again",
        dismiss: "Dismiss",
        /**
         * What happened, without the provider: an outcome sent here does
         * not say where the sign-in was going (by design).
         */
        outcome: {
          reauthorized:
            "The connection works again. Syncing resumes right away; the data collected so far is kept.",
          denied:
            "The sign-in was cancelled at the provider, so nothing was changed. Start again whenever you are ready.",
          invalid_state:
            "That sign-in expired or was already used. Sign-ins are valid for 10 minutes; start again where you began.",
          forbidden:
            "This sign-in was started by a different netrics user, or your role no longer allows it. Nothing was connected.",
          scope_missing:
            "netrics needs every permission it asked for. Start again and allow all of them at the provider.",
          account_mismatch:
            "You signed in with a different account than the one this connection uses, so nothing was changed. Start again with the same account.",
          failed:
            "The sign-in could not be completed, and nothing was stored. Try again in a moment.",
        },
      },
    },
    /** The Team page (spec "Team"): members, their roles, leaving. */
    team: {
      title: "Team",
      metaTitle: "Team · netrics",
      /** The header's line; invitations only for a role that may invite. */
      description:
        "{members, plural, one {# member} other {# members}}, {invitations, plural, =0 {no invitations open} one {# invitation open} other {# invitations open}}. Your role: {role}.",
      descriptionNoInvitations:
        "{members, plural, one {# member} other {# members}}. Your role: {role}.",
      /** A role as a name of its own (a cell, the header's line). */
      roleNames: {
        owner: "Owner",
        admin: "Admin",
        editor: "Editor",
        viewer: "Viewer",
      },
      invite: "Invite member",
      inviteReason: "Only owners and admins invite members.",
      membersTitle: "Members",
      tableLabel: "Members",
      columns: { member: "Member", role: "Role", joined: "Joined" },
      sortBy: {
        label: "Sort by",
        ascending: "ascending",
        descending: "descending",
      },
      you: "You",
      toolbarLabel: "Search members",
      searchLabel: "Search by name or email",
      searchPlaceholder: "Name or email",
      clearSearch: "Clear search",
      count: "{count, plural, one {# member} other {# members}}",
      countOf: "{shown} of {total} members",
      filteredTitle: "No member matches",
      filteredDescription: "Search for another name or email.",
      clearFilters: "Clear search",
      loading: "Loading the team",
      menuLabel: "Actions for {name}",
      changeRole: "Change role",
      remove: "Remove from workspace",
      leave: "Leave workspace",
      onlyOwner: "You are the only owner. Make someone else an owner first.",
      /** ?member= of nobody in the workspace (any more). */
      memberGone: "This person is not a member of the workspace any more.",
      flyout: {
        roleLabel: "Role",
        joined: "Joined",
        role: "Role",
        /** A reader who may not change the member, and why. */
        readOnly: "Owners and admins change roles.",
        readOnlyOwner: "Only an owner changes another owner's role.",
        readOnlySelf: "Another owner or admin changes your role.",
        readOnlySelfOwner: "Another owner changes your role.",
        save: "Change role",
        discardTitle: "Discard the role change?",
        discardText: "The member keeps their role.",
      },
      questions: {
        raiseTitle:
          "Make {name} {role, select, admin {an admin} other {an editor}}?",
        raiseConfirm: "{role, select, admin {Make admin} other {Make editor}}",
        lowerTitle: "Change {name} to {role}?",
        lowerConfirm: "Change to {role}",
        lowerLoses: "They lose what the role does not include at once.",
        now: "Now: {role}.",
        ownerTitle: "Make {name} an owner?",
        ownerUndo: "Only an owner can undo this.",
        ownerConfirm: "Make owner",
        removeTitle: "Remove {name} from {workspace}?",
        removeText:
          "{email} loses access at once. What they built stays in the workspace.",
        removeConfirm: "Remove member",
        leaveTitle: "Leave {workspace}?",
        leaveText:
          "You lose access at once. An owner or admin has to invite you again.",
        leaveConfirm: "Leave workspace",
      },
      done: {
        roleChanged:
          "{name} is now {role, select, owner {an owner} admin {an admin} editor {an editor} other {a viewer}}.",
        removed: "Removed {name}.",
      },
      failed: {
        lastOwner:
          "A workspace needs an owner. Make someone else an owner first.",
        gone: "{name} is no longer a member. The list is up to date again.",
        forbidden:
          "Your role, or theirs, changed meanwhile and no longer allows this. The list is up to date again.",
      },
      /** The section "Invitations" (only for a role that may invite). */
      invitations: {
        title: "Invitations",
        tableLabel: "Open invitations",
        columns: {
          email: "Email",
          role: "Role",
          invitedBy: "Invited by",
          expires: "Expires",
          action: "Action",
        },
        /** The chip of an invitation without mail: its link was shown once. */
        manual: "Link, shown once",
        /** An inviter whose account is gone. */
        unknownInviter: "–",
        revoke: "Revoke",
        revokeLabel: "Revoke the invitation for {email}",
        none: "No open invitations.",
        /** A workspace with one member, for a role that may invite. */
        emptyTitle: "Only you so far",
        emptyDescription:
          "Invite the people who should see or build your dashboards.",
        loading: "Loading the invitations",
        questions: {
          revokeTitle: "Revoke the invitation for {email}?",
          revokeText: "The link stops working at once.",
          revokeConfirm: "Revoke invitation",
        },
        done: { revoked: "Invitation revoked." },
        failed: {
          gone: "The invitation for {email} is no longer open. The list is up to date again.",
        },
      },
      /**
       * The invite flyout (`?invite=1`). Without mail the answer carries
       * the link: the flyout shows it once (spec "Shown once").
       */
      inviteFlyout: {
        email: "Email",
        role: "Role",
        emailEmpty: "Enter the address of the person you invite.",
        emailInvalid: "Enter a valid email address, such as dana@example.org.",
        memberExists: "{email} is already a member.",
        /**
         * An open invitation the reader may not revoke (by the domain's
         * rule, an owner invitation for an admin): inviting again would
         * replace it.
         */
        notReplaceable:
          "{email} already has an open owner invitation. Only an owner can replace it.",
        /** Inviting an address again replaces its open invitation. */
        replaceTitle: "Replace the invitation for {email}?",
        replaceText:
          "{email} already has an open invitation as {role}. The earlier link stops working at once.",
        replaceConfirm: "Replace invitation",
        deliveryFailed:
          "The invitation was created, but the email could not be sent. Invite again to send a new link.",
        forbidden:
          "Your role does not allow this invitation. The page updates when you close this.",
        sent: "Invitation sent to {email}.",
        linkSentence:
          "Send this link to {email}. It is shown only once and works for 7 days.",
        linkLabel: "Invitation link",
        copy: "Copy link",
        copied: "Copied",
        copyFailed:
          "Could not copy. The link is selected: copy it with your keyboard.",
        done: "Done",
        discardTitle: "Discard the invitation?",
        discardText: "Nobody is invited.",
        uncopiedTitle: "Close without copying the link?",
        uncopiedText:
          "It cannot be shown again. Revoke the invitation and invite again to get a new one.",
        uncopiedConfirm: "Close without copying",
        uncopiedCancel: "Back to the link",
      },
    },
    /**
     * The new workspace's form: `/` and the shell's New workspace flyout
     * (components/workspace/new-workspace-form.tsx).
     */
    newWorkspace: {
      name: "Workspace name",
      namePlaceholder: "e.g. Acme",
      demo: "Add demo data and a sample dashboard",
      demoDescription:
        "Generated numbers to explore with. Delete them any time under Sources.",
      create: "Create workspace",
      creating: "Creating workspace…",
      nameRequired: "Enter a name for the workspace.",
      nameTooLong: "Use at most {count} characters.",
      tooMany: "Too many attempts. Wait a few minutes and try again.",
      unreachable:
        "netrics could not be reached. Check your connection and try again.",
      failed: "The workspace could not be created. Try again.",
      /**
       * A retry with other values found the workspace an earlier request
       * had made (its answer was lost): that one is opened.
       */
      adopted:
        "“{name}” was already created when the connection broke off, so it was opened instead of a second workspace.",
    },
  },
  devices: {
    rotations: {
      r0: "Landscape",
      r90: "Portrait 90°",
      r180: "Upside down",
      r270: "Portrait 270°",
    },
    modes: {
      screen: "Screen view",
      scroll: "Scroll view",
    },
    yes: "Yes",
    no: "No",
    platforms: {
      tvos: "Apple TV",
      ipados: "iPad",
      ios: "iPhone",
      web: "Browser",
    },
    /**
     * Pairing a screen (spec "Pair a screen"): the form in the Screens
     * flyout (`?pair=1`) and on /devices/approve, where a TV's QR code
     * lands. The code may be shown in its field; it is never put in a
     * message.
     */
    pairing: {
      code: "Code",
      codeRequired: "Enter the code the screen shows.",
      codeIncomplete:
        "A code has eight characters, as the screen shows them: XXXX-XXXX.",
      codeInvalid:
        "This code is wrong, has expired or was already used. Check the code the screen shows now: it shows a new one every 10 minutes.",
      show: "Show",
      noDashboard: "No dashboard",
      searchDashboards: "Search dashboards",
      noDashboardMatches: "No dashboard matches.",
      dashboardGone: "This dashboard is no longer available.",
      name: "Name",
      nameDescription: "For example “Lobby left”.",
      nameRequired: "Give the screen a name.",
      workspace: "Workspace",
      pair: "Pair screen",
      /** Above Pair screen, always: where the screen goes (device-code phishing, I1). */
      target: "Pairs this screen into the workspace {workspace}.",
      caution: "Only pair a screen you can see showing this code.",
      flyoutTitle: "Pair a screen",
      flyoutDescription:
        "Enter the code your TV or browser screen shows, and choose what it shows.",
      paired: "{name} is paired. It shows {dashboard} within a minute.",
      pairedNoDashboard:
        "{name} is paired. Choose what it shows in its settings.",
      discardTitle: "Discard this pairing?",
      discardText: "The code and what you chose are not kept.",
      /** Under the Code field: where a screen shows its code. */
      noCode: "No code yet?",
      noCodeText:
        "On the TV, open the netrics app (Apple TV) or a browser at {host}/kiosk. The screen shows a pairing code.",
      approve: {
        pageTitle: "Pair a screen · netrics",
        title: "Pair a screen",
        description:
          "Enter the code your TV or browser screen shows, then choose what it shows.",
        noAccessTitle: "You can’t pair screens",
        noAccessDescription:
          "Only workspace owners and admins pair screens. Ask one of them to enter the code, or to make you an admin.",
        back: "Back to netrics",
        doneTitle: "{name} is paired",
        doneText:
          "It joined {workspace} and shows {dashboard} within a minute. Change what it shows under Screens.",
        doneTextNoDashboard:
          "It joined {workspace} and shows nothing yet: choose a dashboard in its settings under Screens.",
        openScreens: "Open Screens",
        pairAnother: "Pair another",
      },
    },
  },
  connections: {
    apps: {
      title: "Apps to collect",
      all: "All current and future apps",
      allHelp:
        "New apps available to this account will be included automatically.",
      choose: "Choose apps",
      search: "Search apps by name or ID",
      clearSearch: "Clear search",
      listLabel: "Apps found",
      selectResults: "Select results ({count})",
      clear: "Clear selection",
      selected: "{count, plural, one {# app selected} other {# apps selected}}",
      unlisted: "Not currently listed",
      unlistedHelp:
        "Previously selected apps stay selected when the provider temporarily stops listing them. Their collected history is kept.",
      empty:
        "No apps found. Check the account permissions or add package names in Advanced settings.",
      noResults: "No matching apps.",
      noneHelp:
        "No apps selected: new app data will not be imported. Existing history stays available.",
      pages: "App list pages",
      previous: "Previous",
      next: "Next",
      page: "Page {page} of {pages}",
      intro:
        "Check access, choose your apps, then save. All selected apps use this connection’s credentials.",
      name: "Connection name",
      reportGuide: "Find your report URI and permissions",
      advanced: "Advanced settings",
      scopeHelp:
        "Ratings refer to the selected store country. Revenue stays in its original currencies; currencies are never combined into a misleading total.",
      check: "Check access and find apps",
      accessOk: "Access checked. Choose the apps to collect.",
      accessFailed: "Access could not be verified.",
      save: "Save settings and app selection",
      start: "Save and start importing",
      saved:
        "Saved. The selected data is queued for import; existing history is kept.",
      formLabel: "Store settings and apps",
      found: "{count, plural, one {# app found.} other {# apps found.}}",
      checkFirst:
        "Check access first: the apps to choose come from that check.",
      accessFailedDescription:
        "Check the settings above and the key’s permissions in the store, then check access again.",
      checkFailedTitle: "Access could not be checked",
      checkFailedDescription:
        "Try again. If it keeps failing, enter this connection’s key or credentials again on this tab.",
      saveFailed: "Not saved",
      fieldRequired: "{field} is required to check access.",
      readOnlyDescription: "The settings and apps this source collects.",
    },
    projects: {
      /** Where the token's access is restored: at a named provider, or not named. */
      providerAt: "in {name}",
      theProvider: "in the provider’s settings",
      heading: "Synced projects",
      intro:
        "Choose which projects this connection syncs. A project you remove is no longer synced and no longer offered in pickers; the data already collected is kept. A project you add gets its history with the next import.",
      unsaved: "Your project selection has not been saved. Leave this page?",
      title: "Projects to sync",
      all: "All current and future projects",
      allHelp: "New projects the token lists are included automatically.",
      allHelpVercel:
        "New projects the token lists (for the Team ID in the settings, if one is set) are included automatically. Projects without Web Analytics are synced for their deployments only.",
      choose: "Choose projects",
      search: "Search projects by name or ID",
      clearSearch: "Clear search",
      listLabel: "Projects found",
      selectResults: "Select results ({count})",
      clear: "Clear selection",
      selected:
        "{count, plural, one {# project selected} other {# projects selected}}",
      unlisted: "Not currently listed",
      unlistedHelp:
        "The token does not list these selected projects. Remove them from the selection, or restore the token’s access to them {where}. Their collected data is kept.",
      empty: "No projects found. Check the token’s scope.",
      noResults: "No matching projects.",
      noneHelp:
        "Select at least one project, or choose all projects: an empty selection cannot be saved.",
      syncedAll:
        "Selection: all current and future projects. Synced are the projects the token lists.",
      syncedAllVercel:
        "Selection: all current and future projects. Synced are the projects the token lists (for the Team ID in the settings, if one is set); projects without Web Analytics are synced for their deployments only.",
      syncedList:
        "{count, plural, one {Selected project (#):} other {Selected projects (#):}}",
      syncedHelp:
        "A selected project is only synced while the token can see it. “{action}” loads the current list and marks selected projects that are not listed.",
      syncedHelpVercel:
        "A selected project is only synced while the token can see it; its Web Analytics only while they are enabled. “{action}” loads the current list and marks selected projects that are not listed.",
      syncedHelpViewer:
        "A selected project is only synced while the token can see it.",
      syncedHelpViewerVercel:
        "A selected project is only synced while the token can see it; its Web Analytics only while they are enabled.",
      syncedMore: "and {count} more",
      syncedShowAll: "Show all {count}",
      syncedShowMore: "Show {count} more",
      syncedShowFewer: "Show fewer",
      syncedNoneNoDelete:
        "No project is selected, so this connection collects nothing new. Use “{action}” to choose at least one project (or all projects); the data already collected is kept. If the connection should be deleted instead, ask an owner or admin: deleting it also deletes the data it collected.",
      syncedNoneViewer:
        "No project is selected, so this connection collects nothing new. The data already collected is kept. Ask an owner, admin or editor of this workspace to choose at least one project (or all projects).",
      syncedNone:
        "No project is selected, so this connection collects nothing new. Use “{action}” to choose at least one project (or all projects); the data already collected is kept. Deleting the connection instead also deletes the data it collected.",
      pages: "Project list pages",
      previous: "Previous",
      next: "Next",
      page: "Page {page} of {pages}",
      withoutAnalytics: "Deployments only: Web Analytics is not enabled",
      check: "Change project selection",
      checking: "Loading projects…",
      accessFailed: "The project list could not be loaded.",
      refusedHelp:
        "If a selected project can no longer be synced: restore the token’s access to it {where} and load the list again, or choose another project; the data already collected is kept either way. Deleting this connection instead also deletes the data it collected. You can still remove projects from the selection below; at least one has to stay selected.",
      refusedHelpNoDelete:
        "If a selected project can no longer be synced: restore the token’s access to it {where} and load the list again, or choose another project; the data already collected is kept either way. If the connection should be deleted instead, ask an owner or admin: deleting it also deletes the data it collected. You can still remove projects from the selection below; at least one has to stay selected.",
      save: "Save project selection",
      cancel: "Cancel",
      saved:
        "Saved. The selected projects are queued for import; data already collected is kept.",
    },
    detail: {
      version: "Version",
      openData: "Open Data & measures",
      setupFinished:
        "Setup finished. The first import is queued for the configured history; new data then arrives on this connection’s schedule.",
      pausedCredentials:
        "Syncing is paused: this connection needs new credentials.",
      uploadNewKeyDetail:
        "netrics checks it first; saving it restarts syncing right away, and the data collected so far is kept.",
      askUploadKey:
        "Ask a workspace owner, admin or editor to upload a new {name} key.",
      restoreSearchConsole:
        "Restore the account’s permission for the property in Search Console, or choose another property below.",
      checkProviderPermissions:
        "Check the account’s permissions at the provider, or change the settings below.",
      enterTokenDetail:
        "Saving it restarts syncing right away; the data collected so far is kept.",
      askUpdateCredentials:
        "Ask a workspace owner or admin to update the credentials.",
      status: "Status",
      signIn: "Sign-in",
      signInStates: {
        ok: "Accepted",
        auth_failed: "Refused",
        needs_reauthorization: "Needs reconnecting",
      },
      consecutiveFailures: "Consecutive failures",
      providerAccount: "{provider} account",
      connectedAs: "Connected as {email}",
      connected: "Connected",
      credentials: "Credentials",
      credentialsStored: "stored",
      credentialsNone: "none",
      latestReportingDay: "Latest reporting day",
      /** The connection's freshness streams (ADR 0025). */
      freshnessTitle: "Data freshness",
      freshnessHelp:
        "How far each kind of data reaches and when the next is due. Times are in your time zone.",
      noneYet: "None yet",
      appStoreTiming:
        "Sales arrive the next morning, Pacific Time (Apple publishes a day’s report by about 8 a.m. PT); App Store analytics follow about two days later. Reporting days are Pacific Time days, not your workspace’s time zone. Proceeds are kept in each currency Apple reports.",
      moreAboutConnector: "More about the connector",
      hetznerCloudReadOnly:
        "netrics only reads from Hetzner Cloud: servers, volumes, IPs, load balancers, snapshots, prices and metrics. It never starts, stops or changes anything, so a token with Read permission is enough. Hetzner does not tell whether a token can also write: if this one has Read & Write, replace it with a Read token.",
      searchConsoleTiming:
        "Search Console data appears with a 2–3 day delay; the newest days are filled in once Google finalises them, so today and yesterday are usually empty. Click-through rate and average position are daily values: over several days they are not added up.",
      searchConsolePrivacy:
        "Search Console leaves out rare queries to protect searchers’ privacy (anonymized queries), and a breakdown keeps only its top rows per day, so breakdowns add up to less than the totals.",
      nothingSyncs: "Nothing syncs until the setup is finished.",
      noRuns: "No sync runs yet — the initial backfill is queued.",
      /** A failed run's error class (#781), ahead of the provider's text. */
      errorClass: {
        auth: "Sign-in refused",
        transient: "Temporary error",
        contract: "Connector error",
        budget: "Storage limit reached",
        rate_limited: "Provider limit reached, continuing after the reset",
      },
      rateLimit: "Rate limit",
      latestObservations: "Latest observations",
      noObservations: "No observations ingested yet.",
      zeroObservationsHidden: "Values of 0 are not listed.",
      onlyZeroObservations: "Every observation so far is 0.",
      observations: {
        metric: "Metric",
        resource: "Resource",
        day: "Day",
        value: "Value",
      },
    },
    oauth: {
      unavailable: {
        summary: "Not available on this instance",
        signedKeyUnsupported:
          "This netrics server cannot use {name} keys yet. An administrator has to update netrics.",
        oauthUnsupported:
          "This netrics server cannot sign in with {name}. An administrator has to update netrics.",
        notConfiguredSummary: "Needs {name} sign-in set up by an administrator",
        notConfiguredDetail:
          "Connecting with {name} is not set up on this instance yet. An administrator registers a {name} OAuth app for it and sets {env}_CLIENT_ID and {env}_CLIENT_SECRET; then this connector becomes available.",
      },
      outcome: {
        reauthorized:
          "{name} is reconnected. Syncing resumes right away; the data collected so far is kept.",
        denied:
          "You cancelled at {name}, so nothing was changed. Start again whenever you are ready.",
        invalid_state:
          "That {name} sign-in expired or was already used. Sign-ins are valid for 10 minutes; start again.",
        forbidden:
          "This {name} sign-in was started by a different netrics user, or your role no longer allows it. Nothing was connected.",
        scope_missing:
          "netrics needs every permission it asked for. Start again and leave all boxes ticked on the {name} consent screen.",
        account_mismatch:
          "You signed in with a different {name} account than the one this connection uses, so nothing was changed. Reconnect with the same account, or choose “Use a different {name} account”.",
        failed:
          "{name} could not complete the connection, and nothing was stored. Try again in a moment.",
      },
      reauthorize: {
        scopeTitle:
          "Syncing is paused: netrics needs one more {name} permission.",
        scopeDetail:
          "This connector now reads data the earlier authorization did not cover. Reconnect {name} and allow the access it asks for.",
        title: "Syncing is paused: the {name} authorization stopped working.",
        detail:
          "Access was removed in the {name} account, its password changed, or the authorization expired (while an instance’s {name} app is in testing, {name} ends authorizations after 7 days). Reconnect {name} to continue; the data collected so far is kept.",
      },
      askToReconnect: "Ask a workspace owner, admin or editor to reconnect it.",
    },
    searchConsole: {
      chooseProperty: "Choose a Search Console property.",
      rowLimitInvalid: "Rows per day must be a whole number from 1 to {max}.",
      savedRefetch:
        "Settings saved. The last 16 months are read again with the new settings.",
      saved: "Settings saved.",
      property: "Property",
      loading: "Loading the properties of this account…",
      reconnect:
        "Google no longer accepts this connection’s authorization. Reconnect Google above, then choose the property.",
      noProperties:
        "This Google account has no verified Search Console property. Ask an owner of the property to add the account in Search Console (Settings → Users and permissions), or reconnect with a different Google account.",
      noLongerListed: "No longer listed for this Google account",
      propertyHelp:
        "Domain properties cover every protocol and subdomain; URL-prefix properties only the addresses under that prefix.",
      breakdown: "Breakdown (optional)",
      breakdownHelp:
        "Daily totals are always collected. Up to {max} of these add clicks and impressions per page, query, country or device.",
      rowsPerDay: "Rows per day",
      rowsHelp:
        "The top rows by clicks, at most {max}. Search Console leaves out rare queries to protect privacy, so a breakdown adds up to less than the totals.",
      finishNote:
        "Search Console data appears with a 2–3 day delay; the newest days are filled in once Google finalises them. The first sync reads the last 16 months, as far back as Search Console keeps data.",
      editNote:
        "Changing the property, breakdown or rows per day reads the last 16 months again with the new settings. Data collected with the earlier settings stays: a breakdown you remove keeps its past values but is no longer updated.",
      saveAndSync: "Save and start syncing",
      saveChanges: "Save changes",
      dimensions: {
        page: "Page",
        query: "Query",
        country: "Country",
        device: "Device",
      },
      domainProperty: "Domain property",
      urlPrefixProperty: "URL-prefix property",
      permissions: {
        siteOwner: "Owner",
        siteFullUser: "Full user",
        siteRestrictedUser: "Restricted user",
      },
      description:
        "Which property netrics reads, and how much detail it collects.",
      formLabel: "Search Console settings",
      loadFailed: "The properties could not be loaded",
      loadFailedDescription:
        "Try again. If it keeps failing, reconnect Google under Sign-in.",
      reconnectTitle: "Reconnect Google first",
      noPropertiesTitle: "No verified property",
      searchProperties: "Search properties",
      clearSearch: "Clear search",
      propertyCount: "{shown} of {count}",
      noMatch: "No property matches.",
      moreProperties:
        "Showing the first {shown} of {count}. Search to find the others.",
      saveFailed: "Not saved",
      loadFirst: "The properties must load before the settings can be saved.",
    },
    signedKey: {
      openKeys: "Open App Store Connect API keys",
      theProvider: "the provider",
      howToCreate: "How to create the {name} key",
      fileTooLarge:
        "{file} is larger than {kib} KiB, so it is not an API key. Choose the AuthKey_<Key ID>.p8 file.",
      fileUnreadable: "{file} could not be read. Choose the file again.",
      chooseFile: "Choose the .p8 file…",
      chooseAnotherFile: "Choose another file…",
      fileRead: "{file} read ({bytes} bytes, not shown)",
      pasteInstead: "Paste the key instead",
      pasteHelp:
        "Paste the whole content of the .p8 file, including the BEGIN and END lines.",
      fileInstead: "Choose the file instead",
      keyPair: {
        publicKey: "Public key",
        intro:
          "netrics generates the key pair for you. You paste the public key at {name}; the private key stays encrypted in netrics and is never shown.",
        generate: "Generate key pair",
        generating: "Generating…",
        copy: "Copy public key",
        copied: "Copied.",
        copyFailed: "Could not copy. Select the key and copy it yourself.",
        pasteAt:
          "Paste this public key at {name}, then enter the IDs it shows.",
        privateKeyStays:
          "netrics keeps the private key. Finish the setup before {expires}; after that, generate a new pair.",
        haveKey: "I already have a private key",
        generateInstead: "Let netrics generate the key pair instead",
      },
      appStoreConnect: {
        labels: {
          issuerId: "Issuer ID",
          keyId: "Key ID",
          privateKey: "Private key",
        },
        descriptions: {
          issuerId:
            "Shown above the list of team keys under Users and Access → Integrations → App Store Connect API.",
          keyId: "The 10-character Key ID in the row of your team key.",
          privateKey:
            "The AuthKey_<Key ID>.p8 file you downloaded when you created the key. Apple lets you download it only once.",
        },
        steps: {
          "1": "Sign in to App Store Connect as the Account Holder or an Admin and open Users and Access → Integrations → App Store Connect API. The first time, the Account Holder has to request API access there.",
          "2": "Under Team Keys, generate a key named “netrics” with the Sales role. Finance also works; Admin works too, but grants far more than netrics needs. Individual keys cannot read sales reports.",
          "3": "Download the .p8 file right away (Apple offers it only once). Copy the Key ID from the key’s row and the Issuer ID shown above the list.",
          "4": "Find your vendor number in Payments and Financial Reports, under your legal entity name.",
          "5": "Enter the values below. netrics checks the key with Apple before it stores anything.",
        },
        links: {
          keys: "Open App Store Connect API keys",
          payments: "Open Payments and Financial Reports",
        },
      },
      appleAds: {
        labels: {
          clientId: "Client ID",
          teamId: "Team ID",
          keyId: "Key ID",
          privateKey: "Private key",
        },
        descriptions: {
          clientId:
            "The clientId shown under Account Settings → API in Apple Ads after you saved the public key.",
          teamId:
            "The teamId shown under Account Settings → API in Apple Ads after you saved the public key.",
          keyId:
            "The keyId shown under Account Settings → API in Apple Ads after you saved the public key.",
          privateKey:
            "The EC P-256 private key whose public key you saved under Account Settings → API (PEM).",
        },
        steps: {
          "1": "An Account Admin invites an API user under Account Settings → User Management in Apple Ads, with the role API Account Read Only (or the limited-access role API Read Only for some campaign groups). An Admin login cannot be the API user: Apple Ads offers the public key only to users with an API role. The API user accepts the invitation and signs in to Apple Ads.",
          "2": "As the API user, open Account Settings → API, choose Generate API Client, paste the public key and save.",
          "3": "Copy the clientId, teamId and keyId Apple Ads shows for the key. The teamId can be the same as the clientId.",
          "4": "Enter the values below. netrics checks the key with Apple before it stores anything.",
        },
        links: {
          invite: "How to invite an API user",
          open: "Open Apple Ads",
        },
      },
      hints: {
        issuerId:
          "The issuer ID is a UUID with dashes, like 57246542-96fe-1a63-e053-0824d011072a. It is shown above the list of team keys.",
        keyId:
          "The key ID has 10 letters and digits, like 2X9R4HXF34. It is in the key’s row, and in the file name AuthKey_<Key ID>.p8.",
        tooLarge:
          "This is larger than {kib} KiB, so it is not an API key. Choose the AuthKey_<Key ID>.p8 file.",
        certificate:
          "This is a certificate, not a private key. Choose the AuthKey_<Key ID>.p8 file you downloaded with the API key.",
        rsaKey:
          "This is an RSA private key. The API key is an EC key in the AuthKey_<Key ID>.p8 file.",
        publicKey:
          "This is a public key. Choose the AuthKey_<Key ID>.p8 file, which holds the private key.",
        notPem:
          "This does not look like a .p8 private key: it should start with -----BEGIN PRIVATE KEY-----.",
        appleAdsClientId:
          "The client ID starts with SEARCHADS. followed by an ID, like SEARCHADS.27478e71-3bb0-4588-998c-182e2b405577. Apple Ads shows it as clientId once the public key is pasted.",
        appleAdsTeamId:
          "The team ID starts with SEARCHADS. followed by an ID, like SEARCHADS.27478e71-3bb0-4588-998c-182e2b405577. Apple Ads shows it as teamId once the public key is pasted.",
        appleAdsKeyId:
          "The key ID is an ID with dashes, like a273d0d3-4d9e-458c-a173-0db8619ca7d7. Apple Ads shows it as keyId once the public key is pasted.",
        appleAdsKeyIdSearchAds:
          "This looks like a client ID or team ID. The key ID has no SEARCHADS. prefix, like a273d0d3-4d9e-458c-a173-0db8619ca7d7.",
      },
    },
    finishSetup: {
      title: "Choose what to read",
      connectedAs: "Connected as {email}. Nothing is synced until you save.",
      nothingSynced: "Nothing is synced until you save.",
      roleCannot:
        "Your role cannot change connections. Ask a workspace owner, admin or editor to finish the setup.",
    },
    token: {
      accessToken: "Access token",
      howTo: "How to create the token",
      openPage: "Open the token page",
      newLabel: "New {label}",
      keepCurrent: "Leave empty to keep the current token.",
    },
    wizard: {
      chooseFile: "Choose the .p8 file, or paste the key.",
      generateOrPaste: "Generate a key pair, or paste your private key.",
      fieldRequired: "{field} is required.",
      appStoreIntro:
        "App Store Connect has no “Sign in with Apple” for its data, so netrics reads it with a team API key that you create once. It takes about two minutes; netrics stores the key encrypted and checks it with Apple before saving.",
      moreAboutConnector: "More about the connector",
    },
    config: {
      none: "This connector has no configuration.",
      optional: "optional",
      yes: "Yes",
      no: "No",
      /** A list of entries (#874), such as an HTTP check connection's checks. */
      listItem: "Entry {number}",
      addItem: "Add an entry",
      removeItem: "Remove entry {number}",
      listLimit: "At most {max} entries.",
    },
    /**
     * A config field chosen from lists per resource (#891), such as
     * PostHog's saved insights per project.
     */
    configOptions: {
      limit: "Choose at most {max}.",
      noneChosen: "Nothing is chosen.",
      keepsCurrent:
        "The current choice stays as it is until you change it in a list below.",
      chosen: "{count} of {max} chosen.",
      full: "{max} are chosen, the most there can be: clear one to choose another.",
      loadResources: "Show the lists",
      noResources: "Nothing to choose from: no resource is selected.",
      show: "Choose in {resource}",
      hide: "Hide the list of {resource}",
      loading: "Loading…",
      retry: "Try again",
      empty: "{resource} has nothing to choose from.",
      unlisted: "(chosen, no longer listed)",
      truncated:
        "Only the first {count} are listed. Others chosen before stay chosen.",
      showMore: "Show {count} more",
      chosenList: "Chosen",
      remove: "Remove {choice}",
      removeShort: "Remove",
      clearAll: "Clear all",
      otherResource: "(not in the lists below)",
      keepsOne: "At least one must stay chosen.",
    },
    oauthButton: {
      otherAccount: "Use a different {name} account",
      otherAccountHint:
        "The connection then reads with that account; choose it at {name}.",
      opening: "Opening {name}…",
      reconnect: "Reconnect {name}",
      connect: "Connect with {name}",
    },
    actions: {
      syncQueued: "Sync queued — it will run on the next worker pass.",
      syncNow: "Sync now",
      /** The same action, quietly, in a failed sync's banner (#1190). */
      tryAgain: "Try again",
      /** The same in the command palette, while the connection's page is open. */
      paletteSyncNow: "Sync {name} now",
      disconnect: "Disconnect",
      confirmDisconnect: "Disconnect “{name}”?",
      confirmDelete: "Delete “{name}”?",
      removesData:
        "Deleting this connection removes its state, observations and sync history. Dashboard tiles that use it then show that the connection is gone.",
      removesDataDisconnect:
        "Disconnecting this connection removes its state, observations and sync history. Dashboard tiles that use it then show that the connection is gone.",
      removesAccess:
        "netrics also removes its access to your {name} account, unless other netrics connections still use that account; then the access stays until the last one is disconnected.",
      deletesKeyCopy:
        "netrics deletes its copy of the {name} key. The key itself stays valid at {name} until you revoke it there.",
      deletesKeyCopyId:
        "netrics deletes its copy of the {name} key {keyId}. The key itself stays valid at {name} until you revoke it there.",
    },
    history: {
      reload: "Reload history",
      confirmTitle: "Reload the history of “{name}”?",
      confirmBody:
        "netrics reads the connector's whole history window again ({days, plural, one {# day} other {# days}}) and overwrites the stored days with what the provider answers now. Nothing is deleted. It can take a while; until it finishes, totals over longer periods may be incomplete.",
      confirm: "Reload history",
      queued: "History reload queued. It runs after the current sync.",
      loading:
        "History is still loading. Totals over longer periods may be incomplete until it finishes.",
      incomplete:
        "The history of {datasets} is incomplete: it was added by a connector update and has only been collected since then. Reload the history to fill it.",
      incompleteReadOnly:
        "The history of {datasets} is incomplete: it was added by a connector update and has only been collected since then.",
      failed:
        "The history is incomplete: the last attempt to load it did not finish, so earlier days may be missing. Reload the history to read it again.",
      failedReadOnly:
        "The history is incomplete: the last attempt to load it did not finish, so earlier days may be missing.",
      availableAgainOn: "History can be reloaded again on {date} at {time}.",
      availableAgain: "History can be reloaded again {when}.",
    },
    syncInterval: {
      title: "Sync interval",
      intro:
        "How often netrics checks this connection for new data. A shorter interval brings new numbers sooner and uses more of the provider’s request limit.",
      label: "Sync every",
      defaultOption: "Default ({interval})",
      customOption: "Custom",
      minutes: "Minutes",
      bounds: "Between {min} and {max}.",
      save: "Save sync interval",
      saved: "Saved. Next sync due: {next}.",
      tooShort: "This connection syncs every {min} at the most.",
      tooLong: "The longest interval is {max}.",
      wholeMinutes: "Enter whole minutes.",
      belowMinimum:
        "The interval chosen for this connection ({chosen}) is shorter than its connector now allows. It syncs every {min} instead.",
    },
    datasets: {
      intro:
        "Choose which of this connection's data tables netrics fetches. A table turned off is not fetched any more; the data it already stored stays readable, and widgets on it say it is not synced. Turned on again, its missed history is reloaded after the next sync.",
      introStreams:
        "Choose which streams of the custom API this connection fetches. A stream turned off is not requested any more; the data it already stored stays readable, and widgets on it say it is not synced. One stream always stays on.",
      required: "Always synced",
      synced: "Synced",
      lastStream: "Synced (one stream stays on)",
      off: "Not synced (turned off)",
      offWithData: "Not synced (turned off). Stored data stays readable.",
      readOnly: "Only members who can edit connections can change this.",
      turnedOff: "{name} is no longer synced.",
      turnedOn:
        "{name} is synced again. Its missed history is reloaded after the next sync.",
      confirmTitle: "Turn off {name}?",
      confirmText:
        "netrics stops fetching it. Data already stored stays readable, and the preparations, models and widgets below that read it say it is not synced.",
      impactLoading: "Checking what reads it…",
      impactFailed: "Could not check what reads it. You can still turn it off.",
      confirm: "Turn off",
      cancel: "Cancel",
      /** Removing a turned-off table's stored data (#1023). */
      removeTitle: "Remove the stored data of {name}?",
      removeText:
        "netrics deletes the data this table stored for this connection now, instead of when retention removes it. This cannot be undone. The preparations, models and widgets below keep reading the table but show no data from it. Turned on again, it reloads its history like a new table.",
      removeImpactFailed:
        "Could not check what reads it. You can still remove its data.",
      removeConfirm: "Remove data",
      removed: "The stored data of {name} was removed.",
    },
    retention: {
      title: "Data retention",
      setupTitle: "Data retention",
      intro:
        "How long netrics keeps the data this connection collects, per data table. Data is counted from when it was collected.",
      setupIntro:
        "Choose how long netrics keeps the data this connection collects. You can change it later in the connection's settings.",
      keepData: "Keep data",
      forever: "Until deleted",
      days: "For a number of days",
      daysLabel: "Days",
      personal: "Contains personal data",
      personalPreset:
        "Preset to {days, plural, one {# day} other {# days}} because it contains personal data. You can choose a longer period or keep it until deleted.",
      connectorDefault:
        "Connector default: {days, plural, one {# day} other {# days}}.",
      connectorDefaultForever: "Connector default: until deleted.",
      cappedByWorkspace:
        "Your workspace keeps data for at most {days, plural, one {# day} other {# days}}, so that limit applies.",
      workspaceMax:
        "Your workspace’s retention policy also applies: at most {days, plural, one {# day} other {# days}}.",
      shortenWarning:
        "Shorter periods apply right away: data older than the new period is removed and cannot be restored. Longer periods only keep data that has not expired yet.",
      chosenBy: "Chosen by {name} on {date}.",
      chosenOn: "Chosen on {date}.",
      migrated:
        "Recorded on {date} from the retention this connection already had. Nothing was shortened.",
      preset:
        "Preset: personal data 90 days, other data the connector default. Not reviewed yet.",
      save: "Save retention",
      saved: "Retention saved.",
      readOnly:
        "Only members who can edit connections can change the retention.",
    },
    edit: {
      updated: "Connection updated.",
      name: "Name",
      connectorMissing:
        "Connector {connector} is not in the deployed bundle; config editing is unavailable.",
      saveChanges: "Save changes",
      /** Listing what a picked setting can choose in failed its check (#891). */
      checkFailed: "The connection check failed.",
      /** The General form of a connection's Settings (plan Task 16). */
      formLabel: "General settings",
      saveFailed: "Not saved",
      nothingChanged: "Change something first: there is nothing to save yet.",
    },
    appleAds: {
      title: "2. Connect Apple Ads",
      intro:
        "netrics reads Apple Ads as an API user of your own Apple Ads account, with a key pair netrics generates for you. It takes a few minutes, and nothing is stored until Apple has accepted the key.",
      step1Title: "Use an API user",
      step1Body:
        "An Account Admin invites a user under Account Settings → User Management with the role API Account Read Only, or the limited-access role API Read Only to share only some campaign groups. That user accepts the invitation and signs in to Apple Ads. An existing API user works too; an Admin login does not, because Apple Ads offers the public key only to users with an API role.",
      openUserManagement: "Open Apple Ads (Account Settings → User Management)",
      inviteHelp: "How to invite users",
      step2Title: "Paste the public key in Apple Ads",
      step2Body:
        "Signed in as the API user, open Account Settings → API and choose Generate API Client. Paste this public key, then save.",
      openApi: "Open Apple Ads (Account Settings → API)",
      oneKeyNote:
        "If this API user already has a public key that another netrics connection uses, replacing it in Apple Ads stops that connection. Choose all the ad accounts you need below, in one go.",
      step3Title: "Enter the IDs Apple Ads shows",
      step3Body:
        "Once the public key is pasted, Apple Ads shows clientId, teamId and keyId; the teamId can be the same as the clientId. Copy them here; pasting the whole block fills in all three.",
      blockFilled:
        "Filled in the client ID, team ID and key ID from the pasted text.",
      step4Title: "Choose the ad accounts",
      checkKey: "Check key and find ad accounts",
      generateFirst: "Generate the key pair first, or paste your private key.",
      fieldRequired: "{field} is required.",
      checkFailed: "Apple Ads did not accept the key.",
      found:
        "{count, plural, one {The key reads # ad account.} other {The key reads # ad accounts.}} Each one you choose becomes its own connection, with its own currency and time zone.",
      addAnother: "To add another ad account with the same key, tick it too.",
      accountId: "ID {id}",
      notSelectableMaps: "Apple Maps ads are not supported yet.",
      notSelectableRole: "The API user has no API role in this ad account.",
      notSelectableOther: "This ad account runs no App Store campaigns.",
      noneSelectable:
        "None of these ad accounts can be connected. Ask an Account Admin to give the API user the API Account Read Only role in an App Store ad account.",
      selectAccount: "Choose at least one ad account.",
      create:
        "{count, plural, one {Create connection} other {Create # connections}}",
      connectionName: "Apple Ads · {account}",
      moreAboutConnector: "More about the connector",
      accountTitle: "Apple Ads ad account",
      adAccount: "Ad account",
      currency: "Currency",
      timeZone: "Time zone",
      unknown: "Not known yet",
      daysLabel: "Days in {timeZone}, as in Apple Ads.",
      compareHint:
        "To compare numbers with Apple Ads, use Insights: it names its report time zone at the bottom. The campaign list (Manage campaigns) can cut days differently.",
      currencyNote:
        "Spend stays in {currency}; nothing is converted when it is stored.",
      timing:
        "Apple Ads reports a day in the ad account’s time zone. netrics reads the last 12 months first, then every 6 hours, and reads the last 3 days again each time because installs are attributed late.",
      sharedWith:
        "The same key also reads {names}. Replacing it here replaces it there too, after the new key is checked for each of them.",
      setUpNewKey: "Set up a new key",
      setUpNewKeyDetail:
        "Generate a new key pair, paste the public key in Apple Ads and enter the IDs Apple Ads shows; they usually stay the same. The data collected so far is kept.",
      replacedShared: "The new key replaced the old one in {names} too.",
      removeOldKey:
        "Saving the new public key in Apple Ads replaces the old one there, usually under the same key ID, so there is nothing to remove. If Apple Ads still lists the old public key as a separate key under Account Settings → API, remove it there: netrics cannot do that for you.",
      deleteHint:
        "netrics deletes its copy of the private key. Afterwards, remove the public key under Account Settings → API in Apple Ads.",
      deleteHintShared:
        "netrics deletes this connection’s copy of the private key. The same key still serves {names}: keep the public key in Apple Ads until you delete the last connection that uses it.",
      addAccountTitle: "More ad accounts with this key",
      addAccountIntro:
        "The API user of this connection may read more ad accounts. Each one you add becomes its own connection with this key, which stays on the server. Nothing changes in Apple Ads.",
      addAccountButton: "Add another ad account",
      addAccountFound:
        "{count, plural, one {This key reads # ad account.} other {This key reads # ad accounts.}}",
      addAccountConnected: "Connected already as {name}",
      addAccountNone:
        "Every ad account this key can connect is connected already. To read another one, an Account Admin gives this API user a role in it.",
      addAccountCreate:
        "{count, plural, one {Add # connection} other {Add # connections}}",
      addAccountAdded:
        "{count, plural, one {Added # connection with this key:} other {Added # connections with this key:}}",
      accountsLabel: "Ad accounts",
      stateHeader: "State",
      stateOpen: "Can be connected",
      stateConnected: "Connected",
      stateUnsupported: "Not supported",
      searchAccounts: "Search ad accounts",
      clearSearch: "Clear search",
      accountCount: "{shown} of {count}",
      moreAccounts:
        "Showing the first {shown} of {count}. Search to find the others.",
      noMatch: "No ad account matches.",
      noAccounts: "No ad accounts",
      noAccountsDescription:
        "This key reads no ad account. An Account Admin gives the API user a role in one; then look again.",
      openConnection: "Open {name}",
      listFailed: "The ad accounts could not be listed",
      listFailedDescription:
        "Try again. If it keeps failing, set up a new key in the key card above.",
      addFailed: "Not added",
      createFailed: "Not created",
      checkFailedDescription:
        "Check the client ID, team ID and key ID against Apple Ads (Account Settings → API) and that the public key is saved there, then check again.",
      checkErrorTitle: "The key could not be checked",
      checkErrorDescription:
        "Try again in a moment. Nothing was stored; the key pair stays in this form.",
    },
    keyPanel: {
      provider: "provider",
      title: "{name} key",
      privateKey: "Private key",
      stored: "Stored, encrypted (never shown)",
      chooseFile: "Choose the .p8 file, or paste the key.",
      generateOrPaste: "Generate a key pair, or paste your private key.",
      fieldRequired: "{field} is required.",
      replaced:
        "Key replaced. Syncing continues with the new key; the data collected so far is kept.",
      replacedKey:
        "Key replaced — netrics now uses key {keyId}. Syncing continues with the new key; the data collected so far is kept.",
      revokeOld:
        "Now revoke the old key in {name}: netrics cannot do that for you.",
      revokeOldKey:
        "Now revoke the old key {keyId} in {name}: netrics cannot do that for you.",
      openKeys: "Open {name} API keys",
      askToReplace:
        "Ask a workspace owner, admin or editor to replace the key.",
      uploadNew: "Upload a new {name} key",
      replace: "Replace key",
      checksFirst:
        "netrics checks the new key with {name} first. If the check fails, the stored key stays as it is.",
      checkAndReplace: "Check and replace key",
      notChanged: "The stored key was not changed.",
      description:
        "The key netrics signs its requests to {name} with. Only the fields below are shown; the private key never is.",
      noKey: "No key yet",
      discardTitle: "Discard this key?",
      discardText:
        "What you entered here is not stored, and netrics keeps no copy of it.",
      discard: "Discard",
      keepEditing: "Keep editing",
    },
    appStoreAnalytics: {
      title: "App Store analytics",
      /** The lead, by the apps' status (#771). */
      lead: {
        default:
          "Analytics come from Apple’s reports, requested once per app with a temporary Admin key.",
        keyRefused:
          "Analytics are read with the Sales key: upload a new App Store Connect key first.",
        noApps:
          "Analytics: nothing to request yet, this connection reads no apps.",
        enable: "Analytics: request them once with a temporary Admin key.",
        paused:
          "Analytics paused: request them again with a temporary Admin key.",
        requested: "Analytics requested: the first reports arrive in 1–2 days.",
        unknown: "Analytics: the status is unknown right now.",
        available: "Analytics are read with the stored Sales key.",
      },
      adminOnly:
        "This form is only for a temporary Admin key. The Customer Support key for ratings and reviews goes under “App Store ratings and reviews”.",
      offer: {
        title:
          "This key can read ratings and reviews — use it as the reviews key?",
        detail:
          "Key {keyId} cannot request analytics, but it can read ratings and reviews. netrics checks it again and keeps it as this connection’s reviews key. Analytics still need a temporary Admin key.",
        replaces:
          "This connection already has a reviews key ({keyId}). Replace it with this one?",
        use: "Use for ratings and reviews",
        replace: "Replace",
        dismiss: "No, discard the key",
        stored:
          "Key {keyId} stored as the reviews key. Reviews of the last year are read with the next sync. Keep this key: netrics uses it from now on.",
      },
      intro:
        "Impressions, product page views and downloads by source come from Apple’s analytics reports. Apple only generates them after an Admin has requested them once per app. The first reports arrive 1–2 days after that, and each day is complete about two days later. netrics then reads them with the Sales key it stores; sales keep syncing either way.",
      askToEnable:
        "Ask a workspace owner, admin or editor to enable App Store analytics.",
      uploadKeyFirst:
        "Upload a new App Store Connect key first: the status is read with it.",
      pausedDetail:
        "Apple stopped the report request of {apps} because its reports were not read for a long time. Enabling again creates a new request; sales are not affected.",
      requested:
        "App Store analytics requested. The first reports arrive in 1–2 days.",
      nothingNew: "Nothing new to request.",
      outcomes: {
        created: "Requested now",
        existing: "Already requested",
        failed: "Not requested",
      },
      revokeNow: "Now revoke the temporary Admin key in App Store Connect.",
      revokeNowKey:
        "Now revoke the temporary Admin key {keyId} in App Store Connect.",
      notStored: "netrics did not store it, and nothing needs it any more.",
      openKeys: "Open App Store Connect API keys",
      asking: "Asking App Store Connect…",
      noApps: "This connection reads no apps yet.",
      enable: "Enable App Store analytics",
      enableIntro:
        "Requesting analytics reports needs a team key with the Admin role, once. Use a temporary one: netrics uses it in memory for this request only and never stores it. Revoke it right after.",
      chooseAdminFile: "Choose the .p8 file of the Admin key, or paste it.",
      fieldRequired: "{field} is required.",
      request: "Request analytics reports",
      nothingStored: "Nothing was stored.",
      checkAgain: "Check again",
      chip: {
        keyRefused: "Paused",
        noApps: "No apps",
        stopped: "Paused",
        not_enabled: "Not enabled",
        requested: "Requested",
        unknown: "Unknown",
        available: "Available",
      },
      salesKey: "Sales key",
      goToKey: "Go to the key",
      appId: "App ID {id}",
      loadFailed: "The status could not be read",
      status: {
        not_enabled: "Not enabled",
        stopped: "App Store analytics paused — enable again",
        requested: "Requested — data pending (the first reports take 1–2 days)",
        available: "Available",
        availableThrough: "Available through {day}",
        unknown: "Status unknown right now",
      },
      guide: {
        summary: "How to create the temporary Admin key",
        step1:
          "Sign in to App Store Connect as the Account Holder or an Admin and open Users and Access → Integrations → App Store Connect API.",
        step2:
          "Under Team Keys, generate a key named “netrics analytics (temporary)” with the Admin role. Download the .p8 file and copy its Key ID.",
        step3:
          "Upload it below. netrics uses it once, in memory, to request the analytics reports of this connection’s apps. It is not stored, queued or logged.",
        step4:
          "Revoke the key right afterwards. The Sales key netrics stores keeps reading the reports.",
      },
      loadFailedDescription:
        "Try again with Check again. If it keeps failing, upload the App Store Connect key again in the key card above.",
    },
    appStoreReviews: {
      title: "App Store ratings and reviews",
      /** The lead, by the key's status (#771). */
      lead: {
        default: "Reviews need an optional Customer Support key.",
        not_configured: "Reviews: add a Customer Support key.",
        active: "Reviews are read with the stored Customer Support key.",
        paused: "Reviews paused: upload a new Customer Support key.",
        unknown: "Reviews: the key’s status is unknown right now.",
      },
      intro:
        "Optional. Reviews per day, their star ratings and where they come from need a second team key with the Customer Support role, because the Sales key cannot read reviews. For the latest-review widget, netrics also keeps the title, text and reviewer nickname of each app’s newest 50 reviews, at most 90 days; removing the key deletes them. The API returns the reviews customers wrote, as Apple lists them; it has no aggregate star rating, so these numbers are not the rating shown on the App Store. Sales never depend on this key.",
      askToAdd:
        "Ask a workspace owner, admin or editor to add a Customer Support key.",
      pausedFallback: "App Store reviews paused — upload a new reviews key.",
      salesKeepSyncing: "Sales and analytics keep syncing.",
      stored:
        "Customer Support key stored. Reviews of the last year are read with the next sync.",
      storedKey:
        "Customer Support key {keyId} stored. Reviews of the last year are read with the next sync.",
      revokePrevious:
        "Now revoke the previous key {keyId} in App Store Connect.",
      removed:
        "Reviews key removed. Review metrics stop updating; the data already read stays.",
      revokeRemoved:
        "Revoke the key in App Store Connect if nothing else uses it.",
      revokeRemovedKey:
        "Revoke key {keyId} in App Store Connect if nothing else uses it.",
      reviewsKey: "Reviews key",
      replaceTitle: "Replace the Customer Support key",
      addOptional: "Add a Customer Support key (optional)",
      formIntro:
        "Use a team key of the same App Store Connect team with the Customer Support role. It can also edit App Store details and answer reviews, which netrics never does; netrics only reads reviews with it. Admin keys are refused.",
      chooseFile:
        "Choose the .p8 file of the Customer Support key, or paste it.",
      checkAndStore: "Check and store the key",
      removeText:
        "netrics deletes its copy of the Customer Support key. Review metrics stop updating; sales are not affected.",
      removeTextKey:
        "netrics deletes its copy of the Customer Support key {keyId}. Review metrics stop updating; sales are not affected.",
      remove: "Remove reviews key",
      uploadNew: "Upload a new reviews key",
      replace: "Replace reviews key",
      chip: {
        not_configured: "Not set up",
        active: "Active",
        paused: "Paused",
        unknown: "Unknown",
      },
      removeTitle: "Remove the reviews key?",
      removeFailed: "Not removed",
      status: {
        not_configured: "Not set up. Ratings and reviews are optional.",
        active: "Reading ratings and reviews{key}.",
        paused: "App Store reviews paused — upload a new reviews key{key}.",
        unknown: "Status unknown right now{key}.",
        keySuffix: " (key {keyId})",
      },
      guide: {
        summary: "How to create the Customer Support key",
        step1:
          "Sign in to App Store Connect as the Account Holder or an Admin and open Users and Access → Integrations → App Store Connect API.",
        step2:
          "Under Team Keys, generate a key named “netrics reviews” with the Customer Support role. Developer or Marketing also work but grant more; Sales and Finance cannot read reviews, and netrics refuses Admin keys.",
        step3:
          "Download the .p8 file right away (Apple offers it only once) and copy the Key ID from the key’s row.",
        step4:
          "Upload it below. netrics checks with Apple that it reads reviews and cannot read sales reports before it stores anything.",
      },
      fields: {
        providerName: "Customer Support",
        keyId:
          "The 10-character Key ID in the row of the Customer Support key.",
        privateKey:
          "The AuthKey_<Key ID>.p8 file of the Customer Support key. Apple lets you download it only once.",
      },
    },
  },
  /** The site frame (account, status, the pairing page; Task 10 of stage 4). */
  site: {
    backToApp: "Back to the app",
    signIn: "Sign in",
  },
} as const;
