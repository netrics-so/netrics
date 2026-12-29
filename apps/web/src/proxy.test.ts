import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import {
  GALLERY_LOCALE_HEADER,
  GALLERY_THEME_HEADER,
} from "@/lib/gallery-request";
import { REQUEST_PATH_HEADER } from "@/lib/request-path";
import { proxy } from "./proxy";

/** The value the proxy hands the route for a request header, if any. */
function passedOn(response: Response, name: string): string | null {
  return response.headers.get(`x-middleware-request-${name}`);
}

/** The headers the proxy changes, but the request's address it always names. */
function overridden(response: Response): string[] {
  return (response.headers.get("x-middleware-override-headers") ?? "")
    .split(",")
    .filter((name) => name && name !== REQUEST_PATH_HEADER);
}

describe("proxy and the gallery's query parameters", () => {
  it("passes ?theme and ?locale on to /gallery, without a session", () => {
    const response = proxy(
      new NextRequest("http://localhost:3000/gallery?theme=dark&locale=de"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("location")).toBeNull();
    expect(passedOn(response, GALLERY_THEME_HEADER)).toBe("dark");
    expect(passedOn(response, GALLERY_LOCALE_HEADER)).toBe("de");
  });

  it("has no effect outside /gallery", () => {
    const response = proxy(
      new NextRequest("http://localhost:3000/login?theme=dark&locale=de"),
    );
    expect(overridden(response)).toEqual([]);
  });

  it("drops override headers a client sends to other routes", () => {
    const response = proxy(
      new NextRequest("http://localhost:3000/workspaces", {
        headers: { [GALLERY_THEME_HEADER]: "dark", accept: "text/html" },
      }),
    );
    // The route gets the request's headers without the override.
    expect(overridden(response)).toEqual(["accept"]);
    expect(passedOn(response, "accept")).toBe("text/html");
    expect(passedOn(response, GALLERY_THEME_HEADER)).toBeNull();
  });
});

describe("proxy and the request's address (#1500)", () => {
  it("names the path and the query for the server components, without Next's _rsc", () => {
    const response = proxy(
      new NextRequest(
        "http://localhost:3000/workspaces/w1/data?tab=fields&_rsc=abc12",
      ),
    );
    expect(passedOn(response, REQUEST_PATH_HEADER)).toBe(
      "/workspaces/w1/data?tab=fields",
    );
  });

  it("replaces a value a client sends itself", () => {
    const response = proxy(
      new NextRequest("http://localhost:3000/workspaces/w1", {
        headers: { [REQUEST_PATH_HEADER]: "//evil.example" },
      }),
    );
    expect(passedOn(response, REQUEST_PATH_HEADER)).toBe("/workspaces/w1");
  });

  it("names it on /gallery too, beside the gallery's headers", () => {
    const response = proxy(
      new NextRequest("http://localhost:3000/gallery?theme=dark"),
    );
    expect(passedOn(response, GALLERY_THEME_HEADER)).toBe("dark");
    expect(passedOn(response, REQUEST_PATH_HEADER)).toBe("/gallery?theme=dark");
  });
});
