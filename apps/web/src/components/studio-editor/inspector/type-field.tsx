"use client";

import { Combobox } from "@netrics/ui/components/combobox";
import { Field } from "@netrics/ui/components/field";
import { Icon } from "@netrics/ui/components/icon";

import { useLocale, useT } from "@/lib/i18n/client";
import { widgetTypeName } from "@/lib/studio-document";

import type { WidgetPanelProps } from "./fields/widget-fields-props";
import { useTypeChange } from "./use-type-change";

/*
 * The widget's type (spec "The widget inspector", "Type"; web UI
 * redesign, stage 5, Task 13): the first field of the Data or Content
 * tab, a Combobox of the 16 types. A type the widget cannot become is a
 * disabled option whose description is its own reason ("Needs a
 * published model"), so each reason sits under its type. Choosing one
 * runs today's type change (`useTypeChange`: the sequence token, the rows
 * consent, the proposed mappings), unchanged.
 */
export function TypeField(props: WidgetPanelProps & { id?: string }) {
  const { widget } = props;
  const locale = useLocale();
  const t = useT("studio.widgetPanel");
  const inspector = useT("studio.inspector");
  const { options, changeType, sequence, dialog } = useTypeChange(props);
  return (
    <>
      {dialog}
      <Field label={t("type")}>
        <Combobox
          {...(props.id ? { id: props.id } : {})}
          value={widget.type}
          onValueChange={(value) => {
            const option = options.find((entry) => entry.type === value);
            if (option && "widget" in option.made) void changeType(option.made);
            else sequence.next();
          }}
          options={options.map(({ type, made }) => {
            const blocked = type !== widget.type && "reason" in made;
            return {
              value: type,
              label: widgetTypeName(type, locale),
              leading: <Icon name={`widget-${type}`} size={16} />,
              ...(blocked && "reason" in made
                ? { disabled: true, description: made.reason }
                : {}),
            };
          })}
          searchLabel={inspector("typeSearch")}
          emptyLabel={inspector("typeNone")}
        />
      </Field>
    </>
  );
}
