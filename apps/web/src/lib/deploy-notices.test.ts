import { describe, expect, it, vi } from "vitest";

import { webTranslator } from "@/lib/i18n/catalogs";

import { deployNotices } from "./deploy-notices";

describe("deployNotices", () => {
  it("reloading is progress, waiting is sticky info with Reload now", () => {
    const reloadNow = vi.fn();
    const { reloading, waiting } = deployNotices(
      webTranslator("en", "shell"),
      reloadNow,
    );
    expect(reloading).toEqual({
      kind: "progress",
      title: "A new version of netrics is ready. Reloading …",
    });
    expect(reloading.sticky).toBeUndefined();
    expect(waiting.kind).toBe("info");
    expect(waiting.sticky).toBe(true);
    expect(waiting.title).toBe(
      "A new version is ready. It loads with your next page.",
    );
    expect(waiting.action?.label).toBe("Reload now");
    expect(reloadNow).not.toHaveBeenCalled();
    waiting.action?.onAction();
    expect(reloadNow).toHaveBeenCalledOnce();
  });

  it("is worded in German", () => {
    const { reloading, waiting } = deployNotices(
      webTranslator("de", "shell"),
      () => {},
    );
    expect(reloading.title).toBe(
      "Eine neue Version von netrics ist da. Wird neu geladen …",
    );
    expect(waiting.title).toBe(
      "Eine neue Version ist da. Sie lädt mit deiner nächsten Seite.",
    );
    expect(waiting.action?.label).toBe("Jetzt neu laden");
  });
});
