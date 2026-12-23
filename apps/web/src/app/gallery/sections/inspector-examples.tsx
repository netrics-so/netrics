"use client";

import { Button } from "@netrics/ui/components/button";
import { Field } from "@netrics/ui/components/field";
import { IconButton } from "@netrics/ui/components/icon-button";
import { Input } from "@netrics/ui/components/input";
import { InspectorPanel } from "@netrics/ui/components/inspector-panel";
import { InspectorSection } from "@netrics/ui/components/inspector-section";
import { NumberField } from "@netrics/ui/components/number-field";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import { Select } from "@netrics/ui/components/select";
import { Slider } from "@netrics/ui/components/slider";
import { Switch } from "@netrics/ui/components/switch";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@netrics/ui/components/tabs";
import { useState, type ReactNode } from "react";

import { useT } from "@/lib/i18n/client";

/*
 * The inspector's panels as the Studio docks them: in a region of a
 * fixed width (304 px, the laptop's; 480 px, the widest) and height, so
 * the head and the footer stay and the body scrolls. Client components:
 * every field is controlled and stays usable by keyboard and pointer.
 */

function useText() {
  return useT("gallery.inspector");
}

/**
 * The region the Studio gives the panel: a fixed width (304 or 480 px,
 * less where the screen is narrower), a fixed height.
 */
function Region({
  width,
  children,
}: {
  width: "narrow" | "wide";
  children: ReactNode;
}) {
  return (
    <div
      className={
        width === "narrow"
          ? "h-[34rem] w-full max-w-76 overflow-hidden rounded-card ring-1 ring-line"
          : "h-[34rem] w-full max-w-120 overflow-hidden rounded-card ring-1 ring-line"
      }
    >
      {children}
    </div>
  );
}

/** Nothing selected: the slide's settings, short enough not to scroll. */
export function ShortPanel() {
  const t = useText();
  const [name, setName] = useState("");
  const [duration, setDuration] = useState<number | null>(12);
  const [shown, setShown] = useState(true);
  const [dim, setDim] = useState(40);
  return (
    <Region width="narrow">
      <Tabs defaultValue="slide" className="h-full">
        <InspectorPanel
          title={t("slide.title")}
          description={t("slide.description")}
          actions={<IconButton icon="more" variant="ghost" label={t("more")} />}
          pinned={
            <TabsList aria-label={t("slide.tabs")}>
              <TabsTrigger value="slide">{t("slide.slide")}</TabsTrigger>
              <TabsTrigger value="filters">{t("slide.filters")}</TabsTrigger>
              <TabsTrigger value="dashboard">
                {t("slide.dashboard")}
              </TabsTrigger>
            </TabsList>
          }
        >
          <TabsContent value="slide" className="flex flex-col gap-4">
            <Field label={t("slide.name")}>
              <Input
                value={name}
                placeholder={t("slide.title")}
                onChange={(event) => setName(event.target.value)}
              />
            </Field>
            <Field
              label={t("slide.duration")}
              description={t("slide.durationDescription")}
            >
              <NumberField
                value={duration}
                onValueChange={setDuration}
                min={5}
                max={3600}
                unit={t("seconds")}
                placeholder="15"
                labels={{ increment: t("increase"), decrement: t("decrease") }}
              />
            </Field>
            <Switch
              label={t("slide.show")}
              description={t("slide.showDescription")}
              checked={shown}
              onCheckedChange={setShown}
            />
            <Slider
              label={t("slide.dim")}
              value={dim}
              onValueChange={setDim}
              min={0}
              max={80}
              step={5}
              valueText={(value) => t("slide.percent", { value })}
            />
          </TabsContent>
          <TabsContent value="filters" />
          <TabsContent value="dashboard" />
        </InspectorPanel>
      </Tabs>
    </Region>
  );
}

/**
 * A widget selected: a long title cut in the head, a note, the Title
 * and the tabs pinned above the body, more fields than fit (the body
 * scrolls under them) and the footer pinned under it.
 */
