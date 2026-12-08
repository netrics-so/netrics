"use client";

import { Avatar as AvatarPrimitive } from "@base-ui/react/avatar";
import type { ComponentProps } from "react";

import { cn } from "#lib/cn";

/*
 * Registry item (shadcn base-nova "avatar", Base UI), reduced to one
 * component: the picture when it loads, the initials until then and when
 * there is none.
 */

/**
 * "Ada Lovelace" → "AL"; one word gives its first two letters ("Ada" →
 * "AD"). Counts characters, not UTF-16 units.
 */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/u).filter(Boolean);
  const first = Array.from(words[0] ?? "");
  const letters =
    words.length > 1
      ? [first[0], Array.from(words[words.length - 1]!)[0]]
      : first.slice(0, 2);
  // Not toLocaleUpperCase: the server and a Turkish browser would differ
  // ("i" → "I" or "İ") and the hydration would not match.
  return letters.join("").toUpperCase();
}

export type AvatarSize = "small" | "default";

export type AvatarProps = Omit<ComponentProps<"span">, "children"> & {
  /** The person's or workspace's name: the accessible name and initials. */
  name: string;
  src?: string;
  size?: AvatarSize;
};

export function Avatar({
  name,
  src,
  size = "default",
  className,
  ...props
}: AvatarProps) {
  return (
    <AvatarPrimitive.Root
      role="img"
      aria-label={name}
      data-slot="avatar"
      data-size={size}
      className={cn(
        "relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-linear-140 from-fill to-line-strong font-[650] text-ink select-none",
        size === "small" ? "size-8 text-[11px]" : "size-10 text-[13px]",
        className,
      )}
      {...props}
    >
      {src ? (
        <AvatarPrimitive.Image
          src={src}
          alt=""
          className="absolute inset-0 size-full object-cover"
        />
      ) : null}
      <AvatarPrimitive.Fallback aria-hidden="true">
        {initials(name)}
      </AvatarPrimitive.Fallback>
    </AvatarPrimitive.Root>
  );
}
