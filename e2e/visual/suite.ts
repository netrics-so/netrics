/**
 * The suites CI splits the visual checks into (NETRICS_VISUAL_SUITE), each
 * in its own jobs: `gallery` is the gallery spec, the long pole (three
 * whole-page tests per variant); `build` is the Build area's page states
 * (stage 3); `admin` is the Admin area's, the entry pages' and the pages
 * outside the shell (stage 4): `admin.visual.spec.ts` and a spec of a
 * task's own named `admin-<name>.visual.spec.ts` (`admin-account`), so
 * parallel tasks do not all append to one file; on a stack of its own that sends mail
 * (playwright.visual.config.ts); `studio` is the Studio's states (stage
 * 5): `studio-<name>.visual.spec.ts`, a spec per task, run in its own
 * jobs (Chromium in shards, `.github/workflows/ci.yml`); `pages` is every
 * other spec, so a new spec is run without a change in CI. Unset (a local run) is every spec
 * of the default stack, so all but `admin`: scripts/visual.sh runs that
 * one after it on its own stack. Pure: read by playwright.visual.config.ts
 * and its test.
 */
export type VisualSuite = "gallery" | "pages" | "build" | "admin" | "studio";

const EVERY_SPEC = "**/*.visual.spec.ts";
const GALLERY_SPEC = "**/gallery.visual.spec.ts";
const BUILD_SPEC = "**/build.visual.spec.ts";
const ADMIN_SPEC = "**/admin*.visual.spec.ts";
const STUDIO_SPEC = "**/studio*.visual.spec.ts";

const SUITES: Record<VisualSuite, { testMatch: string; testIgnore: string[] }> =
  {
    gallery: { testMatch: GALLERY_SPEC, testIgnore: [] },
    build: { testMatch: BUILD_SPEC, testIgnore: [] },
    admin: { testMatch: ADMIN_SPEC, testIgnore: [] },
    studio: { testMatch: STUDIO_SPEC, testIgnore: [] },
    pages: {
      testMatch: EVERY_SPEC,
      testIgnore: [GALLERY_SPEC, BUILD_SPEC, ADMIN_SPEC, STUDIO_SPEC],
    },
  };

const isSuite = (suite: string): suite is VisualSuite =>
  Object.hasOwn(SUITES, suite);

/**
 * The specs of `suite`; unset (or empty) is every spec but the `admin`
 * suite's, unknown throws.
 */
export function suiteSpecs(suite: string | undefined): {
  testMatch: string;
  testIgnore: string[];
} {
  if (!suite) return { testMatch: EVERY_SPEC, testIgnore: [ADMIN_SPEC] };
  if (!isSuite(suite))
    throw new Error(
      `NETRICS_VISUAL_SUITE is ${Object.keys(SUITES)
        .map((name) => `"${name}"`)
        .join(", ")} or unset, not "${suite}".`,
    );
  const { testMatch, testIgnore } = SUITES[suite];
  return { testMatch, testIgnore: [...testIgnore] };
}