export function LongPanel() {
  const t = useText();
  const [title, setTitle] = useState("");
  const [type, setType] = useState<string | null>("bar");
  const [groupBy, setGroupBy] = useState<string | null>("country");
  const [bars, setBars] = useState<number | null>(8);
  const [column, setColumn] = useState<number | null>(5);
  const [row, setRow] = useState<number | null>(2);
  const [width, setWidth] = useState<number | null>(4);
  const [height, setHeight] = useState<number | null>(3);
  const steppers = { increment: t("increase"), decrement: t("decrease") };
  return (
    <Region width="narrow">
      <Tabs defaultValue="data" className="h-full">
        <InspectorPanel
          icon="activity"
          title={t("widget.title")}
          description={t("widget.description")}
          actions={<IconButton icon="more" variant="ghost" label={t("more")} />}
          notes={<p className="m-0">{t("widget.notes")}</p>}
          footer={
            <>
              <Button variant="secondary" size="small">
                {t("widget.done")}
              </Button>
              <Button variant="ghost" size="small">
                {t("widget.delete")}
              </Button>
            </>
          }
          pinned={
            <>
              <Field
                label={t("widget.titleLabel")}
                description={t("widget.titleDescription")}
              >
                <Input
                  value={title}
                  placeholder={t("widget.title")}
                  onChange={(event) => setTitle(event.target.value)}
                />
              </Field>
              <TabsList aria-label={t("widget.tabs")}>
                <TabsTrigger value="data" problem={t("widget.dataProblem")}>
                  {t("widget.data")}
                </TabsTrigger>
                <TabsTrigger value="style">{t("widget.style")}</TabsTrigger>
                <TabsTrigger value="layout">{t("widget.layout")}</TabsTrigger>
              </TabsList>
            </>
          }
        >
          <TabsContent value="data" className="flex flex-col gap-4">
            <Field label={t("widget.type")}>
              <Select
                options={[
                  { value: "bar", label: t("widget.bar") },
                  { value: "line", label: t("widget.line") },
                  { value: "number", label: t("widget.number") },
                ]}
                value={type}
                onValueChange={setType}
              />
            </Field>
            <Field label={t("widget.groupBy")}>
              <Select
                options={[
                  { value: "country", label: t("widget.country") },
                  { value: "page", label: t("widget.landingPage") },
                ]}
                value={groupBy}
                onValueChange={setGroupBy}
              />
            </Field>
            <Field label={t("widget.bars")}>
              <NumberField
                value={bars}
                onValueChange={setBars}
                min={1}
                max={20}
                labels={steppers}
              />
            </Field>
            <InspectorSection title={t("widget.position")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("widget.column")}>
                  <NumberField
                    value={column}
                    onValueChange={setColumn}
                    min={1}
                    max={12}
                    labels={steppers}
                  />
                </Field>
                <Field label={t("widget.row")}>
                  <NumberField
                    value={row}
                    onValueChange={setRow}
                    min={1}
                    max={8}
                    labels={steppers}
                  />
                </Field>
              </div>
            </InspectorSection>
            <InspectorSection title={t("widget.size")}>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t("widget.width")}>
                  <NumberField
                    value={width}
                    onValueChange={setWidth}
                    min={2}
                    max={12}
                    labels={steppers}
                  />
                </Field>
                <Field label={t("widget.height")}>
                  <NumberField
                    value={height}
                    onValueChange={setHeight}
                    min={2}
                    max={8}
                    labels={steppers}
                  />
                </Field>
              </div>
            </InspectorSection>
          </TabsContent>
          <TabsContent value="style" />
          <TabsContent value="layout" />
        </InspectorPanel>
      </Tabs>
    </Region>
  );
}

/**
 * A rows widget's columns at the widest inspector: collapsible sections
 * with their actions beside the toggle (one open, one closed), then a
 * plain section with a description.
 */
export function SectionsPanel() {
  const t = useText();
  const [label, setLabel] = useState(t("rows.revenue"));
  const [format, setFormat] = useState<string | null>("currency");
  const [revenueOpen, setRevenueOpen] = useState(true);
  const [sortBy, setSortBy] = useState<string | null>("revenue");
  const [direction, setDirection] = useState<string | null>("descending");
  const [limit, setLimit] = useState<number | null>(10);
  const remove = (
    <IconButton
      icon="trash"
      variant="ghost"
      label={t("rows.remove")}
      phoneTarget="area"
    />
  );
  return (
    <Region width="wide">
      <InspectorPanel
        icon="table"
        title={t("rows.title")}
        description={t("rows.description")}
        actions={<IconButton icon="more" variant="ghost" label={t("more")} />}
        footer={
          <>
            <Button variant="secondary" size="small">
              {t("rows.done")}
            </Button>
            <Button variant="ghost" size="small">
              {t("rows.delete")}
            </Button>
          </>
        }
      >
        <InspectorSection
          title={t("rows.columnRevenue")}
          description={t("rows.columnRevenueDescription")}
          collapsible
          open={revenueOpen}
          onOpenChange={setRevenueOpen}
          actions={remove}
        >
          <Field label={t("rows.label")}>
            <Input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
            />
          </Field>
          <Field label={t("rows.format")}>
            <Select
              options={[
                { value: "number", label: t("rows.formatNumber") },
                { value: "currency", label: t("rows.formatCurrency") },
              ]}
              value={format}
              onValueChange={setFormat}
            />
          </Field>
        </InspectorSection>
        <InspectorSection
          title={t("rows.columnStore")}
          description={t("rows.columnStoreDescription")}
          collapsible
          defaultOpen={false}
          actions={remove}
        >
          <Field label={t("rows.label")}>
            <Input defaultValue={t("rows.columnStore")} />
          </Field>
        </InspectorSection>
        <InspectorSection
          title={t("rows.sort")}
          description={t("rows.sortDescription")}
        >
          <Field label={t("rows.sortBy")}>
            <Select
              options={[
                { value: "revenue", label: t("rows.revenue") },
                { value: "store", label: t("rows.columnStore") },
              ]}
              value={sortBy}
              onValueChange={setSortBy}
            />
          </Field>
          <SegmentedControl
            label={t("rows.direction")}
            options={[
              { value: "ascending", label: t("rows.ascending") },
              { value: "descending", label: t("rows.descending") },
            ]}
            value={direction}
            onValueChange={setDirection}
          />
          <Field label={t("rows.limit")}>
            <NumberField
              value={limit}
              onValueChange={setLimit}
              min={1}
              max={100}
              labels={{ increment: t("increase"), decrement: t("decrease") }}
            />
          </Field>
        </InspectorSection>
      </InspectorPanel>
    </Region>
  );
}
