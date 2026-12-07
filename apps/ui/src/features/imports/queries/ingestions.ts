import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { getIngestionByID, listIngestions } from "@/features/imports/api/ingestions.ts";
import { shouldPollIngestion } from "@/features/imports/lib/ingestion.ts";
import { DEFAULT_QUERY_STALE_TIME, invalidateTaggedQueries } from "@/lib/query-client.ts";

import type { Ingestion } from "@exposurenexus/contracts/model/ingestion";
import type { QueryClient } from "@tanstack/react-query";

/**
 * How often a pending ingestion is fetched again until the worker finishes it. Polling stops once
 * it counts as stuck, and pauses while the tab is hidden, TanStack Query's default.
 */
export const INGESTION_POLL_INTERVAL_MS = 2000;

/** Tags the reads that a completed ingestion changes: findings, their observations and stats. */
export const INGESTION_INVALIDATION_TAG = "ingestion";

// Per query client: the ingestions this client has submitted or seen pending, until they finish.
const unfinishedIngestionIds = new WeakMap<QueryClient, Set<string>>();

function getUnfinishedIngestionIds(client: QueryClient): Set<string> {
  let ids = unfinishedIngestionIds.get(client);
  if (!ids) {
    ids = new Set();
    unfinishedIngestionIds.set(client, ids);
  }
  return ids;
}

/**
 * Remembers an ingestion the client just submitted. A fast worker can finish it before the first
 * read, which then shows it completed, never pending.
 */
export function trackSubmittedIngestion(client: QueryClient, ingestionId: string): void {
  getUnfinishedIngestionIds(client).add(ingestionId);
}

/**
 * Refreshes the reads tagged with `INGESTION_INVALIDATION_TAG` once a fetched ingestion that the
 * client knew as unfinished has completed. Every ingestion read calls it, so the findings refresh
 * whichever imports page saw the worker finish, and only once.
 */
function refreshAfterCompletedIngestions(
  client: QueryClient,
  ingestions: ReadonlyArray<Ingestion>,
): void {
  const unfinished = getUnfinishedIngestionIds(client);
  let completed = false;
  for (const ingestion of ingestions) {
    if (ingestion.status === "pending") {
      unfinished.add(ingestion.id);
    } else if (unfinished.delete(ingestion.id) && ingestion.status === "completed") {
      completed = true;
    }
  }
  if (completed) {
    void invalidateTaggedQueries(client, INGESTION_INVALIDATION_TAG);
  }
}

export function createListIngestionsQueryOptions() {
  return queryOptions({
    queryKey: ["ingestions"],
    queryFn: async ({ client }) => {
      const ingestions = await listIngestions();
      refreshAfterCompletedIngestions(client, ingestions);
      return ingestions;
    },
    placeholderData: keepPreviousData,
    staleTime: DEFAULT_QUERY_STALE_TIME,
    refetchInterval: (query) => {
      const now = Date.now();
      return query.state.data?.some((ingestion) => shouldPollIngestion(ingestion, now))
        ? INGESTION_POLL_INTERVAL_MS
        : false;
    },
  });
}

export function createIngestionByIDQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["ingestions", id],
    queryFn: async ({ client }) => {
      const ingestion = await getIngestionByID(id);
      refreshAfterCompletedIngestions(client, [ingestion]);
      return ingestion;
    },
    refetchInterval: (query) =>
      query.state.data && shouldPollIngestion(query.state.data)
        ? INGESTION_POLL_INTERVAL_MS
        : false,
  });
}
