/** The words of a reference table cell's problem. */
import type { Locale } from "@netrics/domain";
import type { WebTranslator } from "@/lib/i18n/catalogs";
import type { CellProblem } from "./reference-logic";

/** A cell's problem in words. */
export function problemText(
  t: WebTranslator<"data">,
  problem: CellProblem,
  locale: Locale,
): string {
  switch (problem.kind) {
    case "keyMissing":
      return t("referenceEditor.problems.keyMissing");
    case "keyTaken":
      return t("referenceEditor.problems.keyTaken", {
        value: problem.value,
        row: problem.row,
      });
    case "missing":
      return t("referenceEditor.problems.missing");
    case "unread": {
      const example = locale === "de" ? "1234,5" : "1234.5";
      // The thousands separators only where the text has them.
      if (problem.type === "integer")
        return problem.separated
          ? t("referenceEditor.problems.integerNotation")
          : t("referenceEditor.problems.integer");
      return problem.type === "number" || problem.type === "decimal"
        ? problem.separated
          ? t("referenceEditor.problems.numberNotation", { example })
          : t("referenceEditor.problems.numberExample", { example })
        : typeText(t, problem.type);
    }
    case "inexact":
      return t("referenceEditor.problems.inexact", {
        type: t("types.number"),
        exact: t("types.decimal"),
      });
    case "tooLarge":
      return t("referenceEditor.problems.tooLarge", {
        exact: t("types.decimal"),
      });
    case "twoReadings":
      return t("referenceEditor.problems.twoReadings");
    case "scale":
      return t("referenceEditor.problems.scale", { scale: problem.scale });
    case "precision":
      return t("referenceEditor.problems.precision");
    case "currency":
      return t("referenceEditor.problems.currency");
    case "keyLong":
      return t("referenceEditor.problems.keyLong");
    case "rowLong":
      return t("referenceEditor.problems.rowLong");
    case "type":
      return typeText(t, problem.type);
  }
}

function typeText(t: WebTranslator<"data">, type: string): string {
  switch (type) {
    case "integer":
      return t("referenceEditor.problems.integer");
    case "date":
      return t("referenceEditor.problems.date");
    case "timestamp":
      return t("referenceEditor.problems.timestamp");
    case "boolean":
      return t("referenceEditor.problems.boolean");
    case "json":
      return t("referenceEditor.problems.json");
    default:
      return t("referenceEditor.problems.number");
  }
}
