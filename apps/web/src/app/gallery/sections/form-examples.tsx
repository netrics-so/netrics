"use client";

import { Actions } from "@netrics/ui/components/actions";
import { Button } from "@netrics/ui/components/button";
import { CardOption, CardOptionGroup } from "@netrics/ui/components/card";
import { Checkbox } from "@netrics/ui/components/checkbox";
import { Combobox } from "@netrics/ui/components/combobox";
import { Disclosure } from "@netrics/ui/components/disclosure";
import { Field } from "@netrics/ui/components/field";
import { FieldGroup } from "@netrics/ui/components/field-group";
import { Input } from "@netrics/ui/components/input";
import { RadioGroup } from "@netrics/ui/components/radio-group";
import { SegmentedControl } from "@netrics/ui/components/segmented-control";
import {
  SecretInput,
  SecretTextarea,
} from "@netrics/ui/components/secret-input";
import { Select } from "@netrics/ui/components/select";
import { StatusChip } from "@netrics/ui/components/status-chip";
import { Switch } from "@netrics/ui/components/switch";
import { Textarea } from "@netrics/ui/components/textarea";
import { useEffect, useRef, useState } from "react";

import { ConnectorMark } from "@/components/data-area/connector-mark";
import { useT } from "@/lib/i18n/client";

import { GalleryNarrow, GalleryState } from "../section";

/*
 * The form examples of the gallery. Client components: the controls are
 * controlled (value + onChange), so each example keeps its own state and
 * stays usable by keyboard and pointer. data-force-focus draws a focus
 * state without focus (gallery.css).
 */

function useText() {
  return useT("gallery.form");
}

/**
 * The create-source flyout's form (mockup), empty or filled in.
 * `onChange` hears every edit (the layers section's flyout uses it to know
 * it has unsaved changes).
 */
export function SourceForm({
  filled,
  onChange,
}: {
  filled: boolean;
  onChange?: () => void;
}) {
  const t = useText();
  const edit =
    <T,>(set: (value: T) => void) =>
    (value: T) => {
      set(value);
      onChange?.();
    };
  const [provider, setProvider] = useState<string | null>(
    filled ? "stripe" : null,
  );
  const [name, setName] = useState(filled ? t("nameValue") : "");
  const [project, setProject] = useState<string | null>(
    filled ? "mobile" : null,
  );
  const [note, setNote] = useState(filled ? t("noteValue") : "");
  const [interval, setSyncInterval] = useState(filled ? "hourly" : "15m");
  const [alert, setAlert] = useState(filled);
  return (
    <form
      className="flex min-w-0 flex-col gap-5"
      onSubmit={(event) => event.preventDefault()}
    >
      <Field label={t("provider")}>
        <Select
          options={[
            { value: "stripe", label: t("stripe") },
            { value: "app-store", label: t("appStore") },
            { value: "play", label: t("play") },
          ]}
          value={provider}
          onValueChange={edit(setProvider)}
          placeholder={t("providerPlaceholder")}
        />
      </Field>
      <Field label={t("name")}>
        <Input
          value={name}
          onChange={(event) => edit(setName)(event.target.value)}
          placeholder={t("namePlaceholder")}
          autoComplete="off"
        />
      </Field>
      <Field
        label={t("project")}
        optionalLabel={t("optional")}
        description={t("projectHelp")}
      >
        <Select
          options={[
            { value: "all", label: t("allProjects") },
            { value: "mobile", label: t("mobileApps") },
            { value: "web", label: t("website") },
          ]}
          value={project}
          onValueChange={edit(setProject)}
          placeholder={t("allProjects")}
        />
      </Field>
      <Field label={t("note")} optionalLabel={t("optional")}>
        <Textarea
          value={note}
          onChange={(event) => edit(setNote)(event.target.value)}
          placeholder={t("notePlaceholder")}
          rows={2}
        />
      </Field>
      <SegmentedControl
        label={t("interval")}
        options={[
          { value: "15m", label: t("every15") },
          { value: "hourly", label: t("hourly") },
          { value: "daily", label: t("daily") },
        ]}
        value={interval}
        onValueChange={edit(setSyncInterval)}
      />
      <Switch
        checked={alert}
        onCheckedChange={edit(setAlert)}
        label={t("alert")}
        description={t("alertDescription")}
      />
    </form>
  );
}

