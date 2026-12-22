import { describe, expect, it } from "vitest";

import {
  can,
  canManageMember,
  WORKSPACE_ROLES,
  type WorkspaceRole,
} from "@netrics/domain";

import {
  isOnlyOwner,
  memberMenu,
  ROLE_SENTENCE_CLAIMS,
  roleChangeKind,
  roleOptionsForTarget,
  ROLES,
  rolesGrantableBy,
  sortMembers,
} from "./team";

const ME = "me";
const OTHER = "other";

describe("team rules", () => {
  it("ROLES is every role, highest first", () => {
    expect(ROLES).toEqual(["owner", "admin", "editor", "viewer"]);
    expect([...ROLES].sort()).toEqual([...WORKSPACE_ROLES].sort());
  });

  it("rolesGrantableBy and roleOptionsForTarget agree with canManageMember for every pair of actor and target role", () => {
    let pairs = 0;
    for (const actor of ROLES) {
      // add: the role a new member is given.
      for (const role of ROLES)
        expect(rolesGrantableBy(actor).includes(role)).toBe(
          canManageMember(actor, role, "add"),
        );
      for (const target of ROLES) {
        pairs += 1;
        const options = roleOptionsForTarget(actor, target);
        // The member's own role is always shown (the current choice).
        expect(options).toContain(target);
        // change-role: every other role offered is one the server takes.
        for (const role of ROLES.filter((r) => r !== target))
          expect(options.includes(role)).toBe(
            canManageMember(actor, target, "change-role", role),
          );
        // remove: the row menu offers it exactly where the server allows it.
        const menu = memberMenu({
          actor: { userId: ME, role: actor },
          target: { userId: OTHER, role: target },
          onlyOwner: false,
        });
        expect(menu.remove).toBe(canManageMember(actor, target, "remove"));
        expect(menu.changeRole).toBe(
          canManageMember(actor, target, "change-role"),
        );
      }
    }
    expect(pairs).toBe(16);
  });

  it("only an owner grants owner, and only owners and admins manage anyone", () => {
    expect(rolesGrantableBy("owner")).toEqual(ROLES);
    expect(rolesGrantableBy("admin")).toEqual(["admin", "editor", "viewer"]);
    expect(rolesGrantableBy("editor")).toEqual([]);
    expect(rolesGrantableBy("viewer")).toEqual([]);
    expect(roleOptionsForTarget("admin", "owner")).toEqual(["owner"]);
    expect(roleOptionsForTarget("admin", "editor")).toEqual([
      "admin",
      "editor",
      "viewer",
    ]);
    expect(roleOptionsForTarget("editor", "viewer")).toEqual(["viewer"]);
  });

  it("isOnlyOwner with one owner, two owners and none", () => {
    const one = [
      { userId: "a", role: "owner" as const },
      { userId: "b", role: "admin" as const },
    ];
    expect(isOnlyOwner(one, "a")).toBe(true);
    expect(isOnlyOwner(one, "b")).toBe(false);
    const two = [...one, { userId: "c", role: "owner" as const }];
    expect(isOnlyOwner(two, "a")).toBe(false);
    expect(isOnlyOwner(two, "c")).toBe(false);
    const none = [{ userId: "b", role: "admin" as const }];
    expect(isOnlyOwner(none, "b")).toBe(false);
    expect(isOnlyOwner([], "a")).toBe(false);
  });

  describe("memberMenu", () => {
    const self = (role: WorkspaceRole, onlyOwner = false) =>
      memberMenu({
        actor: { userId: ME, role },
        target: { userId: ME, role },
        onlyOwner,
      });

    it("the own row of every role: Leave only, never Change role or Remove", () => {
      expect(self("owner")).toEqual({
        changeRole: false,
        remove: false,
        leave: true,
      });
      expect(self("admin")).toEqual({
        changeRole: false,
        remove: false,
        leave: true,
      });
      expect(self("editor")).toEqual({
        changeRole: false,
        remove: false,
        leave: true,
      });
      expect(self("viewer")).toEqual({
        changeRole: false,
        remove: false,
        leave: true,
      });
    });

    it("the only owner's own row: Leave with the reason, no Remove", () => {
      expect(self("owner", true)).toEqual({
        changeRole: false,
        remove: false,
        leave: "only-owner",
      });
    });

    it("an admin on an owner: nothing", () => {
      expect(
        memberMenu({
          actor: { userId: ME, role: "admin" },
          target: { userId: OTHER, role: "owner" },
          onlyOwner: true,
        }),
      ).toEqual({ changeRole: false, remove: false, leave: false });
    });

    it("an owner on another owner and on an editor: Change role and Remove", () => {
      for (const target of ["owner", "editor"] as const)
        expect(
          memberMenu({
            actor: { userId: ME, role: "owner" },
            target: { userId: OTHER, role: target },
            onlyOwner: false,
          }),
        ).toEqual({ changeRole: true, remove: true, leave: false });
    });

    it("an editor on anyone: nothing", () => {
      for (const target of ROLES)
        expect(
          memberMenu({
            actor: { userId: ME, role: "editor" },
            target: { userId: OTHER, role: target },
            onlyOwner: target === "owner",
          }),
        ).toEqual({ changeRole: false, remove: false, leave: false });
    });
  });

  it("roleChangeKind for all twelve changes", () => {
    const kinds: Record<string, string> = {};
    for (const from of ROLES)
      for (const to of ROLES)
        if (from !== to) kinds[`${from}>${to}`] = roleChangeKind(from, to);
    expect(kinds).toEqual({
      "owner>admin": "lower",
      "owner>editor": "lower",
      "owner>viewer": "lower",
      "admin>owner": "grant-owner",
      "admin>editor": "lower",
      "admin>viewer": "lower",
      "editor>owner": "grant-owner",
      "editor>admin": "raise",
      "editor>viewer": "lower",
      "viewer>owner": "grant-owner",
      "viewer>admin": "raise",
      "viewer>editor": "raise",
    });
  });

  it("every action a role's sentence names passes can(), every one it denies fails it", () => {
    for (const role of ROLES) {
      const claims = ROLE_SENTENCE_CLAIMS[role];
      for (const action of claims.may)
        expect([role, action, can(role, action)]).toEqual([role, action, true]);
      for (const action of claims.mayNot)
        expect([role, action, can(role, action)]).toEqual([
          role,
          action,
          false,
        ]);
    }
    // "managing other owners" (owner) and "cannot change … the team"
    // (editor): the member rules beyond can().
    expect(canManageMember("owner", "owner", "change-role", "admin")).toBe(
      true,
    );
    expect(canManageMember("admin", "owner", "change-role", "admin")).toBe(
      false,
    );
    expect(canManageMember("editor", "viewer", "remove")).toBe(false);
    // "Changes nothing": a viewer may do nothing a viewer's sentence
    // does not name as seeing.
    expect(ROLE_SENTENCE_CLAIMS.viewer.mayNot.length).toBeGreaterThan(10);
  });

  it("sortMembers: owners first, then by name, accents and case aside", () => {
    const members = [
      { name: "Zoe", role: "viewer" as const },
      { name: "Émile", role: "editor" as const },
      { name: "adam", role: "admin" as const },
      { name: "Yusuf", role: "owner" as const },
      { name: "Eva", role: "viewer" as const },
      { name: "Ömer", role: "owner" as const },
    ];
    expect(sortMembers(members, "de").map((m) => m.name)).toEqual([
      "Ömer",
      "Yusuf",
      "adam",
      "Émile",
      "Eva",
      "Zoe",
    ]);
    // Not changed in place.
    expect(members[0]!.name).toBe("Zoe");
  });
});
