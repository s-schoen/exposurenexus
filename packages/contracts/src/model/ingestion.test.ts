import { describe, expect, it } from "vitest";

import { ingestionSchema } from "./ingestion.js";

const serialized = {
  id: "97ce97b1-e994-4787-895c-23489e5cd337",
  source: "legacy-scanner",
  status: "failed",
  failureCode: "ingestion.parse_failed",
  createdAt: "2026-12-01T10:00:00.000Z",
  createdBy: "72fb3d48-4f34-4ec4-b7cd-9f68f5f4d19f",
  processedAt: "2026-12-01T10:00:05.000Z",
  importSource: {
    id: "6b80ec81-bfa7-435c-b41e-8d14510b5ee2",
    originalFilename: "scan.jsonl",
    sizeBytes: 42,
    mimeType: null,
  },
};

describe("ingestion schema", () => {
  it("decodes dates and keeps source text outside the scanner enum", () => {
    expect(ingestionSchema.parse(serialized)).toEqual({
      ...serialized,
      createdAt: new Date(serialized.createdAt),
      processedAt: new Date(serialized.processedAt),
    });
  });

  it("accepts a pending ingestion without a linked import source", () => {
    const pending = {
      ...serialized,
      status: "pending",
      failureCode: null,
      processedAt: null,
      importSource: null,
    };
    expect(ingestionSchema.parse(pending)).toMatchObject({
      processedAt: null,
      importSource: null,
    });
  });

  it("rejects unknown statuses and private storage fields", () => {
    expect(ingestionSchema.safeParse({ ...serialized, status: "running" }).success).toBe(false);
    expect(
      ingestionSchema.safeParse({
        ...serialized,
        importSource: { ...serialized.importSource, objectKey: "private" },
      }).success,
    ).toBe(false);
  });
});
