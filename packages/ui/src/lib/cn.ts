import { createCn } from "cn/config";

/**
 * Joins class names and resolves Tailwind conflicts, so a later class wins
 * (`cn("rounded-card", className)`). It knows the theme names of
 * styles.css that are not Tailwind defaults; components import it from here,
 * not from the `cn` package (lint enforces this), or `rounded-card
 * rounded-control` would keep both.
 */
export const cn = createCn({
  extend: {
    theme: {
      radius: ["small", "control", "card", "layer", "frame"],
      ease: ["standard"],
    },
    classGroups: {
      duration: [{ duration: ["fast", "base", "slow"] }],
      // The type sizes of styles.css beside Tailwind's scale: sizes, not
      // colours, so `text-title text-ink` keeps both.
      "font-size": [{ text: ["title", "2xs"] }],
    },
  },
});
