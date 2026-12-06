import type { ComponentProps, ReactNode } from "react";

import { cn } from "#lib/cn";

import { Icon, type IconName } from "./icon";

export type BannerTone = "warning" | "error" | "info";

const TONES: Record<BannerTone, { className: string; icon: IconName }> = {
  warning: { className: "bg-warn-tint text-warn-ink", icon: "warning" },
  error: { className: "bg-bad-tint text-bad", icon: "error" },
  info: {
    className: "bg-subtle text-ink ring-1 ring-line ring-inset",
    icon: "info",
  },
};

export type BannerProps = Omit<ComponentProps<"div">, "title"> & {
  tone: BannerTone;
  title: string;
  /** More detail under the title. */
  children?: ReactNode;
  /** A control at the end, such as a small Button. */
  action?: ReactNode;
};

/**
 * A notice at the top of a page or section that stays until its cause
 * goes. Static by default; give it role="alert" when it appears in
 * response to something the user did.
 */
export function Banner({
  tone,
  title,
  children,
  action,
  className,
  ...props
}: BannerProps) {
  const { className: toneClass, icon } = TONES[tone];
  return (
    <div
      data-slot="banner"
      data-tone={tone}
      className={cn(
        "flex flex-wrap items-start gap-x-3 gap-y-2 rounded-card px-3.5 py-3 text-[13px] leading-5",
        toneClass,
        className,
      )}
      {...props}
    >
      <Icon name={icon} size={18} className="mt-px" />
      <div className="min-w-0 flex-1 basis-48">
        <p className="m-0 font-semibold break-words">{title}</p>
        {children ? <div className="m-0 break-words">{children}</div> : null}
      </div>
      {action ? (
        <div className="ml-auto flex max-w-full min-w-0 items-center gap-2 self-center">
          {action}
        </div>
      ) : null}
    </div>
  );
}
