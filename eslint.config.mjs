import js from "@eslint/js";
import tseslint from "typescript-eslint";

// Package layering (#39). Each package may import only the @netrics packages
// listed here; inner layers never depend on outer ones, and the concrete
// connector bundle is composed by the app, not the runtime. Apps may import
// any package.
export const PACKAGE_LAYERS = {
  domain: [],
  contracts: ["domain", "connector-sdk"],
  "connector-sdk": [],
  connectors: ["connector-sdk"],
  "connector-runtime": ["connector-sdk"],
  database: ["domain", "contracts"],
  ui: [],
};

function layerRule(name, allowed, paths = [], patterns = []) {
  return {
    "no-restricted-imports": [
      "error",
      {
        paths,
        patterns: [
          ...patterns,
          {
            group: [
              "@netrics/*",
              ...allowed.flatMap((dep) => [
                `!@netrics/${dep}`,
                `!@netrics/${dep}/*`,
              ]),
            ],
            message: `@netrics/${name} may import only ${
              allowed.length > 0
                ? allowed.map((dep) => `@netrics/${dep}`).join(", ")
                : "no other @netrics package"
            } (PACKAGE_LAYERS in eslint.config.mjs).`,
          },
        ],
      },
    ],
  };
}

function webApiFetchRestrictions() {
  const message =
    "Call the API through apiFetch (apps/web/src/lib/api-fetch, #155), not fetch.";
  const env =
    "MemberExpression[object.object.name='process'][object.property.name='env']";
  const fetchArg = (selector) =>
    `CallExpression[callee.name='fetch'] > ${selector}.arguments:first-child`;
  return [
    {
      selector: `${env}[property.name='NETRICS_API_URL']`,
      message:
        "NETRICS_API_URL is read only by apiFetch (lib/api-fetch, #155).",
    },
    {
      selector: `${env}[property.value='NETRICS_API_URL']`,
      message:
        "NETRICS_API_URL is read only by apiFetch (lib/api-fetch, #155).",
    },
    // fetch(`${base}/v1/…`), fetch(new URL(…)), fetch("http://…"): an
    // absolute URL rather than a same-origin path.
    { selector: fetchArg("TemplateLiteral[quasis.0.value.raw='']"), message },
    { selector: fetchArg("NewExpression"), message },
    {
      selector: fetchArg("Literal[value=/^[a-z][a-z0-9+.-]*:|^\\/\\//i]"),
      message,
    },
  ];
}

/**
 * Server-side API calls forward the browser request through
 * forwardedHeaders (apps/web/src/lib/api-fetch): the cookie and
 * Accept-Language together. A call that picks the cookie out itself answers
 * in the wrong language (#770), so no web file reads, sets or spells a
 * `cookie` header (#790). `set-cookie` on responses is not affected.
 */
function cookieHeaderRestrictions() {
  const message =
    "Forward the browser request with forwardedHeaders (apps/web/src/lib/api-fetch, #770), which carries the cookie and Accept-Language; do not build a cookie header.";
  const cookie = "/^cookie$/i";
  return [
    // headers.get("cookie"), (await headers()).get("cookie")
    {
      selector: `CallExpression[callee.property.name='get'] > Literal[value=${cookie}].arguments:first-child`,
      message,
    },
    // headers.set("cookie", …), headers.append("cookie", …)
    {
      selector: `CallExpression[callee.property.name=/^(set|append)$/] > Literal[value=${cookie}].arguments:first-child`,
      message,
    },
    // { cookie: … }, { Cookie: … }, { "cookie": … } and [["cookie", …]]
    { selector: `Property[key.name=${cookie}]`, message },
    { selector: `Property[key.value=${cookie}]`, message },
    {
      selector: `ArrayExpression > ArrayExpression > Literal[value=${cookie}]:first-child`,
      message,
    },
  ];
}

/**
 * Web files whose user-facing text comes from the message catalogs (ADR
 * 0016 section 9): every component in apps/web/src.
 */
export const I18N_FILES = ["apps/web/src/**/*.tsx"];

