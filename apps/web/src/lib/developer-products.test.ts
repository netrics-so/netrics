import { describe, expect, it } from "vitest";
import type {
  DeveloperProducts,
  StoreTemplateProducts,
} from "@netrics/contracts";

import {
  productChange,
  productsOf,
  productUnlink,
  storeApps,
  storeLinkChange,
  storeRenameChange,
  storeUnlinkChange,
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
    { id: ALPHA, name: "Alpha" },
    { id: FOCUS, name: "Focus" },
  ],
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
    // Changing Alpha's Railway service to none unlinks both of its.
    expect(productChange(read, ALPHA, new Map([[RAILWAY, null]]))).toEqual({
      link: [],
      unlink: [
        { connectionId: RAILWAY, resourceId: "rw-alpha", projectId: ALPHA },
        { connectionId: RAILWAY, resourceId: "rw-focus", projectId: ALPHA },
      ],
    });
    expect(productUnlink(productsOf(read)[0]!).unlink).toHaveLength(2);
  });
});

describe("the App Portfolio's side of a product (#879)", () => {
  const store = (
    products: { productId: string; name: string; apps: [string, string][] }[],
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
      })),
      websites: [],
      tables: { products: TABLE, mapping: TABLE },
      domains: {},
    }) as unknown as StoreTemplateProducts;
  const apps = [
    { connectionId: IOS, appId: "1" },
    { connectionId: PLAY, appId: "com.focus" },
  ];
  const NEW = "product:00000000-0000-4000-8000-0000000000f1";

  it("makes the apps one product named like the project, with the client's id", () => {
    const products = store([
      { productId: `${IOS}:1`, name: "Focus iOS", apps: [[IOS, "1"]] },
      {
        productId: `${PLAY}:com.focus`,
        name: "Focus",
        apps: [[PLAY, "com.focus"]],
      },
    ]);
    expect(storeLinkChange(products, apps, "Focus", NEW)).toEqual({
      productId: NEW,
      request: {
        tables: products.tables,
        link: [{ productId: NEW, name: "Focus", apps }],
      },
    });
  });

  it("renames a product that holds exactly the apps, and leaves one named so alone", () => {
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
    expect(storeLinkChange(linked, apps, "Focus", NEW)).toEqual({
      productId: "product:old",
      request: {
        tables: linked.tables,
        rename: [
          { productId: "product:old", from: "Focus app", name: "Focus" },
        ],
      },
    });
    expect(storeLinkChange(linked, apps, "Focus app", NEW)).toEqual({
      productId: "product:old",
      request: null,
    });
    expect(storeRenameChange(linked, apps, "Focus Pro")?.rename).toEqual([
      { productId: "product:old", from: "Focus app", name: "Focus Pro" },
    ]);
    expect(storeUnlinkChange(linked, apps)?.unlink).toEqual([
      {
        productId: "product:old",
        apps: [
          expect.objectContaining({ connectionId: IOS, appId: "1" }),
          expect.objectContaining({ connectionId: PLAY, appId: "com.focus" }),
        ],
      },
    ]);
  });

  it("does nothing for an install without the apps, or an app on its own", () => {
    const other = store([
      { productId: `${IOS}:9`, name: "Other", apps: [[IOS, "9"]] },
    ]);
    expect(storeLinkChange(other, apps, "Focus", NEW)).toBeNull();
    const alone = store([
      { productId: `${IOS}:1`, name: "Focus", apps: [[IOS, "1"]] },
    ]);
    expect(storeUnlinkChange(alone, [apps[0]!])).toBeNull();
    expect(storeRenameChange(alone, [apps[0]!], "Focus Pro")).toBeNull();
    expect(
      storeApps(
        productsOf(read)[0]!.resources.concat([
          {
            source: read.sources[1]!,
            resource: read.sources[1]!.resources[0]!,
          },
        ]),
      ),
    ).toEqual([{ connectionId: IOS, appId: "1" }]);
  });
});
