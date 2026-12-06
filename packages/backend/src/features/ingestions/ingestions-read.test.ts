import { randomUUID } from "node:crypto";

import { ScannerSource } from "@exposurenexus/contracts/model/observation";
import { sql } from "kysely";
import { pino } from "pino";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { createTestDatabase } from "../../database/test/database.js";
import { ApplicationError, createBackendRuntime } from "../../index.js";
import { createIngestions } from "./index.js";

import type { ImportSources } from "../import-sources/index.js";

const actorId = "72fb3d48-4f34-4ec4-b7cd-9f68f5f4d19f";
const unknownIngestionId = "00000000-0000-4000-8000-000000000001";
const older = new Date("2026-10-08T12:00:00.000Z");
const newer = new Date("2026-10-09T12:00:00.000Z");
const processedAt = new Date("2026-10-09T12:05:00.000Z");

describe("ingestion reads", () => {
  const testDb = createTestDatabase();
  const importSources = {
    upload: vi.fn(),
    getByIngestionID: vi.fn(),
    readByID: vi.fn(),
  } satisfies Pick<ImportSources, "upload" | "getByIngestionID" | "readByID">;

  beforeAll(async () => {
    await testDb.start();
    await testDb.db
      .insertInto("user_profile")
      .values({
        id: actorId,
        username: "importer",
        email: "importer@example.test",
        displayName: "Importer",
        enabled: true,
        passwordHash: "unused",
      })
      .execute();
  });
  afterAll(async () => await testDb.dispose());
  beforeEach(async () => {
    await testDb.db.deleteFrom("import_source").execute();
    await testDb.db.deleteFrom("ingestion").execute();
  });

  function ingestions() {
    return createIngestions(
      createBackendRuntime({ database: testDb.db, logger: pino({ enabled: false }) }),
      importSources,
    );
  }

  async function insertIngestion(values: {
    id?: string;
    source?: string;
    createdAt: Date;
    status?: "completed" | "failed";
    failureCode?: string;
  }) {
    const { id } = await testDb.db
      .insertInto("ingestion")
      .values({
        source: ScannerSource.Trivy,
        createdBy: actorId,
        ...(values.status ? { processedAt } : {}),
        ...values,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  }

  async function linkImportSource(ingestionId: string, mimeType: string | null) {
    const { id } = await testDb.db
      .insertInto("import_source")
      .values({
        id: randomUUID(),
        ingestionId,
        source: ScannerSource.Trivy,
        createdBy: actorId,
        originalFilename: "trivy.json",
        mimeType,
        bucket: "private-input",
        objectKey: `objects/${ingestionId}`,
        sizeBytes: 1234,
        retentionPolicy: "keep",
        state: "available",
        cleanupRequired: false,
        createdAt: older,
        uploadStartedAt: older,
        availableAt: older,
        failedAt: null,
        deletedAt: null,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return id;
  }

  it("lists every ingestion newest first, breaking ties by id", async () => {
    const tiedHigh = await insertIngestion({
      id: "ffffffff-ffff-4fff-bfff-ffffffffffff",
      createdAt: newer,
    });
    const oldest = await insertIngestion({ createdAt: older });
    const tiedLow = await insertIngestion({
      id: "00000000-0000-4000-8000-0000000000aa",
      createdAt: newer,
    });

    const listed = await ingestions().list();

    expect(listed.map(({ id }) => id)).toEqual([tiedLow, tiedHigh, oldest]);
  });

  it("embeds the import source summary and returns null without a linked source", async () => {
    const legacy = await insertIngestion({ source: "legacy-scanner", createdAt: older });
    const failed = await insertIngestion({
      createdAt: newer,
      status: "failed",
      failureCode: "ingestion.parse_failed",
    });
    const importSourceId = await linkImportSource(failed, null);

    expect(await ingestions().list()).toEqual([
      {
        id: failed,
        source: ScannerSource.Trivy,
        status: "failed",
        failureCode: "ingestion.parse_failed",
        createdAt: newer,
        createdBy: actorId,
        processedAt,
        importSource: {
          id: importSourceId,
          originalFilename: "trivy.json",
          sizeBytes: 1234,
          mimeType: null,
        },
        counts: null,
      },
      {
        id: legacy,
        source: "legacy-scanner",
        status: "pending",
        failureCode: null,
        createdAt: older,
        createdBy: actorId,
        processedAt: null,
        importSource: null,
        counts: null,
      },
    ]);
  });

  it("gets one ingestion with its import source", async () => {
    const completed = await insertIngestion({ createdAt: newer, status: "completed" });
    const importSourceId = await linkImportSource(completed, "application/json");
    await insertIngestion({ createdAt: older });

    expect(await ingestions().get(completed)).toEqual({
      id: completed,
      source: ScannerSource.Trivy,
      status: "completed",
      failureCode: null,
      createdAt: newer,
      createdBy: actorId,
      processedAt,
      importSource: {
        id: importSourceId,
        originalFilename: "trivy.json",
        sizeBytes: 1234,
        mimeType: "application/json",
      },
      counts: null,
    });
  });

  it("maps stored counts and computes the candidates", async () => {
    const { id } = await testDb.db
      .insertInto("ingestion")
      .values({
        source: ScannerSource.Trivy,
        createdBy: actorId,
        createdAt: newer,
        status: "completed",
        processedAt,
        skippedCount: 1,
        observationCount: 7,
        createdFindingCount: 3,
        updatedFindingCount: 2,
        reopenedFindingCount: 1,
        unresolvedAssetCount: 4,
        unresolvedFindingCount: 2,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    const counts = {
      candidates: 13,
      skipped: 1,
      observations: 7,
      createdFindings: 3,
      updatedFindings: 2,
      reopenedFindings: 1,
      unresolvedAssets: 4,
      unresolvedFindings: 2,
    };

    expect(await ingestions().get(id)).toMatchObject({ counts });
    expect(await ingestions().list()).toEqual([expect.objectContaining({ id, counts })]);
  });

  it("gets an ingestion without a linked import source", async () => {
    const legacy = await insertIngestion({ createdAt: older });

    expect(await ingestions().get(legacy)).toMatchObject({ id: legacy, importSource: null });
  });

  it("reports an unknown ingestion as missing", async () => {
    await expect(ingestions().get(unknownIngestionId)).rejects.toMatchObject({
      name: "ApplicationError",
      code: "ingestion.not_found",
      kind: "missing",
      details: { ingestionId: unknownIngestionId },
    });
  });

  it.each(["list", "get"] as const)("hides database errors when %s fails", async (operation) => {
    // Renaming the table makes both queries fail inside the database.
    await sql`alter table ingestion rename to ingestion_hidden`.execute(testDb.db);
    try {
      const error = await (
        operation === "list" ? ingestions().list() : ingestions().get(unknownIngestionId)
      ).catch((error: unknown) => error);

      expect(error).toBeInstanceOf(ApplicationError);
      expect(error).toMatchObject(
        operation === "list"
          ? { code: "ingestion.list_failed", kind: "unexpected", cause: undefined }
          : {
              code: "ingestion.get_failed",
              kind: "unexpected",
              details: { ingestionId: unknownIngestionId },
              cause: undefined,
            },
      );
    } finally {
      await sql`alter table ingestion_hidden rename to ingestion`.execute(testDb.db);
    }
  });
});