function i18nRestrictions() {
  const message =
    "User-facing text comes from the message catalog (apps/web/src/messages, ADR 0016): use getT/useT.";
  // Two or more letters; the brand name and punctuation are allowed.
  const words = String.raw`/\p{L}{2,}/u`;
  const attributes = "/^(aria-label|title|placeholder|alt|label)$/";
  return [
    {
      selector: String.raw`JSXText[value=${words}]:not([value=/^\s*netrics\s*$/])`,
      message,
    },
    {
      selector: `JSXAttribute[name.name=${attributes}] > Literal[value=${words}]`,
      message,
    },
    // {"Text"}, {cond ? "A" : "B"}, {cond && "A"} as children or as one of
    // the attributes above.
    ...[
      "JSXElement > JSXExpressionContainer",
      `JSXAttribute[name.name=${attributes}] > JSXExpressionContainer`,
    ].flatMap((container) => [
      { selector: `${container} > Literal[value=${words}]`, message },
      {
        selector: `${container} > TemplateLiteral > TemplateElement[value.raw=${words}]`,
        message,
      },
      {
        selector: `${container} > ConditionalExpression > Literal[value=${words}]`,
        message,
      },
      {
        selector: `${container} > LogicalExpression > Literal[value=${words}]`,
        message,
      },
    ]),
  ];
}

/**
 * Numbers and dates format in the viewer's language (ADR 0016 sections 8
 * and 9): no string-literal locale ("en-US", "en-GB", …) as the first
 * argument of an Intl constructor or toLocale*String.
 */
function intlLocaleRestrictions() {
  const message =
    "Format with the viewer's locale (useLocale/getLocale), not a fixed one (ADR 0016).";
  const formatters = String.raw`/^(NumberFormat|DateTimeFormat|RelativeTimeFormat|ListFormat|PluralRules|DisplayNames|Collator|Segmenter)$/`;
  return [
    ...["NewExpression", "CallExpression"].map((call) => ({
      selector: `${call}[callee.object.name='Intl'][callee.property.name=${formatters}] > Literal.arguments:first-child`,
      message,
    })),
    {
      selector: String.raw`CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/] > Literal.arguments:first-child`,
      message,
    },
  ];
}

/**
 * Every in-page URL change in apps/web goes through lib/leave-guard
 * (`useUrlState().shallow`, `ShallowLink`, `useFlyoutParam`,
 * `pushPageState` / `replacePageState`), which keep the Back guard's
 * marks (#1152, packages/ui README "Page patterns"): no raw
 * `history.pushState` / `replaceState`, on `history`, `window.history`
 * or `globalThis.history`, called, read, destructured
 * (`const { pushState } = history`) or through a variable that holds
 * the history (`const h = window.history; h.pushState(…)`, also when it
 * is set after its declaration) or a parameter named `history`. What
 * it cannot see: a method name in a variable (`history[name]`), a
 * parameter of another name and `History.prototype`.
 */
