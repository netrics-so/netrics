import { cloneElement, type ComponentProps, type ReactNode } from "react";

import { oneCallerElement } from "#lib/caller-element";
import { cn } from "#lib/cn";

import { mergeChildProps } from "./button";

export type TextLinkSize = "default" | "small";

export type TextLinkProps = Omit<ComponentProps<"a">, "className"> & {
  /**
   * default: the size of the text around it (a page's quiet line, "No
   * account yet? Create one"). small: 13 px on a 20 px line, the size of a
   * Field's label row ("Forgot password?") and a footer.
   */
  size?: TextLinkSize;
  /**
   * Render the single child element (a next/link Link) with the link's
   * look instead of an <a>; the child keeps its own href and semantics.
   */
  asChild?: boolean;
  children: ReactNode;
};

const SIZES: Record<TextLinkSize, string> = {
  default: "",
  small: "text-[13px] leading-5",
};

/** The classes of a TextLink (the `text-link` rule and its size). */
export function textLinkClassName(size: TextLinkSize = "default"): string {
  return cn("text-link", SIZES[size]);
}

/**
 * A quiet inline link (README "Form parts"): ink, underlined, the focus
 * ring on keyboard focus, in the text's size or the small 13 px. The
 * links in a Disclosure have the same look (the `text-link` rule in
 * styles.css). A server component; with `asChild`, a next/link Link
 * keeps its client navigation. Native attributes reach the link.
 */
export function TextLink({
  size = "default",
  asChild = false,
  children,
  ...props
}: TextLinkProps) {
  const classes = textLinkClassName(size);
  if (asChild) {
    const element = oneCallerElement<{ className?: string }>(
      children,
      "TextLink asChild",
    );
    const merged = mergeChildProps(
      { ...props, "data-slot": "text-link", "data-size": size },
      element.props,
    );
    merged.className = cn(classes, element.props.className);
    return cloneElement(element, merged);
  }
  return (
    <a {...props} data-slot="text-link" data-size={size} className={classes}>
      {children}
    </a>
  );
}