/**
 * Focused, error, disabled and read-only fields; a field whose label is
 * hidden (it still names the control) and one with a control at the end
 * of its label row.
 */
/** The note's limit in the error state: shorter than its sample note. */
const NOTE_MAX = 40;

export function FieldStates() {
  const t = useText();
  const s = useT("gallery.states");
  const [name, setName] = useState(t("nameValue"));
  const [editAs, setEditAs] = useState("formula");
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <GalleryState caption={t("focused")}>
        <Field label={t("name")} className="w-full">
          <Input
            data-force-focus
            defaultValue={t("nameValue")}
            autoComplete="off"
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("error")}>
        <Field label={t("name")} error={t("nameError")} className="w-full">
          <Input
            value={name}
            onChange={(event) => setName(event.target.value)}
            autoComplete="off"
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("errorKept")}>
        <Field
          label={t("note")}
          description={t("noteCount", {
            count: t("noteValue").length,
            max: NOTE_MAX,
          })}
          error={t("noteTooLong", { max: NOTE_MAX })}
          keepDescription
          className="w-full"
        >
          <Textarea defaultValue={t("noteValue")} rows={2} />
        </Field>
      </GalleryState>
      <GalleryState caption={s("disabled")}>
        <Field label={t("name")} className="w-full">
          <Input disabled defaultValue={t("nameValue")} />
        </Field>
      </GalleryState>
      <GalleryState caption={t("readOnly")}>
        <Field label={t("workspaceId")} className="w-full">
          <Input readOnly defaultValue="ws_7f3k2m9q" />
        </Field>
      </GalleryState>
      <GalleryState caption={t("autofilled")}>
        <Field label={t("name")} className="w-full">
          <Input
            data-force-autofill
            defaultValue={t("nameValue")}
            autoComplete="off"
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("suffixCaption")}>
        <Field
          label={t("target")}
          description={t("targetDescription")}
          className="w-full"
        >
          <Input defaultValue="1,000" inputMode="decimal" suffix="EUR" />
        </Field>
      </GalleryState>
      <GalleryState caption={s("disabled")}>
        <Field label={t("provider")} className="w-full">
          <Select
            options={[{ value: "stripe", label: t("stripe") }]}
            value="stripe"
            onValueChange={() => {}}
            disabled
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("error")}>
        <Field
          label={t("provider")}
          error={t("providerPlaceholder")}
          className="w-full"
        >
          <Select
            options={[{ value: "stripe", label: t("stripe") }]}
            value={null}
            onValueChange={() => {}}
            placeholder={t("providerPlaceholder")}
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("labelHidden")}>
        <Field
          label={t("provider")}
          labelHidden
          description={t("projectHelp")}
          className="w-full"
        >
          <Select
            options={[{ value: "stripe", label: t("stripe") }]}
            value="stripe"
            onValueChange={() => {}}
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("labelActions")}>
        <Field
          label={t("formulaLabel")}
          actions={
            <SegmentedControl
              label={t("editAs")}
              labelHidden
              options={[
                { value: "visual", label: t("visual") },
                { value: "formula", label: t("formula") },
              ]}
              value={editAs}
              onValueChange={setEditAs}
            />
          }
          className="w-full"
        >
          <Input
            defaultValue={t("formulaValue")}
            spellCheck={false}
            autoComplete="off"
          />
        </Field>
      </GalleryState>
    </div>
  );
}

/*
 * Obviously fake secrets: no real key format with real entropy. They are
 * masked in every snapshot.
 */
const FAKE_API_KEY = "sk_test_fake_4eC3xR9mQ2";
const FAKE_PRIVATE_KEY = [
  "-----BEGIN PRIVATE KEY-----",
  "FAKE-TEST-KEY-FOR-THE-GALLERY-ONLY-NOT-A-REAL-KEY-0000000000000",
  "FAKE-TEST-KEY-FOR-THE-GALLERY-ONLY-NOT-A-REAL-KEY-1111111111111",
  "FAKE-TEST-KEY-FOR-THE-GALLERY-ONLY",
  "-----END PRIVATE KEY-----",
].join("\n");

/**
 * The secret fields (SecretInput, SecretTextarea): masked, with a toggle
 * that shows the value; empty, filled, with an error, and a private key
 * of several lines.
 */