const noRawHistoryWrite = {
  meta: {
    type: "problem",
    messages: {
      write:
        "A raw history write drops the Back guard's marks (#1152). Change the URL through lib/leave-guard: useUrlState().shallow, ShallowLink, useFlyoutParam, pushPageState or replacePageState.",
    },
    schema: [],
  },
  create(context) {
    const unwrap = (node) =>
      node &&
      ["TSNonNullExpression", "TSAsExpression", "ChainExpression"].includes(
        node.type,
      )
        ? unwrap(node.expression)
        : node;
    const named = (node, computed, name) =>
      computed
        ? node.type === "Literal" && node.value === name
        : node.type === "Identifier" && node.name === name;
    const write = (node, computed) =>
      named(node, computed, "pushState") ||
      named(node, computed, "replaceState");
    /** The variable an identifier names, from its scope outwards. */
    const variableOf = (identifier) => {
      let scope = context.sourceCode.getScope(identifier);
      while (scope) {
        const variable = scope.set.get(identifier.name);
        if (variable) return variable;
        scope = scope.upper;
      }
      return null;
    };
    /**
     * The history itself: `history` (the global), `x.history`, or a
     * variable set to one of them (`const h = window.history`,
     * `const { history: h } = window`).
     */
    const isHistory = (raw, seen = new Set()) => {
      const node = unwrap(raw);
      if (!node) return false;
      if (node.type === "MemberExpression")
        return named(node.property, node.computed, "history");
      if (node.type !== "Identifier") return false;
      const variable = variableOf(node);
      const definition = variable?.defs[0];
      if (!definition) return node.name === "history";
      // A parameter says nothing of what it holds: by its name.
      if (definition.type === "Parameter") return node.name === "history";
      if (definition.type !== "Variable" || seen.has(definition.node))
        return false;
      seen.add(definition.node);
      const { id, init } = definition.node;
      // Declared, or set later (`let h; h = window.history`).
      if (id.type === "Identifier")
        return (
          isHistory(init, seen) ||
          variable.references.some(
            (reference) =>
              reference.isWrite() &&
              reference.writeExpr !== init &&
              isHistory(reference.writeExpr, seen),
          )
        );
      return (
        id.type === "ObjectPattern" &&
        id.properties.some(
          (property) =>
            property.type === "Property" &&
            named(property.key, property.computed, "history") &&
            (property.value === definition.name ||
              property.value.left === definition.name),
        )
      );
    };
    return {
      MemberExpression(node) {
        if (write(node.property, node.computed) && isHistory(node.object))
          context.report({ node, messageId: "write" });
      },
      VariableDeclarator(node) {
        if (node.id.type !== "ObjectPattern" || !isHistory(node.init)) return;
        for (const property of node.id.properties)
          if (
            property.type === "Property" &&
            write(property.key, property.computed)
          )
            context.report({ node: property, messageId: "write" });
      },
    };
  },
};

/**
 * navigator.clipboard needs a secure context, which a self-hosted instance
 * on plain HTTP is not (#993). Reached as navigator, window.navigator or
 * globalThis.navigator, read or destructured.
 */
const noNavigatorClipboard = {
  meta: {
    type: "problem",
    messages: {
      clipboard:
        "navigator.clipboard needs a secure context, which plain-HTTP self-hosting is not (#993). Copy with copyText() from apps/web/src/lib/clipboard.",
    },
    schema: [],
  },
  create(context) {
    const unwrap = (node) =>
      node &&
      ["TSNonNullExpression", "TSAsExpression", "ChainExpression"].includes(
        node.type,
      )
        ? unwrap(node.expression)
        : node;
    const named = (node, computed, name) =>
      computed
        ? node.type === "Literal" && node.value === name
        : node.type === "Identifier" && node.name === name;
    const isNavigator = (raw) => {
      const node = unwrap(raw);
      if (!node) return false;
      if (node.type === "Identifier") return node.name === "navigator";
      return (
        node.type === "MemberExpression" &&
        named(node.property, node.computed, "navigator")
      );
    };
    return {
      MemberExpression(node) {
        if (
          named(node.property, node.computed, "clipboard") &&
          isNavigator(node.object)
        )
          context.report({ node, messageId: "clipboard" });
      },
      VariableDeclarator(node) {
        if (node.id.type !== "ObjectPattern" || !isNavigator(node.init)) return;
        for (const property of node.id.properties)
          if (
            property.type === "Property" &&
            named(property.key, property.computed, "clipboard")
          )
            context.report({ node: property, messageId: "clipboard" });
      },
    };
  },
};

/**
 * What TV mode, kiosks and the Studio canvas draw (tv.css, ADR 0018): not
 * part of the admin redesign, so not under its token rules, for good.
 */
export const DASHBOARD_SURFACES_WEB = [
  "apps/web/src/components/studio/**",
  "apps/web/src/components/scroll/**",
  "apps/web/src/components/screen-rotation.tsx",
  "apps/web/src/components/sparkline.tsx",
  "apps/web/src/components/theme-preview.tsx",
  "apps/web/src/components/tile-view.tsx",
  "apps/web/src/components/tv-frame.tsx",
  "apps/web/src/components/qr-code.tsx",
  // The browser kiosk (moved out of the site layout in stage 4).
  "apps/web/src/app/(screen)/kiosk/kiosk-view.tsx",
  "apps/web/src/app/(screen)/kiosk/page.tsx",
  "apps/web/src/lib/studio-theme.ts",
  // A logo's colour for the dashboard's slides, computed from its pixels.
  "apps/web/src/lib/dominant-color.ts",
  // The canvas harness (stage 5): the grounds today's Studio draws.
  "apps/web/src/app/gallery/studio-canvas/boxes.ts",
  // TV mode's loading and error, moved unchanged from [dashboardId]/ to
  // tv/ (stage 5, Task 7): what a wall shows while loading or failing.
  "apps/web/src/app/workspaces/\\[workspaceId\\]/dashboards/\\[dashboardId\\]/tv/loading.tsx",
  "apps/web/src/app/workspaces/\\[workspaceId\\]/dashboards/\\[dashboardId\\]/tv/error.tsx",
];

