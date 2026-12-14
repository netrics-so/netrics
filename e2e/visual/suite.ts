/**
 * The suites CI splits the visual checks into (NETRICS_VISUAL_SUITE), each
 * in its own jobs: `gallery` is the gallery spec, the long pole (three
 * whole-page tests per variant); `build` is the Build area's page states
 * (stage 3); `pages` is every other spec, so a new spec is run without a
 * change in CI. Unset (a local run) is everything. Pure: read by
 * playwright.visual.config.ts and its test.
 */
export type VisualSuite = "gallery" | "pages" | "build";

const EVERY_SPEC = "**/*.visual.spec.ts";
const GALLERY_SPEC = "**/gallery.visual.spec.ts";
const BUILD_SPEC = "**/build.visual.spec.ts";

const SUITES: Record<VisualSuite, { testMatch: string; testIgnore: string[] }> =
  {
    gallery: { testMatch: GALLERY_SPEC, testIgnore: [] },
    build: { testMatch: BUILD_SPEC, testIgnore: [] },
    pages: { testMatch: EVERY_SPEC, testIgnore: [GALLERY_SPEC, BUILD_SPEC] },
  };

const isSuite = (suite: string): suite is VisualSuite =>
  Object.hasOwn(SUITES, suite);

/** The specs of `suite`; unset (or empty) is every spec, unknown throws. */
export function suiteSpecs(suite: string | undefined): {
  testMatch: string;
  testIgnore: string[];
} {
  if (!suite) return { testMatch: EVERY_SPEC, testIgnore: [] };
  if (!isSuite(suite))
    throw new Error(
      `NETRICS_VISUAL_SUITE is ${Object.keys(SUITES)
        .map((name) => `"${name}"`)
        .join(", ")} or unset, not "${suite}".`,
    );
  const { testMatch, testIgnore } = SUITES[suite];
  return { testMatch, testIgnore: [...testIgnore] };
}
