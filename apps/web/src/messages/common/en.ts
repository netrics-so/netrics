/**
 * Words and messages every area uses, plus the nav. Keep this small: an
 * area's own text belongs in the area's module.
 */
export const commonEn = {
  common: {
    save: "Save",
    saving: "Saving…",
    cancel: "Cancel",
    leave: "Leave",
    stay: "Stay",
    leaveUnsaved: "You have unsaved changes. Leave and lose them?",
    /** The answers of a form flyout's discard question. */
    discard: "Discard",
    keepEditing: "Keep editing",
    /** Why Save is disabled on an edit form with nothing changed. */
    nothingToSave: "No changes to save.",
    close: "Close",
    back: "Back",
    continue: "Continue",
    edit: "Edit",
    delete: "Delete",
    deleting: "Deleting…",
    remove: "Remove",
    removing: "Removing…",
    create: "Create",
    creating: "Creating…",
    add: "Add",
    copy: "Copy",
    copied: "Copied",
    done: "Done",
    loading: "Loading…",
    retry: "Try again",
    /**
     * The header line of the Admin pages (Team, Projects, Settings): what
     * the page holds ("3 members, 1 invitation open", the workspace's
     * name), then the reader's role (components/page/header-line).
     */
    headerLine: "{subject}. Your role: {role}.",
    /**
     * A refused action's words where the area has none of its own
     * (lib/refused-action): the role changed meanwhile, or the workspace
     * is gone.
     */
    refused: {
      roleChanged:
        "Your role no longer allows this. The page is up to date again.",
      workspaceGone:
        "This workspace is no longer available to you. Switch to another workspace.",
    },
    optional: "optional",
    none: "None",
    /** The show/hide toggle of a secret field (SecretInput); its state is pressed or not. */
    showSecret: "Show {label}",
    roles: {
      owner: "owner",
      admin: "admin",
      editor: "editor",
      viewer: "viewer",
    },
    /** What each role may do (spec "Team"; checked by lib/team.test.ts). */
    roleSentences: {
      owner:
        "Everything, including deleting the workspace and managing other owners.",
      admin:
        "Everything except deleting the workspace: members, sources, screens, data, dashboards.",
      editor:
        "Builds dashboards, adds sources, edits and publishes data. Sees screens, cannot change them or the team.",
      viewer: "Sees dashboards, sources and data. Changes nothing.",
    },
  },
  errors: {
    generic: "Something went wrong. Try again.",
  },
} as const;