/**
 * New admin code uses the semantic tokens of @netrics/ui (tokens.css, ADR
 * 0033): the package itself, and all of apps/web/src but the
 * dashboard-surface parts above.
 */
export const TOKEN_ONLY_FILES = [
  "packages/ui/src/components/**/*.{ts,tsx}",
  "packages/ui/src/lib/**/*.{ts,tsx}",
  "apps/web/src/**/*.{ts,tsx}",
];
const TOKEN_ONLY_IGNORES = [
  ...DASHBOARD_SURFACES_WEB,
  // Catalogs: text ("Enter a colour like #7aa2f7"), not styling.
  "apps/web/src/messages/**",
  "**/*.test.{ts,tsx}",
];

/** The shadows of the theme (`--shadow-*` in @netrics/ui styles.css). */
export const SHADOW_TOKENS = ["layer", "menu", "pill", "raised"];

/** A string or template part that matches `pattern`. */
const inStrings = (pattern, message) => [
  { selector: `Literal[value=${pattern}]`, message },
  { selector: `TemplateElement[value.raw=${pattern}]`, message },
];

/**
 * No raw colour value: no hex, rgb(), hsl() or other colour function in a
 * string, a template or a Tailwind arbitrary value; no arbitrary colour
 * class (`bg-[red]`, `text-[color:…]`); no colour in an inline style but a
 * token (`var(--…)`). No ad-hoc breakpoint (`min-[800px]:`): the
 * breakpoints are tokens (phone, compact, narrow, wide). No numeric
 * duration (`duration-150`): the motion tokens (duration-fast, -base,
 * -slow). No shadow but a shadow token, and no shadow colour:
 * Tailwind's scale is removed (styles.css), so `shadow` and `shadow-xs`
 * would draw nothing.
 */
function tokenRestrictions() {
  const colour =
    "Use a colour token (bg-surface, text-ink-muted, border-line, bg-ok-tint, … from @netrics/ui tokens.css), not a raw colour value (ADR 0033).";
  // A hex colour, not a link's fragment that spells one ("#add",
  // "/sources#fade"): never after a path, query or word (`\x2f` is "/",
  // which a selector's regex cannot hold), and never as a link's target
  // or a hash (`linkTarget`; an object's `to` may be a gradient's stop).
  const hex = String.raw`(?<![\w\x2f?=&.#%~-])#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![0-9a-z_-])`;
  const linkTarget = String.raw`:not(JSXAttribute[name.name=/^(href|to)$/] > Literal):not(Property[key.name=/^(href|hash)$/] > Literal)`;
  const fn = String.raw`\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(`;
  const utilities =
    "bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|fill|stroke|decoration|accent|caret|divide|from|via|to|placeholder";
  const keywords = "transparent|currentcolor|inherit|initial|none";
  const arbitraryColour = String.raw`(?:^|[\s:!])(?:${utilities})-\[(?:color:[^\]]*|(?!(?:${keywords})\])[a-z]+)\]`;
  const styleColour =
    "/^(color|background|backgroundColor|border(Top|Right|Bottom|Left)?Color|borderColor|outlineColor|caretColor|accentColor|textDecorationColor|fill|stroke|boxShadow)$/";
  return [
    ...inStrings(`/${fn}/i`, colour),
    { selector: `Literal[value=/${hex}/i]${linkTarget}`, message: colour },
    // A template part after an expression (`/sources/${id}#add`) holds
    // a fragment when it starts with "#".
    {
      selector: `TemplateElement:first-child[value.raw=/${hex}/i]`,
      message: colour,
    },
    {
      selector: `TemplateElement:not(:first-child)[value.raw=/(?<!^)${hex}/i]`,
      message: colour,
    },
    ...inStrings(`/${arbitraryColour}/i`, colour),
    {
      selector: `JSXAttribute[name.name='style'] Property[key.name=${styleColour}] > Literal:not([value=/^(var\\(|(${keywords})$)/i])`,
      message: colour,
    },
    ...inStrings(
      String.raw`/(?:^|[\s:!])(?:min|max)-\[[^\]]*\]:/`,
      "Use a breakpoint token (phone:, compact:, narrow:, wide:, max-phone:, … from @netrics/ui, lib/breakpoints.ts), not an ad-hoc one (ADR 0033).",
    ),
    ...inStrings(
      String.raw`/(?:^|[\s:!])shadow(?:!?(?:$|\s)|-(?!(?:${[...SHADOW_TOKENS, "none"].join("|")})(?![\w-])|\[|\())/`,
      `Use a shadow token (${SHADOW_TOKENS.map((name) => `shadow-${name}`).join(", ")} from @netrics/ui), an arbitrary shadow or shadow-none, and no shadow colour (shadow-ink/20): Tailwind's shadow scale is removed, so a bare shadow draws nothing (ADR 0033).`,
    ),
    ...inStrings(
      String.raw`/(?:^|[\s:!])duration-(?:\d|\[)/`,
      "Use a motion token (duration-fast, duration-base, duration-slow), not a number (ADR 0033).",
    ),
  ];
}

