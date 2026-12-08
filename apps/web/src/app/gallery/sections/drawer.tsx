"use client";

import { Button } from "@netrics/ui/components/button";
import { Drawer } from "@netrics/ui/components/drawer";
import { PopoverGroup, PopoverItem } from "@netrics/ui/components/popover-list";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GallerySection } from "../section";

/*
 * The drawer (@netrics/ui drawer.tsx): the phone's menu, sliding in from
 * the left over the dimmed page. Here with a few rows; the visual check
 * opens it (gallery-drawer-open) and snaps the panel.
 */
export function DrawerSection() {
  const t = useT("gallery.drawer");
  const [open, setOpen] = useState(false);
  return (
    <GallerySection name="drawer" heading={t("heading")}>
      <p className="m-0 text-ink-muted">{t("hint")}</p>
      <div>
        <Drawer
          open={open}
          onOpenChange={setOpen}
          label={t("label")}
          trigger={
            <Button
              variant="secondary"
              icon="menu"
              data-testid="gallery-drawer-open"
            >
              {t("open")}
            </Button>
          }
        >
          <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3">
            <PopoverGroup label={t("group")}>
              <PopoverItem
                icon="dashboard"
                current
                onClick={() => setOpen(false)}
              >
                {t("dashboards")}
              </PopoverItem>
              <PopoverItem icon="database" onClick={() => setOpen(false)}>
                {t("data")}
              </PopoverItem>
              <PopoverItem icon="settings" onClick={() => setOpen(false)}>
                {t("settings")}
              </PopoverItem>
            </PopoverGroup>
          </div>
        </Drawer>
      </div>
    </GallerySection>
  );
}
