/*
 * The Selects of @netrics/ui (Base UI) are a button with role combobox
 * and a listbox in a portal while open, not a native <select>: choose and
 * read their options as a user does. Options are looked up inside the
 * open popup (`[data-slot="select-content"]`, or a Combobox's
 * `[data-slot="combobox-content"]`, packages/ui README), so a native
 * <select> on the same page with an option of the same name does not
 * match. A Combobox's option shows a label and may show a second line
 * (where it comes from); both name it, and choose() matches both.
 */
import { expect, type Locator } from "@playwright/test";

const popup = (combobox: Locator) =>
  // Visible only: a closed popup may stay in the DOM, hidden.
  combobox
    .page()
    .locator(
      '[data-slot="select-content"]:visible, [data-slot="combobox-content"]:visible',
    );

/**
 * Opens the Select and chooses the option named `name`. A Combobox
 * option with a second line is chosen by both lines, `name` and
 * `description` ("Visitors by country", "Website analytics"): its full
 * accessible name. Exactly one option must match: two options that read
 * the same fail the journey instead of choosing either.
 */
export async function choose(
  combobox: Locator,
  name: string,
  description?: string,
): Promise<void> {
  await expect(popup(combobox)).toHaveCount(0);
  await combobox.click();
  await popup(combobox)
    .getByRole("option", {
      name: description ? `${name} ${description}` : name,
      exact: true,
    })
    .click();
  await expect(combobox).toHaveAttribute("aria-expanded", "false");
  // Gone, not only closing: the next Select's popup is then the only one.
  await expect(popup(combobox)).toHaveCount(0);
}

/** The names of the Select's options (it opens and closes it again). */
export async function optionsOf(combobox: Locator): Promise<string[]> {
  const list = popup(combobox);
  await expect(list).toHaveCount(0);
  await combobox.click();
  await expect(list).toBeVisible();
  // The label only: a Combobox option's second line is not its name here.
  const names = await list
    .getByRole("option")
    .evaluateAll((options) =>
      options.map(
        (option) =>
          (option.querySelector('[data-slot="combobox-item-label"]') ?? option)
            .textContent ?? "",
      ),
    );
  await combobox.page().keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  return names.map((name) => name.trim());
}

/**
 * Chooses the option named `name` in a native <select> or in a Select or
 * Combobox of @netrics/ui alike: for journeys that cross rebuilt forms
 * (the preparation's steps) and legacy ones (the model editor).
 */
export async function pick(
  control: Locator,
  name: string,
  description?: string,
): Promise<void> {
  if (await control.evaluate((element) => element.tagName === "SELECT"))
    await control.selectOption({ label: name });
  else await choose(control, name, description);
}