export function SecretStates() {
  const t = useText();
  const common = useT("common");
  const [empty, setEmpty] = useState("");
  const [filled, setFilled] = useState(FAKE_API_KEY);
  const [refused, setRefused] = useState(FAKE_API_KEY);
  const [pem, setPem] = useState(FAKE_PRIVATE_KEY);
  const show = (label: string) => common("showSecret", { label });
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <GalleryState caption={t("empty")}>
        <Field
          label={t("apiKey")}
          description={t("secretKeep")}
          className="w-full"
        >
          <SecretInput
            value={empty}
            onChange={(event) => setEmpty(event.target.value)}
            revealLabel={show(t("apiKey"))}
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("filled")}>
        <Field label={t("apiKey")} className="w-full">
          <SecretInput
            value={filled}
            onChange={(event) => setFilled(event.target.value)}
            revealLabel={show(t("apiKey"))}
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("error")}>
        <Field label={t("apiKey")} error={t("apiKeyError")} className="w-full">
          <SecretInput
            value={refused}
            onChange={(event) => setRefused(event.target.value)}
            revealLabel={show(t("apiKey"))}
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("privateKeyCaption")}>
        <Field label={t("privateKey")} className="w-full">
          <SecretTextarea
            code
            rows={5}
            value={pem}
            onChange={(event) => setPem(event.target.value)}
            revealLabel={show(t("privateKey"))}
          />
        </Field>
      </GalleryState>
    </div>
  );
}

/**
 * The parts of a connection form: setup steps behind a Disclosure, closed
 * and open (with a link), a row of Actions under the fields, a labelled
 * FieldGroup of checkboxes, with a description and with an error, a
 * card choice with an error at the group, Actions beside Fields whose
 * label wraps, and a Field with a hidden label and actions.
 */
export function FormParts() {
  const t = useText();
  const steps = (
    <>
      <ol>
        <li>{t("guideStep1")}</li>
        <li>{t("guideStep2")}</li>
        <li>{t("guideStep3")}</li>
      </ol>
      <p>
        <a href="https://example.com/" target="_blank" rel="noreferrer">
          {t("guideLink")}
        </a>
      </p>
    </>
  );
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <Disclosure label={t("guide")}>{steps}</Disclosure>
        <Actions>
          <Button>{t("checkConnection")}</Button>
          <Button variant="secondary">{t("cancel")}</Button>
        </Actions>
      </div>
      <Disclosure label={t("guide")} defaultOpen>
        {steps}
      </Disclosure>
      <GalleryState caption={t("flushCaption")}>
        {/* Content of its own (tiles), at the summary's edge. */}
        <Disclosure
          label={t("flushLabel")}
          defaultOpen
          flush
          className="w-full"
        >
          <div className="grid grid-cols-2 gap-1.5">
            <Button variant="secondary" icon="plus">
              {t("flushNumber")}
            </Button>
            <Button variant="secondary" icon="plus">
              {t("flushChart")}
            </Button>
          </div>
        </Disclosure>
      </GalleryState>
      <FieldGroup
        label={t("groupLabel")}
        optionalLabel={t("optional")}
        description={t("groupDescription")}
      >
        <div className="flex min-w-0 flex-col">
          <Checkbox defaultChecked label={t("groupSales")} />
          <Checkbox label={t("groupSubscriptions")} />
        </div>
      </FieldGroup>
      <FieldGroup label={t("groupLabel")} error={t("groupError")}>
        <div className="flex min-w-0 flex-col">
          <Checkbox label={t("groupSales")} />
          <Checkbox label={t("groupSubscriptions")} />
        </div>
      </FieldGroup>
      <GalleryState caption={t("cardChoice")}>
        <CardOptionGroup
          label={t("interval")}
          value={null}
          onValueChange={() => {}}
          error={t("intervalError")}
          columns={1}
          className="w-full"
        >
          <CardOption value="15m" title={t("every15")} />
          <CardOption value="hourly" title={t("hourly")} />
          <CardOption
            value="minute"
            title={t("everyMinute")}
            disabled
            disabledReason={t("everyMinuteReason")}
          />
        </CardOptionGroup>
      </GalleryState>
      <GalleryState caption={t("besideFieldsCaption")}>
        {/* Remove starts as low as the tallest label beside it: the
            value's label wraps from 720 px, its input with it. */}
        <div className="grid w-full min-w-0 items-start gap-x-3 gap-y-2 phone:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_auto]">
          <Field label={t("besideName")}>
            <Input defaultValue="X-Team" />
          </Field>
          <Field label={t("besideValue")}>
            <Input defaultValue="growth" />
          </Field>
          <Actions besideFields>
            <Button variant="ghost" icon="trash">
              {t("besideRemove")}
            </Button>
          </Actions>
        </div>
      </GalleryState>
      <GalleryState caption={t("hiddenLabelCaption")}>
        {/* A label a heading above already says: its actions keep the
            row's end. */}
        <Field
          label={t("hiddenLabel")}
          labelHidden
          className="w-full"
          actions={
            <SegmentedControl
              label={t("hiddenLabelView")}
              labelHidden
              defaultValue="formula"
              options={[
                { value: "visual", label: t("hiddenLabelVisual") },
                { value: "formula", label: t("hiddenLabelFormula") },
              ]}
            />
          }
        >
          <Input defaultValue="amount > 100" />
        </Field>
      </GalleryState>
    </div>
  );
}

