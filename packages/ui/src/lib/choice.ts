/*
 * The value of a single choice (README "Prop contracts"): Select,
 * Combobox, RadioGroup, SegmentedControl and CardOptionGroup take it the
 * same way. Controlled (`value` with `onValueChange`) or uncontrolled
 * (`defaultValue`, e.g. in a server form with `name`), never both; null
 * is "nothing chosen" (a placeholder, no card ticked).
 */
export type ChoiceValueProps =
  | {
      /** The chosen value (controlled); null while nothing is chosen. */
      value: string | null;
      onValueChange: (value: string) => void;
      defaultValue?: never;
    }
  | {
      /** The initially chosen value (uncontrolled, e.g. in a server form). */
      defaultValue?: string | null;
      value?: never;
      onValueChange?: (value: string) => void;
    };
