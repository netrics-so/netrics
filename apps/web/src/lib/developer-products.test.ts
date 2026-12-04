import { describe, expect, it } from "vitest";
import type {
  DeveloperProducts,
  StoreTemplateProducts,
} from "@netrics/contracts";

import { storeTemplateLinksRequestSchema } from "@netrics/contracts";

import {
  activeForm,
  CURRENT_MEMBERS,
  formSelection,
  productChange,
  productsOf,
  productUnlink,
  storeApps,
  storeProductChange,
  storeRenameChange,
  storeWebsiteChange,
  type Resource,
} from "./developer-products";

const ALPHA = "00000000-0000-4000-8000-0000000000a1";
const FOCUS = "00000000-0000-4000-8000-0000000000a2";
const RAILWAY = "00000000-0000-4000-8000-0000000000b1";
const IOS = "00000000-0000-4000-8000-0000000000b2";
const PLAY = "00000000-0000-4000-8000-0000000000b3";
const TABLE = "00000000-0000-4000-8000-0000000000c1";

const read: DeveloperProducts = {
  requestId: "00000000-0000-4000-8000-0000000000d1",
  name: "Developer Portfolio",
  sources: [
    {
      connectionId: RAILWAY,
      name: "Railway",
      connectorId: "railway",
      resources: [
        {
          id: "rw-alpha",
          name: "alpha",
          domains: [],
          projectId: ALPHA,
          via: "default",
        },
        {
          id: "rw-focus",
          name: "focus",
          domains: [],
          projectId: ALPHA,
          via: "default",
        },
      ],
    },
    {
      connectionId: IOS,
      name: "Apple",
      connectorId: "app-store-connect",
      resources: [
        { id: "1", name: "Focus", domains: [], projectId: null, via: null },
      ],
    },
  ],
  projects: [
    { id: ALPHA, name: "Alpha", archived: false },
    { id: FOCUS, name: "Focus", archived: false },
  ],
  memberships: { [ALPHA]: "a".repeat(64) },
  slides: {},
  tables: { projects: TABLE, links: TABLE },
};

describe("the Developer Portfolio's products (#879)", () => {
  it("lists each project something belongs to", () => {
    expect(
      productsOf(read).map((product) => [
        product.name,
        product.resources.map(({ resource }) => resource.id),
      ]),
    ).toEqual([["Alpha", ["rw-alpha", "rw-focus"]]]);
  });

  it("links what the form chose, with where it was, and unlinks what it replaces", () => {
    expect(
      productChange(
        read,
        FOCUS,
        new Map([
          [RAILWAY, "rw-focus"],
          [IOS, "1"],
        ]),
      ),
    ).toEqual({
      link: [
        {
          connectionId: RAILWAY,
          resourceId: "rw-focus",
          projectId: FOCUS,
          from: ALPHA,
        },
        { connectionId: IOS, resourceId: "1", projectId: FOCUS, from: null },
      ],
      unlink: [],
    });
  });

  it("unlinks a whole product by the members the owner saw, however many", () => {
    expect(productUnlink(productsOf(read)[0]!, read)).toEqual({
      unlinkProject: { projectId: ALPHA, members: "a".repeat(64) },
    });
  });

  it("changing a product leaves the members of an untouched source alone, and shows them all", () => {
    const alpha = productsOf(read)[0]!;
    const untouched = formSelection({
      read,
      editing: alpha,
      picks: new Map(),
      suggestions: new Map(),
    });
    // Nothing to send for Railway: both its services stay.
    expect(untouched.chosen.has(RAILWAY)).toBe(false);
    expect(productChange(read, ALPHA, untouched.chosen)).toEqual({
      link: [],
      unlink: [],
    });
    expect(untouched.value.get(RAILWAY)).toBe(CURRENT_MEMBERS);
    expect(untouched.resources.map(({ resource }) => resource.id)).toEqual([
      "rw-alpha",
      "rw-focus",
    ]);
    // Touching the App Store only links its app; Railway stays as it is.
    const touched = formSelection({
      read,
      editing: alpha,
      picks: new Map([[IOS, "1"]]),
      suggestions: new Map(),
    });
    expect(productChange(read, ALPHA, touched.chosen)).toEqual({
      link: [
        { connectionId: IOS, resourceId: "1", projectId: ALPHA, from: null },
      ],
      unlink: [],
    });
    // Choosing one Railway service unlinks the other, as asked.
    const one = formSelection({
      read,
      editing: alpha,
      picks: new Map([[RAILWAY, "rw-alpha"]]),
      suggestions: new Map(),
    });
    expect(productChange(read, ALPHA, one.chosen).unlink).toEqual([
      { connectionId: RAILWAY, resourceId: "rw-focus", projectId: ALPHA },
    ]);
  });

  it("adding decides every source: its pick, its suggestion, or none", () => {
    const suggestion = read.sources[1]!.resources[0]! as Resource;
    const adding = formSelection({
      read,
      editing: null,
      picks: new Map(),
      suggestions: new Map([[IOS, { resource: suggestion }]]),
    });
    expect([...adding.chosen]).toEqual([
      [RAILWAY, null],
      [IOS, "1"],
    ]);
  });

  it("closes a form whose product is gone", () => {
    const products = productsOf(read);
    expect(activeForm({ kind: "add" }, [])).toEqual({ kind: "add" });
    expect(activeForm({ kind: "rename", projectId: ALPHA }, products)).toEqual({
      kind: "rename",
      projectId: ALPHA,
    });
    expect(activeForm({ kind: "rename", projectId: FOCUS }, products)).toBe(
      null,
    );
    expect(activeForm({ kind: "edit", projectId: FOCUS }, [])).toBe(null);
  });
});

