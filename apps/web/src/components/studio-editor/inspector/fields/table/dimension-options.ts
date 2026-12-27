import type { SelectOption } from "@netrics/ui/components/select";

/**
 * A dimension's Select options (the latest items' and the state widget's
 * roles): the model's dimensions in its order, and a saved one the model
 * lost first, under its id, so it stays visible until it is replaced.
 */
export function dimensionOptions(
  value: string | undefined,
  choices: ReadonlyArray<{ id: string; name: string }>,
): SelectOption[] {
  return [
    ...(value !== undefined && !choices.some((choice) => choice.id === value)
      ? [{ value, label: value }]
      : []),
    ...choices.map((choice) => ({ value: choice.id, label: choice.name })),
  ];
}
