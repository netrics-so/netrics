"use client";

import { BUILTIN_THEMES } from "@netrics/domain";
import { Button } from "@netrics/ui/components/button";
import { ColorField } from "@netrics/ui/components/color-field";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";
import { InlineMessage } from "@netrics/ui/components/inline-message";
import { Input } from "@netrics/ui/components/input";
import { MediaField } from "@netrics/ui/components/media-field";
import { Truncate } from "@netrics/ui/components/truncate";
import { useState, type ReactNode } from "react";

import { useT } from "@/lib/i18n/client";

import sample from "../sample-avatar.svg";
import { GalleryGroup, GalleryNarrow, GalleryState } from "../section";

/*
 * The inline message's examples. Client components: an action takes a
 * handler (inert here), and a ColorField is controlled.
 */

/** Gallery examples are inert: an action does nothing. */
const inert = () => {};

/** Examples in two columns from the compact width up. */
function GalleryStates({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-w-0 gap-x-6 gap-y-5 compact:grid-cols-2">
      {children}
    </div>
  );
}

function Tones() {
  const t = useT("gallery.inlineMessage");
  return (
    <GalleryStates>
      <GalleryState caption={t("muted")}>
        <InlineMessage tone="muted">{t("note")}</InlineMessage>
      </GalleryState>
      <GalleryState caption={t("mutedIcon")}>
        <InlineMessage tone="muted" icon>
          {t("note")}
        </InlineMessage>
      </GalleryState>
      <GalleryState caption={t("mutedAction")}>
        <InlineMessage
          tone="muted"
          action={{ label: t("loadMore"), onAction: inert }}
        >
          {t("noteMore")}
        </InlineMessage>
      </GalleryState>
      <GalleryState caption={t("warn")}>
        <InlineMessage tone="warn">{t("warning")}</InlineMessage>
      </GalleryState>
      <GalleryState caption={t("warnAction")}>
        <InlineMessage
          tone="warn"
          action={{ label: t("chooseAnother"), onAction: inert }}
        >
          {t("warning")}
        </InlineMessage>
      </GalleryState>
      <GalleryState caption={t("bad")}>
        <InlineMessage tone="bad">{t("error")}</InlineMessage>
      </GalleryState>
      <GalleryState caption={t("badAction")}>
        <InlineMessage
          tone="bad"
          action={{ label: t("tryAgain"), onAction: inert }}
        >
          {t("error")}
        </InlineMessage>
      </GalleryState>
    </GalleryStates>
  );
}

function ColorWarning() {
  const t = useT("gallery.inlineMessage");
  // Colours are data: the light dashboard theme's muted text, whose
  // contrast as an accent is only fair.
  const [value, setValue] = useState(BUILTIN_THEMES.light.tokens.muted);
  return (
    <ColorField
      label={t("accent")}
      value={value}
      onValueChange={setValue}
      pickerLabel={t("pick", { label: t("accent") })}
      invalidLabel={t("invalid")}
      warning={t("contrastWarning")}
    />
  );
}

function Media() {
  const t = useT("gallery.inlineMessage");
  return (
    <GalleryStates>
      <GalleryState caption={t("empty")}>
        <div className="w-full">
          <MediaField
            label={t("logo")}
            preview={<Icon name="image" size={20} />}
            summary={<InlineMessage tone="muted">{t("none")}</InlineMessage>}
            actions={
              <Button variant="secondary" size="small">
                {t("choose")}
              </Button>
            }
          />
        </div>
      </GalleryState>
      <GalleryState caption={t("filled")}>
        <div className="w-full">
          <MediaField
            label={t("background")}
            description={t("mediaDescription")}
            preview={<img src={sample.src} alt="" />}
            summary={
              <>
                <Truncate>{t("imageName")}</Truncate>
                <span>{t("imageSize")}</span>
              </>
            }
            actions={
              <>
                <Button variant="secondary" size="small">
                  {t("change")}
                </Button>
                <Button variant="ghost" size="small">
                  {t("remove")}
                </Button>
              </>
            }
          />
        </div>
      </GalleryState>
      <GalleryState caption={t("failed")}>
        <div className="w-full">
          <MediaField
            label={t("background")}
            error={t("uploadError")}
            preview={<img src={sample.src} alt="" />}
            summary={
              <>
                <Truncate>{t("imageName")}</Truncate>
                <span>{t("imageSize")}</span>
              </>
            }
            actions={
              <>
                <Button variant="secondary" size="small">
                  {t("change")}
                </Button>
                <Button variant="ghost" size="small">
                  {t("remove")}
                </Button>
              </>
            }
          />
        </div>
      </GalleryState>
    </GalleryStates>
  );
}

export function InlineMessageStates() {
  const t = useT("gallery.inlineMessage");
  const s = useT("gallery.states");
  return (
    <>
      <GalleryGroup label={t("tones")}>
        <Tones />
      </GalleryGroup>
      <GalleryNarrow label={s("narrow")}>
        <InlineMessage
          tone="bad"
          action={{ label: t("tryAgain"), onAction: inert }}
        >
          {t("long")}
        </InlineMessage>
      </GalleryNarrow>
      <GalleryGroup label={t("narrowAction")}>
        {/* The Studio's compact rail: 64 px for its note and the action,
            whose words wrap rather than run past the column; a single
            word wider than the column (an error is never hyphenated)
            breaks inside itself. */}
        <div className="w-fit rounded-control border border-dashed border-line-strong p-2">
          <div className="flex w-16 flex-col gap-3">
            <InlineMessage
              tone="muted"
              action={{ label: t("switchFormat"), onAction: inert }}
            >
              {t("primaryNote")}
            </InlineMessage>
            <InlineMessage
              tone="bad"
              action={{ label: t("troubleshoot"), onAction: inert }}
            >
              {t("notConnected")}
            </InlineMessage>
          </div>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("inFields")}>
        <GalleryStates>
          <GalleryState caption={t("fieldWarning")}>
            <div className="w-full">
              <Field label={t("fieldLabel")} warning={t("fieldWarningText")}>
                <Input defaultValue={t("fieldValue")} />
              </Field>
            </div>
          </GalleryState>
          <GalleryState caption={t("colorWarning")}>
            <div className="w-full">
              <ColorWarning />
            </div>
          </GalleryState>
        </GalleryStates>
      </GalleryGroup>
      <GalleryGroup label={t("media")}>
        <Media />
      </GalleryGroup>
    </>
  );
}
