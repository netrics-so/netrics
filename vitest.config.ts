import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const r = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  // Web components are rendered in tests (react-dom/server); apps/web's
  // tsconfig keeps JSX for Next.js ("preserve"), so transform it here.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: {
    alias: {
      // apps/web's own path alias (tsconfig "@/*").
      "@": r("./apps/web/src"),
      "@netrics/contracts": r("./packages/contracts/src/index.ts"),
      "@netrics/connector-sdk/custom-api": r(
        "./packages/connector-sdk/src/custom-api/index.ts",
      ),
      "@netrics/connector-sdk/testing": r(
        "./packages/connector-sdk/src/testing/index.ts",
      ),
      "@netrics/connector-sdk": r("./packages/connector-sdk/src/index.ts"),
      "@netrics/connector-runtime": r(
        "./packages/connector-runtime/src/index.ts",
      ),
      "@netrics/connectors/custom-api/testing": r(
        "./packages/connectors/src/custom-api/testing/index.ts",
      ),
      "@netrics/connectors/custom-api": r(
        "./packages/connectors/src/custom-api/index.ts",
      ),
      "@netrics/connectors": r("./packages/connectors/src/index.ts"),
      "@netrics/database/testing": r("./packages/database/src/test-db.ts"),
      "@netrics/database": r("./packages/database/src/index.ts"),
      "@netrics/domain": r("./packages/domain/src/index.ts"),
    },
  },
  test: {
    environment: "node",
    include: [
      "apps/*/src/**/*.test.ts",
      "apps/web/src/**/*.test.tsx",
      // netrics TV's release script (#434).
      "apps/netrics-tv/scripts/*.test.ts",
      // The version a main build reports (#646).
      "scripts/release/*.test.ts",
      // The self-host walk's parts (#1373).
      "scripts/selfhost/*.test.ts",
      "packages/*/src/**/*.test.ts",
      // @netrics/ui components (ADR 0033).
      "packages/*/src/**/*.test.tsx",
      "*.test.ts",
      // The visual checks' suites (e2e/visual/suite.ts).
      "e2e/visual/*.test.ts",
      // The e2e database guard (#1094, #1241).
      "e2e/support/*.test.ts",
      // The development-mode checks' process groups (#1241).
      "apps/web/scripts/*.test.ts",
    ],
  },
});
