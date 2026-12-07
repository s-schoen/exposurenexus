import { describe, expect, it } from "vitest";

import {
  INGESTION_INVALIDATION_TAG,
  createIngestionByIDQueryOptions,
  createListIngestionsQueryOptions,
  trackSubmittedIngestion,
} from "@/features/imports/queries/ingestions.ts";
import { createAppQueryClient } from "@/lib/query-client.ts";
import { buildIngestion, buildIngestionCounts } from "@/mocks/fixtures/index.ts";
import { db } from "@/test/msw.ts";

import type { QueryClient } from "@tanstack/react-query";

const TAGGED_KEY = ["tagged-by-ingestion"];

/** A client holding one fresh read tagged with `INGESTION_INVALIDATION_TAG`. */
async function createClientWithTaggedRead() {
  const client = createAppQueryClient({ retry: false });
  await client.fetchQuery({
    queryKey: TAGGED_KEY,
    queryFn: () => "findings",
    meta: { invalidationTags: [INGESTION_INVALIDATION_TAG] },
  });
  return client;
}

function isTaggedReadInvalidated(client: QueryClient) {
  return client.getQueryState(TAGGED_KEY)?.isInvalidated ?? false;
}

function readIngestion(client: QueryClient, id: string) {
  return client.fetchQuery({ ...createIngestionByIDQueryOptions(id), staleTime: 0 });
}

function readIngestionList(client: QueryClient) {
  return client.fetchQuery({ ...createListIngestionsQueryOptions(), staleTime: 0 });
}

function insertPendingIngestion() {
  const ingestion = buildIngestion({ createdAt: new Date() });
  db.ingestions.insert(ingestion);
  return ingestion;
}

function settleIngestion(id: string, status: "completed" | "failed") {
  db.ingestions.update(
    id,
    status === "completed"
      ? { status, processedAt: new Date(), counts: buildIngestionCounts() }
      : { status, processedAt: new Date(), failureCode: "ingestion.parse_failed" },
  );
}

describe("ingestion queries", () => {
  it("refreshes the tagged reads once an ingestion read as pending is read completed", async () => {
    const client = await createClientWithTaggedRead();
    const pending = insertPendingIngestion();

    await readIngestionList(client);
    expect(isTaggedReadInvalidated(client)).toBe(false);

    settleIngestion(pending.id, "completed");
    await readIngestion(client, pending.id);
    expect(isTaggedReadInvalidated(client)).toBe(true);

    // The list sees the same completion later; the reads were already refreshed for it.
    await client.refetchQueries({ queryKey: TAGGED_KEY });
    await readIngestionList(client);
    expect(isTaggedReadInvalidated(client)).toBe(false);
  });

  it("refreshes them for a submitted ingestion that the first read shows completed", async () => {
    const client = await createClientWithTaggedRead();
    const pending = insertPendingIngestion();
    trackSubmittedIngestion(client, pending.id);
    settleIngestion(pending.id, "completed");

    await readIngestion(client, pending.id);

    expect(isTaggedReadInvalidated(client)).toBe(true);
  });

  it("leaves them alone for a failed ingestion and for one never seen unfinished", async () => {
    const client = await createClientWithTaggedRead();
    const failing = insertPendingIngestion();
    const finished = insertPendingIngestion();
    settleIngestion(finished.id, "completed");

    await readIngestion(client, failing.id);
    settleIngestion(failing.id, "failed");
    await readIngestion(client, failing.id);
    await readIngestion(client, finished.id);

    expect(isTaggedReadInvalidated(client)).toBe(false);
  });
});
