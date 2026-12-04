# Connector logos

The logos in this folder are the connectors' manifest `logo` (#965). Each is
committed as an SVG file and embedded word for word in `index.ts`; nothing is
fetched at runtime. Every file passes the SDK's logo check (`logoProblems` in
`@netrics/connector-sdk`): static shapes only, no scripts, styles, links,
images or references outside the document.

The provider names and logos are trademarks of their owners. netrics uses them
only to name the service a connector reads from. It does not imply that any
provider endorses, sponsors or is affiliated with netrics. The AGPL licence of
this repository does not cover these marks.

The notices the terms require (trademark attributions, the Lucide ISC licence)
ship with the package in `packages/connectors/NOTICE`, so they reach the
server image; this file is the human-readable record.

All assets retrieved and terms checked on 2026-12-04. Brand terms change:
check them again before adding or replacing a logo.

**How the tile shows them.** Each logo sits on a white tile (36 px in the
catalogue, 28 px in the connected strip) with 6 px or 4 px of padding, in its
own colours, whatever the surface around it. That keeps marks drawn for light
backgrounds on a light background and gives each a fixed clear space. Rules
that ask for more clear space than that, or for a minimum size above 20 px,
are noted per logo.

## Owner to-dos

- **Hetzner:** tell press@hetzner.com about this use of the Hetzner logo
  before release (their press-kit terms require it).

## Included

| File                        | Connector             | Source                                                                                                                                                                                 | Basis                                                                         |
| --------------------------- | --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `vercel.svg`                | Vercel                | <https://vercel.com/geist/brands/assets/vercel-symbol-black.svg> (Vercel brand page)                                                                                                   | Used with permission held by the netrics project (owner confirmed 2026-12-05) |
| `google-search-console.svg` | Google Search Console | <https://www.gstatic.com/search-console/scfe/logo_search_console.svg> (Google's Search Console lockup on <https://search.google.com/search-console/about>)                             | Used with permission held by the netrics project (owner confirmed 2026-12-05) |
| `google-play.svg`           | Google Play           | <https://www.gstatic.com/marketing-cms/assets/images/e1/8a/041f778e49dd8a553b7fb220f747/consolenavlogo.svg> (Google's Play Console lockup on <https://play.google.com/console/about/>) | Used with permission held by the netrics project (owner confirmed 2026-12-05) |
| `posthog.svg`               | PostHog               | <https://brand.posthog.com/logo/posthog-logomark.svg> (official logomark)                                                                                                              | PostHog logo guidelines                                                       |
| `railway.svg`               | Railway               | Simple Icons 16.38.0, `icons/railway.svg`                                                                                                                                              | CC0 1.0; no published Railway brand guidelines found                          |
| `hetzner-cloud.svg`         | Hetzner Cloud         | Simple Icons 16.38.0, `icons/hetzner.svg`                                                                                                                                              | CC0 1.0 (icon); Hetzner press-kit terms                                       |
| `http-check.svg`            | HTTP checks           | Lucide 1.77.0 (`lucide-static`), `icons/activity.svg`                                                                                                                                  | ISC (not a brand)                                                             |

### Vercel (`vercel.svg`)

- Asset: the official black symbol from Vercel's brand page,
  <https://vercel.com/geist/brands>. Only its redundant `style` attribute
  (the same black fill as its `fill` attribute) is removed, since the SDK
  refuses styles; the mark is unchanged.
- Usage conditions (Vercel trademark policy on the brand page): don't modify
  the marks; preserve artwork, proportions and colours; black artwork on
  light backgrounds, white on dark, chosen for the destination background;
  don't show the marks more prominently than your own name; don't suggest
  sponsorship or endorsement; materials with the marks carry the attribution
  "Vercel and related marks are trademarks of Vercel, Inc. or its affiliates
  in the US and other countries" (in `NOTICE`).
- Not met by the tile: the attribution is in `NOTICE` and this file, not in
  the product UI's footer. Raise it with Vercel if the permission asks for it
  on screen.

### Google Search Console (`google-search-console.svg`)

- Asset: the product icon of Google's own Search Console lockup SVG, served
  from gstatic.com on the Search Console product page. The icon's group and
  its clip path are kept as published; only the viewBox is cropped from the
  278×40 lockup to the icon's own 40×40 clip, leaving out the "Google Search
  Console" wordmark. No paths or colours are changed.
