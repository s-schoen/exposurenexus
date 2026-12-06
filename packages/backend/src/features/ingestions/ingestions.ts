import { JobType } from "@exposurenexus/jobs";
import { createJobRepository } from "@exposurenexus/jobs/postgres";
import { createJobService } from "@exposurenexus/jobs/service";

import { ApplicationError, isApplicationError } from "../../application-error.js";
import { getRuntimeDatabase, getRuntimeLogger, type BackendRuntime } from "../../runtime.js";
import {
  ingestionPlanSchema,
  pipelineCountsSchema,
  type IngestionPlan,
  type PipelineCounts,
} from "./ingestion-plan.js";
import { recordIngestionPlan, type RecordedIngestion } from "./ingestion-record.js";

import type { DatabaseExecutor } from "../../database/executor.js";
import type { ImportSources, UploadImportSourceCommand } from "../import-sources/index.js";
import type { IngestionStatus } from "./ingestion-table.js";
import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";

export interface ProcessedIngestion {
  ingestion: {
    id: string;
    source: string;
    createdBy: string;
    createdAt: Date;
    status: IngestionStatus;
  };
  importSourceId: string;
  data: Uint8Array;
}

export interface Ingestions {
  /** Every ingestion, newest first, with the summary of its import source if one is linked. */
  list(): Promise<Ingestion[]>;
  get(ingestionId: string): Promise<Ingestion>;
  process(ingestionId: string): Promise<ProcessedIngestion>;
  fail(
    ingestionId: string,
    failureCode: string,
  ): Promise<{ status: "failed" | "already_processed" }>;
  /**
   * Writes the plan and completes the ingestion with its counts, all in one transaction.
   *
   * @throws `ingestion.plan_invalid` when the plan or the counts are invalid.
   */
  record(
    ingestionId: string,
    plan: IngestionPlan,
    counts: PipelineCounts,
  ): Promise<RecordedIngestion>;
  submit(command: UploadImportSourceCommand): Promise<{
    importSourceId: string;
    ingestionId: string;
    jobId: string;
  }>;
}

