import { getT } from "@/lib/i18n/server";

import { GallerySection } from "../section";
import { InlineMessageStates } from "./inline-message-examples";

/**
 * InlineMessage in its three tones, with and without its icon and an
 * action, and a long message in a narrow box; Field's and ColorField's
 * warning; MediaField empty, with an image and with an error.
 */
export async function InlineMessageSection() {
  const t = await getT("gallery.inlineMessage");
  return (
    <GallerySection name="inline-message" heading={t("heading")}>
      <InlineMessageStates />
    </GallerySection>
  );
}