/** shadcn components import cn from the package; ours knows our theme. */
const cnPackageImport = {
  name: "cn",
  message:
    "Import cn from @netrics/ui/lib/cn (#lib/cn inside @netrics/ui), which knows the theme's names.",
};

/**
 * The `paths` of `no-restricted-imports` that hold in all of apps/web
 * outside its exceptions. Flat config replaces a rule's options rather
 * than merging them, so every block that sets the rule for files under
 * apps/web spreads this one list (eslint.layering.test.ts has a case per
 * entry).
 */
export const WEB_RESTRICTED_IMPORT_PATHS = [
  cnPackageImport,
  {
    name: "@netrics/ui/components/flyout",
    importNames: ["Flyout"],
    message:
      "Use GuardedFlyout from @/components/guarded-flyout: it registers the leave guard of a dirty flyout.",
  },
  {
    name: "@netrics/ui/components/field",
    importNames: ["FieldLabel"],
    message:
      "Label a control with Field (or FieldGroup, MediaField): FieldLabel is the package's own part, so a page cannot draw a field's label without its wiring.",
  },
];

/** The Studio: apps/web/src/components/studio-editor. */
const STUDIO_EDITOR = "apps/web/src/components/studio-editor";
const STUDIO_REGIONS = ["bar", "rail", "stage", "inspector", "play", "phone"];

/**
 * Every folder of the Studio, each with a block below
 * (eslint.layering.test.ts fails for a folder that is not listed).
 */
export const STUDIO_FOLDERS = [
  "shared",
  "context",
  "session",
  ...STUDIO_REGIONS,
];

/** The deepest a file sits below a folder of the Studio (tested). */
export const STUDIO_DEPTH = 5;

/** The test helpers: only tests import them. */
const STUDIO_TEST_HELPERS = [
  "test-hook.tsx",
  "inspector/test-studio.tsx",
  "inspector/fields/family-test-harness.tsx",
];

/** Escapes a string for a regular expression. */
const literal = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * The `no-restricted-imports` blocks of the Studio's boundary (see the
 * comment where they are spread). Each folder's block is an allowlist
 * inside studio-editor/: an import that reaches any other folder (or a
 * file at the root) is refused, relative at its file's depth or by the
 * alias. A path spelt with redundant segments (`./..`, `name/..`, `/./`)
 * or that leaves studio-editor/ and comes back is refused in every block,
 * so the plain spelling is the only one. Files in a folder no block
 * places are held by a catch-all block. Test files and the test helpers
 * are left out; nothing else may import the helpers.
 */
