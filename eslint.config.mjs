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
 * The parts of apps/web not rebuilt on @netrics/ui yet (milestone 18):
 * their pages keep the old CSS and may still use raw values. Everything
 * else in apps/web/src gets the token-only rules below. Each stage of the
 * redesign removes the folders it rebuilds from this list; stage 5 ends
 * with it empty. Never add a folder to it for new code.
 */
export const LEGACY_WEB = [
  "apps/web/src/app/(auth)/**",
  "apps/web/src/app/(onboarding)/**",
  "apps/web/src/app/(site)/**",
  "apps/web/src/app/oauth/**",
  // The legacy parts of a workspace, so that its layout, its Overview and
  // every new folder under it are covered. A glob reads `[workspaceId]` as
  // a character class unless the brackets are escaped.
  ...[
    // Connections: the shared form parts are rebuilt (stage 2, Task 15),
    // and the connection page's frame, Overview (Task 13), Datasets and
    // Sync tabs (Task 14) and Settings (Task 16); its provider panels
    // are still legacy, file by file.
    ...[
      "add-ad-account-panel.tsx",
      "app-store-analytics-panel.tsx",
      "app-store-reviews-panel.tsx",
      "custom-api-update/**",
      "signed-key-panel.tsx",
    ].map((file) => `connections/\\[connectionId\\]/${file}`),
    "connections/new/**",
    "connections/oauth-outcome.tsx",
    "connections/search-console-settings.tsx",
    "connections/store-connection-settings.tsx",
    "custom-apis/**",
    "dashboards/**",
    "goals/**",
    "screens/**",
    "settings/**",
    "team/**",
    "create-dashboard-form.tsx",
    "create-project-form.tsx",
    "device-controls.tsx",
    "device-scope.tsx",
    "health-badge.tsx",
  ].map((path) => `apps/web/src/app/workspaces/\\[workspaceId\\]/${path}`),
  // Custom APIs: a connection's requests and a test's request log are
  // rebuilt (stage 2, Task 14); the builder and the rest, file by file.
  ...[
    "builder-actions.ts",
    "builder.tsx",
    "connect-definition.tsx",
    "connection-update-review.tsx",
    "definition-connections.tsx",
    "definition-list.tsx",
    "export-definition.tsx",
    "field-mapping.tsx",
    "import-definition.tsx",
    "json-tree.tsx",
    "oauth-outcome.tsx",
    "read-only-confirm.tsx",
    "request-body.tsx",
    "step-basics.tsx",
    "step-login.tsx",
    "step-paging.tsx",
    "step-props.ts",
    "step-request.tsx",
    "step-response.tsx",
    "step-schedule.tsx",
    "summary.tsx",
    "test-fixtures.ts",
    "test-panel.tsx",
    "version-history.tsx",
  ].map((file) => `apps/web/src/components/custom-api/${file}`),
  // Data editors: the building blocks are rebuilt (stage 2, Task 25),
  // and the preparation editor's frame, steps, preview and step list
  // (components/data/preparation/, Task 27), which this list does not
  // exempt. Still legacy: the other editors, the files shared with the
  // Studio and the Build pages (Finding 8), and the preparation step
  // forms' bodies until Task 28. Those are preparation/step-form.tsx
  // and preparation/steps/*.tsx: they pass the token rules (their class
  // names are data.css's, which lint does not read), so they need no
  // entry here, and the old path step-form.tsx is their re-export.
  ...[
    "calculation-builder.tsx",
    "condition-builder.tsx",
    "expression-editor.tsx",
    "format-editor.tsx",
    "formula-input.tsx",
    "literal-field.tsx",
    "model-editor.tsx",
    "publish-impact-dialog.tsx",
    "reference-editor.tsx",
    "step-form.tsx",
  ].map((file) => `apps/web/src/components/data/${file}`),
  "apps/web/src/components/goals/**",
  "apps/web/src/components/onboarding/**",
  "apps/web/src/components/sources/**",
  "apps/web/src/components/confirm-dialog.tsx",
  "apps/web/src/components/deploy-watcher.tsx",
  "apps/web/src/components/nav.tsx",
  "apps/web/src/components/project-select.tsx",
  "apps/web/src/components/store-update-summary.tsx",
  "apps/web/src/components/sync-interval-select.tsx",
  // The connector catalogue's provider badges (old --chip/--text-2 tokens).
  "apps/web/src/lib/sources.ts",
];

/**
 * What TV mode, kiosks and the Studio canvas draw (tv.css, ADR 0018): not
 * part of the admin redesign, so not under its token rules, for good.
 */
export const DASHBOARD_SURFACES_WEB = [
  "apps/web/src/components/studio/**",
  "apps/web/src/components/studio-editor/**",
  "apps/web/src/components/scroll/**",
  "apps/web/src/components/screen-rotation.tsx",
  "apps/web/src/components/sparkline.tsx",
  "apps/web/src/components/theme-preview.tsx",
  "apps/web/src/components/tile-view.tsx",
  "apps/web/src/components/tv-frame.tsx",
  "apps/web/src/components/qr-code.tsx",
  "apps/web/src/lib/studio-theme.ts",
  // A logo's colour for the dashboard's slides, computed from its pixels.
  "apps/web/src/lib/dominant-color.ts",
];

/**
 * New admin code uses the semantic tokens of @netrics/ui (tokens.css, ADR
 * 0033): the package itself, and all of apps/web/src but the legacy and
 * dashboard-surface parts above.
 */
export const TOKEN_ONLY_FILES = [
  "packages/ui/src/components/**/*.{ts,tsx}",
  "packages/ui/src/lib/**/*.{ts,tsx}",
  "apps/web/src/**/*.{ts,tsx}",
];
const TOKEN_ONLY_IGNORES = [
  ...LEGACY_WEB,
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
  const hex = String.raw`#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![0-9a-z_-])`;
  const fn = String.raw`\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(`;
  const utilities =
    "bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|outline|fill|stroke|decoration|accent|caret|divide|from|via|to|placeholder";
  const keywords = "transparent|currentcolor|inherit|initial|none";
  const arbitraryColour = String.raw`(?:^|[\s:!])(?:${utilities})-\[(?:color:[^\]]*|(?!(?:${keywords})\])[a-z]+)\]`;
  const styleColour =
    "/^(color|background|backgroundColor|border(Top|Right|Bottom|Left)?Color|borderColor|outlineColor|caretColor|accentColor|textDecorationColor|fill|stroke|boxShadow)$/";
  return [
    ...inStrings(`/${hex}|${fn}/i`, colour),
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
    // The token rules on top, outside the legacy and dashboard parts.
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
  rules: { "no-navigator-clipboard": noNavigatorClipboard },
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
  // a dirty flyout (lib/leave-guard.ts); only it wraps the bare one.
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: ["apps/web/src/components/guarded-flyout.tsx", "**/*.test.tsx"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            cnPackageImport,
            {
              name: "@netrics/ui/components/flyout",
              importNames: ["Flyout"],
              message:
                "Use GuardedFlyout from @/components/guarded-flyout: it registers the leave guard of a dirty flyout.",
            },
          ],
        },
      ],
    },
  },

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
  // - outside the legacy and dashboard-surface parts: tokens only.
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
