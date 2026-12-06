import { z } from "zod/v4";

import { dateSchema } from "./date.js";

export const ingestionStatusSchema = z.enum(["pending", "completed", "failed"]);

/** What clients may know about the raw input behind an ingestion; storage fields stay private. */
export const ingestionImportSourceSchema = z.strictObject({
  id: z.uuidv4(),
  originalFilename: z.string(),
  sizeBytes: z.int().min(0),
  mimeType: z.string().nullable(),
});

const countSchema = z.int().min(0);

/**
 * What a completed ingestion did. Every count comes from one recorded run, and
 * `candidates = observations + unresolvedAssets + unresolvedFindings` holds by construction.
 */
export const ingestionCountsSchema = z.strictObject({
  /** Candidates that reached matching; skipped candidates are not among them. */
  candidates: countSchema,
  /** Candidates the classifier dropped because their identifiers failed validation. */
  skipped: countSchema,
  /** Observations written, on new and on existing findings. */
  observations: countSchema,
  createdFindings: countSchema,
  /** Existing findings that received observations; includes the reopened ones. */
  updatedFindings: countSchema,
  /** Inactive or mitigated findings that an observation reopened as active. */
  reopenedFindings: countSchema,
  /** Candidates asset matching left unresolved. */
  unresolvedAssets: countSchema,
  /** Candidates unresolved at the finding stage, not findings. */
  unresolvedFindings: countSchema,
});

export const ingestionSchema = z.strictObject({
  id: z.uuidv4(),
  /** A scanner source for new ingestions; historical rows may hold other text. */
  source: z.string(),
  status: ingestionStatusSchema,
  failureCode: z.string().nullable(),
  createdAt: dateSchema,
  /** User profile id of the uploader. */
  createdBy: z.uuidv4(),
  processedAt: dateSchema.nullable(),
  /** Null for historical ingestions without a linked import source. */
  importSource: ingestionImportSourceSchema.nullable(),
  /** Null when not recorded: pending and failed ingestions, and those completed before counts were stored. */
  counts: ingestionCountsSchema.nullable(),
});

export type IngestionStatus = z.infer<typeof ingestionStatusSchema>;
export type IngestionImportSource = z.infer<typeof ingestionImportSourceSchema>;
export type IngestionCounts = z.infer<typeof ingestionCountsSchema>;
export type Ingestion = z.infer<typeof ingestionSchema>;
