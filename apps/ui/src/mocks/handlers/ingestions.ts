import { registerImportSourceSchema } from "@exposurenexus/contracts/api";
import { PermissionResource, PermissionVerb } from "@exposurenexus/contracts/model/rbac";
import { delay, http } from "msw";

import { buildIngestionCounts } from "@/mocks/fixtures/builders.ts";
import { actorId, apiPath, newId, requirePermission } from "@/mocks/handlers/shared.ts";
import { parseRequestBody, replyArray, replyError, replyObject } from "@/mocks/reply.ts";

import type { MockDb } from "@/mocks/db.ts";
import type {
  RegisterImportSourceDataReply,
  SubmitImportSourceDataReply,
} from "@exposurenexus/contracts/api";
import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";

const { Import } = PermissionResource;
const { Read, Write } = PermissionVerb;

/** The API's default `IMPORT_SOURCE_MAX_SIZE_BYTES`. */
export const MOCK_IMPORT_MAX_SIZE_BYTES = 100 * 1024 * 1024;

/** How long the mock worker takes to finish an uploaded scan. */
export const MOCK_INGESTION_DURATION_MS = 3000;

/** The API's order: newest first, then by id. */
function compareIngestions(left: Ingestion, right: Ingestion) {
  return right.createdAt.getTime() - left.createdAt.getTime() || left.id.localeCompare(right.id);
}

/** Finishes every uploaded ingestion whose mock worker run is due, as the real worker would. */
function settleScheduledIngestions(db: MockDb) {
  const now = Date.now();
  for (const [id, scheduled] of db.scheduledIngestions) {
    if (scheduled.settlesAt > now) continue;
    db.scheduledIngestions.delete(id);
    db.ingestions.update(
      id,
      scheduled.outcome === "completed"
        ? {
            status: "completed",
            processedAt: new Date(scheduled.settlesAt),
            counts: buildIngestionCounts({
              skipped: 1,
              observations: 6,
              createdFindings: 3,
              updatedFindings: 2,
              reopenedFindings: 1,
              unresolvedAssets: 1,
            }),
          }
        : {
            status: "failed",
            processedAt: new Date(scheduled.settlesAt),
            failureCode: "ingestion.parse_failed",
          },
    );
  }
}

export function createIngestionHandlers(db: MockDb) {
  return [
    http.get(
      apiPath("/ingestions"),
      requirePermission(db, Import, Read, async () => {
        await delay();
        settleScheduledIngestions(db);
        return replyArray(db.ingestions.all().sort(compareIngestions));
      }),
    ),

    http.get<{ id: string }>(
      apiPath("/ingestions/:id"),
      requirePermission(db, Import, Read, async ({ params }) => {
        await delay();
        settleScheduledIngestions(db);
        const ingestion = db.ingestions.get(params.id);
        // The API's `ingestion.not_found` application error.
        return ingestion ? replyObject(ingestion) : replyError(404, "Ingestion does not exist");
      }),
    ),

    http.post(
      apiPath("/findings/import"),
      requirePermission(db, Import, Write, async ({ request }) => {
        await delay();
        const parsed = await parseRequestBody(request, registerImportSourceSchema);
        if ("reply" in parsed) return parsed.reply;
        const { source, originalFilename, sizeBytes, mimeType } = parsed.data;
        if (sizeBytes > MOCK_IMPORT_MAX_SIZE_BYTES) {
          // The API's `import_source.invalid_input` application error.
          return replyError(
            400,
            "Import source requires valid metadata and a declared size within the configured limit",
          );
        }
        const id = newId("importSource");
        db.importSources.insert({
          id,
          source,
          originalFilename,
          sizeBytes,
          mimeType: mimeType?.trim() ? mimeType : null,
          createdBy: actorId(db),
          uploadAttempted: false,
        });
        return replyObject({ importSourceId: id } satisfies RegisterImportSourceDataReply, {
          created: true,
        });
      }),
    ),

    http.put<{ importSourceId: string }>(
      apiPath("/findings/import/:importSourceId/content"),
      requirePermission(db, Import, Write, async ({ params, request }) => {
        const importSource = db.importSources.get(params.importSourceId);
        if (!importSource) {
          return replyError(404, `Import source with id ${params.importSourceId} does not exist`);
        }
        if (importSource.createdBy !== actorId(db)) {
          return replyError(403, "Only the import source creator may upload its bytes");
        }
        if (importSource.uploadAttempted) {
          return replyError(409, "Import source is not an unused upload registration");
        }
        db.importSources.update(importSource.id, { uploadAttempted: true });
        const bytes = await request.arrayBuffer();
        await delay();
        if (bytes.byteLength !== importSource.sizeBytes) {
          return replyError(
            400,
            "Import source upload requires readable input and the registered length within the configured limit",
          );
        }

        const now = new Date();
        const ingestion: Ingestion = {
          id: newId("ingestion"),
          source: importSource.source,
          status: "pending",
          failureCode: null,
          createdAt: now,
          createdBy: importSource.createdBy,
          processedAt: null,
          importSource: {
            id: importSource.id,
            originalFilename: importSource.originalFilename,
            sizeBytes: importSource.sizeBytes,
            mimeType: importSource.mimeType,
          },
          counts: null,
        };
        db.ingestions.insert(ingestion);
        db.scheduledIngestions.set(ingestion.id, {
          settlesAt: now.getTime() + MOCK_INGESTION_DURATION_MS,
          // A scan named like `invalid.json` stands in for a file the normalizer can't parse.
          outcome: importSource.originalFilename.includes("invalid") ? "failed" : "completed",
        });
        return replyObject(
          {
            importSourceId: importSource.id,
            ingestionId: ingestion.id,
            jobId: crypto.randomUUID(),
          } satisfies SubmitImportSourceDataReply,
          { accepted: true },
        );
      }),
    ),
  ];
}