describe("the App Portfolio's side of a product (#879)", () => {
  const store = (
    products: {
      productId: string;
      name: string;
      apps: [string, string][];
      website?: { connectionId: string; projectId: string };
    }[],
  ): StoreTemplateProducts =>
    ({
      requestId: "00000000-0000-4000-8000-0000000000e1",
      products: products.map((product) => ({
        productId: product.productId,
        name: product.name,
        apps: product.apps.map(([connectionId, appId]) => ({
          connectionId,
          appId,
          name: product.name,
          connectorId:
            connectionId === IOS ? "app-store-connect" : "google-play",
        })),
        pricing: "auto",
        website: product.website ? { ...product.website, name: "site" } : null,
      })),
      websites: [],
      tables: { products: TABLE, mapping: TABLE },
      domains: {},
    }) as unknown as StoreTemplateProducts;
  const IOS_APP = { connectionId: IOS, appId: "1" };
  const PLAY_APP = { connectionId: PLAY, appId: "com.focus" };
  const apps = [IOS_APP, PLAY_APP];
  const NEW = "product:00000000-0000-4000-8000-0000000000f1";
  /** Every request is one the link route accepts. */
  const valid = (change: { request: unknown } | null) => {
    if (change?.request)
      expect(
        storeTemplateLinksRequestSchema.safeParse(change.request).success,
      ).toBe(true);
    return change;
  };
  const linked = store([
    {
      productId: "product:old",
      name: "Focus app",
      apps: [
        [IOS, "1"],
        [PLAY, "com.focus"],
      ],
    },
  ]);

  it("makes the apps one product named like the project, with the client's id", () => {
    const products = store([
      { productId: `${IOS}:1`, name: "Focus iOS", apps: [[IOS, "1"]] },
      {
        productId: `${PLAY}:com.focus`,
        name: "Focus",
        apps: [[PLAY, "com.focus"]],
      },
    ]);
    expect(valid(storeProductChange(products, [], apps, "Focus", NEW))).toEqual(
      {
        productId: NEW,
        dissolved: [`${IOS}:1`, `${PLAY}:com.focus`],
        request: {
          tables: products.tables,
          link: [{ productId: NEW, name: "Focus", apps }],
        },
      },
    );
  });

  it("unlinks with the apps as the link route takes them", () => {
    expect(valid(storeProductChange(linked, apps, [], "Focus", NEW))).toEqual({
      productId: null,
      dissolved: ["product:old"],
      request: {
        tables: linked.tables,
        unlink: [{ productId: "product:old", apps }],
      },
    });
  });

  it("renames a product that holds exactly the apps, and leaves one named so alone", () => {
    expect(valid(storeProductChange(linked, [], apps, "Focus", NEW))).toEqual({
      productId: "product:old",
      dissolved: [],
      request: {
        tables: linked.tables,
        rename: [
          { productId: "product:old", from: "Focus app", name: "Focus" },
        ],
      },
    });
    expect(storeProductChange(linked, apps, apps, "Focus app", NEW)).toEqual({
      productId: "product:old",
      dissolved: [],
      request: null,
    });
    expect(storeRenameChange(linked, apps, "Focus Pro")?.rename).toEqual([
      { productId: "product:old", from: "Focus app", name: "Focus Pro" },
    ]);
  });

  it("renames and unlinks in an install that has only some of the product's apps", () => {
    // An Apple-only install: its product holds the Apple app only.
    const apple = store([
      { productId: "product:apple", name: "Focus", apps: [[IOS, "1"]] },
    ]);
    expect(storeRenameChange(apple, apps, "Focus Pro")?.rename).toEqual([
      { productId: "product:apple", from: "Focus", name: "Focus Pro" },
    ]);
    expect(
      valid(storeProductChange(apple, apps, [], "Focus", NEW))?.request,
    ).toEqual({
      tables: apple.tables,
      unlink: [{ productId: "product:apple", apps: [IOS_APP] }],
    });
  });

  it("dissolves the old group when an app leaves it, never leaving two products of one name", () => {
    // Apple + Play → Apple only.
    expect(
      valid(storeProductChange(linked, apps, [IOS_APP], "Focus", NEW)),
    ).toEqual({
      productId: NEW,
      dissolved: ["product:old"],
      request: {
        tables: linked.tables,
        link: [{ productId: NEW, name: "Focus", apps: [IOS_APP] }],
        unlink: [{ productId: "product:old", apps }],
      },
    });
  });

  it("reusing a product that already holds the apps dissolves the old group", () => {
    // Apple + Play were "Focus app"; the Apple app alone is "product:apple".
    const both = store([
      {
        productId: "product:old",
        name: "Focus app",
        apps: [
          [PLAY, "com.focus"],
          [PLAY, "com.focus.beta"],
        ],
      },
      { productId: "product:apple", name: "Focus", apps: [[IOS, "1"]] },
    ]);
    const before = [PLAY_APP, { connectionId: PLAY, appId: "com.focus.beta" }];
    expect(
      valid(storeProductChange(both, before, [IOS_APP], "Focus", NEW)),
    ).toEqual({
      productId: "product:apple",
      dissolved: ["product:old"],
      request: {
        tables: both.tables,
        unlink: [{ productId: "product:old", apps: before }],
      },
    });
  });

  it("does nothing for an install without the apps, or an app on its own", () => {
    const other = store([
      { productId: `${IOS}:9`, name: "Other", apps: [[IOS, "9"]] },
    ]);
    expect(storeProductChange(other, [], apps, "Focus", NEW)).toBeNull();
    const alone = store([
      { productId: `${IOS}:1`, name: "Focus", apps: [[IOS, "1"]] },
    ]);
    expect(storeProductChange(alone, [IOS_APP], [], "Focus", NEW)).toBeNull();
    expect(storeRenameChange(alone, [IOS_APP], "Focus Pro")).toBeNull();
    expect(
      storeApps(
        productsOf(read)[0]!.resources.concat([
          {
            source: read.sources[1]!,
            resource: read.sources[1]!.resources[0]!,
          },
        ]),
      ),
    ).toEqual([IOS_APP]);
  });

  it("sets the picked website, takes away one the form removed, and leaves one it never managed", () => {
    const site = { connectionId: RAILWAY, projectId: "prj_focus" };
    const other = { connectionId: RAILWAY, projectId: "prj_other" };
    const known = () => true;
    expect(storeWebsiteChange({ website: null }, null, site, known)).toEqual(
      site,
    );
    expect(
      storeWebsiteChange(
        { website: { ...site, name: "x" } },
        null,
        site,
        known,
      ),
    ).toBeUndefined();
    // The form had it, and it was deselected: the product loses it.
    expect(
      storeWebsiteChange(
        { website: { ...site, name: "x" } },
        site,
        null,
        known,
      ),
    ).toBeNull();
    // A website the owner set there by hand stays.
    expect(
      storeWebsiteChange(
        { website: { ...other, name: "x" } },
        site,
        null,
        known,
      ),
    ).toBeUndefined();
    expect(
      storeWebsiteChange(
        { website: { ...other, name: "x" } },
        null,
        null,
        known,
      ),
    ).toBeUndefined();
    // A project the App Portfolio does not offer is not set.
    expect(
      storeWebsiteChange({ website: null }, null, site, () => false),
    ).toBeUndefined();
  });
});
