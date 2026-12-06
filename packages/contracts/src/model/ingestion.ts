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
});

export type IngestionStatus = z.infer<typeof ingestionStatusSchema>;
export type IngestionImportSource = z.infer<typeof ingestionImportSourceSchema>;
export type Ingestion = z.infer<typeof ingestionSchema>;
