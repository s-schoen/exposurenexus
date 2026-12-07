import { formatScannerSource } from "@/features/imports/lib/scanner-source.ts";

import type { Ingestion, IngestionStatus } from "@exposurenexus/contracts/model/ingestion";

/** Statuses in the order pickers, filters and groups list them. */
export const INGESTION_STATUS_ORDER: ReadonlyArray<IngestionStatus> = [
  "pending",
  "completed",
  "failed",
];

const ingestionStatusLabels: Record<IngestionStatus, string> = {
  pending: "Pending",
  completed: "Completed",
  failed: "Failed",
};

export function formatIngestionStatus(status: IngestionStatus): string {
  return ingestionStatusLabels[status];
}

/** How long an ingestion may stay pending before the UI suggests checking the worker. */
export const INGESTION_STUCK_AFTER_MS = 10 * 60 * 1000;

/** When a pending ingestion counts as stuck, or `null` once it has finished. */
export function getIngestionStuckAt(ingestion: Pick<Ingestion, "status" | "createdAt">) {
  return ingestion.status === "pending"
    ? ingestion.createdAt.getTime() + INGESTION_STUCK_AFTER_MS
    : null;
}

/**
 * Whether the UI should poll a pending ingestion: until the stuck threshold. Past it the ingestion
 * may never finish, for example when its job was dead-lettered, so polling stops.
 */
export function shouldPollIngestion(
  ingestion: Pick<Ingestion, "status" | "createdAt">,
  now = Date.now(),
): boolean {
  const stuckAt = getIngestionStuckAt(ingestion);
  return stuckAt !== null && now <= stuckAt;
}

/** The import's original file name, or "<Scanner> import" for one without an import source. */
export function formatIngestionTitle(ingestion: Pick<Ingestion, "source" | "importSource">) {
  return (
    ingestion.importSource?.originalFilename ?? `${formatScannerSource(ingestion.source)} import`
  );
}

export interface IngestionFailure {
  /** A readable sentence for the detail page. */
  message: string;
  /** A few words for a list row. */
  summary: string;
  /** The raw code, shown when the UI doesn't know it. */
  unknownCode: string | null;
}

/** Readable copy for a failed ingestion's `failureCode`. */
export function describeIngestionFailure(
  ingestion: Pick<Ingestion, "source" | "failureCode">,
): IngestionFailure {
  if (ingestion.failureCode === "ingestion.parse_failed") {
    return {
      message: `The file couldn't be read as ${formatScannerSource(ingestion.source)} output.`,
      summary: "Couldn't read file",
      unknownCode: null,
    };
  }

  return {
    message: "The import failed for an unexpected reason.",
    summary: "Import failed",
    unknownCode: ingestion.failureCode,
  };
}

export interface IngestionOutcome {
  /** "10 new · 30 updated", "Processing…", a failure summary, or "—" when nothing was recorded. */
  summary: string;
  /** Candidates left unresolved at either matching stage, when there are any. */
  unresolved: number | null;
}

/** What a list row says an ingestion did. */
export function summarizeIngestionOutcome(
  ingestion: Pick<Ingestion, "status" | "source" | "failureCode" | "counts">,
): IngestionOutcome {
  switch (ingestion.status) {
    case "pending":
      return { summary: "Processing…", unresolved: null };
    case "failed":
      return { summary: describeIngestionFailure(ingestion).summary, unresolved: null };
    case "completed": {
      const { counts } = ingestion;
      if (!counts) {
        return { summary: "—", unresolved: null };
      }
      const unresolved = counts.unresolvedAssets + counts.unresolvedFindings;
      return {
        summary: `${counts.createdFindings} new · ${counts.updatedFindings} updated`,
        unresolved: unresolved > 0 ? unresolved : null,
      };
    }
  }
}

const BYTE_UNITS = ["KB", "MB", "GB"] as const;

/** A file size such as "912 B", "6.1 KB" or "180 KB", in binary units. */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < BYTE_UNITS.length - 1) {
    value /= 1024;
    unit += 1;
  }

  const rounded = value < 10 ? Math.round(value * 10) / 10 : Math.round(value);
  return `${rounded} ${BYTE_UNITS[unit]}`;
}
