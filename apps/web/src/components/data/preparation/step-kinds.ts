/** The kinds of step "Add a step" offers, in its order. */
export const operations = [
  "select",
  "rename",
  "cast",
  "detect",
  "replace",
  "filter",
  "calculate",
  "deduplicate",
  "append",
  "join",
  "group",
  "format",
] as const;

/** A kind of step "Add a step" offers. */
export type StepKind = (typeof operations)[number];
