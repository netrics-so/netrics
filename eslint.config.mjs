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
  ui: ["domain", "contracts"],
};

function layerRule(name, allowed, paths = []) {
  return {
    "no-restricted-imports": [
      "error",
      {
        paths,
        patterns: [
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
 * The redesigned admin's own folders in apps/web (ADR 0033): the shell and
 * the component gallery. They get the web rules and the token-only rule.
 */
const REDESIGNED_WEB_DIRS = [
  "apps/web/src/components/shell",
  "apps/web/src/app/gallery",
];

/**
 * New admin components use the semantic tokens of @netrics/ui (tokens.css,
 * ADR 0033), never raw colour values: no hex, rgb(), hsl() or other colour
 * function in a string, a template or a Tailwind arbitrary value.
 */
export const TOKEN_ONLY_FILES = [
  "packages/ui/src/components/**/*.{ts,tsx}",
  ...REDESIGNED_WEB_DIRS.map((dir) => `${dir}/**/*.{ts,tsx}`),
];

function rawColorRestrictions() {
  const message =
    "Use a colour token (bg-surface, text-ink-muted, border-line, bg-ok-tint, … from @netrics/ui tokens.css), not a raw colour value (ADR 0033).";
  const hex = String.raw`#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})(?![0-9a-z_-])`;
  const fn = String.raw`\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(`;
  const pattern = `/${hex}|${fn}/i`;
  return [
    { selector: `Literal[value=${pattern}]`, message },
    { selector: `TemplateElement[value.raw=${pattern}]`, message },
  ];
}

/** shadcn components import cn from the package; ours knows our theme. */
const cnPackageImport = {
  name: "cn",
  message:
    "Import cn from @netrics/ui/lib/cn (#lib/cn inside @netrics/ui), which knows the theme's names.",
};

const netricsPlugin = {
  meta: { name: "netrics" },
  rules: { "no-navigator-clipboard": noNavigatorClipboard },
};

const layering = [
  ...Object.entries(PACKAGE_LAYERS).map(([name, allowed]) => ({
    files: [`packages/${name}/**/*.{ts,tsx}`],
    rules: layerRule(name, allowed, name === "ui" ? [cnPackageImport] : []),
  })),
  {
    files: ["packages/ui/src/lib/cn.ts"],
    rules: layerRule("ui", PACKAGE_LAYERS.ui),
  },
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": ["error", { paths: [cnPackageImport] }],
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
  // Every web→API request goes through apiFetch (apps/web/src/lib/api-fetch,
  // #155), the one place that resolves NETRICS_API_URL and sets the headers
  // each call must carry. Browser code fetches same-origin relative paths.
  {
    files: ["apps/web/src/**/*.{ts,tsx}"],
    ignores: ["apps/web/src/lib/api-fetch.ts", "apps/web/src/**/*.test.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webApiFetchRestrictions(),
        ...cookieHeaderRestrictions(),
      ],
    },
  },
  // Component tests (the block above reaches *.test.tsx) may spell a cookie
  // header: they stand in for the browser request.
  {
    files: ["apps/web/src/**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": ["error", ...webApiFetchRestrictions()],
    },
  },
  // No hard-coded UI text in translated web files (ADR 0016). The rule
  // repeats the apiFetch restrictions: flat config replaces, not merges.
  {
    files: I18N_FILES,
    ignores: ["apps/web/src/**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webApiFetchRestrictions(),
        ...cookieHeaderRestrictions(),
        ...i18nRestrictions(),
        ...intlLocaleRestrictions(),
      ],
    },
  },
  // The web helpers and hooks format with the caller's locale too (ADR 0016
  // section 8).
  {
    files: ["apps/web/src/**/*.ts"],
    ignores: ["apps/web/src/lib/api-fetch.ts", "apps/web/src/**/*.test.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webApiFetchRestrictions(),
        ...cookieHeaderRestrictions(),
        ...intlLocaleRestrictions(),
      ],
    },
  },
  // Raw colours: flat config replaces no-restricted-syntax, so the blocks
  // repeat the rules that already apply to these files.
  {
    files: TOKEN_ONLY_FILES,
    ignores: ["**/*.test.{ts,tsx}"],
    rules: {
      "no-restricted-syntax": ["error", ...rawColorRestrictions()],
    },
  },
  {
    files: REDESIGNED_WEB_DIRS.map((dir) => `${dir}/**/*.tsx`),
    ignores: ["**/*.test.tsx"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webApiFetchRestrictions(),
        ...cookieHeaderRestrictions(),
        ...i18nRestrictions(),
        ...intlLocaleRestrictions(),
        ...rawColorRestrictions(),
      ],
    },
  },
  {
    files: REDESIGNED_WEB_DIRS.map((dir) => `${dir}/**/*.ts`),
    ignores: ["**/*.test.ts"],
    rules: {
      "no-restricted-syntax": [
        "error",
        ...webApiFetchRestrictions(),
        ...cookieHeaderRestrictions(),
        ...intlLocaleRestrictions(),
        ...rawColorRestrictions(),
      ],
    },
  },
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