/**
 * The pairing code (Input variant="code") as the pair-a-screen flyout
 * uses it: filled in, and with the error a wrong or expired code gets.
 */
export function PairingCodes() {
  const t = useText();
  const [code, setCode] = useState("K7QX-4M2P");
  const [expired, setExpired] = useState("H3RT-9WZC");
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <GalleryState caption={t("pairingFilled")}>
        <Field
          label={t("pairingCode")}
          description={t("pairingDescription")}
          className="w-full"
        >
          <Input
            variant="code"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            placeholder={t("pairingPlaceholder")}
            maxLength={20}
          />
        </Field>
      </GalleryState>
      <GalleryState caption={t("error")}>
        <Field
          label={t("pairingCode")}
          error={t("pairingError")}
          className="w-full"
        >
          <Input
            variant="code"
            value={expired}
            onChange={(event) => setExpired(event.target.value)}
            placeholder={t("pairingPlaceholder")}
            maxLength={20}
          />
        </Field>
      </GalleryState>
    </div>
  );
}

/**
 * The checkbox-row pattern (README "Checkbox rows"): a FieldGroup whose
 * rows are Checkboxes with a second line, one row disabled with its
 * reason; the same list over its limit, the group's error saying so; and
 * screens with their status chips (`badges`), as "Show on screens" lists
 * them.
 */
export function CheckboxRows() {
  const t = useText();
  const sources = [
    {
      id: "stripe",
      label: t("rowsStripe"),
      description: t("rowsStripeDescription"),
    },
    {
      id: "app-store",
      label: t("rowsAppStore"),
      description: t("rowsAppStoreDescription"),
    },
    { id: "play", label: t("rowsPlay"), description: t("rowsPlayDescription") },
  ];
  const [chosen, setChosen] = useState<string[]>(["stripe"]);
  const [over, setOver] = useState<string[]>(["stripe", "app-store", "play"]);
  const rows = (value: string[], set: (next: string[]) => void) =>
    sources.map((source) => (
      <Checkbox
        key={source.id}
        label={source.label}
        description={source.description}
        checked={value.includes(source.id)}
        onCheckedChange={(on) =>
          set(
            on ? [...value, source.id] : value.filter((id) => id !== source.id),
          )
        }
      />
    ));
  const [screens, setScreens] = useState<string[]>(["lobby"]);
  const screenRows = [
    {
      id: "lobby",
      label: t("screenLobby"),
      description: t("screenLobbyDescription"),
      chip: <StatusChip tone="ok">{t("screenOnline")}</StatusChip>,
    },
    {
      id: "kitchen",
      label: t("screenKitchen"),
      description: t("screenKitchenDescription"),
      chip: <StatusChip tone="error">{t("screenOffline")}</StatusChip>,
    },
    {
      id: "ipad",
      label: t("screenIpad"),
      description: t("screenIpadDescription"),
      chip: <StatusChip tone="neutral">{t("screenAway")}</StatusChip>,
    },
  ];
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <FieldGroup label={t("rowsLabel")} description={t("rowsDescription")}>
        <div className="flex min-w-0 flex-col">
          {rows(chosen, setChosen)}
          <Checkbox
            label={t("rowsSandbox")}
            description={t("rowsSandboxDescription")}
            checked={false}
            onCheckedChange={() => {}}
            disabled
            disabledReason={t("rowsSandboxReason")}
          />
        </div>
      </FieldGroup>
      <FieldGroup
        label={t("rowsLabel")}
        description={t("rowsDescription")}
        error={over.length > 2 ? t("rowsError") : undefined}
      >
        <div className="flex min-w-0 flex-col">{rows(over, setOver)}</div>
      </FieldGroup>
      <FieldGroup
        label={t("screensLabel")}
        description={t("screensDescription")}
      >
        <div className="flex min-w-0 flex-col">
          {screenRows.map((screen) => (
            <Checkbox
              key={screen.id}
              label={screen.label}
              description={screen.description}
              badges={screen.chip}
              checked={screens.includes(screen.id)}
              onCheckedChange={(on) =>
                setScreens(
                  on
                    ? [...screens, screen.id]
                    : screens.filter((id) => id !== screen.id),
                )
              }
            />
          ))}
        </div>
      </FieldGroup>
    </div>
  );
}

