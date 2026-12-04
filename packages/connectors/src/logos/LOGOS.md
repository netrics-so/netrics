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

Checked on 2026-12-04. Brand terms change: check them again before adding or
replacing a logo.

## Included

| File                | Provider                      | Source                                                                                                                                                                                | Licence and terms                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Changes                                                                                                                                           |
| ------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `posthog.svg`       | PostHog (PostHog, Inc.)       | Official logomark, <https://brand.posthog.com/logo/posthog-logomark.svg> (the guidelines allow the logomark alone at small sizes such as app icons; the tile does the square padding) | PostHog logo guidelines, <https://brand.posthog.com/logo#using-the-logo>: the logo may be used "to refer to PostHog: in your product, docs, integrations lists". Use as published (resize, or one solid colour); don't change shape, proportions or colours; don't suggest endorsement; don't use it as your own logo. The logo is excluded from the PolyForm Strict licence of the brand package. On a dark background use the white logomark instead (`posthog-logomark-white.svg`). | None.                                                                                                                                             |
| `railway.svg`       | Railway (Railway Corporation) | Simple Icons 16.38.0, `icons/railway.svg`, <https://simpleicons.org/?q=railway>; icon source per Simple Icons: <https://railway.app>                                                  | Simple Icons is CC0 1.0 and lists no other licence for this icon. Railway publishes no brand guidelines we could find (no brand or press page on railway.com, none listed by Simple Icons). Used only to refer to Railway. Trademark of Railway Corporation.                                                                                                                                                                                                                           | `fill="#0B0D0E"`, the brand colour Simple Icons records for Railway.                                                                              |
| `hetzner-cloud.svg` | Hetzner (Hetzner Online GmbH) | Simple Icons 16.38.0, `icons/hetzner.svg`, <https://simpleicons.org/?q=hetzner>; icon source per Simple Icons: <https://www.hetzner.com>                                              | Simple Icons is CC0 1.0 and lists no other licence for this icon. Hetzner press kit terms, <https://www.hetzner.com/pressroom/>: its logos are used "only in the context with reference to Hetzner Online GmbH as the source"; editing only with written consent; "Usage must be communicated to press@hetzner.com". Brand red #D50C2D per the press kit.                                                                                                                              | `fill="#D50C2D"`, Hetzner's primary red. **Condition:** tell press@hetzner.com about this use (owner task, see the pull request for #965).        |
| `http-check.svg`    | None: a generic icon          | Lucide 1.77.0 (`lucide-static`), `icons/activity.svg`, <https://lucide.dev/icons/activity>                                                                                            | ISC licence, notice below. Not a brand.                                                                                                                                                                                                                                                                                                                                                                                                                                                | Licence comment and `class` removed; `stroke="currentColor"` set to `#0F766E`, the connector's brand colour, since an `<img>` has no text colour. |

## Left out (initials tile)

| Connector             | Owner        | Why                                                                                                                                                                                                                                                                                                                                             |
| --------------------- | ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel                | Vercel, Inc. | Vercel's trademark policy, <https://vercel.com/geist/brands>, allows the marks to "truthfully describe" Vercel's products but asks for prior written permission for other uses, including use in connection with others' products and applications, and says not to use the marks for commercial purposes. Needs permission (brand@vercel.com). |
| Google Search Console | Google LLC   | Google brand features (logos and product icons) need Google's approval of a permission request: <https://partnermarketinghub.withgoogle.com/brands/google/trademarks-and-terms/terms-and-conditions/>.                                                                                                                                          |
| Google Play           | Google LLC   | As Google Search Console. Google Play's badge guidelines cover promoting an app on Google Play, not naming Google Play as a data source.                                                                                                                                                                                                        |
| App Store Connect     | Apple Inc.   | Apple's guidelines for third parties, <https://www.apple.com/legal/intellectual-property/guidelinesfor3rdparties.html>: no Apple logo or "other Apple-owned graphic symbol, logo, or icon" without an express written trademark licence from Apple.                                                                                             |
| Apple Ads             | Apple Inc.   | As App Store Connect.                                                                                                                                                                                                                                                                                                                           |
| Custom API            | (netrics)    | Not a provider: keeps the neutral tile.                                                                                                                                                                                                                                                                                                         |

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

`activity` is not among the Lucide icons derived from Feather (MIT), so the
ISC notice above is the whole licence.
