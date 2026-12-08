"use client";

import {
  Command,
  CommandEmpty,
  CommandFooter,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandNote,
} from "@netrics/ui/components/command";
import { useState } from "react";

import { useT } from "@/lib/i18n/client";

import { GallerySection } from "../section";

/*
 * The command palette's parts (@netrics/ui command.tsx) in place, without
 * its dialog: a search with results in two groups (the first row
 * selected, a row with a hint), the note for lists that could not be
 * loaded, the key hints; and a search without a result. The dialog
 * itself is the shell's palette (shell visual checks); here nothing
 * moves, so the parts can be compared at every size.
 */
export function CommandSection() {
  const t = useT("gallery.command");
  const [query, setQuery] = useState(t("query"));
  const [selected, setSelected] = useState("pages:dashboards");
  const [missing, setMissing] = useState(t("missingQuery"));
  const nothing = () => {};
  const card =
    "flex min-w-0 flex-col overflow-hidden rounded-layer bg-surface ring-1 ring-line";
  return (
    <GallerySection name="command" heading={t("heading")}>
      <div className={card}>
        <Command
          label={t("label")}
          value={selected}
          onValueChange={setSelected}
        >
          <CommandInput
            value={query}
            onValueChange={setQuery}
            placeholder={t("placeholder")}
            closeLabel={t("close")}
            closeKey={t("closeKey")}
            onClose={nothing}
          />
          <CommandList>
            <CommandGroup heading={t("pages")}>
              <CommandItem
                value="pages:dashboards"
                icon="dashboard"
                hint={t("buildArea")}
                onSelect={nothing}
              >
                {t("dashboards")}
              </CommandItem>
              <CommandItem
                value="pages:data"
                icon="database"
                hint={t("dataArea")}
                onSelect={nothing}
              >
                {t("data")}
              </CommandItem>
            </CommandGroup>
            <CommandGroup heading={t("actions")}>
              <CommandItem
                value="actions:create"
                icon="plus"
                onSelect={nothing}
              >
                {t("createDashboard")}
              </CommandItem>
            </CommandGroup>
          </CommandList>
          <CommandNote>{t("note")}</CommandNote>
          <CommandFooter
            hints={[
              [t("moveKey"), t("move")],
              [t("openKey"), t("open")],
            ]}
          />
        </Command>
      </div>
      <div className={card}>
        <Command label={t("label")} value="" onValueChange={nothing}>
          <CommandInput
            value={missing}
            onValueChange={setMissing}
            placeholder={t("placeholder")}
            closeLabel={t("close")}
            closeKey={t("closeKey")}
            onClose={nothing}
          />
          <CommandList hidden />
          <CommandEmpty>{t("empty")}</CommandEmpty>
        </Command>
      </div>
    </GallerySection>
  );
}
