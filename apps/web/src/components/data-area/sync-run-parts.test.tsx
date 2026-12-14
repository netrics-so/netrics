import { describe, expect, it } from "vitest";

import { renderI18n } from "@/lib/i18n/test-render";

import {
  errorContent,
  errorText,
  resultOf,
  SyncRunResultChip,
  useDuration,
  useErrorParts,
  type ErrorParts,
} from "./sync-run-parts";

// The words every runs table of the Data area shares (Sync health, a
// source's Overview and its Sync tab): results, durations and errors.

function Probe({
  run,
}: {
  run: {
    status: "running" | "succeeded" | "failed" | "continued";
    startedAt: string;
    finishedAt: string | null;
    errorClass: "auth" | "transient" | "rate_limited" | null;
    errorMessage: string | null;
    errorCode?: string | null;
  };
}) {
  const parts = useErrorParts()(run);
  const took = useDuration()(run);
  return (
    <>
      <SyncRunResultChip run={run} />|{took ?? "running"}|{errorText(parts)}|
      {errorContent(parts)}
    </>
  );
}

const run = (overrides: Partial<Parameters<typeof Probe>[0]["run"]> = {}) => ({
  status: "succeeded" as const,
  startedAt: "2026-12-10T10:00:00Z",
  finishedAt: "2026-12-10T10:04:05Z",
  errorClass: null,
  errorMessage: null,
  ...overrides,
});

describe("sync run parts", () => {
  it("reads a continued run as succeeded", () => {
    expect(resultOf({ status: "continued" })).toBe("succeeded");
    expect(resultOf({ status: "failed" })).toBe("failed");
    expect(renderI18n(<Probe run={run({ status: "continued" })} />)).toContain(
      "Succeeded",
    );
  });

  it("reads a rate-limited run as no failure, like Sync health's tiles (#781)", () => {
    const limited = {
      status: "failed" as const,
      errorClass: "rate_limited" as const,
    };
    expect(resultOf(limited)).toBe("rateLimited");
    expect(resultOf({ status: "failed", errorClass: "transient" })).toBe(
      "failed",
    );
    const english = renderI18n(
      <Probe
        run={run({
          status: "failed",
          errorClass: "rate_limited",
          errorMessage: "Too many requests",
        })}
      />,
    );
    expect(english).toContain("Limit reached");
    expect(english).not.toContain("Failed");
    expect(
      renderI18n(
        <Probe run={run({ status: "failed", errorClass: "rate_limited" })} />,
        "de",
      ),
    ).toContain("Limit erreicht");
  });

  it("says how long a run took, and nothing while it runs", () => {
    expect(renderI18n(<Probe run={run()} />)).toContain("|4 min 5 s|");
    expect(
      renderI18n(<Probe run={run({ status: "running", finishedAt: null })} />),
    ).toContain("|running|");
  });

  it("marks the provider's English words in German, and translates a known reason", () => {
    const german = renderI18n(
      <Probe
        run={run({
          status: "failed",
          errorClass: "transient",
          errorMessage: "Vercel is not answering right now (503).",
        })}
      />,
      "de",
    );
    expect(german).toContain(
      '<span lang="en">Vercel is not answering right now (503).</span>',
    );
    expect(german).toContain("Fehlgeschlagen");
    const english = renderI18n(
      <Probe
        run={run({
          status: "failed",
          errorClass: "transient",
          errorMessage: "Vercel is not answering right now (503).",
        })}
      />,
    );
    expect(english).not.toContain('lang="en"');
    // A rate limit says all in its class.
    const parts: ErrorParts = {
      label: "Provider limit reached, continuing after the reset",
      reason: null,
      english: false,
    };
    expect(errorText(parts)).toBe(parts.label);
    expect(errorText(null)).toBe("");
    expect(errorContent(null)).toBe("—");
  });
});
