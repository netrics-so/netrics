import Link from "next/link";

import { getT } from "@/lib/i18n/server";

import { AvatarsSection } from "./sections/avatars";
import { BannersSection } from "./sections/banners";
import { ButtonsSection } from "./sections/buttons";
import { CardsSection } from "./sections/cards";
import { ColorFieldSection } from "./sections/color-field";
import { CommandSection } from "./sections/command";
import { DrawerSection } from "./sections/drawer";
import { EmptyStateSection } from "./sections/empty-state";
import { EntrySection } from "./sections/entry";
import {
  ComboboxAsyncOpenSection,
  ComboboxOpenSection,
  FormSection,
  SelectOpenSection,
} from "./sections/form";
import { IconButtonsSection } from "./sections/icon-buttons";
import { IconsSection } from "./sections/icons";
import { InspectorPanelsSection } from "./sections/inspector";
import { InspectorControlsSection } from "./sections/inspector-controls";
import { InlineMessageSection } from "./sections/inline-message";
import { KbdSection } from "./sections/kbd";
import { AnchoredMenuSection, LayersSection } from "./sections/layers";
import { MediaCardsSection } from "./sections/media-cards";
import { NotificationsSection } from "./sections/notifications";
import { PageStateSection } from "./sections/page-state";
import { ProgressSection } from "./sections/progress";
import { SkeletonSection } from "./sections/skeleton";
import { SpinnerSection } from "./sections/spinner";
import { EditableGridSection } from "./sections/editable-grid";
import { EditorPartsSection } from "./sections/editor-parts";
import { SplitPaneSection } from "./sections/split-pane";
import { StatTilesSection } from "./sections/stat-tiles";
import { StatusChipsSection } from "./sections/status-chips";
import { TablesSection } from "./sections/tables";
import { TabsSection } from "./sections/tabs";
import { TokensSection } from "./sections/tokens";
import { TooltipSection } from "./sections/tooltip";
import { WizardSection, type GalleryQuery } from "./sections/wizard";
import { WizardEmbeddedSection } from "./sections/wizard-embedded";
import { FormStepsSection } from "./sections/form-steps";

/**
 * The component gallery (ADR 0033, spec "Gallery"): every component of
 * @netrics/ui in every state, in the request's language and theme. No
 * session needed and linked from nowhere; ?theme and ?locale force the
 * look for the visual checks (lib/gallery-request), ?wizardStep picks
 * the wizard example's step, ?galleryTab the link tabs' tab,
 * ?galleryFlyout the open layers flyout, and ?galleryEditor=1 shows the
 * layers' editor beside a filter (the Back guard's journeys).
 *
 * A new section: a component in ./sections/ that renders a GallerySection
 * with its own name, listed here, and a snapshot of
 * `gallery-<name>` in e2e/visual/gallery.visual.spec.ts.
 */
export default async function GalleryPage({
  searchParams,
}: {
  searchParams: Promise<GalleryQuery>;
}) {
  const query = await searchParams;
  const t = await getT("gallery");
  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 pt-8 pb-40 phone:px-8 phone:pt-12">
      <header className="flex max-w-2xl flex-col gap-2">
        <h1 className="m-0 text-2xl leading-tight font-bold tracking-tight text-ink phone:text-3xl">
          {t("title")}
        </h1>
        <p className="m-0 text-sm text-ink-muted phone:text-base">
          {t("intro")}
        </p>
        <p className="m-0 text-sm">
          <Link
            href="/gallery/page-frame"
            data-testid="gallery-page-frame-link"
            className="rounded-small font-semibold text-ink underline underline-offset-4 outline-none focus-visible:focus-ring"
          >
            {t("pageFrame.strip")}
          </Link>
        </p>
      </header>
      <TokensSection />
      {/* Two columns from narrow up, as in the mockup; wide examples span
          both. Each section as tall as its own content, not its row's. */}
      <div className="grid items-start gap-4 narrow:grid-cols-2">
        <div className="narrow:col-span-2">
          <ButtonsSection />
        </div>
        <IconButtonsSection />
        <TooltipSection />
        <StatusChipsSection />
        <KbdSection />
        <DrawerSection />
        <BannersSection />
        <TabsSection query={query} />
        <div className="narrow:col-span-2">
          <StatTilesSection />
        </div>
        <div className="narrow:col-span-2">
          <CardsSection />
        </div>
        <div className="narrow:col-span-2">
          <SplitPaneSection />
        </div>
        <EmptyStateSection />
        <div className="flex flex-col gap-4">
          <SkeletonSection />
          <SpinnerSection />
          <AvatarsSection />
        </div>
        <div className="narrow:col-span-2">
          <IconsSection />
        </div>
        <div className="narrow:col-span-2">
          <FormSection />
        </div>
        <SelectOpenSection />
        <CommandSection />
        <div className="narrow:col-span-2">
          <LayersSection />
        </div>
        <div className="narrow:col-span-2">
          <NotificationsSection />
        </div>
        <div className="narrow:col-span-2">
          <WizardSection query={query} />
        </div>
        <div className="narrow:col-span-2">
          <WizardEmbeddedSection />
        </div>
        <div className="narrow:col-span-2">
          <FormStepsSection />
        </div>
        <div className="narrow:col-span-2">
          <TablesSection />
        </div>
        <div className="narrow:col-span-2">
          <PageStateSection query={query} />
        </div>
        {/* Last: placed before the layers section, it moved the page
            content that shows behind the modal and flyout snapshots'
            rounded corners (their baselines). */}
        <ComboboxOpenSection />
        {/* After the last: a section added above moves every section
            below it, and their baselines with it. */}
        <div className="narrow:col-span-2">
          <EditableGridSection />
        </div>
        {/* New sections go last, for the same reason. */}
        <div className="narrow:col-span-2">
          <MediaCardsSection />
        </div>
        <div className="narrow:col-span-2">
          <ComboboxAsyncOpenSection />
        </div>
        <ProgressSection />
        <ColorFieldSection />
        <div className="narrow:col-span-2">
          <EntrySection />
        </div>
        <div className="narrow:col-span-2">
          <EditorPartsSection />
        </div>
        <div className="min-w-0 narrow:col-span-2">
          <InspectorPanelsSection />
        </div>
        <div className="min-w-0 narrow:col-span-2">
          <InspectorControlsSection />
        </div>
        <div className="min-w-0 narrow:col-span-2">
          <InlineMessageSection />
        </div>
        {/* Not pictured (no section in the visual check moves). */}
        <div className="min-w-0 narrow:col-span-2">
          <AnchoredMenuSection />
        </div>
      </div>
      {/* The pages of their own, after every section (nothing above moves). */}
      <p className="m-0 text-sm">
        <Link
          href="/gallery/stage-frame"
          data-testid="gallery-stage-frame-link"
          className="rounded-small font-semibold text-ink underline underline-offset-4 outline-none focus-visible:focus-ring"
        >
          {t("stageFrame.strip")}
        </Link>
      </p>
    </main>
  );
}
