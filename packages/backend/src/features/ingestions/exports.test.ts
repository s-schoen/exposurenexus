import { createRequire } from "node:module";

import { describe, expect, expectTypeOf, it } from "vitest";

import type { ApplicationError, BackendRuntime } from "@exposurenexus/backend";
import type {
  ImportSources,
  UploadImportSourceCommand,
} from "@exposurenexus/backend/import-sources";
import type {
  createIngestions,
  IngestionPlan,
  Ingestions,
  PipelineCounts,
  RecordedIngestion,
} from "@exposurenexus/backend/ingestions";
import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";

describe("ingestions exports", () => {
  it("exports only the high-level factory at the plural capability subpath", async () => {
    expect(Object.keys(await import("./index.js"))).toEqual(["createIngestions"]);
    const require = createRequire(import.meta.url);
    for (const subpath of ["ingestion", "ingestions/ingestions", "features/ingestions/index"]) {
      expect(() => require.resolve(`@exposurenexus/backend/${subpath}`)).toThrow(
        expect.objectContaining({ code: "ERR_PACKAGE_PATH_NOT_EXPORTED" }),
      );
    }
    expectTypeOf<typeof createIngestions>().toEqualTypeOf<
      (
        runtime: BackendRuntime,
        importSources: Pick<ImportSources, "upload" | "getByIngestionID" | "readByID">,
      ) => Ingestions
    >();
    expectTypeOf<Ingestions>().toEqualTypeOf<{
      list(): Promise<Ingestion[]>;
      get(ingestionId: string): Promise<Ingestion>;
      process(ingestionId: string): Promise<{
        ingestion: {
          id: string;
          source: string;
          createdBy: string;
          createdAt: Date;
          status: "pending" | "completed" | "failed";
        };
        importSourceId: string;
        data: Uint8Array;
      }>;
      fail(
        ingestionId: string,
        failureCode: string,
      ): Promise<{ status: "failed" | "already_processed" }>;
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
    }>();
    expectTypeOf<RecordedIngestion>().toEqualTypeOf<
      | {
          status: "recorded";
          createdFindingIds: string[];
          attachedObservations: number;
          reopenedFindingIds: string[];
        }
      | { status: "already_processed" }
    >();
    expectTypeOf<PipelineCounts>().toEqualTypeOf<{
      skipped: number;
      unresolvedAssets: number;
      unresolvedFindings: number;
    }>();
    for (const code of ["ingestion.plan_invalid", "ingestion.plan_stale"] as const) {
      expectTypeOf<ApplicationError<typeof code>["details"]>().toEqualTypeOf<{
        ingestionId: string;
      }>();
    }
    expectTypeOf<
      ApplicationError<"ingestion.plan_invalid">["kind"]
    >().toEqualTypeOf<"validation">();
    expectTypeOf<ApplicationError<"ingestion.plan_stale">["kind"]>().toEqualTypeOf<"conflict">();
    expectTypeOf<
      ApplicationError<"ingestion.record_failed">["kind"]
    >().toEqualTypeOf<"unexpected">();
    expectTypeOf<ApplicationError<"ingestion.record_failed">["details"]>().toEqualTypeOf<{
      ingestionId: string;
    }>();
    expectTypeOf<
      ApplicationError<"ingestion.source_not_found">["kind"]
    >().toEqualTypeOf<"missing">();
    expectTypeOf<ApplicationError<"ingestion.source_not_found">["details"]>().toEqualTypeOf<{
      ingestionId: string;
    }>();
    expectTypeOf<ApplicationError<"ingestion.not_found">["kind"]>().toEqualTypeOf<"missing">();
    expectTypeOf<ApplicationError<"ingestion.not_found">["details"]>().toEqualTypeOf<{
      ingestionId: string;
    }>();
    expectTypeOf<ApplicationError<"ingestion.list_failed">["kind"]>().toEqualTypeOf<"unexpected">();
    expectTypeOf<ApplicationError<"ingestion.get_failed">["details"]>().toEqualTypeOf<{
      ingestionId: string;
    }>();
    expectTypeOf<ApplicationError<"ingestion.fail_failed">["kind"]>().toEqualTypeOf<"unexpected">();
    expectTypeOf<ApplicationError<"ingestion.fail_failed">["details"]>().toEqualTypeOf<{
      ingestionId: string;
    }>();
    expectTypeOf<
      ApplicationError<"ingestion.source_not_submittable">["kind"]
    >().toEqualTypeOf<"conflict">();
    expectTypeOf<ApplicationError<"ingestion.source_not_submittable">["details"]>().toEqualTypeOf<{
      sourceId: string;
    }>();
    expectTypeOf<
      ApplicationError<"ingestion.submit_failed">["kind"]
    >().toEqualTypeOf<"unexpected">();
    expectTypeOf<ApplicationError<"ingestion.submit_failed">["details"]>().toEqualTypeOf<{
      sourceId: string;
    }>();
  });
});
