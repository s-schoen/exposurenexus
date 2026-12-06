import { createFileRoute } from "@tanstack/react-router";

import {
  ImportsPage,
  createListIngestionsQueryOptions,
  validateIngestionTableSearch,
} from "@/features/imports";
import { validateSelectedSearch } from "@/hooks/use-selected-search-param.ts";

export const Route = createFileRoute("/_authenticated/imports/")({
  validateSearch: (search: Record<string, unknown>) => ({
    ...search,
    ...validateSelectedSearch(search),
    ...validateIngestionTableSearch(search),
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(createListIngestionsQueryOptions()),
  component: RouteComponent,
});

function RouteComponent() {
  const search = Route.useSearch();

  return <ImportsPage search={search} selected={search.selected} />;
}