/**
 * Checkbox, radios, switch and segments, on, off, focused, disabled, and
 * a radio and a switch disabled with a reason.
 */
export function ChoiceStates() {
  const t = useText();
  const s = useT("gallery.states");
  const [archived, setArchived] = useState(true);
  const [weekly, setWeekly] = useState(false);
  const [access, setAccess] = useState("everyone");
  const [pause, setPause] = useState(false);
  const [interval, setSyncInterval] = useState("daily");
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <div className="flex min-w-0 flex-col">
        <Checkbox
          checked={archived}
          onCheckedChange={setArchived}
          label={t("archived")}
          description={t("archivedDescription")}
        />
        <Checkbox
          checked={weekly}
          onCheckedChange={setWeekly}
          label={t("weekly")}
          data-force-focus
        />
        <Checkbox
          checked
          onCheckedChange={() => {}}
          label={`${t("archived")} (${s("disabled")})`}
          disabled
        />
      </div>
      <RadioGroup
        label={t("access")}
        options={[
          {
            value: "everyone",
            label: t("everyone"),
            description: t("everyoneDescription"),
          },
          { value: "admins", label: t("admins") },
          { value: "owners", label: t("owners"), disabled: true },
          {
            value: "guests",
            label: t("guests"),
            disabled: true,
            disabledReason: t("guestsReason"),
          },
        ]}
        value={access}
        onValueChange={setAccess}
        description={t("accessHelp")}
      />
      <div className="flex min-w-0 flex-col gap-2">
        <Switch
          checked={pause}
          onCheckedChange={setPause}
          label={t("pause")}
          data-force-focus
        />
        <Switch
          checked
          onCheckedChange={() => {}}
          label={`${t("alert")} (${s("disabled")})`}
          disabled
        />
        <Switch
          checked={false}
          onCheckedChange={() => {}}
          label={t("alertLocked")}
          disabled
          disabledReason={t("alertLockedReason")}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-4">
        <SegmentedControl
          label={t("interval")}
          data-testid="gallery-segments-interval"
          options={[
            { value: "15m", label: t("every15") },
            { value: "hourly", label: t("hourly") },
            { value: "daily", label: t("daily") },
            {
              value: "realtime",
              label: t("longIntervals.realtime"),
              disabled: true,
            },
          ]}
          value={interval}
          onValueChange={setSyncInterval}
        />
        <SegmentedControl
          label={t("interval")}
          options={[
            { value: "15m", label: t("every15") },
            { value: "hourly", label: t("hourly") },
            { value: "daily", label: t("daily") },
          ]}
          defaultValue="hourly"
          error={t("intervalError")}
        />
        <SegmentedControl
          label={`${t("interval")} (${s("disabled")})`}
          options={[
            { value: "15m", label: t("every15") },
            { value: "hourly", label: t("hourly") },
          ]}
          value="hourly"
          onValueChange={() => {}}
          disabled
        />
        <RadioGroup
          label={`${t("access")} (${s("disabled")})`}
          options={[
            { value: "everyone", label: t("everyone") },
            { value: "admins", label: t("admins") },
          ]}
          value="admins"
          onValueChange={() => {}}
          disabled
        />
      </div>
    </div>
  );
}

/**
 * Read-only: every choice control and the Select, uncontrolled
 * (defaultValue / defaultChecked), as a restricted role sees settings.
 */
