import type { Generated } from "kysely";

export type IngestionStatus = "pending" | "completed" | "failed";

export interface IngestionTable {
  id: Generated<string>;
  source: string;
  createdAt: Date;
  createdBy: string;
  status: Generated<IngestionStatus>;
  processedAt: Date | null;
  failureCode: string | null;
  /** The counts are all null (not recorded) or all set, and only set once `completed`. */
  skippedCount: number | null;
  observationCount: number | null;
  createdFindingCount: number | null;
  updatedFindingCount: number | null;
  reopenedFindingCount: number | null;
  unresolvedAssetCount: number | null;
  unresolvedFindingCount: number | null;
}
