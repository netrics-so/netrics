import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { SUPPORTED_LOCALES, compareCatalogs } from "@netrics/domain";

import { WEB_CATALOGS, webTranslator } from "./catalogs";
import { GALLERY_CATALOGS } from "./gallery-catalogs";
import { instanceDefaultLocale, requestLocale } from "./locale";
import { EN_AREAS, en } from "@/messages/en";
import { galleryEn } from "@/messages/gallery/en";

describe("web catalogs", () => {
  it("names Play Console rating reports as the source of Google Play ratings, the listing only for names and artwork", () => {
    expect(en.storeInstall.definitions.ratings).toContain(
      "rating from Play Console rating reports",
    );
    expect(en.storeInstall.definitions.ratings).toContain(
      "the report has no rating count",
    );
    expect(en.storeInstall.definitions.ratings).toContain(
      "public Play Store listing only provides app names and artwork",
    );
    const de = WEB_CATALOGS.de.storeInstall.definitions.ratings;
    expect(de).toContain("Bewertungsberichten der Play Console");
    expect(de).toContain("keine Anzahl");
    expect(de).toContain("öffentliche Play-Store-Eintrag liefert nur");
  });

  it.each(SUPPORTED_LOCALES.filter((locale) => locale !== "en"))(
    "%s has every English key, nothing else, and the same arguments",
    (locale) => {
      expect(compareCatalogs(en, WEB_CATALOGS[locale])).toEqual([]);
      expect(
        compareCatalogs(GALLERY_CATALOGS.en, GALLERY_CATALOGS[locale]),
      ).toEqual([]);
    },
  );

  it("keeps each area's top-level groups apart", () => {
    // The catalog spreads the areas into one object: a group two areas
    // both define would silently lose one of them.
    const owners = new Map<string, string>();
    const clashes: string[] = [];
    for (const [area, messages] of Object.entries({
      ...EN_AREAS,
      gallery: galleryEn,
    })) {
      for (const group of Object.keys(messages)) {
        const owner = owners.get(group);
        if (owner) clashes.push(`${group}: ${owner} and ${area}`);
        owners.set(group, area);
      }
    }
    expect(clashes).toEqual([]);
  });

  it("English parses and formats (no syntax errors in the source)", () => {
    expect(compareCatalogs(en, en)).toEqual([]);
    expect(compareCatalogs(GALLERY_CATALOGS.en, GALLERY_CATALOGS.en)).toEqual(
      [],
    );
  });

  it("gives every page a catalog without the gallery's strings; /gallery and the server have them", () => {
    for (const locale of SUPPORTED_LOCALES) {
      expect("gallery" in WEB_CATALOGS[locale], locale).toBe(false);
      expect("gallery" in GALLERY_CATALOGS[locale], locale).toBe(true);
    }
    const page = readFileSync(
      new URL("../../app/gallery/layout.tsx", import.meta.url),
      "utf8",
    );
    expect(page).toContain("messages={GALLERY_CATALOGS[locale]}");
  });

  it("never brings the gallery's strings into client code that translates", () => {
    // The modules client code imports to translate, and what they import
    // in turn (not `import type`, which ships nothing).
    const src = resolve(dirname(new URL(import.meta.url).pathname), "../..");
    const file = (from: string, specifier: string) => {
      const base = specifier.startsWith("@/")
        ? join(src, specifier.slice(2))
        : resolve(dirname(from), specifier);
      return [".ts", ".tsx", "/index.ts"]
        .map((end) => base + end)
        .find((candidate) => existsSync(candidate));
    };
    const seen = new Set<string>();
    const walk = (path: string) => {
      if (seen.has(path)) return;
      seen.add(path);
      const text = readFileSync(path, "utf8");
      for (const [, specifier] of text.matchAll(
        /^import (?!type )[^;]*?from "((?:@\/|\.)[^"]+)";/gms,
      )) {
        const next = file(path, specifier!);
        if (next) walk(next);
      }
    };
    walk(join(src, "lib/i18n/client.tsx"));
    expect(seen.size).toBeGreaterThan(20);
    expect(
      [...seen].filter((path) => path.includes("/messages/gallery/")),
    ).toEqual([]);
  });

  it("translates by namespace in both languages", () => {
    expect(webTranslator("en", "site")("signIn")).toBe("Sign in");
    expect(webTranslator("de", "site")("signIn")).toBe("Anmelden");
    expect(
      webTranslator("de", "account.language")("automatic", {
        language: "Deutsch",
      }),
    ).toBe("Automatisch (Deutsch)");
    expect(webTranslator("de", "common.roles")("owner")).toBe("Inhaber");
  });
});

describe("request language", () => {
  // ADR 0016 section 3: user → instance default → Accept-Language → en.
  it("prefers the user's setting", () => {
    expect(
      requestLocale({
        userLocale: "de",
        instanceDefault: "en",
        acceptLanguage: "en-US",
      }),
    ).toBe("de");
  });

  it("then the instance default, then the browser, then English", () => {
    expect(
      requestLocale({
        userLocale: null,
        instanceDefault: "de",
        acceptLanguage: "en-US",
      }),
    ).toBe("de");
    expect(
      requestLocale({
        userLocale: null,
        instanceDefault: null,
        acceptLanguage: "fr-CH, de;q=0.8",
      }),
    ).toBe("de");
    expect(
      requestLocale({
        userLocale: undefined,
        instanceDefault: null,
        acceptLanguage: "fr",
      }),
    ).toBe("en");
    expect(
      requestLocale({
        userLocale: null,
        instanceDefault: null,
        acceptLanguage: null,
      }),
    ).toBe("en");
  });
});

describe("NETRICS_DEFAULT_LOCALE", () => {
  it("is read from the environment at call time", () => {
    expect(instanceDefaultLocale({})).toBeNull();
    expect(instanceDefaultLocale({ NETRICS_DEFAULT_LOCALE: "" })).toBeNull();
    expect(instanceDefaultLocale({ NETRICS_DEFAULT_LOCALE: "de" })).toBe("de");
    expect(instanceDefaultLocale({ NETRICS_DEFAULT_LOCALE: " en " })).toBe(
      "en",
    );
  });

  it("ignores an unsupported value with one warning", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(instanceDefaultLocale({ NETRICS_DEFAULT_LOCALE: "fr" })).toBeNull();
    expect(instanceDefaultLocale({ NETRICS_DEFAULT_LOCALE: "DE" })).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });
});