export function ReadOnlyStates() {
  const t = useText();
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-4">
        <Field label={t("provider")}>
          <Select
            options={[
              { value: "stripe", label: t("stripe") },
              { value: "play", label: t("play") },
            ]}
            defaultValue="stripe"
            name="provider"
            readOnly
          />
        </Field>
        <SegmentedControl
          label={t("interval")}
          options={[
            { value: "15m", label: t("every15") },
            { value: "hourly", label: t("hourly") },
            { value: "daily", label: t("daily") },
          ]}
          defaultValue="hourly"
          name="interval"
          readOnly
        />
        <Switch
          defaultChecked
          name="alert"
          label={t("alert")}
          description={t("alertDescription")}
          readOnly
        />
      </div>
      <div className="flex min-w-0 flex-col">
        <Checkbox
          defaultChecked
          name="archived"
          label={t("archived")}
          readOnly
        />
        <Checkbox name="weekly" label={t("weekly")} readOnly />
        <RadioGroup
          label={t("access")}
          options={[
            { value: "everyone", label: t("everyone") },
            { value: "admins", label: t("admins") },
          ]}
          defaultValue="admins"
          name="access"
          readOnly
        />
      </div>
    </div>
  );
}

/** Long labels, help, errors and options in a narrow box. */
export function LongText() {
  const t = useText();
  const common = useT("common");
  const s = useT("gallery.states");
  const [on, setOn] = useState(true);
  const [interval, setSyncInterval] = useState("quarter");
  const [checked, setChecked] = useState(false);
  return (
    <GalleryNarrow label={s("narrow")}>
      <Field
        label={t("longLabel")}
        description={t("longHelp")}
        className="w-full"
      >
        <Input defaultValue={t("nameValue")} autoComplete="off" />
      </Field>
      <Field
        label={t("apiKey")}
        optionalLabel={t("optional")}
        error={t("longError")}
        className="w-full"
      >
        <SecretInput
          defaultValue={FAKE_API_KEY}
          revealLabel={common("showSecret", { label: t("apiKey") })}
        />
      </Field>
      <Field label={t("provider")} className="w-full">
        <Select
          options={[{ value: "play", label: t("longSelected") }]}
          value="play"
          onValueChange={() => {}}
        />
      </Field>
      <SegmentedControl
        label={t("interval")}
        options={[
          { value: "realtime", label: t("longIntervals.realtime") },
          { value: "quarter", label: t("longIntervals.quarter") },
          { value: "nightly", label: t("longIntervals.nightly") },
        ]}
        value={interval}
        onValueChange={setSyncInterval}
        className="w-full"
      />
      <Switch
        checked={on}
        onCheckedChange={setOn}
        label={t("longLabel")}
        description={t("longHelp")}
        className="w-full"
      />
      <Checkbox
        checked={checked}
        onCheckedChange={setChecked}
        label={t("longLabel")}
      />
    </GalleryNarrow>
  );
}

/** IANA identifiers: data, not text. */
const TIME_ZONES = [
  "Africa/Johannesburg",
  "America/Argentina/Buenos_Aires",
  "America/Los_Angeles",
  "America/New_York",
  "America/Sao_Paulo",
  "Asia/Kolkata",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
  "Europe/Berlin",
  "Europe/Lisbon",
  "Europe/London",
  "Europe/Zurich",
  "Pacific/Auckland",
  "UTC",
] as const;

/** A Select with many options, snapped open by the visual check. */
export function TimeZoneSelect() {
  const t = useText();
  const [zone, setZone] = useState<string | null>("Europe/Berlin");
  return (
    <div className="w-full max-w-80">
      <Field label={t("timeZone")} description={t("timeZoneHelp")}>
        <Select
          options={TIME_ZONES.map((value) => ({
            value,
            label: value,
            // One unavailable option, to show the state.
            disabled: value === "Asia/Tokyo",
          }))}
          value={zone}
          onValueChange={setZone}
        />
      </Field>
    </div>
  );
}

/**
 * Searchable choices (Combobox): a dataset among many, two of the same
 * name told apart by their source on a second line, and a multiple
 * choice of columns. The visual check opens the first and searches it.
 */