function studioBoundaryBlocks() {
  const ignores = [
    "**/*.test.{ts,tsx}",
    ...STUDIO_TEST_HELPERS.map((helper) => `${STUDIO_EDITOR}/${helper}`),
  ];
  const common = [
    {
      regex:
        "^\\./\\.|/\\.(?:/|$)|(?:^|/)(?!\\.\\.?(?:/|$))[^/]+/\\.\\.(?:/|$)|//",
      message:
        "Studio boundary: spell an import's path plainly (no ./.., name/.. or /./), so the boundary can read it.",
    },
    {
      regex:
        "^\\.\\.?/(?:.*/)?studio-editor(?:\\.tsx?)?(?:/|$)|^@/components/studio-editor(?:/studio-editor(?:\\.tsx?)?)?$",
      message:
        "Studio boundary: no path leaves studio-editor/ and comes back, and nothing imports studio-editor.tsx, which composes the Studio.",
    },
    {
      regex: `(?:^|/)(?:${STUDIO_TEST_HELPERS.map((helper) =>
        literal(helper.replace(/^.*\//, "").replace(/\.tsx$/, "")),
      ).join("|")})(?:\\.tsx?)?$`,
      message: "Studio boundary: only tests import the Studio's test helpers.",
    },
    {
      // "..", "../" or "../..": an index at a folder of the Studio or at
      // its root, which no allowlist reads.
      regex: "^\\.\\.(?:/\\.\\.)*/?$",
      message:
        "Studio boundary: name the module, not a folder (no bare .. or ../..).",
    },
  ];
  const block = (files, patterns) => ({
    files,
    ignores,
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [...WEB_RESTRICTED_IMPORT_PATHS],
          patterns: [...common, ...patterns],
        },
      ],
    },
  });
  /** The files `depth` folders below the Studio's `folder`. */
  const filesAt = (folder, depth) =>
    `${STUDIO_EDITOR}/${folder}/${"*/".repeat(depth - 1)}*.{ts,tsx}`;
  /** An import into studio-editor/ but not into `allowed`, from `depth`. */
  const outside = (allowed, depth) => {
    const names = allowed.join("|");
    return `^(?:\\.\\./){${depth}}(?!\\.\\./)(?!(?:${names})/)|^@/components/studio-editor/(?!(?:${names})/)`;
  };
  /** An import of `folder` (by its plain spelling) from `depth`. */
  const into = (folder, depth) =>
    `^(?:\\.\\./){${depth}}${folder}/|^@/components/studio-editor/${folder}/`;
  const placed = (folder, allowed, message, extra = () => []) =>
    Array.from({ length: STUDIO_DEPTH }, (_, index) =>
      block(
        [filesAt(folder, index + 1)],
        [{ regex: outside(allowed, index + 1), message }, ...extra(index + 1)],
      ),
    );
  const regionMessage = (region) =>
    `Studio boundary: ${region}/ imports shared/, context/, session/ and its own files, never another region or another folder of studio-editor/; studio-editor.tsx hands another region's part down as a slot.`;
  return [
    // A folder no block below places: nothing of the Studio outside it.
    block(
      [`${STUDIO_EDITOR}/*/**/*.{ts,tsx}`],
      [
        {
          regex: "^\\.\\./|^@/components/studio-editor/",
          message:
            "Studio boundary: this folder has no place in the boundary; add it to STUDIO_FOLDERS in eslint.config.mjs with its own rule.",
        },
      ],
    ),
    // The root composes every folder; it imports no test helper.
    block([`${STUDIO_EDITOR}/*.{ts,tsx}`], []),
    ...placed(
      "shared",
      ["shared"],
      "Studio boundary: shared/ imports nothing else of the Studio (only @/lib, @netrics/ui and other components).",
    ),
    ...placed(
      "context",
      ["shared", "context", "session"],
      "Studio boundary: context/ imports shared/ (and session/'s types), never a region or another folder of studio-editor/; a region reads the context.",
      (depth) => [
        {
          regex: into("session", depth),
          allowTypeImports: true,
          message:
            "Studio boundary: context/ imports shared/ and only the types of session/ (the session's hooks read the context).",
        },
      ],
    ),
    ...placed(
      "session",
      ["shared", "context", "session"],
      "Studio boundary: session/ imports context/ and shared/, never a region or another folder of studio-editor/; studio-editor.tsx hands a region's part down as a slot.",
    ),
    ...STUDIO_REGIONS.flatMap((region) =>
      placed(
        region,
        ["shared", "context", "session", region],
        regionMessage(region),
      ),
    ),
  ];
}

