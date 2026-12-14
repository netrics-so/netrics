import { Button } from "@netrics/ui/components/button";
import { Card, CardLink } from "@netrics/ui/components/card";
import { CodeBlock } from "@netrics/ui/components/code-block";
import { Icon } from "@netrics/ui/components/icon";
import { KeyValueList } from "@netrics/ui/components/key-value-list";
import { StatusChip } from "@netrics/ui/components/status-chip";
import Link from "next/link";

import { getT } from "@/lib/i18n/server";

import { GalleryGroup, GallerySection } from "../section";
import { FormatOptions, SignInOptions } from "./cards-examples";

/** Sample data, not text: the same in every language. */
const SECRET = `whsec_${"9fQ2xL7mVb4KpR8tZc1N".repeat(10)}`;

const EVENT = JSON.stringify(
  {
    id: "evt_3PqR8tZc1N9fQ2xL",
    type: "invoice.payment_succeeded",
    created: 1764892800,
    livemode: false,
    data: {
      object: {
        id: "in_1PqR8tZc1N9fQ2xL7mVb4KpR",
        customer: "cus_Q2xL7mVb4KpR8t",
        amount_paid: 4900,
        currency: "eur",
        description: `Subscription renewal for workspace analytics, billed monthly. ${"Line item details ".repeat(6).trim()}`,
        lines: [
          { price: "price_monthly_pro", quantity: 1, amount: 4900 },
          { price: "price_extra_seat", quantity: 0, amount: 0 },
        ],
      },
    },
  },
  null,
  2,
);

const PUBLIC_KEY = [
  "-----BEGIN PUBLIC KEY-----",
  "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAu1SU1LfVLPHCozMxH2Mo",
  "4lgOEePzNm0tRgeLezV6ffAt0gunVTLw7onLRnrq0/IzW7yWR7QkrmBL7jTKEn5u",
  "+qKhbwKfBstIs+bMY2Zkp18gnTxKLxoS2tFczGkPLPgizskuemMghRniWaoLcyeh",
  "-----END PUBLIC KEY-----",
].join("\n");

/**
 * Card in its three forms (panel, link, option), KeyValueList and
 * CodeBlock: the building blocks of the Data area's detail pages, the
 * connector grid of "Add source" and settings panels.
 */
export async function CardsSection() {
  const t = await getT("gallery.cards");
  const facts = [
    { id: "account", term: t("factsAccount"), value: t("factsAccountValue") },
    { id: "id", term: t("factsId"), value: t("factsIdValue") },
    {
      id: "region",
      term: t("factsRegion"),
      value: t("factsRegionValue"),
      description: t("factsRegionDescription"),
    },
    {
      id: "connected",
      term: t("factsConnected"),
      value: t("factsConnectedValue"),
    },
    // In two columns the last row's left cell (the secret) is the taller.
    { id: "secret", term: t("factsToken"), value: SECRET },
    {
      id: "currency",
      term: t("factsCurrency"),
      value: t("factsCurrencyValue"),
    },
  ];
  return (
    <GallerySection name="cards" heading={t("heading")}>
      <GalleryGroup label={t("panels")}>
        <div className="grid min-w-0 gap-4 compact:grid-cols-2">
          <Card title={t("plainTitle")} description={t("plainDescription")}>
            <p className="m-0 text-sm text-ink">{t("plainBody")}</p>
          </Card>
          <Card
            title={t("actionsTitle")}
            description={t("actionsDescription")}
            actions={
              <Button size="small" variant="secondary" icon="pencil">
                {t("edit")}
              </Button>
            }
            footer={
              <>
                <Button variant="ghost">{t("cancel")}</Button>
                <Button>{t("save")}</Button>
              </>
            }
          >
            <p className="m-0 text-sm break-words text-ink">
              {t("actionsBody")}
            </p>
          </Card>
          <div className="compact:col-span-2">
            <Card
              tone="danger"
              title={t("dangerTitle")}
              description={t("dangerDescription")}
              footer={
                <Button variant="danger" icon="trash">
                  {t("disconnect")}
                </Button>
              }
            />
          </div>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("links")}>
        <ul
          aria-label={t("linksLabel")}
          className="m-0 grid min-w-0 list-none grid-cols-1 gap-3 p-0 phone:grid-cols-2 wide:grid-cols-3"
        >
          <li className="min-w-0">
            <CardLink
              render={<Link href="/gallery" />}
              icon={<Icon name="database" size={20} />}
              title={t("stripe")}
              description={t("stripeDescription")}
              trailing={<StatusChip tone="ok">{t("connected")}</StatusChip>}
            />
          </li>
          <li className="min-w-0">
            <CardLink
              render={<Link href="/gallery" />}
              icon={<Icon name="screen" size={20} />}
              title={t("appStore")}
              description={t("appStoreDescription")}
              badges={<StatusChip tone="ok">{t("connected")}</StatusChip>}
            />
          </li>
          <li className="min-w-0">
            <CardLink
              render={<Link href="/gallery" />}
              icon={<Icon name="activity" size={20} />}
              title={t("play")}
              description={t("playDescription")}
            />
          </li>
          <li className="min-w-0">
            <CardLink
              render={<Link href="/gallery" />}
              icon={<Icon name="api" size={20} />}
              title={t("custom")}
              description={t("customDescription")}
            />
          </li>
          <li className="min-w-0">
            <CardLink
              render={<Link href="/gallery" />}
              icon={<Icon name="table" size={20} />}
              title={t("long")}
              description={t("longDescription")}
              clampDescription
            />
          </li>
          <li className="min-w-0">
            <CardLink
              render={<Link href="/gallery" />}
              icon={<Icon name="goal" size={20} />}
              title={t("locked")}
              description={t("lockedDescription")}
              disabled
              disabledReason={t("lockedReason")}
            />
          </li>
        </ul>
      </GalleryGroup>
      <GalleryGroup label={t("options")}>
        <SignInOptions />
      </GalleryGroup>
      <GalleryGroup label={t("formats")}>
        <FormatOptions />
      </GalleryGroup>
      <GalleryGroup label={t("facts")}>
        <div className="grid min-w-0 gap-4">
          <Card title={t("oneColumn")} as="div">
            <KeyValueList items={facts.slice(0, 4)} />
          </Card>
          <Card title={t("twoColumns")} as="div">
            <KeyValueList items={facts} columns={2} />
          </Card>
        </div>
      </GalleryGroup>
      <GalleryGroup label={t("code")}>
        <div className="grid min-w-0 gap-4 narrow:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] narrow:items-start">
          <CodeBlock
            code={EVENT}
            label={t("codeLabel")}
            copyLabel={t("copy")}
            copiedLabel={t("copied")}
            copyFailedLabel={t("copyFailed")}
            maxHeight="small"
          />
          <CodeBlock
            code={PUBLIC_KEY}
            label={t("keyLabel")}
            copyLabel={t("copy")}
            copiedLabel={t("copied")}
            copyFailedLabel={t("copyFailed")}
            maxHeight="none"
          />
        </div>
      </GalleryGroup>
    </GallerySection>
  );
}