export function SearchableChoices() {
  const t = useText();
  const [dataset, setDataset] = useState<string | null>("visitors-web");
  const [columns, setColumns] = useState<string[]>(["day", "country"]);
  const sources = {
    web: t("searchable.website"),
    shop: t("searchable.shop"),
    manual: t("searchable.manual"),
  };
  const datasets = [
    ["visitors-web", t("searchable.visitors"), sources.web],
    ["visitors-shop", t("searchable.visitors"), sources.shop],
    ["orders", t("searchable.orders"), sources.shop],
    ["refunds", t("searchable.refunds"), sources.shop],
    ["sessions", t("searchable.sessions"), sources.web],
    ["targets", t("searchable.targets"), sources.manual],
  ].map(([value, label, description]) => ({
    value: value!,
    label: label!,
    description: description!,
  }));
  const fields = (["day", "country", "store", "units", "revenue"] as const).map(
    (value) => ({ value, label: t(`searchable.columns.${value}`) }),
  );
  return (
    <div className="flex w-full max-w-80 flex-col gap-5">
      <Field label={t("searchable.dataset")}>
        <Combobox
          options={datasets}
          value={dataset}
          onValueChange={setDataset}
          searchLabel={t("searchable.searchDatasets")}
          emptyLabel={t("searchable.noDataset")}
        />
      </Field>
      <Field label={t("searchable.keyColumns")}>
        <Combobox
          multiple
          options={fields}
          value={columns}
          onValueChange={setColumns}
          summary={t("searchable.chosen", {
            count: columns.length,
            total: fields.length,
          })}
          selectShownLabel={t("searchable.selectShown")}
          clearShownLabel={t("searchable.clearShown")}
          searchLabel={t("searchable.searchColumns")}
          emptyLabel={t("searchable.noColumn")}
        />
      </Field>
      <Field
        label={t("searchable.otherDataset")}
        error={t("searchable.required")}
      >
        <Combobox
          options={datasets}
          value={null}
          onValueChange={() => {}}
          placeholder={t("searchable.choose")}
          searchLabel={t("searchable.searchDatasets")}
          emptyLabel={t("searchable.noDataset")}
        />
      </Field>
      <Field label={t("searchable.source")}>
        <Combobox
          options={datasets}
          value="orders"
          onValueChange={() => {}}
          disabled
          searchLabel={t("searchable.searchDatasets")}
          emptyLabel={t("searchable.noDataset")}
        />
      </Field>
    </div>
  );
}

/** The pretend server's stores: invented, numbered 1 to 5,000. */
const STORE_COUNT = 5000;
const REMOTE_PAGE = 100;
/** A slow network, so "Searching…" shows. */
const REMOTE_DELAY_MS = 400;

/**
 * The Combobox with a caller's search, as a screen's scope field uses
 * it (useFilterValues): 5,000 invented stores on a pretend server (a
 * timer stands in for the request), searched as typed in, 100 at a time
 * with "Show 100 more", a typed value that is not in the list taken as
 * it is. A search containing "fail" fails once, to show the retry.
 */
export function RemoteChoices() {
  const t = useText();
  const [search, setSearch] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [shown, setShown] = useState<{ value: string; label: string }[]>([]);
  const [total, setTotal] = useState(0);
  /** Reading a new search (its answer replaces the rows) or a page. */
  const [reading, setReading] = useState<"search" | "page" | null>("search");
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const failedOnce = useRef(false);
  const request = useRef(0);

  /** The pretend server: the stores whose name contains the search. */
  const answer = (text: string, offset: number) => {
    const words = text.trim().toLocaleLowerCase();
    const matches: { value: string; label: string }[] = [];
    for (let number = 1; number <= STORE_COUNT; number++) {
      const label = t("remote.store", { number: String(number) });
      if (label.toLocaleLowerCase().includes(words))
        matches.push({ value: `store-${number}`, label });
    }
    return {
      page: matches.slice(offset, offset + REMOTE_PAGE),
      total: matches.length,
    };
  };

  /** One request; a newer one makes its answer stale. */
  const send = (text: string, offset: number) => {
    const id = ++request.current;
    setReading(offset === 0 ? "search" : "page");
    setFailed(false);
    const timer = setTimeout(() => {
      if (id !== request.current) return;
      if (/fail/i.test(text) && !failedOnce.current) {
        failedOnce.current = true;
        setFailed(true);
        setReading(null);
        return;
      }
      const { page, total } = answer(text, offset);
      setShown((before) => (offset === 0 ? page : [...before, ...page]));
      setTotal(total);
      setReading(null);
    }, REMOTE_DELAY_MS);
    return () => clearTimeout(timer);
  };

  useEffect(() => send(search, 0), [search, attempt]);

  // A new object per press: the same offset after a new search loads too.
  const [more, setMore] = useState<{ offset: number } | null>(null);
  useEffect(
    () => (more === null ? undefined : send(search, more.offset)),
    [more],
  );

  return (
    <div className="flex w-full max-w-80 flex-col gap-5">
      <Field label={t("remote.stores")} description={t("remote.help")}>
        <Combobox
          multiple
          options={shown}
          value={chosen}
          onValueChange={setChosen}
          summary={t("remote.chosen", { count: chosen.length })}
          selectShownLabel={t("remote.selectShown")}
          clearShownLabel={t("remote.clearShown")}
          searchLabel={t("remote.search")}
          emptyLabel={t("remote.none")}
          search={{ value: search, onValueChange: setSearch }}
          loading={reading === "search"}
          loadingLabel={t("remote.loading")}
          statusLabel={t("remote.shown", {
            shown: String(shown.length),
            total,
          })}
          more={
            shown.length < total
              ? {
                  label: t("remote.more"),
                  onLoad: () => setMore({ offset: shown.length }),
                  loading: reading === "page",
                }
              : undefined
          }
          loadError={
            failed
              ? {
                  label: t("remote.failed"),
                  retryLabel: t("remote.retry"),
                  onRetry: () => setAttempt((value) => value + 1),
                }
              : undefined
          }
          createOption={(text) =>
            text.trim() ? { value: text.trim(), label: text.trim() } : null
          }
          createLabel={(label) => t("remote.use", { value: label })}
        />
      </Field>
    </div>
  );
}