/**
 * @netrics/ui holds no app: no Next.js (it works in any React app) and no
 * message catalogs (components take their text as props).
 */
const UI_IMPORT_PATTERNS = [
  {
    group: ["next", "next/*"],
    message:
      "@netrics/ui does not depend on Next.js; the app passes links and routing in (ADR 0033).",
  },
  {
    group: ["**/messages/*", "**/messages", "@/*"],
    message:
      "@netrics/ui has no message catalogs or app imports: take text as props (README).",
  },
];

/**
 * The no-restricted-syntax blocks of apps/web (see the comment where they
 * are used): one per combination of file kind and token rule.
 */
function webSyntaxBlocks() {
  const base = [...webApiFetchRestrictions(), ...cookieHeaderRestrictions()];
  const tsx = [...base, ...i18nRestrictions(), ...intlLocaleRestrictions()];
  const ts = [...base, ...intlLocaleRestrictions()];
  const tokens = tokenRestrictions();
  const web = (files, ignores, rules) => ({
    files,
    ignores,
    rules: { "no-restricted-syntax": ["error", ...rules] },
  });
  return [
    web(["apps/web/src/**/*.tsx"], ["apps/web/src/**/*.test.tsx"], tsx),
    web(
      ["apps/web/src/**/*.ts"],
      ["apps/web/src/lib/api-fetch.ts", "apps/web/src/**/*.test.ts"],
      ts,
    ),
    // The token rules on top, outside the dashboard parts.
    web(
      ["apps/web/src/**/*.tsx"],
      ["apps/web/src/**/*.test.tsx", ...TOKEN_ONLY_IGNORES],
      [...tsx, ...tokens],
    ),
    web(
      ["apps/web/src/**/*.ts"],
      [
        "apps/web/src/lib/api-fetch.ts",
        "apps/web/src/**/*.test.ts",
        ...TOKEN_ONLY_IGNORES,
      ],
      [...ts, ...tokens],
    ),
    // Tests: no direct API calls (component tests may spell a cookie).
    web(["apps/web/src/**/*.test.tsx"], [], webApiFetchRestrictions()),
  ];
}

const netricsPlugin = {
  meta: { name: "netrics" },
  rules: {
    "no-navigator-clipboard": noNavigatorClipboard,
    "no-raw-history-write": noRawHistoryWrite,
  },
};