- Usage conditions (Google brand terms,
  <https://partnermarketinghub.withgoogle.com/brands/google/trademarks-and-terms/terms-and-conditions/>):
  use within the permission granted; any use is accompanied by a notice that
  the marks are Google's ("Google Search Console and Google Play are
  trademarks of Google LLC", in `NOTICE`); keep the mark's colours and
  shape.
- Not checked: Google publishes no Search Console icon guideline we could
  open (clear space, minimum size), so the tile's padding is the clear space.

### Google Play (`google-play.svg`)

- Asset: the Google Play prism of Google's own Play Console lockup SVG,
  served from gstatic.com on the Play Console product page. Its four
  coloured paths are kept as published; the grey "Google Play Console"
  wordmark paths are left out and the viewBox is cropped to the prism.
- Usage conditions: Google brand terms as for Search Console (the notice in
  `NOTICE`).
- Not checked: the Google Play logo page of Google's Partner Marketing Hub
  answered 404 when retrieved, and the hub offers the Play logo as a PNG
  lockup only; its clear-space and minimum-size rules could not be read.

### PostHog (`posthog.svg`)

- Asset: the official logomark, unmodified.
- Terms: PostHog logo guidelines, <https://brand.posthog.com/logo#using-the-logo>:
  the logo may be used "to refer to PostHog: in your product, docs,
  integrations lists". Use as published (resize, or one solid colour); don't
  change shape, proportions or colours; don't suggest endorsement; don't use
  it as your own logo. The logomark alone only at small sizes such as app
  icons, as here. On a dark background, the white logomark
  (`posthog-logomark-white.svg`). The logo is excluded from the PolyForm
  Strict licence of PostHog's brand package.

### Railway (`railway.svg`)

- Asset: Simple Icons 16.38.0, <https://simpleicons.org/?q=railway>; icon
  source per Simple Icons: <https://railway.app>. `fill="#0B0D0E"` added, the
  brand colour Simple Icons records for Railway.
- Terms: Simple Icons is CC0 1.0 and lists no other licence for this icon.
  Railway publishes no brand guidelines we could find (no brand or press page
  on railway.com, none listed by Simple Icons). Trademark of Railway
  Corporation, used only to refer to Railway.

### Hetzner Cloud (`hetzner-cloud.svg`)

- Asset: Simple Icons 16.38.0, <https://simpleicons.org/?q=hetzner>; icon
  source per Simple Icons: <https://www.hetzner.com>. `fill="#D50C2D"` added,
  Hetzner's primary red per its press kit.
- Terms: Simple Icons is CC0 1.0 and lists no other licence for this icon.
  Hetzner press-kit terms, <https://www.hetzner.com/pressroom/>: its logos
  are used "only in the context with reference to Hetzner Online GmbH as the
  source" (in `NOTICE`); editing only with written consent; "Usage must be
  communicated to press@hetzner.com" (owner to-do above).

### HTTP checks (`http-check.svg`)

- Asset: Lucide 1.77.0 (`lucide-static`), `icons/activity.svg`,
  <https://lucide.dev/icons/activity>. Licence comment and `class` removed;
  `stroke="currentColor"` set to `#0F766E`, the connector's brand colour,
  since an `<img>` has no text colour.
- Terms: ISC licence, full notice in `NOTICE` and below. `activity` is not
  among the Lucide icons derived from Feather (MIT).

## Not included (initials tile)

| Connector         | Why                                                                                                                                                                                                                                                                                                                                              |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| App Store Connect | Apple publishes the App Store Connect icon only as PNG (<https://developer.apple.com/assets/elements/icons/app-store-connect/app-store-connect-128x128_2x.png>, 180 KB); no official SVG exists on Apple's developer or marketing pages. Logos are SVG-only and at most 32 KiB, and tracing the PNG would be a redraw. Needs the SVG from Apple. |
| Apple Ads         | No official Apple Ads logo asset is published: the Apple Ads site has no brand or asset page, and Apple's marketing resources cover App Store badges only. Needs the asset from Apple.                                                                                                                                                           |
| Custom API        | Not a provider: keeps the neutral tile.                                                                                                                                                                                                                                                                                                          |

## Lucide licence (http-check.svg)

```
ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```