export function createIngestions(
  runtime: BackendRuntime,
  importSources: Pick<ImportSources, "upload" | "getByIngestionID" | "readByID">,
): Ingestions {
  const database = getRuntimeDatabase(runtime);
  const logger = getRuntimeLogger(runtime).child({ capability: "ingestions" });

  function ingestionNotFound(ingestionId: string) {
    return new ApplicationError({
      code: "ingestion.not_found",
      kind: "missing",
      message: "Ingestion does not exist",
      details: { ingestionId },
    });
  }

  function selectIngestions(executor: DatabaseExecutor) {
    // import_source.ingestionId is unique, so the left join yields at most one source per ingestion.
    return executor
      .selectFrom("ingestion")
      .leftJoin("import_source", "import_source.ingestionId", "ingestion.id")
      .select([
        "ingestion.id",
        "ingestion.source",
        "ingestion.status",
        "ingestion.failureCode",
        "ingestion.createdAt",
        "ingestion.createdBy",
        "ingestion.processedAt",
        "ingestion.skippedCount",
        "ingestion.observationCount",
        "ingestion.createdFindingCount",
        "ingestion.updatedFindingCount",
        "ingestion.reopenedFindingCount",
        "ingestion.unresolvedAssetCount",
        "ingestion.unresolvedFindingCount",
        "import_source.id as importSourceId",
        "import_source.originalFilename as importSourceOriginalFilename",
        "import_source.sizeBytes as importSourceSizeBytes",
        "import_source.mimeType as importSourceMimeType",
      ]);
  }

  type IngestionRow = Awaited<ReturnType<ReturnType<typeof selectIngestions>["execute"]>>[number];

  function toIngestion({
    importSourceId,
    importSourceOriginalFilename,
    importSourceSizeBytes,
    importSourceMimeType,
    skippedCount,
    observationCount,
    createdFindingCount,
    updatedFindingCount,
    reopenedFindingCount,
    unresolvedAssetCount,
    unresolvedFindingCount,
    ...ingestion
  }: IngestionRow): Ingestion {
    return {
      ...ingestion,
      // The counts are all null or all set; the CHECK constraint guarantees it.
      counts:
        skippedCount === null
          ? null
          : {
              candidates: observationCount! + unresolvedAssetCount! + unresolvedFindingCount!,
              skipped: skippedCount,
              observations: observationCount!,
              createdFindings: createdFindingCount!,
              updatedFindings: updatedFindingCount!,
              reopenedFindings: reopenedFindingCount!,
              unresolvedAssets: unresolvedAssetCount!,
              unresolvedFindings: unresolvedFindingCount!,
            },
      importSource:
        importSourceId === null
          ? null
          : {
              id: importSourceId,
              originalFilename: importSourceOriginalFilename!,
              sizeBytes: importSourceSizeBytes!,
              mimeType: importSourceMimeType,
            },
    };
  }

  return {
    async list() {
      let rows: IngestionRow[];
      try {
        rows = await selectIngestions(database)
          .orderBy("ingestion.createdAt", "desc")
          .orderBy("ingestion.id", "asc")
          .execute();
      } catch {
        throw new ApplicationError({
          code: "ingestion.list_failed",
          kind: "unexpected",
          message: "Ingestions could not be listed",
        });
      }
      return rows.map(toIngestion);
    },
    async get(ingestionId) {
      let row: IngestionRow | undefined;
      try {
        row = await selectIngestions(database)
          .where("ingestion.id", "=", ingestionId)
          .executeTakeFirst();
      } catch {
        throw new ApplicationError({
          code: "ingestion.get_failed",
          kind: "unexpected",
          message: "Ingestion could not be read",
          details: { ingestionId },
        });
      }
      if (!row) throw ingestionNotFound(ingestionId);
      return toIngestion(row);
    },
    async process(ingestionId) {
      let ingestion: ProcessedIngestion["ingestion"] | undefined;
      try {
        ingestion = await database
          .selectFrom("ingestion")
          .select(["id", "source", "createdBy", "createdAt", "status"])
          .where("id", "=", ingestionId)
          .executeTakeFirst();
      } catch {
        throw new ApplicationError({
          code: "ingestion.get_failed",
          kind: "unexpected",
          message: "Ingestion could not be read",
          details: { ingestionId },
        });
      }
      if (!ingestion) throw ingestionNotFound(ingestionId);
      const source = await importSources.getByIngestionID(ingestionId);
      if (!source) {
        throw new ApplicationError({
          code: "ingestion.source_not_found",
          kind: "missing",
          message: "Ingestion has no linked import source",
          details: { ingestionId },
        });
      }
      const body = await importSources.readByID(source.id);
      const chunks: Uint8Array[] = [];
      let bytesRead = 0;
      try {
        for await (const chunk of body) {
          chunks.push(chunk as Uint8Array);
          bytesRead += (chunk as Uint8Array).byteLength;
        }
        if (bytesRead !== source.sizeBytes) {
          throw new Error("Import source size mismatch");
        }
      } catch {
        // Late stream errors may contain storage credentials; never expose their cause.
        throw new ApplicationError({
          code: "import_source.read_failed",
          kind: "unexpected",
          message: "Import source could not be read",
          details: { sourceId: source.id },
        });
      }
      return { ingestion, importSourceId: source.id, data: Buffer.concat(chunks, bytesRead) };
    },
    async fail(ingestionId, failureCode) {
      try {
        return await database.transaction().execute(async (transaction) => {
          const ingestion = await transaction
            .selectFrom("ingestion")
            .select("status")
            .where("id", "=", ingestionId)
            .forUpdate()
            .executeTakeFirst();
          if (!ingestion) throw ingestionNotFound(ingestionId);
          if (ingestion.status !== "pending") return { status: "already_processed" as const };
          await transaction
            .updateTable("ingestion")
            .set({ status: "failed", processedAt: new Date(), failureCode })
            .where("id", "=", ingestionId)
            .execute();
          return { status: "failed" as const };
        });
      } catch (error) {
        if (isApplicationError(error)) throw error;
        throw new ApplicationError({
          code: "ingestion.fail_failed",
          kind: "unexpected",
          message: "Ingestion failure could not be recorded",
          details: { ingestionId },
        });
      }
    },
    async record(ingestionId, input, countsInput) {
      const plan = ingestionPlanSchema.safeParse(input);
      const counts = pipelineCountsSchema.safeParse(countsInput);
      if (!plan.success || !counts.success) {
        throw new ApplicationError({
          code: "ingestion.plan_invalid",
          kind: "validation",
          message: "Ingestion plan is invalid",
          details: { ingestionId },
        });
      }
      try {
        return await database
          .transaction()
          .execute(
            async (transaction) =>
              await recordIngestionPlan(transaction, ingestionId, plan.data, counts.data),
          );
      } catch (error) {
        if (isApplicationError(error)) throw error;
        throw new ApplicationError({
          code: "ingestion.record_failed",
          kind: "unexpected",
          message: "Ingestion plan could not be recorded",
          details: { ingestionId },
        });
      }
    },
    async submit(command) {
      await importSources.upload(command);

      const { importSourceId, performedBy, signal } = command;
      const checkCancellation = () => {
        if (signal.aborted) {
          throw new ApplicationError({
            code: "ingestion.submit_cancelled",
            kind: "conflict",
            message: "Ingestion submission was cancelled",
            details: { sourceId: importSourceId },
          });
        }
      };
      try {
        checkCancellation();
        return await database.transaction().execute(async (transaction) => {
          // Connection acquisition and BEGIN may have waited past cancellation.
          checkCancellation();
          const source = await transaction
            .selectFrom("import_source")
            .select(["source", "createdBy"])
            .where("id", "=", importSourceId)
            .where("createdBy", "=", performedBy)
            .where("state", "=", "available")
            .where("deletedAt", "is", null)
            .where("ingestionId", "is", null)
            .forUpdate()
            .executeTakeFirst();
          if (!source || source.source === null) {
            throw new ApplicationError({
              code: "ingestion.source_not_submittable",
              kind: "conflict",
              message: "Import source is not eligible for ingestion submission",
              details: { sourceId: importSourceId },
            });
          }
          checkCancellation();
          const ingestion = await transaction
            .insertInto("ingestion")
            .values({ source: source.source, createdBy: source.createdBy, createdAt: new Date() })
            .returning("id")
            .executeTakeFirstOrThrow();
          const linked = await transaction
            .updateTable("import_source")
            .set({ ingestionId: ingestion.id })
            .where("id", "=", importSourceId)
            .where("ingestionId", "is", null)
            .returning("id")
            .executeTakeFirst();
          if (!linked) {
            throw new ApplicationError({
              code: "ingestion.source_not_submittable",
              kind: "conflict",
              message: "Import source could not be linked to the ingestion",
              details: { sourceId: importSourceId },
            });
          }
          const job = await createJobService({
            source: "/services/api",
            repository: createJobRepository(transaction),
            logger,
          }).create({ type: JobType.INGESTION, data: { ingestionId: ingestion.id } });
          return { importSourceId, ingestionId: ingestion.id, jobId: job.id };
        });
      } catch (error) {
        // Even a rejected COMMIT may have succeeded. Never compensate durable input here.
        logger.error({ sourceId: importSourceId }, "Ingestion submission failed; preserving input");
        if (isApplicationError(error)) throw error;
        throw new ApplicationError({
          code: "ingestion.submit_failed",
          kind: "unexpected",
          message: "Ingestion submission failed",
          details: { sourceId: importSourceId },
        });
      }
    },
  };
}