const layering = [
  ...Object.entries(PACKAGE_LAYERS).map(([name, allowed]) => ({
    files: [`packages/${name}/**/*.{ts,tsx}`],
    rules:
      name === "ui"
        ? layerRule(name, allowed, [cnPackageImport], UI_IMPORT_PATTERNS)
        : layerRule(name, allowed),
  })),
  {
    files: ["packages/ui/src/lib/cn.ts"],
    rules: layerRule("ui", PACKAGE_LAYERS.ui, [], UI_IMPORT_PATTERNS),
  },
  // @netrics/ui: tokens only, as in apps/web.
  {
    files: ["packages/ui/src/{components,lib}/**/*.{ts,tsx}"],
    ignores: ["**/*.test.{ts,tsx}"],
    rules: { "no-restricted-syntax": ["error", ...tokenRestrictions()] },
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { paths: [cnPackageImport] }],
    },
  },
  // Pages use the app's GuardedFlyout, which registers a leave guard for
  // a dirty flyout (lib/leave-guard); only it wraps the bare one.
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: ["apps/web/src/components/guarded-flyout.tsx", "**/*.test.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [...WEB_RESTRICTED_IMPORT_PATHS] },
      ],
    },
  },
  // The Studio's boundary (studio-editor/): shared/ imports nothing else
  // of the Studio; context/ imports shared/ (and session/'s types: the
  // context's value holds the session); session/ imports context/ and
  // shared/; a region (bar/, rail/, stage/, inspector/, play/, phone/)
  // imports shared/, context/, session/ and its own files, never another
  // region; only studio-editor.tsx, which composes them, imports the
  // regions, and nothing imports it. Each block is an allowlist and
  // spreads the web app's own paths.
  ...studioBoundaryBlocks(),

  // Route files stay thin: queries live in @netrics/database, use cases in
  // apps/server/src/connections etc. (#38).
  {
    files: ["apps/server/src/routes/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "drizzle-orm",
              message:
                "Route files contain no queries; add a function to @netrics/database.",
            },
            {
              name: "@netrics/database",
              importNames: ["schema"],
              message:
                "Route files contain no queries; add a function to @netrics/database.",
            },
          ],
          patterns: [
            {
              group: ["drizzle-orm/*"],
              message:
                "Route files contain no queries; add a function to @netrics/database.",
            },
          ],
        },
      ],
    },
  },
  // no-restricted-syntax in apps/web: flat config replaces a rule's
  // options rather than merging them, so every block below holds the full
  // list for its files, built by webSyntax from the groups that apply.
  //
  // - every web→API request goes through apiFetch (apps/web/src/lib/
  //   api-fetch, #155), the one place that resolves NETRICS_API_URL and
  //   sets the headers each call must carry; browser code fetches
  //   same-origin relative paths; no cookie header is built (#770);
  // - components (.tsx) have no hard-coded UI text (ADR 0016) and format
  //   with the viewer's locale; helpers (.ts) format with the caller's;
  // - outside the dashboard-surface parts: tokens only.
  // Component tests stand in for the browser and may spell a cookie
  // header; the API helper may read NETRICS_API_URL and the cookie.
  ...webSyntaxBlocks(),
  // Questions are asked in the app's own dialog (useConfirmation in
  // apps/web/src/components/confirm-dialog, #798), never with the browser's
  // alert, confirm or prompt.
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: { "no-alert": "error" },
  },
  // A self-hosted instance served over plain HTTP is not a secure context
  // (#993): the browser has no crypto.randomUUID, crypto.subtle or
  // navigator.clipboard there. Browser code makes ids with randomUuid and
  // copies with copyText, which fall back. Server-only files (route
  // handlers, the proxy) and tests run in Node and may use them.
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/web/src/lib/uuid.ts",
      "apps/web/src/lib/clipboard.ts",
      "apps/web/src/**/route.ts",
      "apps/web/src/proxy.ts",
      "apps/web/src/**/*.test.{ts,tsx}",
    ],
    plugins: { netrics: netricsPlugin },
    rules: {
      "no-restricted-properties": [
        "error",
        {
          property: "randomUUID",
          message:
            "Needs a secure context, which plain-HTTP self-hosting is not (#993). Make ids with randomUuid() from apps/web/src/lib/uuid.",
        },
        {
          property: "subtle",
          message:
            "crypto.subtle needs a secure context, which plain-HTTP self-hosting is not (#993). Make ids with randomUuid() from apps/web/src/lib/uuid; hash and sign on the server.",
        },
      ],
      // no-restricted-properties matches only a plain `navigator` object,
      // not window.navigator or globalThis.navigator.
      "netrics/no-navigator-clipboard": "error",
    },
  },
  // Raw history writes only in the guard module itself. Legacy files
  // that still write the history directly, each disabled on its own
  // line with the reason. Tests set up histories of their own
  // (leave-guard-test-history.ts is their shared one).
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: [
      "apps/web/src/lib/leave-guard/**",
      "apps/web/src/**/*.test.{ts,tsx}",
      "apps/web/src/lib/leave-guard-test-history.ts",
    ],
    plugins: { netrics: netricsPlugin },
    rules: { "netrics/no-raw-history-write": "error" },
  },
  // Runtime tests exercise the real demo connector as a fixture.
  {
    files: ["packages/connector-runtime/**/*.test.ts"],
    rules: layerRule("connector-runtime", ["connector-sdk", "connectors"]),
  },
];

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/out/**",
      "**/coverage/**",
      "**/drizzle/**",
      // Playwright output (pnpm e2e, pnpm visual).
      "test-results/**",
      "playwright-report/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // CommonJS config files (.pnpmfile.cjs).
    files: ["**/*.cjs"],
    languageOptions: {
      sourceType: "commonjs",
      globals: { module: "writable", require: "readonly" },
    },
  },
  ...layering,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
);