/**
 * Options under their group's label, and a list that failed to load: a
 * theme chosen among built-in and custom ones (Select groups), the
 * projects that could not be read (Select's load error, with its retry),
 * and a source among models and tables, each with its connector's mark
 * (Combobox groups with leading marks), as the Studio's inspector uses
 * them.
 */
export function GroupedChoices() {
  const t = useText();
  const [theme, setTheme] = useState<string | null>("brand");
  const [project, setProject] = useState<string | null>(null);
  const [source, setSource] = useState<string | null>("orders");
  // Connector names are names, not words: the same in every language.
  const mark = (name: string) => <ConnectorMark name={name} />;
  const website = t("grouped.website");
  const shop = t("grouped.shop");
  const manual = t("grouped.manual");
  return (
    <div className="grid min-w-0 grid-cols-1 gap-x-10 gap-y-5 compact:grid-cols-2">
      <Field label={t("grouped.theme")}>
        <Select
          options={[
            {
              value: "light",
              label: t("grouped.light"),
              group: t("grouped.builtIn"),
            },
            {
              value: "dark",
              label: t("grouped.dark"),
              group: t("grouped.builtIn"),
            },
            {
              value: "contrast",
              label: t("grouped.contrast"),
              group: t("grouped.builtIn"),
            },
            {
              value: "brand",
              label: t("grouped.brand"),
              group: t("grouped.custom"),
            },
            {
              value: "night",
              label: t("grouped.night"),
              group: t("grouped.custom"),
            },
          ]}
          value={theme}
          onValueChange={setTheme}
        />
      </Field>
      <Field label={t("grouped.project")}>
        <Select
          options={[{ value: "none", label: t("grouped.noProject") }]}
          value={project}
          onValueChange={setProject}
          placeholder={t("grouped.noProject")}
          loadError={{
            label: t("grouped.projectsFailed"),
            retryLabel: t("grouped.retry"),
            // The gallery has nothing to read again.
            onRetry: () => {},
          }}
        />
      </Field>
      <Field label={t("grouped.source")}>
        <Combobox
          options={[
            {
              value: "sales",
              label: t("grouped.sales"),
              description: shop,
              group: t("grouped.models"),
              leading: mark("Northwind Shop"),
            },
            {
              value: "traffic",
              label: t("grouped.traffic"),
              description: website,
              group: t("grouped.models"),
              leading: mark("Web Stats"),
            },
            {
              value: "orders",
              label: t("grouped.orders"),
              description: t("grouped.prepared"),
              group: t("grouped.tables"),
              leading: mark("Northwind Shop"),
            },
            {
              value: "targets",
              label: t("grouped.targets"),
              description: manual,
              group: t("grouped.tables"),
              leading: mark("Table Upload"),
            },
          ]}
          value={source}
          onValueChange={setSource}
          searchLabel={t("grouped.searchSources")}
          emptyLabel={t("grouped.noSource")}
        />
      </Field>
    </div>
  );
}
