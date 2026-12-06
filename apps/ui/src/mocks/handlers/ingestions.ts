import { PermissionResource, PermissionVerb } from "@exposurenexus/contracts/model/rbac";
import { delay, http } from "msw";

import { apiPath, requirePermission } from "@/mocks/handlers/shared.ts";
import { replyArray, replyError, replyObject } from "@/mocks/reply.ts";

import type { MockDb } from "@/mocks/db.ts";
import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";

const { Import } = PermissionResource;
const { Read } = PermissionVerb;

/** The API's order: newest first, then by id. */
function compareIngestions(left: Ingestion, right: Ingestion) {
  return right.createdAt.getTime() - left.createdAt.getTime() || left.id.localeCompare(right.id);
}

export function createIngestionHandlers(db: MockDb) {
  return [
    http.get(
      apiPath("/ingestions"),
      requirePermission(db, Import, Read, async () => {
        await delay();
        return replyArray(db.ingestions.all().sort(compareIngestions));
      }),
    ),

    http.get<{ id: string }>(
      apiPath("/ingestions/:id"),
      requirePermission(db, Import, Read, async ({ params }) => {
        await delay();
        const ingestion = db.ingestions.get(params.id);
        // The API's `ingestion.not_found` application error.
        return ingestion ? replyObject(ingestion) : replyError(404, "Ingestion does not exist");
      }),
    ),
  ];
}
