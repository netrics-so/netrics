/*
 * The Selects of @netrics/ui (Base UI) are a button with role combobox
 * and a listbox in a portal while open, not a native <select>: choose and
 * read their options as a user does. Options are looked up inside the
 * open popup (`[data-slot="select-content"]`, packages/ui README), so a
 * native <select> on the same page with an option of the same name does
 * not match.
 */
import { expect, type Locator } from "@playwright/test";

const popup = (combobox: Locator) =>
  // Visible only: a closed popup may stay in the DOM, hidden.
  combobox.page().locator('[data-slot="select-content"]:visible');

/** Opens the Select and chooses the option named `name`. */
export async function choose(combobox: Locator, name: string): Promise<void> {
  await expect(popup(combobox)).toHaveCount(0);
  await combobox.click();
  await popup(combobox).getByRole("option", { name, exact: true }).click();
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
  const names = await list.getByRole("option").allTextContents();
  await combobox.page().keyboard.press("Escape");
  await expect(list).toHaveCount(0);
  return names.map((name) => name.trim());
}
