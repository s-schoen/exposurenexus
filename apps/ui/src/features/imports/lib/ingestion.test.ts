import { describe, expect, it } from "vitest";

import {
  describeIngestionFailure,
  formatFileSize,
  formatIngestionTitle,
  getIngestionStuckAt,
  INGESTION_STUCK_AFTER_MS,
  shouldPollIngestion,
  summarizeIngestionOutcome,
} from "@/features/imports/lib/ingestion.ts";
import { buildIngestion, buildIngestionCounts } from "@/mocks/fixtures/index.ts";

describe("formatIngestionTitle", () => {
  it("uses the file name, or the scanner for an ingestion without an import source", () => {
    expect(formatIngestionTitle(buildIngestion({ importSource: null, source: "kics" }))).toBe(
      "KICS import",
    );
    expect(
      formatIngestionTitle(buildIngestion({ importSource: null, source: "legacy-tool" })),
    ).toBe("legacy-tool import");
    expect(
      formatIngestionTitle(
        buildIngestion({
          importSource: {
            id: "b0000000-0000-4000-8000-0000000000aa",
            originalFilename: "trivy.json",
            sizeBytes: 1,
            mimeType: null,
          },
        }),
      ),
    ).toBe("trivy.json");
  });
});

describe("describeIngestionFailure", () => {
  it("explains a parse failure with the scanner's name", () => {
    expect(
      describeIngestionFailure({ source: "semgrep", failureCode: "ingestion.parse_failed" }),
    ).toEqual({
      message: "The file couldn't be read as Semgrep output.",
      summary: "Couldn't read file",
      unknownCode: null,
    });
  });

  it("keeps an unknown code next to a generic sentence", () => {
    expect(describeIngestionFailure({ source: "trivy", failureCode: "ingestion.boom" })).toEqual({
      message: "The import failed for an unexpected reason.",
      summary: "Import failed",
      unknownCode: "ingestion.boom",
    });
  });
});

describe("summarizeIngestionOutcome", () => {
  it.each([
    [buildIngestion({ status: "pending" }), "Processing…", null],
    [
      buildIngestion({ status: "failed", failureCode: "ingestion.parse_failed" }),
      "Couldn't read file",
      null,
    ],
    [buildIngestion({ status: "completed" }), "—", null],
    [
      buildIngestion({
        status: "completed",
        counts: buildIngestionCounts({ createdFindings: 10, updatedFindings: 30 }),
      }),
      "10 new · 30 updated",
      null,
    ],
    [
      buildIngestion({
        status: "completed",
        counts: buildIngestionCounts({ unresolvedAssets: 12, unresolvedFindings: 8 }),
      }),
      "0 new · 0 updated",
      20,
    ],
  ])("summarizes %#", (ingestion, summary, unresolved) => {
    expect(summarizeIngestionOutcome(ingestion)).toEqual({ summary, unresolved });
  });
});

describe("getIngestionStuckAt", () => {
  it("is ten minutes after creation while pending, and null once finished", () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");

    expect(getIngestionStuckAt({ status: "pending", createdAt })).toBe(
      createdAt.getTime() + INGESTION_STUCK_AFTER_MS,
    );
    expect(getIngestionStuckAt({ status: "completed", createdAt })).toBeNull();
    expect(getIngestionStuckAt({ status: "failed", createdAt })).toBeNull();
  });
});

describe("shouldPollIngestion", () => {
  it("polls a pending ingestion until it counts as stuck, and never a finished one", () => {
    const createdAt = new Date("2026-01-01T00:00:00.000Z");
    const stuckAt = createdAt.getTime() + INGESTION_STUCK_AFTER_MS;

    expect(shouldPollIngestion({ status: "pending", createdAt }, stuckAt)).toBe(true);
    expect(shouldPollIngestion({ status: "pending", createdAt }, stuckAt + 1)).toBe(false);
    expect(shouldPollIngestion({ status: "completed", createdAt }, createdAt.getTime())).toBe(
      false,
    );
    expect(shouldPollIngestion({ status: "failed", createdAt }, createdAt.getTime())).toBe(false);
  });
});

describe("formatFileSize", () => {
  it.each([
    [0, "0 B"],
    [912, "912 B"],
    [1024, "1 KB"],
    [6210, "6.1 KB"],
    [184_320, "180 KB"],
    [5 * 1024 * 1024, "5 MB"],
    [3 * 1024 ** 4, "3072 GB"],
  ])("formats %d bytes as %s", (bytes, expected) => {
    expect(formatFileSize(bytes)).toBe(expected);
  });
});
