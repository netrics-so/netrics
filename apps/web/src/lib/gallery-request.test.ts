import { describe, expect, it } from "vitest";

import {
  GALLERY_LOCALE_HEADER,
  GALLERY_THEME_HEADER,
  forcedLocale,
  forcedTheme,
  galleryRequestHeaders,
  isGalleryPath,
} from "./gallery-request";

const at = (url: string) => new URL(url, "http://localhost:3000");

describe("isGalleryPath", () => {
  it.each(["/gallery", "/gallery/", "/gallery/buttons"])(
    "is true for %s",
    (path) => expect(isGalleryPath(path)).toBe(true),
  );

  it.each(["/", "/galleryx", "/workspaces/gallery", "/kiosk", "/Gallery"])(
    "is false for %s",
    (path) => expect(isGalleryPath(path)).toBe(false),
  );
});

describe("galleryRequestHeaders", () => {
  it("turns ?theme and ?locale into headers on /gallery", () => {
    const headers = galleryRequestHeaders(
      new Headers({ cookie: "a=b" }),
      at("/gallery?theme=dark&locale=de"),
    );
    expect(headers?.get(GALLERY_THEME_HEADER)).toBe("dark");
    expect(headers?.get(GALLERY_LOCALE_HEADER)).toBe("de");
    // The other request headers pass through.
    expect(headers?.get("cookie")).toBe("a=b");
  });

  it("takes each parameter on its own", () => {
    const theme = galleryRequestHeaders(
      new Headers(),
      at("/gallery?theme=light"),
    );
    expect(theme?.get(GALLERY_THEME_HEADER)).toBe("light");
    expect(theme?.has(GALLERY_LOCALE_HEADER)).toBe(false);
    const locale = galleryRequestHeaders(
      new Headers(),
      at("/gallery/x?locale=en"),
    );
    expect(locale?.get(GALLERY_LOCALE_HEADER)).toBe("en");
    expect(locale?.has(GALLERY_THEME_HEADER)).toBe(false);
  });

  it.each([
    "/gallery?theme=purple&locale=fr",
    "/gallery?theme=DARK&locale=DE",
    "/gallery?theme=system",
    "/gallery?theme=&locale=",
  ])("ignores unknown values: %s", (url) => {
    const headers = galleryRequestHeaders(new Headers(), at(url));
    expect(headers).toBeNull();
  });

  it("leaves requests outside /gallery alone", () => {
    expect(
      galleryRequestHeaders(new Headers(), at("/login?theme=dark&locale=de")),
    ).toBeNull();
    expect(
      galleryRequestHeaders(
        new Headers(),
        at("/workspaces/1/gallery?theme=dark&locale=de"),
      ),
    ).toBeNull();
  });

  it("drops override headers a client sends itself, everywhere", () => {
    const sent = new Headers({
      [GALLERY_THEME_HEADER]: "dark",
      [GALLERY_LOCALE_HEADER]: "de",
      accept: "text/html",
    });
    const elsewhere = galleryRequestHeaders(sent, at("/login"));
    expect(elsewhere?.has(GALLERY_THEME_HEADER)).toBe(false);
    expect(elsewhere?.has(GALLERY_LOCALE_HEADER)).toBe(false);
    expect(elsewhere?.get("accept")).toBe("text/html");
    // On the gallery only the query counts.
    const gallery = galleryRequestHeaders(sent, at("/gallery?theme=light"));
    expect(gallery?.get(GALLERY_THEME_HEADER)).toBe("light");
    expect(gallery?.has(GALLERY_LOCALE_HEADER)).toBe(false);
    // The caller's headers are not changed.
    expect(sent.get(GALLERY_THEME_HEADER)).toBe("dark");
  });
});

describe("forcedTheme and forcedLocale", () => {
  it("read valid values", () => {
    const headers = new Headers({
      [GALLERY_THEME_HEADER]: "dark",
      [GALLERY_LOCALE_HEADER]: "de",
    });
    expect(forcedTheme(headers)).toBe("dark");
    expect(forcedLocale(headers)).toBe("de");
  });

  it("are null without a header or with an unknown value", () => {
    expect(forcedTheme(new Headers())).toBeNull();
    expect(forcedLocale(new Headers())).toBeNull();
    const bad = new Headers({
      [GALLERY_THEME_HEADER]: "system",
      [GALLERY_LOCALE_HEADER]: "fr",
    });
    expect(forcedTheme(bad)).toBeNull();
    expect(forcedLocale(bad)).toBeNull();
  });
});
