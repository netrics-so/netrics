"use client";

import { Avatar } from "@netrics/ui/components/avatar";
import { cn } from "@netrics/ui/lib/cn";

import { useT } from "@/lib/i18n/client";

import { useMenuContext } from "./side-nav";

/*
 * What the shell's slots show until their tasks fill them, at their size
 * so the layout is the real one: who is signed in (Task 9 makes it the
 * account menu) and which workspace this is (Task 9 makes it the
 * workspace switcher). Neither is a control: no hover, no pointer, not
 * focusable, nothing that looks like it would open.
 */

/** The signed-in person's avatar, in the account slot. */
export function AccountIdentity({ userName }: { userName: string }) {
  const t = useT("shell");
  return (
    <Avatar name={userName} aria-label={t("signedInAs", { name: userName })} />
  );
}

/**
 * The current workspace at the bottom of the menu: a dark square with its
 * initial and its name; minimized, the initial alone.
 */
export function WorkspaceIdentity({ name }: { name: string }) {
  const t = useT("shell");
  const { minimized, placement } = useMenuContext();
  const initial = Array.from(name.trim())[0]?.toLocaleUpperCase() ?? "";
  return (
    <div
      data-testid="workspace-identity"
      // In the menu, the full menu's width whatever the menu's width now:
      // the name fades and is clipped, nothing in the row reflows.
      className={cn(
        "flex h-12 min-w-0 items-center gap-2.5 px-2",
        placement === "rail" && "w-52 shrink-0",
      )}
    >
      <span
        aria-hidden="true"
        className="grid size-7 shrink-0 place-items-center rounded-small bg-ink text-xs font-[650] text-on-ink"
      >
        {initial}
      </span>
      <span
        className={cn(
          "flex min-w-0 flex-1 flex-col leading-tight transition-opacity duration-fast ease-standard",
          minimized && "opacity-0",
        )}
      >
        <strong className="truncate font-semibold">{name}</strong>
        <small className="truncate text-xs text-ink-muted">
          {t("workspaceKind")}
        </small>
      </span>
    </div>
  );
}
