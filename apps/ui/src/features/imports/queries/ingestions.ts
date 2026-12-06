import { keepPreviousData, queryOptions } from "@tanstack/react-query";

import { getIngestionByID, listIngestions } from "@/features/imports/api/ingestions.ts";
import { DEFAULT_QUERY_STALE_TIME } from "@/lib/query-client.ts";

/**
 * How often a pending ingestion is fetched again until the worker finishes it. Polling pauses
 * while the tab is hidden, TanStack Query's default.
 */
export const INGESTION_POLL_INTERVAL_MS = 2000;

export function createListIngestionsQueryOptions() {
  return queryOptions({
    queryKey: ["ingestions"],
    queryFn: () => listIngestions(),
    placeholderData: keepPreviousData,
    staleTime: DEFAULT_QUERY_STALE_TIME,
    refetchInterval: (query) =>
      query.state.data?.some((ingestion) => ingestion.status === "pending")
        ? INGESTION_POLL_INTERVAL_MS
        : false,
  });
}

export function createIngestionByIDQueryOptions(id: string) {
  return queryOptions({
    queryKey: ["ingestions", id],
    queryFn: () => getIngestionByID(id),
    refetchInterval: (query) =>
      query.state.data?.status === "pending" ? INGESTION_POLL_INTERVAL_MS : false,
  });
}
