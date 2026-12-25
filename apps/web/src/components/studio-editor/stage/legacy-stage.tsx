import { cn } from "@netrics/ui/lib/cn";
import type { ReactNode } from "react";

/**
 * The legacy wrapper (`.studio-page` for the old tokens, `.studio` for
 * studio.css's scope) around old components of the stage until Tasks 11
 * and 12 rebuild them (plan "Surface roots, task by task"). The Studio's
 * canvas box is never inside one (Task 9): the wrapper is split into the
 * part above the canvas and the part below it.
 */
export function LegacyStage({
  grow = false,
  children,
}: {
  grow?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      // studio.css makes `.studio` at least its parent's height and
      // `.studio-page` its height: each part takes its content's, and
      // never less (a part above the canvas is not squeezed under it);
      // `grow` takes the room left.
      className={cn(
        "studio-page studio gap-2.5",
        grow ? "flex-1" : "flex-none",
      )}
      style={{ height: "auto", minHeight: 0 }}
    >
      {children}
    </div>
  );
}
